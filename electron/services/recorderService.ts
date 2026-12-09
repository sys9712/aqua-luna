/**
 * 錄影分塊寫檔與 FFmpeg MP4 轉檔輸出服務（RecorderService）
 *
 * 用途說明：
 * - 接收渲染行程 `MediaRecorder` 每秒傳來的二進位影像區塊（Uint8Array），直接串流寫入暫存檔，避免長時間錄影佔用記憶體。
 * - 停止錄影後，自動透過 FFmpeg 將暫存串流封裝或轉碼為高相容性標準 MP4（H.264 + AAC + faststart），
 *   或依設定直接輸出 WebM，儲存至使用者指定的輸出資料夾（預設為系統桌面）。
 *
 * 設計思路：
 * 1. **FFmpeg 路徑自動解析**：優先使用隨程式打包的 `ffmpeg-static`（處理 `app.asar.unpacked` 路徑替換），
 *    若不可用則自動回退呼叫作業系統環境變數中的 `ffmpeg`。
 * 2. **智慧秒級封裝優先（Smart Remux）**：
 *    - 若錄製階段的 `mimeType` 已包含 H.264（`avc1` / `h264`），先嘗試 `-c:v copy -c:a aac -movflags +faststart`，
 *      數秒內即可無損產出標準 MP4。
 *    - 若封裝失敗或來源為 VP8/VP9，自動回退至 `libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -c:a aac -movflags +faststart`
 *      進行高速相容性轉碼，並解析 FFmpeg stderr 的 `time=` 即時回報轉檔進度（0~100%）。
 */
import { app, Notification, shell } from 'electron';
import { spawn } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { AppSettings, OutputFormat, RecordingRecord } from '../types/ipc';

/** 單次錄影工作階段資訊 */
interface ActiveSession {
  sessionId: string;
  tempFilePath: string;
  writeStream: fs.WriteStream;
  mimeType: string;
  outputFormat: OutputFormat;
  width: number;
  height: number;
  fps: number;
  bytesWritten: number;
}

/** 解析可用的 FFmpeg 執行檔路徑 */
export function resolveFfmpegBinary(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const staticPath = require('ffmpeg-static') as string | null;
    if (staticPath) {
      // Electron 打包為 asar 時，二進位檔位於 app.asar.unpacked 目錄
      const unpacked = staticPath.replace('app.asar', 'app.asar.unpacked');
      if (fs.existsSync(unpacked)) {
        return unpacked;
      }
      if (fs.existsSync(staticPath)) {
        return staticPath;
      }
    }
  } catch {
    // 忽略並回退系統 ffmpeg
  }
  return 'ffmpeg';
}

/** 產生易讀的時間戳記檔名（YYYYMMDD_HHmmss） */
function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '_',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

