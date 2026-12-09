/**
 * Electron 主行程進入點（main.ts）
 *
 * 用途說明：
 * - 初始化應用程式生命週期、單一實例鎖定、設定儲存服務、系統匣、全域快捷鍵、
 *   五大視窗管理器、螢幕擷取權限與 FFmpeg 錄影輸出服務。
 *
 * 設計思路：
 * - 透過 IPC 集中處理所有跨視窗同步（設定變更、錄影狀態更新、開始/暫停/停止指令），
 *   確保主控制視窗、圓形泡泡、倒數層、區域框選層與迷你控制列狀態永遠一致。
 * - 使用 `session.defaultSession.setDisplayMediaRequestHandler` 支援現代 Electron
 *   原生系統音訊回環擷取（`audio: 'loopback'`），免裝虛擬音效驅動。
 */
import {
  app,
  desktopCapturer,
  dialog,
  ipcMain,
  screen,
  session,
  shell,
} from 'electron';
import { RecorderService } from './services/recorderService';
import { SettingsStore } from './services/settingsStore';
import { ShortcutService } from './services/shortcutService';
import { TrayService } from './services/trayService';
import {
  AppSettings,
  BubbleSizePreset,
  CaptureSourceInfo,
  OutputFormat,
  RecordingRuntimeState,
  RegionRect,
} from './types/ipc';
import { WindowManager } from './windows/windowManager';

// 停用 Linux 透明視窗可能遭遇的硬體合成閃爍問題（僅在需要時由系統決定，保持預設透明支援）
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
}

let settingsStore: SettingsStore;
let recorderService: RecorderService;
let windowManager: WindowManager;
let trayService: TrayService;
let shortcutService: ShortcutService;

/** 目前跨視窗共用的錄影運行狀態 */
let runtimeState: RecordingRuntimeState = {
  status: 'idle',
  countdownRemaining: 0,
  elapsedMs: 0,
  exportProgress: 0,
  noticeMessage: null,
  lastRecord: null,
};

/** 廣播最新運行狀態至所有視窗與系統匣 */
function updateRuntimeState(partial: Partial<RecordingRuntimeState>): void {
  runtimeState = { ...runtimeState, ...partial };
  const settings = settingsStore.getSettings();
  windowManager.syncByRuntimeState(runtimeState, settings);
  windowManager.broadcast('runtime:changed', runtimeState);
  trayService.refresh(settings, runtimeState);
}

/** 更新設定並同步至所有視窗、泡泡視窗、系統匣與全域快捷鍵 */
function applySettingsUpdate(partial: Partial<AppSettings>): AppSettings {
  const updated = settingsStore.updateSettings(partial);
  windowManager.syncBubbleWindow(updated);
  windowManager.broadcast('settings:changed', updated);
  trayService.refresh(updated, runtimeState);

  if (partial.shortcuts) {
    shortcutService.registerAll(updated.shortcuts);
  }
  return updated;
}

/** 循環切換圓形泡泡 S → M → L 尺寸（供全域快捷鍵呼叫） */
function cycleBubbleSize(): void {
  const current = settingsStore.getSettings();
  const order: BubbleSizePreset[] = ['S', 'M', 'L'];
  const idx = order.indexOf(current.bubbleSizePreset as 'S' | 'M' | 'L');
  const nextPreset = order[(idx + 1) % order.length];
  applySettingsUpdate({ cameraEnabled: true, bubbleSizePreset: nextPreset });
}

/** 觸發開始或停止錄影 */
function triggerStartOrStop(): void {
  if (runtimeState.status === 'idle') {
    windowManager.sendRecorderCommand('start');
  } else if (runtimeState.status === 'recording' || runtimeState.status === 'paused') {
    windowManager.sendRecorderCommand('stop');
  }
}

/** 觸發暫停或繼續錄影 */
function triggerTogglePause(): void {
  if (runtimeState.status === 'recording' || runtimeState.status === 'paused') {
    windowManager.sendRecorderCommand('toggle-pause');
  }
}

