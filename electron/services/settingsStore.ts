/**
 * 本機設定與歷史紀錄持久化服務（SettingsStore）
 *
 * 用途說明：
 * - 負責讀取、驗證、合併與寫入使用者設定（`settings.json`）與最近錄影紀錄（`recordings.json`）。
 * - 自動解析各作業系統（Windows / macOS / Linux）的預設「桌面」路徑作為錄影輸出資料夾。
 *
 * 設計思路：
 * - 不依賴額外原生資料庫或 ESM-only 套件，直接使用 Node.js `fs` 搭配原子寫入（先寫暫存檔再 rename），
 *   避免程式異常終止導致設定檔損毀。
 * - 每次讀取皆與 `createDefaultSettings()` 進行深度合併，確保未來新增設定欄位時能向下相容。
 */
import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { AppSettings, RecordingRecord } from '../types/ipc';

/** 解析系統預設桌面路徑（若無桌面目錄則回退使用者家目錄） */
export function resolveDefaultDesktopDir(): string {
  try {
    const desktopPath = app.getPath('desktop');
    if (desktopPath && fs.existsSync(desktopPath)) {
      return desktopPath;
    }
  } catch {
    // 忽略異常並進入回退流程
  }

  // Linux 部分繁中語系或精簡環境可能沒有 ~/Desktop，嘗試建立或回退家目錄
  const homeDir = app.getPath('home');
  const fallbackDesktop = path.join(homeDir, 'Desktop');
  if (fs.existsSync(fallbackDesktop)) {
    return fallbackDesktop;
  }
  const zhDesktop = path.join(homeDir, '桌面');
  if (fs.existsSync(zhDesktop)) {
    return zhDesktop;
  }
  return homeDir;
}

/** 建立開箱即用的預設設定值 */
export function createDefaultSettings(): AppSettings {
  return {
    themeMode: 'dark',
    techSkin: 'cyber-cyan',
    recordingAccentColor: '#E11D48',

    captureMode: 'screen',
    selectedSourceId: '',
    region: null,
    showRegionBorder: true,

    cameraEnabled: true,
    cameraDeviceId: '',
    bubbleSizePreset: 'M',
    bubbleCustomSize: 240,
    bubbleShape: 'circle',
    bubbleBorderWidth: 4,
    bubbleBorderColor: '#FFFFFF',
    bubbleBorderSyncAccent: false,
    bubbleShadow: true,
    bubbleMirror: true,
    bubblePosition: null,

    micEnabled: true,
    micDeviceId: '',
    micVolume: 1.0,
    systemAudioEnabled: true,
    systemAudioVolume: 1.0,
    echoCancellation: true,
    noiseSuppression: true,

    resolution: '1080p',
    fps: 30,
    bitrateMode: 'high',
    customBitrateMbps: 12,
    outputFormat: 'mp4',
    outputDir: resolveDefaultDesktopDir(),
    filenamePrefix: '水月留影',

    countdownSeconds: 3,
    hideMainOnRecord: true,
    showFloatingBar: true,
    protectFloatingBarFromCapture: true,
    openFolderAfterExport: false,
    showDesktopNotification: true,

    shortcuts: {
      toggleRecord: 'CommandOrControl+Shift+R',
      togglePause: 'CommandOrControl+Shift+P',
      toggleBubble: 'CommandOrControl+Shift+C',
      cycleBubbleSize: 'CommandOrControl+Shift+S',
    },
  };
}

/**
 * 設定與歷史紀錄管理類別
 *
 * 使用方式：
 * ```ts
 * const store = new SettingsStore();
 * const current = store.getSettings();
 * const updated = store.updateSettings({ fps: 60 });
 * ```
 */
export class SettingsStore {
  private readonly settingsPath: string;
  private readonly recordsPath: string;
  private settings: AppSettings;
  private records: RecordingRecord[];

  constructor() {
    const userDataDir = app.getPath('userData');
    fs.mkdirSync(userDataDir, { recursive: true });
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.recordsPath = path.join(userDataDir, 'recordings.json');
    this.settings = this.loadSettings();
    this.records = this.loadRecords();
  }

  /** 取得目前設定複本 */
  public getSettings(): AppSettings {
    return {
      ...this.settings,
      shortcuts: { ...this.settings.shortcuts },
      region: this.settings.region ? { ...this.settings.region } : null,
      bubblePosition: this.settings.bubblePosition
        ? { ...this.settings.bubblePosition }
        : null,
    };
  }

  /** 局部更新設定並寫入磁碟 */
  public updateSettings(partial: Partial<AppSettings>): AppSettings {
    const nextShortcuts = partial.shortcuts
      ? { ...this.settings.shortcuts, ...partial.shortcuts }
      : this.settings.shortcuts;

    this.settings = {
      ...this.settings,
      ...partial,
      shortcuts: nextShortcuts,
    };

    // 確保輸出資料夾欄位不為空字串
    if (!this.settings.outputDir || !this.settings.outputDir.trim()) {
      this.settings.outputDir = resolveDefaultDesktopDir();
    }

    this.saveJsonAtomic(this.settingsPath, this.settings);
    return this.getSettings();
  }

  /** 重設所有設定為預設值 */
  public resetSettings(): AppSettings {
    this.settings = createDefaultSettings();
    this.saveJsonAtomic(this.settingsPath, this.settings);
    return this.getSettings();
  }

  /** 取得最近錄影紀錄（過濾已刪除檔案狀態由前端呈現，保留最新 30 筆） */
  public getRecords(): RecordingRecord[] {
    return [...this.records];
  }

  /** 新增一筆錄影紀錄並寫入磁碟 */
  public addRecord(record: RecordingRecord): RecordingRecord[] {
    this.records = [record, ...this.records].slice(0, 30);
    this.saveJsonAtomic(this.recordsPath, this.records);
    return this.getRecords();
  }

  /** 移除指定紀錄（可選是否同步刪除實體檔案） */
  public removeRecord(id: string, deleteFile: boolean): RecordingRecord[] {
    const target = this.records.find((r) => r.id === id);
    if (target && deleteFile) {
      try {
        if (fs.existsSync(target.filePath)) {
          fs.unlinkSync(target.filePath);
        }
      } catch (err) {
        console.warn('[SettingsStore] 刪除實體錄影檔失敗：', err);
      }
    }
    this.records = this.records.filter((r) => r.id !== id);
    this.saveJsonAtomic(this.recordsPath, this.records);
    return this.getRecords();
  }

  /** 從磁碟載入設定並與預設值合併 */
  private loadSettings(): AppSettings {
    const defaults = createDefaultSettings();
    try {
      if (!fs.existsSync(this.settingsPath)) {
        this.saveJsonAtomic(this.settingsPath, defaults);
        return defaults;
      }
      const raw = fs.readFileSync(this.settingsPath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      return {
        ...defaults,
        ...parsed,
        shortcuts: {
          ...defaults.shortcuts,
          ...(parsed.shortcuts ?? {}),
        },
      };
    } catch (err) {
      console.warn('[SettingsStore] 載入設定檔失敗，將使用預設值：', err);
      return defaults;
    }
  }

  /** 從磁碟載入最近錄影紀錄 */
  private loadRecords(): RecordingRecord[] {
    try {
      if (!fs.existsSync(this.recordsPath)) {
        return [];
      }
      const raw = fs.readFileSync(this.recordsPath, 'utf-8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as RecordingRecord[]) : [];
    } catch {
      return [];
    }
  }

  /** 原子化寫入 JSON（先寫入 .tmp 再更名覆蓋） */
  private saveJsonAtomic(filePath: string, data: unknown): void {
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
  }
}
