/// <reference types="vite/client" />
/**
 * 全域 Window 型別擴充宣告
 *
 * 用途說明：
 * - 告知 TypeScript 瀏覽器渲染行程中的 `window.electronAPI` 具備完整的 `ElectronAPI` 型別。
 */
import { ElectronAPI } from '../../electron/types/ipc';

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

export {};
