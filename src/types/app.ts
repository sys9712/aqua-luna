/**
 * 水月留影 · Aqua-Luna 前端與 Rust 後端共用型別定義（src/types/app.ts）
 *
 * 用途說明：
 * - 與 `src-tauri/src/models.rs` 保持 100% camelCase 欄位對齊，提供嚴格 TypeScript 型別保護。
 */

export type ThemeMode = 'system' | 'light' | 'dark';

export type TechSkin =
  | 'cyber-cyan'
  | 'matrix-emerald'
  | 'quantum-violet'
  | 'titanium-light';

export type CaptureMode = 'screen' | 'region';
export type BubbleSizePreset = 'S' | 'M' | 'L' | 'custom';
export type BubbleShape = 'circle' | 'rounded';
export type ResolutionPreset = 'source' | '2160p' | '1080p' | '720p';
export type FpsPreset = 24 | 30 | 60;
export type BitrateMode = 'standard' | 'high' | 'ultra' | 'custom';
export type OutputFormat = 'mp4' | 'webm';
export type CountdownSeconds = 0 | 3 | 5 | 10;

export type RecordingStatus =
  | 'idle'
  | 'countdown'
  | 'recording'
  | 'paused'
  | 'exporting';

export interface RegionRect {
  x: number;
  y: number;
  width: number;
  height: number;
  scaleFactor: number;
  displayId?: string;
}

export interface BubblePosition {
  x: number;
  y: number;
}

export interface ShortcutSettings {
  toggleRecord: string;
  togglePause: string;
  toggleBubble: string;
  cycleBubbleSize: string;
}

export interface AppSettings {
  themeMode: ThemeMode;
  techSkin: TechSkin;
  recordingAccentColor: string;

  captureMode: CaptureMode;
  selectedSourceId: string;
  region: RegionRect | null;
  showRegionBorder: boolean;

  cameraEnabled: boolean;
  cameraDeviceId: string;
  bubbleSizePreset: BubbleSizePreset;
  bubbleCustomSize: number;
  bubbleShape: BubbleShape;
  bubbleBorderWidth: number;
  bubbleBorderColor: string;
  bubbleBorderSyncAccent: boolean;
  bubbleShadow: boolean;
  bubbleMirror: boolean;
  bubblePosition: BubblePosition | null;

  micEnabled: boolean;
  micDeviceId: string;
  micVolume: number;
  systemAudioEnabled: boolean;
  systemAudioVolume: number;
  echoCancellation: boolean;
  noiseSuppression: boolean;

  resolution: ResolutionPreset;
  fps: FpsPreset;
  bitrateMode: BitrateMode;
  customBitrateMbps: number;
  outputFormat: OutputFormat;
  outputDir: string;
  filenamePrefix: string;

  countdownSeconds: CountdownSeconds;
  hideMainOnRecord: boolean;
  showFloatingBar: boolean;
  protectFloatingBarFromCapture: boolean;
  openFolderAfterExport: boolean;
  showDesktopNotification: boolean;

  shortcuts: ShortcutSettings;
}

export interface CaptureSourceInfo {
  id: string;
  name: string;
  type: 'screen';
  thumbnailDataUrl: string;
  displayId: string;
  width?: number;
  height?: number;
  x?: number;
  y?: number;
}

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

export interface RecordingRuntimeState {
  status: RecordingStatus;
  countdownRemaining: number;
  elapsedMs: number;
  exportProgress: number;
  noticeMessage: string | null;
  lastRecord: RecordingRecord | null;
}

export const BUBBLE_PRESET_SIZES: Record<'S' | 'M' | 'L', number> = {
  S: 160,
  M: 240,
  L: 320,
};

export function resolveBubbleDiameter(settings: AppSettings): number {
  if (settings.bubbleSizePreset === 'custom') {
    return Math.min(420, Math.max(120, Math.round(settings.bubbleCustomSize)));
  }
  return BUBBLE_PRESET_SIZES[settings.bubbleSizePreset];
}
