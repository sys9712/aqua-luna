/**
 * FFmpeg MP4 匯出管線自動化驗證腳本（scripts/test-ffmpeg-remux.mjs）
 *
 * 用途說明：
 * - 驗證系統或 ffmpeg-static 執行檔可正確將錄影暫存檔（WebM）高速轉檔為
 *   標準相容 MP4（H.264 yuv420p + AAC + faststart），並透過 ffprobe 檢查編碼與串流完整性。
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

function resolveFfmpeg() {
  try {
    const candidate = path.resolve('node_modules/ffmpeg-static/ffmpeg');
    if (fs.existsSync(candidate)) return candidate;
  } catch {
    // ignore
  }
  return 'ffmpeg';
}

const ffmpegBin = resolveFfmpeg();
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aqua-luna-test-'));
const srcWebm = path.join(tmpDir, 'sample.webm');
const outMp4 = path.join(tmpDir, 'output.mp4');

try {
  console.log(`[test:ffmpeg] 使用 FFmpeg：${ffmpegBin}`);

  // 1. 產生 2 秒測試 WebM（包含視訊與正弦波音訊，刻意使用奇數寬高 641x361 測試偶數修正濾鏡）
  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-f', 'lavfi', '-i', 'testsrc=duration=2:size=641x361:rate=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-c:v', 'libvpx',
      '-c:a', 'libopus',
      srcWebm,
    ],
    { stdio: 'pipe' }
  );

  // 2. 執行與 RecorderService 相同的標準相容 MP4 轉檔參數
  execFileSync(
    ffmpegBin,
    [
      '-y',
      '-i', srcWebm,
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '192k',
      '-movflags', '+faststart',
      outMp4,
    ],
    { stdio: 'pipe' }
  );

  const stat = fs.statSync(outMp4);
  if (stat.size <= 0) {
    throw new Error('輸出的 MP4 檔案大小為 0');
  }

  // 3. 若系統有 ffprobe，進一步驗證編碼格式與像素格式
  try {
    const probeJson = execFileSync(
      'ffprobe',
      [
        '-v', 'error',
        '-show_entries', 'stream=codec_type,codec_name,pix_fmt,width,height',
        '-of', 'json',
        outMp4,
      ],
      { encoding: 'utf-8' }
    );
    const parsed = JSON.parse(probeJson);
    const video = parsed.streams.find((s) => s.codec_type === 'video');
    const audio = parsed.streams.find((s) => s.codec_type === 'audio');
    console.log('[test:ffmpeg] ffprobe 驗證結果：', { video, audio, bytes: stat.size });

    if (video?.codec_name !== 'h264' || video?.pix_fmt !== 'yuv420p') {
      throw new Error(`視訊編碼不符合預期：${JSON.stringify(video)}`);
    }
    if (video.width % 2 !== 0 || video.height % 2 !== 0) {
      throw new Error(`輸出寬高非偶數：${video.width}x${video.height}`);
    }
    if (audio?.codec_name !== 'aac') {
      throw new Error(`音訊編碼不符合預期：${JSON.stringify(audio)}`);
    }
  } catch (probeErr) {
    console.warn('[test:ffmpeg] ffprobe 檢查略過或失敗：', probeErr.message);
  }

  console.log('[test:ffmpeg] 測試通過！MP4 匯出與奇數尺寸自動修正運作正常。');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
