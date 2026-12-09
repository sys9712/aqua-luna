/**
 * Electron Preload 安全橋接腳本（preload.ts）
 *
 * 用途說明：
 * - 在 `contextIsolation: true` 的安全隔離環境下，透過 `contextBridge` 將有限且具型別保護的
 *   `window.electronAPI` 暴露給前端 React 頁面，避免直接暴露 Node.js 或 `ipcRenderer`。
 */
import { contextBridge, ipcRenderer } from 'electron';
import {
  AppSettings,
  ElectronAPI,
  OutputFormat,
  RecordingRecord,
  RecordingRuntimeState,
  RegionRect,
} from './types/ipc';

/** 建立事件訂閱並回傳取消訂閱函式 */
function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: ElectronAPI = {
  // === 設定管理 ===
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial: Partial<AppSettings>) =>
    ipcRenderer.invoke('settings:update', partial),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  selectOutputDir: () => ipcRenderer.invoke('dialog:selectOutputDir'),

  // === 螢幕與視窗來源 ===
  getCaptureSources: () => ipcRenderer.invoke('capture:getSources'),
  getPrimaryDisplayBounds: () => ipcRenderer.invoke('display:getPrimaryBounds'),

  // === 多視窗控制 ===
  openRegionSelector: () => ipcRenderer.invoke('region:open'),
  confirmRegionSelection: (rect: RegionRect) => ipcRenderer.invoke('region:confirm', rect),
  cancelRegionSelection: () => ipcRenderer.invoke('region:cancel'),
  moveBubbleWindow: (deltaX: number, deltaY: number) =>
    ipcRenderer.send('bubble:move', { deltaX, deltaY }),
  setBubbleWindowSize: (diameter: number) => ipcRenderer.send('bubble:resize', diameter),
  moveFloatingBar: (deltaX: number, deltaY: number) =>
    ipcRenderer.send('floatingBar:move', { deltaX, deltaY }),
  hideFloatingBar: () => ipcRenderer.send('floatingBar:hide'),
  showStudioWindow: () => ipcRenderer.send('studio:show'),

  // === 錄影生命週期與串流存檔 ===
  getRuntimeState: () => ipcRenderer.invoke('runtime:get'),
  requestStartRecording: () => ipcRenderer.invoke('recorder:requestStart'),
  requestTogglePause: () => ipcRenderer.invoke('recorder:requestTogglePause'),
  requestStopRecording: () => ipcRenderer.invoke('recorder:requestStop'),
  reportRuntimeState: (partial: Partial<RecordingRuntimeState>) =>
    ipcRenderer.send('runtime:report', partial),
  startRecordingSession: (meta: {
    mimeType: string;
    outputFormat: OutputFormat;
    width: number;
    height: number;
    fps: number;
  }) => ipcRenderer.invoke('recording:startSession', meta),
  appendRecordingChunk: (sessionId: string, chunk: Uint8Array) =>
    ipcRenderer.invoke('recording:appendChunk', sessionId, chunk),
  finishRecordingSession: (sessionId: string, durationMs: number) =>
    ipcRenderer.invoke('recording:finishSession', sessionId, durationMs),
  abortRecordingSession: (sessionId: string) =>
    ipcRenderer.invoke('recording:abortSession', sessionId),

  // === 歷史錄影與檔案操作 ===
  getRecentRecordings: () => ipcRenderer.invoke('records:get'),
  openRecordingFile: (filePath: string) => ipcRenderer.invoke('records:openFile', filePath),
  revealRecordingInFolder: (filePath: string) =>
    ipcRenderer.invoke('records:revealFolder', filePath),
  deleteRecordingRecord: (id: string, deleteFile: boolean) =>
    ipcRenderer.invoke('records:delete', id, deleteFile),

  // === 事件訂閱 ===
  onSettingsChanged: (cb) => subscribe<AppSettings>('settings:changed', cb),
  onRuntimeStateChanged: (cb) => subscribe<RecordingRuntimeState>('runtime:changed', cb),
  onRecorderCommand: (cb) => subscribe<'start' | 'toggle-pause' | 'stop'>('recorder:command', cb),
  onExportProgress: (cb) => subscribe<number>('recording:exportProgress', cb),
  onRecentRecordingsChanged: (cb) => subscribe<RecordingRecord[]>('records:changed', cb),
};

contextBridge.exposeInMainWorld('electronAPI', api);
