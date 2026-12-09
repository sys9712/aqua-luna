/**
 * 五大視窗協作管理中心（WindowManager）
 *
 * 用途說明：
 * - 統一建立、管理與同步應用程式的 5 個視窗：
 *   1. Studio Window（主控制視窗）
 *   2. Camera Bubble Window（無邊框透明置頂圓形鏡頭泡泡，支援自由拖曳與 S/M/L 縮放）
 *   3. Countdown Overlay Window（全螢幕透明穿透倒數計時層）
 *   4. Region Selector Window（自訂區域框選與錄影範圍提示層）
 *   5. Floating Control Bar Window（錄影中迷你浮動控制列）
 *
 * 設計思路：
 * - 每個視窗共用同一份 Vite 前端建置產物，透過 URL Hash 路由（`#/studio`、`#/bubble`、
 *   `#/countdown`、`#/region`、`#/floating-bar`）切換對應頁面，大幅降低打包體積與維護成本。
 * - 提供 `broadcast()` 方法，讓設定或錄影狀態一有變更就即時推送至所有開啟中的視窗。
 */
import { BrowserWindow, app, screen } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { AppSettings, RecordingRuntimeState, resolveBubbleDiameter } from '../types/ipc';

/** 視窗 Hash 路由名稱 */
type WindowRoute = 'studio' | 'bubble' | 'countdown' | 'region' | 'floating-bar';

/** 泡泡視窗保留給陰影與懸停工具列的額外留白（像素） */
const BUBBLE_PADDING_X = 32;
const BUBBLE_PADDING_TOP = 24;
const BUBBLE_PADDING_BOTTOM = 64;

export class WindowManager {
  private studioWindow: BrowserWindow | null = null;
  private bubbleWindow: BrowserWindow | null = null;
  private countdownWindow: BrowserWindow | null = null;
  private regionWindow: BrowserWindow | null = null;
  private floatingBarWindow: BrowserWindow | null = null;

  private readonly preloadPath: string;
  private readonly isDev: boolean;
  private readonly onBubblePositionSave: (x: number, y: number) => void;
  private isQuitting = false;

  constructor(onBubblePositionSave: (x: number, y: number) => void) {
    this.preloadPath = path.join(__dirname, '..', 'preload.js');
    this.isDev = !app.isPackaged && Boolean(process.env.VITE_DEV_SERVER_URL || process.env.NODE_ENV === 'development');
    this.onBubblePositionSave = onBubblePositionSave;
  }

  /** 標記程式即將完全結束（讓關閉主視窗時不再只是隱藏至系統匣） */
  public setQuitting(quitting: boolean): void {
    this.isQuitting = quitting;
  }

  /** 取得主控制視窗實例 */
  public getStudioWindow(): BrowserWindow | null {
    return this.studioWindow;
  }

  /** 建立或顯示主控制視窗 */
  public createOrShowStudioWindow(): BrowserWindow {
    if (this.studioWindow && !this.studioWindow.isDestroyed()) {
      if (this.studioWindow.isMinimized()) this.studioWindow.restore();
      this.studioWindow.show();
      this.studioWindow.focus();
      return this.studioWindow;
    }

    const rawIconPath = path.join(__dirname, '..', '..', 'build', 'icon.png');
    const unpackedIconPath = rawIconPath.replace('app.asar', 'app.asar.unpacked');
    const iconPath = fs.existsSync(unpackedIconPath) ? unpackedIconPath : rawIconPath;

    const win = new BrowserWindow({
      width: 1020,
      height: 700,
      minWidth: 860,
      minHeight: 620,
      title: '水月留影 · Aqua-Luna',
      icon: iconPath,
      show: false,
      autoHideMenuBar: true,
      backgroundColor: '#0B0F19',
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });

    win.once('ready-to-show', () => {
      win.show();
    });

    // 點擊視窗右上角關閉時，預設縮至系統匣常駐（除非正在結束程式）
    win.on('close', (event) => {
      if (!this.isQuitting) {
        event.preventDefault();
        win.hide();
      }
    });

    win.on('closed', () => {
      this.studioWindow = null;
    });

    this.loadRoute(win, 'studio');
    this.studioWindow = win;
    return win;
  }

  /** 隱藏主控制視窗（例如錄影開始時自動隱藏） */
  public hideStudioWindow(): void {
    if (this.studioWindow && !this.studioWindow.isDestroyed()) {
      this.studioWindow.hide();
    }
  }