/** 註冊所有主行程 IPC 處理器 */
function registerIpcHandlers(): void {
  // === 設定管理 ===
  ipcMain.handle('settings:get', () => settingsStore.getSettings());
  ipcMain.handle('settings:update', (_evt, partial: Partial<AppSettings>) =>
    applySettingsUpdate(partial)
  );
  ipcMain.handle('settings:reset', () => {
    const reset = settingsStore.resetSettings();
    windowManager.syncBubbleWindow(reset);
    windowManager.broadcast('settings:changed', reset);
    trayService.refresh(reset, runtimeState);
    shortcutService.registerAll(reset.shortcuts);
    return reset;
  });

  ipcMain.handle('dialog:selectOutputDir', async () => {
    const parent = windowManager.getStudioWindow();
    const options: Electron.OpenDialogOptions = {
      title: '選擇錄影輸出資料夾',
      defaultPath: settingsStore.getSettings().outputDir,
      properties: ['openDirectory', 'createDirectory'],
    };
    const res = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  // === 螢幕與視窗來源 ===
  ipcMain.handle('capture:getSources', async (): Promise<CaptureSourceInfo[]> => {
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: false,
    });

    const displays = screen.getAllDisplays();
    return sources
      .filter((s) => s.name && !s.name.includes('水月留影') && !s.name.includes('Aqua-Luna'))
      .map((s) => {
        const isScreen = s.id.startsWith('screen:');
        const matchedDisplay = displays.find((d) => String(d.id) === s.display_id);
        return {
          id: s.id,
          name: s.name,
          type: isScreen ? 'screen' : 'window',
          thumbnailDataUrl: s.thumbnail.toDataURL(),
          displayId: s.display_id || '',
          width: matchedDisplay ? Math.round(matchedDisplay.size.width * matchedDisplay.scaleFactor) : undefined,
          height: matchedDisplay ? Math.round(matchedDisplay.size.height * matchedDisplay.scaleFactor) : undefined,
        };
      });
  });

  ipcMain.handle('display:getPrimaryBounds', () => {
    const d = screen.getPrimaryDisplay();
    return {
      width: d.bounds.width,
      height: d.bounds.height,
      scaleFactor: d.scaleFactor,
      x: d.bounds.x,
      y: d.bounds.y,
    };
  });

  // === 多視窗控制 ===
  ipcMain.handle('region:open', () => {
    windowManager.openRegionSelector();
  });

  ipcMain.handle('region:confirm', (_evt, rect: RegionRect) => {
    windowManager.closeRegionSelector();
    applySettingsUpdate({ captureMode: 'region', region: rect });
    windowManager.createOrShowStudioWindow();
  });

  ipcMain.handle('region:cancel', () => {
    windowManager.closeRegionSelector();
  });

  ipcMain.on('bubble:move', (_evt, payload: { deltaX: number; deltaY: number }) => {
    windowManager.moveBubbleBy(payload.deltaX, payload.deltaY);
  });

  ipcMain.on('bubble:resize', (_evt, diameter: number) => {
    windowManager.resizeBubble(diameter);
  });

  ipcMain.on('floatingBar:move', (_evt, payload: { deltaX: number; deltaY: number }) => {
    windowManager.moveFloatingBarBy(payload.deltaX, payload.deltaY);
  });

  ipcMain.on('floatingBar:hide', () => {
    windowManager.setFloatingBarVisible(false, settingsStore.getSettings());
  });

  ipcMain.on('studio:show', () => {
    windowManager.createOrShowStudioWindow();
  });

  // === 錄影生命週期與串流寫檔 ===
  ipcMain.handle('runtime:get', () => runtimeState);

  ipcMain.handle('recorder:requestStart', () => {
    if (runtimeState.status === 'idle') {
      windowManager.sendRecorderCommand('start');
    }
  });

  ipcMain.handle('recorder:requestTogglePause', () => {
    triggerTogglePause();
  });

  ipcMain.handle('recorder:requestStop', () => {
    if (runtimeState.status === 'recording' || runtimeState.status === 'paused') {
      windowManager.sendRecorderCommand('stop');
    }
  });

  ipcMain.on('runtime:report', (_evt, partial: Partial<RecordingRuntimeState>) => {
    const prevStatus = runtimeState.status;
    updateRuntimeState(partial);
    const settings = settingsStore.getSettings();

    // 開始正式錄影且開啟「自動隱藏主視窗」時，隱藏主控台讓桌面更乾淨
    if (prevStatus !== 'recording' && runtimeState.status === 'recording' && settings.hideMainOnRecord) {
      windowManager.hideStudioWindow();
    }

    // 匯出完成回到待機時，重新顯示主視窗方便檢視剛輸出的 MP4
    if (prevStatus === 'exporting' && runtimeState.status === 'idle') {
      windowManager.createOrShowStudioWindow();
    }
  });

  ipcMain.handle(
    'recording:startSession',
    (
      _evt,
      meta: {
        mimeType: string;
        outputFormat: OutputFormat;
        width: number;
        height: number;
        fps: number;
      }
    ) => recorderService.startSession(meta)
  );

  ipcMain.handle(
    'recording:appendChunk',
    async (_evt, sessionId: string, chunk: Uint8Array) => {
      await recorderService.appendChunk(sessionId, chunk);
    }
  );

  ipcMain.handle(
    'recording:finishSession',
    async (_evt, sessionId: string, durationMs: number) => {
      const settings = settingsStore.getSettings();
      updateRuntimeState({ status: 'exporting', exportProgress: 5 });

      try {
        const record = await recorderService.finishSession(
          sessionId,
          durationMs,
          settings,
          (progress) => {
            updateRuntimeState({ exportProgress: progress });
            windowManager.broadcast('recording:exportProgress', progress);
          }
        );

        const records = settingsStore.addRecord(record);
        windowManager.broadcast('records:changed', records);
        updateRuntimeState({
          status: 'idle',
          elapsedMs: 0,
          exportProgress: 100,
          lastRecord: record,
          noticeMessage: `已輸出至：${record.fileName}`,
        });
        return record;
      } catch (err) {
        updateRuntimeState({
          status: 'idle',
          elapsedMs: 0,
          exportProgress: 0,
          noticeMessage: err instanceof Error ? err.message : '匯出影片失敗',
        });
        throw err;
      }
    }
  );

  ipcMain.handle('recording:abortSession', async (_evt, sessionId: string) => {
    await recorderService.abortSession(sessionId);
    updateRuntimeState({ status: 'idle', elapsedMs: 0, exportProgress: 0 });
  });

  // === 歷史錄影與檔案操作 ===
  ipcMain.handle('records:get', () => settingsStore.getRecords());
  ipcMain.handle('records:openFile', async (_evt, filePath: string) => {
    await shell.openPath(filePath);
  });
  ipcMain.handle('records:revealFolder', (_evt, filePath: string) => {
    shell.showItemInFolder(filePath);
  });
  ipcMain.handle('records:delete', (_evt, id: string, deleteFile: boolean) => {
    const records = settingsStore.removeRecord(id, deleteFile);
    windowManager.broadcast('records:changed', records);
    return records;
  });
}