/** 清理檔名前綴中的非法字元 */
function sanitizeFilenamePrefix(prefix: string): string {
  const cleaned = prefix.replace(/[\\/:*?"<>|]/g, '_').trim();
  return cleaned || '水月留影';
}

/** 將 FFmpeg stderr 中的 HH:MM:SS.xx 解析為毫秒 */
function parseFfmpegTimeMs(line: string): number | null {
  const match = line.match(/time=(\d{2}):(\d{2}):(\d{2})\.(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const centis = Number(match[4]);
  return ((hours * 3600 + minutes * 60 + seconds) * 1000) + centis * 10;
}

/**
 * 錄影存檔與轉檔服務類別
 */
export class RecorderService {
  private readonly sessions = new Map<string, ActiveSession>();

  /** 開啟新的錄影暫存寫入工作階段 */
  public startSession(meta: {
    mimeType: string;
    outputFormat: OutputFormat;
    width: number;
    height: number;
    fps: number;
  }): { sessionId: string } {
    const sessionId = crypto.randomUUID();
    const tempDir = path.join(os.tmpdir(), 'aqua-luna-sessions');
    fs.mkdirSync(tempDir, { recursive: true });

    const ext = meta.mimeType.includes('mp4') ? 'mp4' : 'webm';
    const tempFilePath = path.join(tempDir, `rec_${sessionId}.${ext}`);
    const writeStream = fs.createWriteStream(tempFilePath);

    this.sessions.set(sessionId, {
      sessionId,
      tempFilePath,
      writeStream,
      mimeType: meta.mimeType,
      outputFormat: meta.outputFormat,
      width: meta.width,
      height: meta.height,
      fps: meta.fps,
      bytesWritten: 0,
    });

    return { sessionId };
  }

  /** 將渲染行程傳來的錄影分塊寫入暫存檔 */
  public async appendChunk(sessionId: string, chunk: Uint8Array): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`找不到錄影工作階段：${sessionId}`);
    }
    const buffer = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
    session.bytesWritten += buffer.length;

    await new Promise<void>((resolve, reject) => {
      const ok = session.writeStream.write(buffer, (err) => {
        if (err) reject(err);
      });
      if (ok) {
        resolve();
      } else {
        session.writeStream.once('drain', resolve);
      }
    });
  }

  /** 取消並清理錄影暫存檔 */
  public async abortSession(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (!session) return;
    this.sessions.delete(sessionId);

    await new Promise<void>((resolve) => {
      session.writeStream.end(() => resolve());
    });
    this.safeUnlink(session.tempFilePath);
  }

  /**
   * 結束錄影工作階段並匯出最終影片檔
   *
   * 流程：
   * 1. 關閉暫存寫入串流並確保目標資料夾存在。
   * 2. 若目標為 WebM 且暫存本身即為 WebM，直接移動/複製完成匯出。
   * 3. 若目標為 MP4，先嘗試秒級無損封裝（當來源為 H.264），否則執行高速 H.264/AAC 轉碼。
   * 4. 清除暫存檔，並依使用者設定觸發桌面通知或自動開啟資料夾。
   */
  public async finishSession(
    sessionId: string,
    durationMs: number,
    settings: AppSettings,
    onProgress: (percent: number) => void
  ): Promise<RecordingRecord> {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`找不到錄影工作階段：${sessionId}`);
    }
    this.sessions.delete(sessionId);

    // 步驟 1：等待寫入串流完整刷新到磁碟
    await new Promise<void>((resolve, reject) => {
      session.writeStream.end((err?: Error | null) => {
        if (err) reject(err);
        else resolve();
      });
    });

    if (session.bytesWritten === 0 || !fs.existsSync(session.tempFilePath)) {
      this.safeUnlink(session.tempFilePath);
      throw new Error('錄影內容為空，無法匯出影片。');
    }

    // 步驟 2：準備輸出路徑（預設桌面）
    const targetDir = settings.outputDir || app.getPath('desktop');
    fs.mkdirSync(targetDir, { recursive: true });

    const prefix = sanitizeFilenamePrefix(settings.filenamePrefix);
    const stamp = formatTimestamp(new Date());
    const ext = session.outputFormat === 'webm' ? 'webm' : 'mp4';
    const fileName = `${prefix}_${stamp}.${ext}`;
    const finalPath = path.join(targetDir, fileName);

    onProgress(5);

    try {
      // 步驟 3：依格式選擇直出、秒級封裝或高速轉碼
      if (session.outputFormat === 'webm' && session.tempFilePath.endsWith('.webm')) {
        fs.copyFileSync(session.tempFilePath, finalPath);
        onProgress(100);
      } else {
        await this.exportToMp4(
          session.tempFilePath,
          finalPath,
          session.mimeType,
          durationMs,
          onProgress
        );
      }
    } finally {
      // 無論成功或失敗皆清理暫存檔
      this.safeUnlink(session.tempFilePath);
    }

    const stat = fs.statSync(finalPath);
    const record: RecordingRecord = {
      id: sessionId,
      fileName,
      filePath: finalPath,
      format: session.outputFormat,
      durationMs,
      sizeBytes: stat.size,
      createdAt: Date.now(),
      width: session.width,
      height: session.height,
    };

    // 步驟 4：桌面通知與自動開啟資料夾
    if (settings.showDesktopNotification && Notification.isSupported()) {
      const notif = new Notification({
        title: '錄影已完成並輸出',
        body: `已儲存至：${fileName}`,
      });
      notif.on('click', () => {
        shell.showItemInFolder(finalPath);
      });
      notif.show();
    }

    if (settings.openFolderAfterExport) {
      shell.showItemInFolder(finalPath);
    }

    return record;
  }

  /**
   * 執行智慧 MP4 匯出：
   * - 若來源串流已是 H.264（avc1 / h264），優先嘗試 `-c:v copy` 秒級無損封裝。
   * - 若不支援或封裝失敗，自動回退至 `libx264 -preset veryfast` 高速相容性轉碼。
   */
  private async exportToMp4(
    inputPath: string,
    outputPath: string,
    mimeType: string,
    durationMs: number,
    onProgress: (percent: number) => void
  ): Promise<void> {
    const ffmpegBin = resolveFfmpegBinary();
    const isH264Source = /h264|avc1/i.test(mimeType);

    if (isH264Source) {
      try {
        await this.runFfmpeg(
          ffmpegBin,
          [
            '-y',
            '-i',
            inputPath,
            '-c:v',
            'copy',
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            '-movflags',
            '+faststart',
            outputPath,
          ],
          durationMs,
          onProgress
        );
        onProgress(100);
        return;
      } catch (err) {
        console.warn('[RecorderService] 秒級無損封裝失敗，將自動切換高速轉碼：', err);
      }
    }

    // 回退方案：全平台相容 H.264 (yuv420p) + AAC + faststart
    // 加上 scale filter 確保寬高為偶數（H.264 規範要求偶數尺寸，避免自訂區域為奇數寬高時失敗）
    await this.runFfmpeg(
      ffmpegBin,
      [
        '-y',
        '-i',
        inputPath,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        outputPath,
      ],
      durationMs,
      onProgress
    );
    onProgress(100);
  }

  /** 呼叫 FFmpeg 子行程並解析即時進度 */
  private runFfmpeg(
    ffmpegBin: string,
    args: string[],
    durationMs: number,
    onProgress: (percent: number) => void
  ): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(ffmpegBin, args, {
        stdio: ['ignore', 'ignore', 'pipe'],
      });

      let stderrTail = '';

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf-8');
        stderrTail = (stderrTail + text).slice(-2000);
        if (durationMs > 0) {
          const currentMs = parseFfmpegTimeMs(text);
          if (currentMs !== null) {
            const pct = Math.min(99, Math.max(5, Math.round((currentMs / durationMs) * 100)));
            onProgress(pct);
          }
        }
      });

      child.on('error', (err) => {
        reject(new Error(`無法啟動 FFmpeg（${ffmpegBin}）：${err.message}`));
      });

      child.on('close', (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`FFmpeg 轉檔失敗（代碼 ${code}）：\n${stderrTail}`));
        }
      });
    });
  }

  /** 安全刪除檔案（忽略不存在錯誤） */
  private safeUnlink(filePath: string): void {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // 忽略清理失敗
    }
  }
}