  /** 依據設定建立、更新或關閉圓形鏡頭泡泡視窗 */
  public syncBubbleWindow(settings: AppSettings): void {
    if (!settings.cameraEnabled) {
      if (this.bubbleWindow && !this.bubbleWindow.isDestroyed()) {
        this.bubbleWindow.close();
        this.bubbleWindow = null;
      }
      return;
    }

    const diameter = resolveBubbleDiameter(settings);
    const winWidth = diameter + BUBBLE_PADDING_X * 2;
    const winHeight = diameter + BUBBLE_PADDING_TOP + BUBBLE_PADDING_BOTTOM;

    if (this.bubbleWindow && !this.bubbleWindow.isDestroyed()) {
      const [curX, curY] = this.bubbleWindow.getPosition();
      const [curW, curH] = this.bubbleWindow.getSize();
      // 縮放時以泡泡中心點為基準，避免位置跳動
      const nextX = Math.round(curX + (curW - winWidth) / 2);
      const nextY = Math.round(curY + (curH - winHeight) / 2);
      this.bubbleWindow.setBounds({ x: nextX, y: nextY, width: winWidth, height: winHeight });
      if (!this.bubbleWindow.isVisible()) {
        this.bubbleWindow.showInactive();
      }
      return;
    }

    const primaryDisplay = screen.getPrimaryDisplay();
    const { width: workW, height: workH, x: workX, y: workY } = primaryDisplay.workArea;

    const defaultX = workX + workW - winWidth - 24;
    const defaultY = workY + workH - winHeight - 24;
    const startX = settings.bubblePosition ? settings.bubblePosition.x : defaultX;
    const startY = settings.bubblePosition ? settings.bubblePosition.y : defaultY;

    const win = new BrowserWindow({
      x: startX,
      y: startY,
      width: winWidth,
      height: winHeight,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: false,
      movable: true,
      skipTaskbar: true,
      hasShadow: false,
      focusable: true,
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });

    // 設為最高懸浮層級，確保在簡報、瀏覽器與全螢幕工具上方皆可見
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

    win.once('ready-to-show', () => {
      win.showInactive();
    });

    win.on('moved', () => {
      if (!win.isDestroyed()) {
        const [x, y] = win.getPosition();
        this.onBubblePositionSave(x, y);
      }
    });

    win.on('closed', () => {
      this.bubbleWindow = null;
    });

    this.loadRoute(win, 'bubble');
    this.bubbleWindow = win;
  }

  /** 以相對位移移動圓形鏡頭泡泡視窗（確保 Linux / macOS / Windows 拖曳皆順暢無卡頓） */
  public moveBubbleBy(deltaX: number, deltaY: number): void {
    if (!this.bubbleWindow || this.bubbleWindow.isDestroyed()) return;
    const [x, y] = this.bubbleWindow.getPosition();
    const nextX = Math.round(x + deltaX);
    const nextY = Math.round(y + deltaY);
    this.bubbleWindow.setPosition(nextX, nextY, false);
    this.onBubblePositionSave(nextX, nextY);
  }

  /** 即時調整圓形鏡頭泡泡視窗直徑 */
  public resizeBubble(diameter: number): void {
    if (!this.bubbleWindow || this.bubbleWindow.isDestroyed()) return;
    const winWidth = diameter + BUBBLE_PADDING_X * 2;
    const winHeight = diameter + BUBBLE_PADDING_TOP + BUBBLE_PADDING_BOTTOM;
    const [curX, curY] = this.bubbleWindow.getPosition();
    const [curW, curH] = this.bubbleWindow.getSize();
    const nextX = Math.round(curX + (curW - winWidth) / 2);
    const nextY = Math.round(curY + (curH - winHeight) / 2);
    this.bubbleWindow.setBounds({ x: nextX, y: nextY, width: winWidth, height: winHeight });
  }