/** 應用程式初始化 */
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (windowManager) {
      windowManager.createOrShowStudioWindow();
    }
  });

  app.whenReady().then(() => {
    // 允許攝影機與麥克風媒體權限
    session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
      const allowed = ['media', 'mediaKeySystem', 'display-capture', 'notifications'];
      callback(allowed.includes(permission));
    });

    // 支援現代 Electron getDisplayMedia 原生系統音訊回環（Windows / Linux / macOS 13+）
    session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        const settings = settingsStore.getSettings();
        const chosen =
          sources.find((s) => s.id === settings.selectedSourceId) ||
          sources.find((s) => s.id.startsWith('screen:')) ||
          sources[0];

        if (!chosen) {
          callback({});
          return;
        }
        callback({
          video: chosen,
          audio: settings.systemAudioEnabled ? 'loopback' : undefined,
        });
      } catch {
        callback({});
      }
    });

    settingsStore = new SettingsStore();
    recorderService = new RecorderService();
    windowManager = new WindowManager((x, y) => {
      // 僅更新持久化座標，不重複觸發全視窗重繪
      settingsStore.updateSettings({ bubblePosition: { x, y } });
    });

    trayService = new TrayService({
      onShowStudio: () => windowManager.createOrShowStudioWindow(),
      onStartOrStop: () => triggerStartOrStop(),
      onTogglePause: () => triggerTogglePause(),
      onToggleBubble: () => {
        const cur = settingsStore.getSettings();
        applySettingsUpdate({ cameraEnabled: !cur.cameraEnabled });
      },
      onQuit: () => {
        windowManager.setQuitting(true);
        app.quit();
      },
    });

    shortcutService = new ShortcutService({
      onToggleRecord: () => triggerStartOrStop(),
      onTogglePause: () => triggerTogglePause(),
      onToggleBubble: () => {
        const cur = settingsStore.getSettings();
        applySettingsUpdate({ cameraEnabled: !cur.cameraEnabled });
      },
      onCycleBubbleSize: () => cycleBubbleSize(),
    });

    registerIpcHandlers();

    const initialSettings = settingsStore.getSettings();
    windowManager.createOrShowStudioWindow();
    windowManager.syncBubbleWindow(initialSettings);
    trayService.init(initialSettings, runtimeState);
    shortcutService.registerAll(initialSettings.shortcuts);

    app.on('activate', () => {
      windowManager.createOrShowStudioWindow();
    });
  });

  app.on('before-quit', () => {
    if (windowManager) {
      windowManager.setQuitting(true);
    }
    if (shortcutService) {
      shortcutService.unregisterAll();
    }
    if (trayService) {
      trayService.destroy();
    }
  });
}
