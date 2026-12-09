/**
 * 全域快捷鍵管理服務（ShortcutService）
 *
 * 用途說明：
 * - 註冊跨平台全域快捷鍵（`CommandOrControl` 自動對應 Windows/Linux 的 Ctrl 與 macOS 的 Command），
 *   支援「開始/停止錄影」、「暫停/繼續」、「顯示/隱藏鏡頭泡泡」與「循環切換 S/M/L 泡泡尺寸」。
 *
 * 設計思路：
 * - 當使用者於詳細設定修改快捷鍵時，先 `unregisterAll()` 再重新註冊，避免殘留舊綁定或衝突。
 * - 單一快捷鍵註冊失敗時僅記錄警告，不影響其他快捷鍵或主程式運作。
 */
import { globalShortcut } from 'electron';
import { ShortcutSettings } from '../types/ipc';

export interface ShortcutCallbacks {
  onToggleRecord: () => void;
  onTogglePause: () => void;
  onToggleBubble: () => void;
  onCycleBubbleSize: () => void;
}

export class ShortcutService {
  private readonly callbacks: ShortcutCallbacks;

  constructor(callbacks: ShortcutCallbacks) {
    this.callbacks = callbacks;
  }

  /** 註冊或重新套用所有全域快捷鍵 */
  public registerAll(shortcuts: ShortcutSettings): void {
    globalShortcut.unregisterAll();

    this.tryRegister(shortcuts.toggleRecord, this.callbacks.onToggleRecord);
    this.tryRegister(shortcuts.togglePause, this.callbacks.onTogglePause);
    this.tryRegister(shortcuts.toggleBubble, this.callbacks.onToggleBubble);
    this.tryRegister(shortcuts.cycleBubbleSize, this.callbacks.onCycleBubbleSize);
  }

  /** 解除所有已註冊的全域快捷鍵 */
  public unregisterAll(): void {
    globalShortcut.unregisterAll();
  }

  /** 安全註冊單一快捷鍵 */
  private tryRegister(accelerator: string, handler: () => void): void {
    if (!accelerator || !accelerator.trim()) return;
    try {
      const ok = globalShortcut.register(accelerator.trim(), handler);
      if (!ok) {
        console.warn(`[ShortcutService] 快捷鍵註冊失敗（可能已被系統佔用）：${accelerator}`);
      }
    } catch (err) {
      console.warn(`[ShortcutService] 無效的快捷鍵格式：${accelerator}`, err);
    }
  }
}
