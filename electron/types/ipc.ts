/**
 * 主行程（Main Process）與渲染行程（Renderer Process）共用型別定義
 *
 * 用途說明：
 * - 集中定義所有設定欄位、錄影狀態、螢幕來源資訊、區域框選座標、歷史錄影紀錄與 IPC API 介面。
 *
 * 設計思路：
 * - 透過單一型別檔案同時被 `tsconfig.json` 與 `tsconfig.electron.json` 引用，
 *   確保跨行程資料傳遞在編譯期即具備完整型別檢查，避免欄位不一致。
 */

/** 介面主題模式（保留相容，實際外觀由 techSkin 驅動） */
export type ThemeMode = 'system' | 'light' | 'dark';

/** 可切換的科技感視覺皮膚 */
export type TechSkin =
  | 'cyber-cyan'
  | 'matrix-emerald'
  | 'quantum-violet'
  | 'titanium-light';

/** 錄影畫面來源模式 */
export type CaptureMode = 'screen' | 'window' | 'region';

/** 圓形鏡頭泡泡預設尺寸 */
export type BubbleSizePreset = 'S' | 'M' | 'L' | 'custom';

/** 圓形鏡頭泡泡外型 */
export type BubbleShape = 'circle' | 'rounded';

/** 影片解析度設定 */
export type ResolutionPreset = 'source' | '2160p' | '1080p' | '720p';

/** 幀率設定 */
export type FpsPreset = 24 | 30 | 60;

/** 影片位元率檔位 */
export type BitrateMode = 'standard' | 'high' | 'ultra' | 'custom';

/** 輸出檔案格式 */
export type OutputFormat = 'mp4' | 'webm';

/** 倒數計時秒數 */
export type CountdownSeconds = 0 | 3 | 5 | 10;

/** 錄影機目前生命週期狀態 */
export type RecordingStatus =
  | 'idle'
  | 'countdown'
  | 'recording'
  | 'paused'
  | 'exporting';

/** 自訂區域框選座標（邏輯像素，相對於目標螢幕左上角） */
export interface RegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
  /** 螢幕像素縮放倍率（HiDPI / Retina 換算出精準裁切範圍） */
  scaleFactor: number;
  /** 對應的 Electron Display ID */
  displayId?: string;
}

/** 圓形鏡頭泡泡停靠座標 */
export interface BubblePosition {
  x: number;
  y: number;
}

/** 全域快捷鍵設定（Electron Accelerator 格式） */
export interface ShortcutSettings {
  /** 開始 / 停止錄影 */
  toggleRecord: string;
  /** 暫停 / 繼續錄影 */
  togglePause: string;
  /** 顯示 / 隱藏圓形鏡頭泡泡 */
  toggleBubble: string;
  /** 循環切換鏡頭泡泡 S / M / L 尺寸 */
  cycleBubbleSize: string;
}

/** 應用程式完整持久化設定 */
export interface AppSettings {
  /** 外觀主題 */
  themeMode: ThemeMode;
  /** 科技感介面皮膚（4 套即時切換） */
  techSkin: TechSkin;
  /** 錄影強調色（預設珊瑚紅 #E11D48，可任意改色；控制錄影按鈕、指示點、自訂區域外框） */
  recordingAccentColor: string;

  /** 擷取模式 */
  captureMode: CaptureMode;
  /** 選取的螢幕或視窗 Source ID */
  selectedSourceId: string;
  /** 自訂區域框選結果 */
  region: RegionRect | null;
  /** 自訂區域錄影時是否顯示外框提示 */
  showRegionBorder: boolean;

  /** 是否啟用圓形鏡頭泡泡 */
  cameraEnabled: boolean;
  /** 指定的攝影機 Device ID（空字串表示系統預設） */
  cameraDeviceId: string;
  /** 泡泡尺寸檔位 */
  bubbleSizePreset: BubbleSizePreset;
  /** 自訂泡泡像素直徑（120 ~ 420） */
  bubbleCustomSize: number;
  /** 泡泡外型（正圓或圓角方形） */
  bubbleShape: BubbleShape;
  /** 泡泡邊框粗細（0 ~ 12px） */
  bubbleBorderWidth: number;
  /** 泡泡邊框顏色（HEX） */
  bubbleBorderColor: string;
  /** 泡泡邊框是否同步跟隨錄影強調色 */
  bubbleBorderSyncAccent: boolean;
  /** 泡泡是否顯示陰影 */
  bubbleShadow: boolean;
  /** 泡泡畫面是否左右鏡像翻轉 */
  bubbleMirror: boolean;
  /** 泡泡上次拖曳停靠位置 */
  bubblePosition: BubblePosition | null;

  /** 麥克風收音開關 */
  micEnabled: boolean;
  /** 麥克風 Device ID */
  micDeviceId: string;
  /** 麥克風增益（0 ~ 1.5） */
  micVolume: number;
  /** 系統音訊（電腦內部聲音）開關 */
  systemAudioEnabled: boolean;
  /** 系統音訊增益（0 ~ 1.5） */
  systemAudioVolume: number;
  /** 回音消除 */
  echoCancellation: boolean;
  /** 背景降噪 */
  noiseSuppression: boolean;

  /** 輸出解析度 */
  resolution: ResolutionPreset;
  /** 輸出幀率 */
  fps: FpsPreset;
  /** 位元率檔位 */
  bitrateMode: BitrateMode;
  /** 自訂位元率（Mbps） */
  customBitrateMbps: number;
  /** 輸出格式（MP4 / WebM） */
  outputFormat: OutputFormat;
  /** 輸出資料夾路徑（預設系統桌面） */
  outputDir: string;
  /** 檔名前綴 */
  filenamePrefix: string;

