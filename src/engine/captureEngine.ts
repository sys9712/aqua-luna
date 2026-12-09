/**
 * 核心螢幕錄影、區域裁切與離屏圓形鏡頭合成引擎（CaptureEngine）
 *
 * 用途說明：
 * - 負責整條錄影管線：倒數計時 → 螢幕與系統音訊擷取 → 麥克風混音 → 離屏 Canvas 裁切/鏡頭合成 →
 *   `MediaRecorder` 分塊串流寫入磁碟 → 支援即時暫停/繼續 → 停止並觸發 FFmpeg 匯出桌面 MP4。
 *
 * 設計思路（對應已鎖定之設計決策）：
 * 1. **全螢幕所見即所得 / 視窗與區域自動離屏合成**：
 *    - 錄製「全螢幕」且不需要裁切/降解析度時，直接錄製螢幕串流（桌面上的圓形鏡頭泡泡已天然在畫面中，CPU 消耗最低）。
 *    - 錄製「單一視窗」或「自訂區域」，或需要強制縮放至目標解析度（720p/1080p/4K）時，
 *      自動啟動離屏 Canvas 合成器：精準裁切區域，並在單一視窗/自訂區域模式下將圓形/圓角鏡頭泡泡
 *      以正確比例、邊框色、陰影與鏡像效果繪製到輸出畫面上，絕不漏錄。
 * 2. **系統音訊優雅降級**：
 *    - 優先透過 `getDisplayMedia`（由主行程回傳 `audio: 'loopback'`）取得系統音訊；
 *      若環境不支援或未回傳系統音軌，自動顯示溫和提示並平滑降級為純麥克風錄製，絕不中斷錄影。
 * 3. **智慧編碼選擇（配合 FFmpeg 秒級無損封裝）**：
 *    - 依序探測 `video/webm;codecs=h264,opus` → `video/mp4;codecs=avc1.42E01E,mp4a.40.2` →
 *      `video/webm;codecs=vp9,opus` → `video/webm`，優先產出 H.264 串流讓停止後可秒速封裝成 MP4。
 */
import {
  AppSettings,
  RecordingRecord,
  resolveBubbleDiameter,
} from '../../electron/types/ipc';
import { AudioMixer } from './audioMixer';

/** 依解析度設定回傳目標最大高度 */
function resolveTargetHeight(preset: AppSettings['resolution']): number | null {
  switch (preset) {
    case '2160p':
      return 2160;
    case '1080p':
      return 1080;
    case '720p':
      return 720;
    default:
      return null;
  }
}

/** 依位元率設定計算每秒位元數（bps） */
function resolveVideoBitrateBps(settings: AppSettings): number {
  switch (settings.bitrateMode) {
    case 'standard':
      return 5_000_000;
    case 'high':
      return 10_000_000;
    case 'ultra':
      return 20_000_000;
    case 'custom':
      return Math.min(50, Math.max(2, settings.customBitrateMbps)) * 1_000_000;
  }
}

