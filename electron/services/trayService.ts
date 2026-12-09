/**
 * 系統匣／選單列常駐控制服務（TrayService）
 *
 * 用途說明：
 * - 在作業系統工作列／選單列／系統匣顯示「水月留影 · Aqua-Luna」琉璃月輪常駐圖示，
 *   讓使用者即使隱藏主視窗也能隨時掌握錄影狀態並進行操作。
 *
 * 設計思路：
 * - 優先載入隨程式打包的 `build/icon.png`（並處理 Electron `app.asar.unpacked` 解包路徑，
 *   確保 Linux AppIndicator / macOS 選單列 / Windows 系統匣在打包後皆能穩定讀取實體圖檔）。
 * - 依據錄影狀態（待機 / 倒數 / 錄影中 / 暫停中 / 匯出中）即時更新 Tooltip 與右鍵操作選單。
 */
import { Menu, Tray, nativeImage } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { AppSettings, RecordingRuntimeState } from '../types/ipc';

export interface TrayCallbacks {
  onShowStudio: () => void;
  onStartOrStop: () => void;
  onTogglePause: () => void;
  onToggleBubble: () => void;
  onQuit: () => void;
}

/** 解析可用的應用程式圖示檔案路徑（相容開發環境與打包後 asarUnpack） */
function resolveAppIconPath(): string {
  const basePath = path.join(__dirname, '..', '..', 'build', 'icon.png');
  const unpackedPath = basePath.replace('app.asar', 'app.asar.unpacked');
  if (fs.existsSync(unpackedPath)) {
    return unpackedPath;
  }
  return basePath;
}

/** 載入並縮放琉璃月輪常駐系統匣圖示（若讀檔失敗則自動回退向量 SVG） */
function loadTrayIcon(accentHex: string) {
  const iconPath = resolveAppIconPath();
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) {
      return img.resize({ width: 22, height: 22, quality: 'best' });
    }
  }

  // 安全回退方案：萬一圖檔遺失，仍提供簡潔 SVG 圓形圖示
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">
      <circle cx="16" cy="16" r="13" fill="#0B1426" stroke="#06B6D4" stroke-width="3"/>
      <circle cx="16" cy="16" r="5" fill="${accentHex}"/>
    </svg>
  `.trim();
  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl).resize({ width: 22, height: 22 });
}

export class TrayService {
  private tray: Tray | null = null;
  private readonly callbacks: TrayCallbacks;

  constructor(callbacks: TrayCallbacks) {
    this.callbacks = callbacks;
  }

  /** 建立系統匣常駐圖示與初始右鍵選單 */
  public init(settings: AppSettings, runtime: RecordingRuntimeState): void {
    if (this.tray) return;
    this.tray = new Tray(loadTrayIcon(settings.recordingAccentColor));
    this.tray.setToolTip('水月留影 · Aqua-Luna');
    this.tray.on('click', () => {
      this.callbacks.onShowStudio();
    });
    this.refresh(settings, runtime);
  }

  /** 依據最新設定與錄影狀態重新整理 Tooltip 與右鍵選單 */
  public refresh(settings: AppSettings, runtime: RecordingRuntimeState): void {
    if (!this.tray) return;

    const isRecording = runtime.status === 'recording';
    const isPaused = runtime.status === 'paused';
    const isActive = isRecording || isPaused;

    const statusLabelMap: Record<RecordingRuntimeState['status'], string> = {
      idle: '狀態：待機中',
      countdown: `狀態：倒數中（${runtime.countdownRemaining} 秒）`,
      recording: '狀態：錄影中',
      paused: '狀態：已暫停',
      exporting: `狀態：匯出 MP4 中（${runtime.exportProgress}%）`,
    };

    this.tray.setToolTip(`水月留影 · Aqua-Luna（${statusLabelMap[runtime.status]}）`);

    const menu = Menu.buildFromTemplate([
      { label: statusLabelMap[runtime.status], enabled: false },
      { type: 'separator' },
      {
        label: isActive ? '停止錄影並輸出 MP4' : '開始錄影',
        enabled: runtime.status !== 'exporting' && runtime.status !== 'countdown',
        click: () => this.callbacks.onStartOrStop(),
      },
      {
        label: isPaused ? '繼續錄影' : '暫停錄影',
        enabled: isActive,
        click: () => this.callbacks.onTogglePause(),
      },
      {
        label: settings.cameraEnabled ? '隱藏圓形鏡頭泡泡' : '顯示圓形鏡頭泡泡',
        click: () => this.callbacks.onToggleBubble(),
      },
      { type: 'separator' },
      {
        label: '開啟主控制視窗',
        click: () => this.callbacks.onShowStudio(),
      },
      {
        label: '結束程式',
        click: () => this.callbacks.onQuit(),
      },
    ]);

    this.tray.setContextMenu(menu);
  }

  /** 銷毀系統匣圖示 */
  public destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