  /** 開啟或關閉全螢幕倒數計時覆蓋層（完全穿透滑鼠事件） */
  public setCountdownVisible(visible: boolean): void {
    if (!visible) {
      if (this.countdownWindow && !this.countdownWindow.isDestroyed()) {
        this.countdownWindow.close();
        this.countdownWindow = null;
      }
      return;
    }

    if (this.countdownWindow && !this.countdownWindow.isDestroyed()) {
      this.countdownWindow.showInactive();
      return;
    }

    const display = screen.getPrimaryDisplay();
    const { x, y, width, height } = display.bounds;

    const win = new BrowserWindow({
      x,
      y,
      width,
      height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      hasShadow: false,
      focusable: false,
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    win.setAlwaysOnTop(true, 'screen-saver');
    win.setIgnoreMouseEvents(true);

    win.once('ready-to-show', () => {
      win.showInactive();
    });

    win.on('closed', () => {
      this.countdownWindow = null;
    });

    this.loadRoute(win, 'countdown');
    this.countdownWindow = win;
  }

  /** 開啟全螢幕自訂區域框選視窗 */
  public openRegionSelector(): void {
    if (this.regionWindow && !this.regionWindow.isDestroyed()) {
      this.regionWindow.focus();
      return;
    }

    const display = screen.getPrimaryDisplay();
    const { x, y, width, height } = display.bounds;

    const win = new BrowserWindow({
      x,
      y,
      width,
      height,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: false,
      movable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    win.setAlwaysOnTop(true, 'screen-saver');

    win.once('ready-to-show', () => {
      win.show();
      win.focus();
    });

    win.on('closed', () => {
      this.regionWindow = null;
    });

    this.loadRoute(win, 'region');
    this.regionWindow = win;
  }

  /** 關閉自訂區域框選視窗 */
  public closeRegionSelector(): void {
    if (this.regionWindow && !this.regionWindow.isDestroyed()) {
      this.regionWindow.close();
      this.regionWindow = null;
    }
  }

  /** 開啟或關閉錄影中迷你浮動控制列 */
  public setFloatingBarVisible(visible: boolean, settings: AppSettings): void {
    if (!visible || !settings.showFloatingBar) {
      if (this.floatingBarWindow && !this.floatingBarWindow.isDestroyed()) {
        this.floatingBarWindow.close();
        this.floatingBarWindow = null;
      }
      return;
    }

    if (this.floatingBarWindow && !this.floatingBarWindow.isDestroyed()) {
      this.floatingBarWindow.setContentProtection(settings.protectFloatingBarFromCapture);
      this.floatingBarWindow.showInactive();
      return;
    }

    const display = screen.getPrimaryDisplay();
    const { width: workW, height: workH, x: workX, y: workY } = display.workArea;
    const barW = 420;
    const barH = 64;

    const win = new BrowserWindow({
      x: Math.round(workX + (workW - barW) / 2),
      y: Math.round(workY + workH - barH - 20),
      width: barW,
      height: barH,
      frame: false,
      transparent: true,
      alwaysOnTop: true,
      resizable: false,
      movable: true,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });

    win.setAlwaysOnTop(true, 'screen-saver');
    win.setContentProtection(settings.protectFloatingBarFromCapture);

    win.once('ready-to-show', () => {
      win.showInactive();
    });

    win.on('closed', () => {
      this.floatingBarWindow = null;
    });

    this.loadRoute(win, 'floating-bar');
    this.floatingBarWindow = win;
  }

  /** 以相對位移移動迷你浮動控制列 */
  public moveFloatingBarBy(deltaX: number, deltaY: number): void {
    if (!this.floatingBarWindow || this.floatingBarWindow.isDestroyed()) return;
    const [x, y] = this.floatingBarWindow.getPosition();
    this.floatingBarWindow.setPosition(Math.round(x + deltaX), Math.round(y + deltaY), false);
  }

  /** 廣播事件至所有目前開啟中的視窗 */
  public broadcast(channel: string, payload: unknown): void {
    const windows = [
      this.studioWindow,
      this.bubbleWindow,
      this.countdownWindow,
      this.regionWindow,
      this.floatingBarWindow,
    ];
    for (const win of windows) {
      if (win && !win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    }
  }

  /** 傳送錄影控制指令給主控制視窗（主控制視窗負責執行擷取引擎） */
  public sendRecorderCommand(cmd: 'start' | 'toggle-pause' | 'stop'): void {
    if (this.studioWindow && !this.studioWindow.isDestroyed()) {
      this.studioWindow.webContents.send('recorder:command', cmd);
    }
  }

  /** 依據執行狀態自動同步輔助視窗顯示 */
  public syncByRuntimeState(state: RecordingRuntimeState, settings: AppSettings): void {
    this.setCountdownVisible(state.status === 'countdown');
    const isRecordingActive = state.status === 'recording' || state.status === 'paused';
    this.setFloatingBarVisible(isRecordingActive, settings);
  }

  /** 關閉所有子視窗 */
  public closeAll(): void {
    const windows = [
      this.bubbleWindow,
      this.countdownWindow,
      this.regionWindow,
      this.floatingBarWindow,
      this.studioWindow,
    ];
    for (const win of windows) {
      if (win && !win.isDestroyed()) {
        win.destroy();
      }
    }
  }

  /** 載入對應 Hash 路由的頁面（自動區分開發伺服器與打包靜態檔案） */
  private loadRoute(win: BrowserWindow, route: WindowRoute): void {
    const devUrl = process.env.VITE_DEV_SERVER_URL || (this.isDev ? 'http://localhost:5173' : '');
    if (devUrl) {
      win.loadURL(`${devUrl}/#/${route}`);
    } else {
      const indexPath = path.join(__dirname, '..', '..', 'dist', 'index.html');
      win.loadFile(indexPath, { hash: `/${route}` });
    }
  }
}
