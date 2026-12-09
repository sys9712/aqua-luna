/**
 * Vite 建置與開發伺服器設定檔
 *
 * 用途說明：
 * - 編譯 React + TypeScript 渲染行程（Renderer Process），供 Electron 5 大視窗透過 Hash 路由載入。
 *
 * 設計思路：
 * - `base: './'` 確保打包後的 Electron 應用程式以 `file://` 協議載入靜態資源時路徑正確。
 * - 固定開發埠 5173，讓主行程在開發模式可直接連線 `http://localhost:5173`。
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