  /** 錄影前倒數秒數 */
  countdownSeconds: CountdownSeconds;
  /** 開始錄影時自動隱藏主控制視窗 */
  hideMainOnRecord: boolean;
  /** 錄影中是否顯示迷你浮動控制列 */
  showFloatingBar: boolean;
  /** 迷你控制列啟用防擷取保護（避免被錄進畫面） */
  protectFloatingBarFromCapture: boolean;
  /** 匯出完成後自動開啟輸出資料夾 */
  openFolderAfterExport: boolean;
  /** 匯出完成後發送桌面通知 */
  showDesktopNotification: boolean;

  /** 全域快捷鍵 */
  shortcuts: ShortcutSettings;
}

/** 系統可擷取的螢幕或視窗資訊 */
export interface CaptureSourceInfo {
  id: string;
  name: string;
  type: 'screen' | 'window';
  thumbnailDataUrl: string;
  displayId: string;
  width?: number;
  height?: number;
}

/** 歷史錄影輸出紀錄 */
export interface RecordingRecord {
  id: string;
  fileName: string;
  filePath: string;
  format: OutputFormat;
  durationMs: number;
  sizeBytes: number;
  createdAt: number;
  width?: number;
  height?: number;
}

/** 跨視窗即時同步的錄影運行狀態 */
export interface RecordingRuntimeState {
  status: RecordingStatus;
  /** 倒數計時剩餘秒數（僅 countdown 狀態有效） */
  countdownRemaining: number;
  /** 累計有效錄影毫秒數（不含暫停時間） */
  elapsedMs: number;
  /** 轉檔進度（0 ~ 100，僅 exporting 狀態有效） */
  exportProgress: number;
  /** 系統提示或降級警告訊息（例如系統音訊降級提示） */
  noticeMessage: string | null;
  /** 最近一次輸出的影片紀錄 */
  lastRecord: RecordingRecord | null;
}

/** 透過 Preload ContextBridge 暴露給渲染行程的安全 API */
export interface ElectronAPI {
  // === 設定管理 ===
  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
  resetSettings: () => Promise<AppSettings>;
  selectOutputDir: () => Promise<string | null>;

  // === 螢幕與視窗來源 ===
  getCaptureSources: () => Promise<CaptureSourceInfo[]>;
  getPrimaryDisplayBounds: () => Promise<{
    width: number;
    height: number;
    scaleFactor: number;
    x: number;
    y: number;
  }>;

  // === 多視窗控制 ===
  openRegionSelector: () => Promise<void>;
  confirmRegionSelection: (rect: RegionRect) => Promise<void>;
  cancelRegionSelection: () => Promise<void>;
  moveBubbleWindow: (deltaX: number, deltaY: number) => void;
  setBubbleWindowSize: (diameter: number) => void;
  moveFloatingBar: (deltaX: number, deltaY: number) => void;
  hideFloatingBar: () => void;
  showStudioWindow: () => void;

  // === 錄影生命週期與串流存檔 ===
  getRuntimeState: () => Promise<RecordingRuntimeState>;
  requestStartRecording: () => Promise<void>;
  requestTogglePause: () => Promise<void>;
  requestStopRecording: () => Promise<void>;
  reportRuntimeState: (partial: Partial<RecordingRuntimeState>) => void;
  startRecordingSession: (meta: {
    mimeType: string;
    outputFormat: OutputFormat;
    width: number;
    height: number;
    fps: number;
  }) => Promise<{ sessionId: string }>;
  appendRecordingChunk: (sessionId: string, chunk: Uint8Array) => Promise<void>;
  finishRecordingSession: (
    sessionId: string,
    durationMs: number
  ) => Promise<RecordingRecord>;
  abortRecordingSession: (sessionId: string) => Promise<void>;

  // === 歷史錄影與檔案操作 ===
  getRecentRecordings: () => Promise<RecordingRecord[]>;
  openRecordingFile: (filePath: string) => Promise<void>;
  revealRecordingInFolder: (filePath: string) => Promise<void>;
  deleteRecordingRecord: (id: string, deleteFile: boolean) => Promise<RecordingRecord[]>;

  // === 事件訂閱（回傳取消訂閱函式） ===
  onSettingsChanged: (cb: (settings: AppSettings) => void) => () => void;
  onRuntimeStateChanged: (cb: (state: RecordingRuntimeState) => void) => () => void;
  onRecorderCommand: (
    cb: (cmd: 'start' | 'toggle-pause' | 'stop') => void
  ) => () => void;
  onExportProgress: (cb: (progress: number) => void) => () => void;
  onRecentRecordingsChanged: (cb: (records: RecordingRecord[]) => void) => () => void;
}

/** 預設圓形泡泡 S / M / L 像素對照表 */
export const BUBBLE_PRESET_SIZES: Record<'S' | 'M' | 'L', number> = {
  S: 160,
  M: 240,
  L: 320,
};

/** 根據設定計算泡泡實際像素直徑 */
export function resolveBubbleDiameter(settings: AppSettings): number {
  if (settings.bubbleSizePreset === 'custom') {
    return Math.min(420, Math.max(120, Math.round(settings.bubbleCustomSize)));
  }
  return BUBBLE_PRESET_SIZES[settings.bubbleSizePreset];
}
