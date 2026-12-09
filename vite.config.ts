/**
 * Vite 建置與開發伺服器設定檔（Tauri v2 專用）
 *
 * 用途說明：
 * - 編譯 React + TypeScript 前端介面，供 Tauri v2 五大視窗透過 Hash 路由載入。
 * - `clearScreen: false` 避免覆蓋 Rust Cargo 編譯輸出；固定 5173 埠供 `tauri dev` 連線。
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  clearScreen: false,
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
