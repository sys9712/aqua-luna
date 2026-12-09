/**
 * Tauri v2 前端通訊橋接層（src/api/bridge.ts）
 *
 * 用途說明：
 * - 封裝 `@tauri-apps/api`、`plugin-dialog`、`plugin-opener` 等呼叫，
 *   提供與五大視窗元件解耦的統一 API，讓前端程式完全不需直接接觸底層 IPC 名稱。
 */
import { invoke } from '@tauri-apps/api/core';
import { listen, UnlistenFn } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import { openPath, revealItemInDir } from '@tauri-apps/plugin-opener';
import {
  AppSettings,
  CaptureSourceInfo,
  RecordingRecord,
  RecordingRuntimeState,
  RegionRect,
} from '../types/app';

/** 安全訂閱 Tauri 事件並回傳同步取消函式（供 React useEffect cleanup 使用） */
function subscribeEvent<T>(eventName: string, cb: (payload: T) => void): () => void {
  let active = true;
  let unlisten: UnlistenFn | null = null;

  listen<T>(eventName, (event) => {
    if (active) cb(event.payload);
  }).then((fn) => {
    if (active) {
      unlisten = fn;
    } else {
      fn();
    }
  });

  return () => {
    active = false;
    if (unlisten) {
      unlisten();
      unlisten = null;
    }
  };
}

export const appBridge = {
  // === 設定管理 ===
  getSettings: () => invoke<AppSettings>('get_settings'),
  updateSettings: (partial: Partial<AppSettings>) =>
    invoke<AppSettings>('update_settings', { partial }),
  resetSettings: () => invoke<AppSettings>('reset_settings'),
  selectOutputDir: async (): Promise<string | null> => {
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: '選擇錄影輸出資料夾',
    });
    return typeof selected === 'string' ? selected : null;
  },

  // === 顯示器與框選來源 ===
  getCaptureSources: () => invoke<CaptureSourceInfo[]>('get_capture_sources'),
  getPrimaryDisplayBounds: () =>
    invoke<{
      width: number;
      height: number;
      scaleFactor: number;
      x: number;
      y: number;
    }>('get_primary_display_bounds'),

  // === 五大視窗控制 ===
  openRegionSelector: () => invoke<void>('open_region_selector'),
  confirmRegionSelection: (rect: RegionRect) =>
    invoke<AppSettings>('confirm_region_selection', { rect }),
  cancelRegionSelection: () => invoke<void>('cancel_region_selection'),
  moveBubbleWindow: (deltaX: number, deltaY: number) => {
    void invoke<void>('move_bubble_window', { deltaX, deltaY });
  },
  moveFloatingBar: (deltaX: number, deltaY: number) => {
    void invoke<void>('move_floating_bar', { deltaX, deltaY });
  },
  hideFloatingBar: () => {
    void invoke<void>('hide_floating_bar');
  },
  showStudioWindow: () => {
    void invoke<void>('show_studio_window');
  },
  cycleBubbleSize: () => invoke<AppSettings>('cycle_bubble_size'),

  // === Rust 錄影生命週期控制 ===
  getRuntimeState: () => invoke<RecordingRuntimeState>('get_runtime_state'),
  startRecording: () => invoke<void>('start_recording'),
  togglePauseRecording: () => invoke<void>('toggle_pause_recording'),
  stopRecording: () => invoke<void>('stop_recording'),

  // === 歷史錄影與檔案操作 ===
  getRecentRecordings: () => invoke<RecordingRecord[]>('get_recent_recordings'),
  openRecordingFile: (filePath: string) => openPath(filePath),
  revealRecordingInFolder: (filePath: string) => revealItemInDir(filePath),
  deleteRecordingRecord: (id: string, deleteFile: boolean) =>
    invoke<RecordingRecord[]>('delete_recording_record', { id, deleteFile }),

  // === 跨視窗即時事件訂閱 ===
  onSettingsChanged: (cb: (s: AppSettings) => void) =>
    subscribeEvent<AppSettings>('settings:changed', cb),
  onRuntimeStateChanged: (cb: (s: RecordingRuntimeState) => void) =>
    subscribeEvent<RecordingRuntimeState>('runtime:changed', cb),
  onRecentRecordingsChanged: (cb: (r: RecordingRecord[]) => void) =>
    subscribeEvent<RecordingRecord[]>('records:changed', cb),
  onTrayAction: (
    cb: (action: 'toggle-record' | 'toggle-pause' | 'toggle-bubble' | 'cycle-bubble-size') => void
  ) =>
    subscribeEvent<'toggle-record' | 'toggle-pause' | 'toggle-bubble' | 'cycle-bubble-size'>(
      'tray:action',
      cb
    ),
};