/** 探測瀏覽器支援的最佳 MediaRecorder MIME 型別（MP4 目標優先挑選 H.264） */
function pickBestMimeType(outputFormat: AppSettings['outputFormat']): string {
  const candidates =
    outputFormat === 'webm'
      ? [
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ]
      : [
          'video/webm;codecs=h264,opus',
          'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
          'video/webm;codecs=vp9,opus',
          'video/webm;codecs=vp8,opus',
          'video/webm',
        ];

  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

/** 繪製圓角矩形路徑（供圓角方形鏡頭泡泡裁切用） */
function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export class CaptureEngine {
  private mediaRecorder: MediaRecorder | null = null;
  private audioMixer = new AudioMixer();
  private screenStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private cameraStream: MediaStream | null = null;
  private compositeStream: MediaStream | null = null;

  private canvas: HTMLCanvasElement | null = null;
  private screenVideo: HTMLVideoElement | null = null;
  private cameraVideo: HTMLVideoElement | null = null;
  private drawTimerId: number | null = null;

  private sessionId: string | null = null;
  private chunkQueue: Promise<void> = Promise.resolve();
  private isPaused = false;
  private isStopping = false;

  private activeElapsedMs = 0;
  private segmentStartMs = 0;
  private tickerId: number | null = null;

  /** 開始完整錄影流程（含倒數計時、擷取、混音與串流存檔） */
  public async start(settings: AppSettings): Promise<void> {
    if (this.mediaRecorder) return;
    this.isStopping = false;
    this.isPaused = false;
    this.activeElapsedMs = 0;

    // 步驟 1：執行倒數計時（若有設定）
    if (settings.countdownSeconds > 0) {
      for (let sec = settings.countdownSeconds; sec >= 1; sec--) {
        window.electronAPI.reportRuntimeState({
          status: 'countdown',
          countdownRemaining: sec,
          noticeMessage: null,
        });
        await new Promise((r) => setTimeout(r, 1000));
        if (this.isStopping) {
          window.electronAPI.reportRuntimeState({ status: 'idle', countdownRemaining: 0 });
          return;
        }
      }
    }

    let noticeMessage: string | null = null;

    try {
      // 步驟 2：擷取螢幕/視窗畫面與系統音訊（支援優雅降級）
      const screenCapture = await this.acquireScreenStream(settings);
      this.screenStream = screenCapture.stream;
      if (screenCapture.fallbackNotice) {
        noticeMessage = screenCapture.fallbackNotice;
      }

      // 步驟 3：擷取麥克風音訊
      if (settings.micEnabled) {
        try {
          this.micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              deviceId: settings.micDeviceId ? { exact: settings.micDeviceId } : undefined,
              echoCancellation: settings.echoCancellation,
              noiseSuppression: settings.noiseSuppression,
              autoGainControl: true,
            },
            video: false,
          });
        } catch (err) {
          console.warn('[CaptureEngine] 無法存取麥克風，將略過麥克風收音：', err);
          noticeMessage = noticeMessage
            ? `${noticeMessage}；麥克風無法存取已略過`
            : '無法存取麥克風，已改為無麥克風錄製';
        }
      }

      // 步驟 4：決定是否啟用離屏 Canvas 合成（單一視窗/自訂區域或指定縮放解析度）
      const screenTrack = this.screenStream.getVideoTracks()[0];
      const trackSettings = screenTrack.getSettings();
      const rawWidth = trackSettings.width || 1920;
      const rawHeight = trackSettings.height || 1080;

      const needsRegionCrop = settings.captureMode === 'region' && Boolean(settings.region);
      const needsBubbleOverlay =
        settings.cameraEnabled &&
        (settings.captureMode === 'window' || settings.captureMode === 'region');
      const targetHeight = resolveTargetHeight(settings.resolution);
      const needsScale = Boolean(targetHeight && rawHeight > targetHeight);

      let outputVideoTrack: MediaStreamTrack = screenTrack;
      let finalWidth = rawWidth;
      let finalHeight = rawHeight;

      if (needsRegionCrop || needsBubbleOverlay || needsScale) {
        if (needsBubbleOverlay) {
          try {
            this.cameraStream = await navigator.mediaDevices.getUserMedia({
              video: {
                deviceId: settings.cameraDeviceId
                  ? { exact: settings.cameraDeviceId }
                  : undefined,
                width: { ideal: 640 },
                height: { ideal: 640 },
                frameRate: { ideal: settings.fps },
              },
              audio: false,
            });
          } catch (err) {
            console.warn('[CaptureEngine] 離屏合成無法開啟攝影機：', err);
          }
        }

        const composed = await this.setupCanvasCompositor({
          settings,
          rawWidth,
          rawHeight,
          targetHeight,
          includeBubble: needsBubbleOverlay && Boolean(this.cameraStream),
        });
        this.compositeStream = composed.stream;
        outputVideoTrack = composed.stream.getVideoTracks()[0];
        finalWidth = composed.width;
        finalHeight = composed.height;
      }

      // 步驟 5：混合麥克風與系統音訊
      const mixedAudioTrack = this.audioMixer.connect({
        micStream: this.micStream,
        systemStream: settings.systemAudioEnabled ? this.screenStream : null,
        micVolume: settings.micVolume,
        systemVolume: settings.systemAudioVolume,
      });

      const finalTracks: MediaStreamTrack[] = [outputVideoTrack];
      if (mixedAudioTrack) {
        finalTracks.push(mixedAudioTrack);
      }
      const recordingStream = new MediaStream(finalTracks);

      // 步驟 6：啟動主行程分塊寫檔工作階段
      const mimeType = pickBestMimeType(settings.outputFormat);
      const { sessionId } = await window.electronAPI.startRecordingSession({
        mimeType: mimeType || 'video/webm',
        outputFormat: settings.outputFormat,
        width: finalWidth,
        height: finalHeight,
        fps: settings.fps,
      });
      this.sessionId = sessionId;
      this.chunkQueue = Promise.resolve();

      // 步驟 7：建立 MediaRecorder 並每 1000ms 分塊寫入磁碟
      const recorderOptions: MediaRecorderOptions = {
        videoBitsPerSecond: resolveVideoBitrateBps(settings),
        audioBitsPerSecond: 192_000,
      };
      if (mimeType) {
        recorderOptions.mimeType = mimeType;
      }

      const recorder = new MediaRecorder(recordingStream, recorderOptions);
      recorder.ondataavailable = (event: BlobEvent) => {
        if (!event.data || event.data.size === 0 || !this.sessionId) return;
        const activeId = this.sessionId;
        this.chunkQueue = this.chunkQueue.then(async () => {
          const buf = await event.data.arrayBuffer();
          await window.electronAPI.appendRecordingChunk(activeId, new Uint8Array(buf));
        });
      };

      // 若使用者手動關閉被錄製的視窗，自動觸發停止並匯出
      screenTrack.onended = () => {
        if (this.mediaRecorder && !this.isStopping) {
          this.stop().catch(console.error);
        }
      };

      this.mediaRecorder = recorder;
      recorder.start(1000);

      this.segmentStartMs = Date.now();
      this.startElapsedTicker();

      window.electronAPI.reportRuntimeState({
        status: 'recording',
        countdownRemaining: 0,
        elapsedMs: 0,
        noticeMessage,
      });
    } catch (err) {
      this.cleanup();
      window.electronAPI.reportRuntimeState({
        status: 'idle',
        countdownRemaining: 0,
        elapsedMs: 0,
        noticeMessage: err instanceof Error ? err.message : '啟動錄影失敗',
      });
      throw err;
    }
  }

  /** 切換暫停 / 繼續錄影 */
  public togglePause(): void {
    if (!this.mediaRecorder) return;

    if (!this.isPaused && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.pause();
      this.isPaused = true;
      this.activeElapsedMs += Date.now() - this.segmentStartMs;
      window.electronAPI.reportRuntimeState({
        status: 'paused',
        elapsedMs: this.activeElapsedMs,
      });
    } else if (this.isPaused && this.mediaRecorder.state === 'paused') {
      this.mediaRecorder.resume();
      this.isPaused = false;
      this.segmentStartMs = Date.now();
      window.electronAPI.reportRuntimeState({
        status: 'recording',
        elapsedMs: this.activeElapsedMs,
      });
    }
  }

  /** 停止錄影並等待所有區塊寫入完成後，觸發 FFmpeg 匯出桌面 MP4 */
  public async stop(): Promise<RecordingRecord | null> {
    if (!this.mediaRecorder || this.isStopping) return null;
    this.isStopping = true;

    const totalDurationMs = this.isPaused
      ? this.activeElapsedMs
      : this.activeElapsedMs + (Date.now() - this.segmentStartMs);

    const recorder = this.mediaRecorder;
    const activeSessionId = this.sessionId;

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        resolve();
      }
    });

    // 確保最後一塊資料已完整寫入主行程暫存檔
    await this.chunkQueue;
    this.cleanup();

    if (!activeSessionId) {
      window.electronAPI.reportRuntimeState({ status: 'idle', elapsedMs: 0 });
      return null;
    }

    return window.electronAPI.finishRecordingSession(activeSessionId, totalDurationMs);
  }

  /** 擷取螢幕或視窗串流（優先使用支援原生系統音訊的 getDisplayMedia，失敗自動回退） */
  private async acquireScreenStream(
    settings: AppSettings
  ): Promise<{ stream: MediaStream; fallbackNotice: string | null }> {
    let fallbackNotice: string | null = null;

    // 優先使用現代 getDisplayMedia（主行程已掛載 setDisplayMediaRequestHandler 支援 loopback 系統音訊）
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: settings.fps, max: 60 },
        },
        audio: settings.systemAudioEnabled,
      });

      if (settings.systemAudioEnabled && displayStream.getAudioTracks().length === 0) {
        fallbackNotice = '此環境暫不支援系統音訊回環，已自動降級為純麥克風錄製';
      }
      return { stream: displayStream, fallbackNotice };
    } catch (primaryErr) {
      console.warn('[CaptureEngine] getDisplayMedia 失敗，嘗試使用 desktopCapturer 回退：', primaryErr);
    }

    // 回退方案：使用 Electron desktopCapturer 指定 Source ID 擷取
    let sourceId = settings.selectedSourceId;
    if (!sourceId) {
      const sources = await window.electronAPI.getCaptureSources();
      const firstScreen = sources.find((s) => s.type === 'screen') ?? sources[0];
      if (!firstScreen) {
        throw new Error('找不到任何可擷取的螢幕或視窗來源。');
      }
      sourceId = firstScreen.id;
    }

    const constraints = {
      audio: false,
      video: {
        mandatory: {
          chromeMediaSource: 'desktop',
          chromeMediaSourceId: sourceId,
          maxFrameRate: settings.fps,
        },
      },
    } as unknown as MediaStreamConstraints;

    const fallbackStream = await navigator.mediaDevices.getUserMedia(constraints);
    if (settings.systemAudioEnabled) {
      fallbackNotice = '系統音訊擷取不可用，已自動降級為純麥克風錄製';
    }
    return { stream: fallbackStream, fallbackNotice };
  }

  /** 建立離屏 Canvas 合成器（處理自訂區域裁切、解析度縮放與視窗/區域模式鏡頭泡泡疊加） */
  private async setupCanvasCompositor(params: {
    settings: AppSettings;
    rawWidth: number;
    rawHeight: number;
    targetHeight: number | null;
    includeBubble: boolean;
  }): Promise<{ stream: MediaStream; width: number; height: number }> {
    const { settings, rawWidth, rawHeight, targetHeight, includeBubble } = params;

    const screenVideo = document.createElement('video');
    screenVideo.srcObject = this.screenStream;
    screenVideo.muted = true;
    await screenVideo.play();
    this.screenVideo = screenVideo;

    let camVideo: HTMLVideoElement | null = null;
    if (includeBubble && this.cameraStream) {
      camVideo = document.createElement('video');
      camVideo.srcObject = this.cameraStream;
      camVideo.muted = true;
      await camVideo.play();
      this.cameraVideo = camVideo;
    }

    // 計算裁切來源區域（預設整張畫面）
    let srcX = 0;
    let srcY = 0;
    let srcW = screenVideo.videoWidth || rawWidth;
    let srcH = screenVideo.videoHeight || rawHeight;

    if (settings.captureMode === 'region' && settings.region) {
      const sf = settings.region.scaleFactor || 1;
      srcX = Math.max(0, Math.round(settings.region.x * sf));
      srcY = Math.max(0, Math.round(settings.region.y * sf));
      srcW = Math.min(srcW - srcX, Math.round(settings.region.width * sf));
      srcH = Math.min(srcH - srcY, Math.round(settings.region.height * sf));
    }

    // 計算輸出畫布尺寸（確保為偶數以符合 H.264 編碼要求）
    let outW = srcW;
    let outH = srcH;
    if (targetHeight && outH > targetHeight) {
      const ratio = targetHeight / outH;
      outW = Math.round(outW * ratio);
      outH = targetHeight;
    }
    outW = Math.max(2, outW - (outW % 2));
    outH = Math.max(2, outH - (outH % 2));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('無法建立離屏 Canvas 2D 繪圖環境');
    this.canvas = canvas;

    // 計算離屏鏡頭泡泡繪製尺寸與右下角位置
    const bubbleLogical = resolveBubbleDiameter(settings);
    const bubbleScale = Math.min(1, outH / 1080);
    const bubbleSize = Math.round(Math.min(outW * 0.35, outH * 0.45, bubbleLogical * bubbleScale));
    const margin = Math.round(24 * bubbleScale);
    const bubbleX = outW - bubbleSize - margin;
    const bubbleY = outH - bubbleSize - margin;
    const borderColor = settings.bubbleBorderSyncAccent
      ? settings.recordingAccentColor
      : settings.bubbleBorderColor;

    // 使用固定間隔定時器（即使主視窗隱藏也能穩定維持 FPS，不受 requestAnimationFrame 節流影響）
    const frameIntervalMs = Math.max(15, Math.floor(1000 / settings.fps));
    const renderFrame = () => {
      if (this.isPaused) return;
      ctx.drawImage(screenVideo, srcX, srcY, srcW, srcH, 0, 0, outW, outH);

      if (camVideo && camVideo.readyState >= 2) {
        ctx.save();
        if (settings.bubbleShadow) {
          ctx.shadowColor = 'rgba(15, 23, 42, 0.38)';
          ctx.shadowBlur = 24;
          ctx.shadowOffsetY = 8;
        }

        // 建立正圓或圓角方形遮罩
        if (settings.bubbleShape === 'circle') {
          ctx.beginPath();
          ctx.arc(
            bubbleX + bubbleSize / 2,
            bubbleY + bubbleSize / 2,
            bubbleSize / 2,
            0,
            Math.PI * 2
          );
          ctx.closePath();
        } else {
          traceRoundedRect(ctx, bubbleX, bubbleY, bubbleSize, bubbleSize, bubbleSize * 0.22);
        }

        ctx.fillStyle = '#0F172A';
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.clip();

        // 計算攝影機置中裁切（object-cover）
        const vw = camVideo.videoWidth || 640;
        const vh = camVideo.videoHeight || 480;
        const cropSize = Math.min(vw, vh);
        const cropX = (vw - cropSize) / 2;
        const cropY = (vh - cropSize) / 2;

        if (settings.bubbleMirror) {
          ctx.translate(bubbleX + bubbleSize, bubbleY);
          ctx.scale(-1, 1);
          ctx.drawImage(camVideo, cropX, cropY, cropSize, cropSize, 0, 0, bubbleSize, bubbleSize);
        } else {
          ctx.drawImage(
            camVideo,
            cropX,
            cropY,
            cropSize,
            cropSize,
            bubbleX,
            bubbleY,
            bubbleSize,
            bubbleSize
          );
        }
        ctx.restore();

        // 繪製外框線
        if (settings.bubbleBorderWidth > 0) {
          ctx.save();
          ctx.strokeStyle = borderColor;
          ctx.lineWidth = settings.bubbleBorderWidth;
          if (settings.bubbleShape === 'circle') {
            ctx.beginPath();
            ctx.arc(
              bubbleX + bubbleSize / 2,
              bubbleY + bubbleSize / 2,
              bubbleSize / 2 - settings.bubbleBorderWidth / 2,
              0,
              Math.PI * 2
            );
          } else {
            traceRoundedRect(
              ctx,
              bubbleX + settings.bubbleBorderWidth / 2,
              bubbleY + settings.bubbleBorderWidth / 2,
              bubbleSize - settings.bubbleBorderWidth,
              bubbleSize - settings.bubbleBorderWidth,
              bubbleSize * 0.22
            );
          }
          ctx.stroke();
          ctx.restore();
        }
      }
    };

    renderFrame();
    this.drawTimerId = window.setInterval(renderFrame, frameIntervalMs);

    return {
      stream: canvas.captureStream(settings.fps),
      width: outW,
      height: outH,
    };
  }

  /** 啟動每秒更新累計錄影時間的計時器 */
  private startElapsedTicker(): void {
    this.stopElapsedTicker();
    this.tickerId = window.setInterval(() => {
      if (this.isPaused || !this.mediaRecorder) return;
      const elapsed = this.activeElapsedMs + (Date.now() - this.segmentStartMs);
      window.electronAPI.reportRuntimeState({ elapsedMs: elapsed });
    }, 500);
  }

  /** 停止計時器 */
  private stopElapsedTicker(): void {
    if (this.tickerId !== null) {
      window.clearInterval(this.tickerId);
      this.tickerId = null;
    }
  }

  /** 清理所有媒體串流、離屏畫布與計時器資源 */
  private cleanup(): void {
    this.stopElapsedTicker();
    if (this.drawTimerId !== null) {
      window.clearInterval(this.drawTimerId);
      this.drawTimerId = null;
    }
    this.audioMixer.dispose();

    const streams = [
      this.screenStream,
      this.micStream,
      this.cameraStream,
      this.compositeStream,
    ];
    for (const s of streams) {
      s?.getTracks().forEach((t) => t.stop());
    }

    this.screenStream = null;
    this.micStream = null;
    this.cameraStream = null;
    this.compositeStream = null;
    this.screenVideo = null;
    this.cameraVideo = null;
    this.canvas = null;
    this.mediaRecorder = null;
    this.sessionId = null;
    this.isPaused = false;
  }
}
