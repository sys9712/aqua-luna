# 水月留影 · Aqua-Luna（v1.0.0）

基於 **Rust + Tauri v2** 打造的極致輕量、跨平台（Windows / macOS / Linux）本機螢幕與圓形鏡頭泡泡錄影器。

> **v1.0.0 核心亮點**：無須內嵌 100 MB Chromium 瀏覽器，透過 Rust 原生後端與系統 WebView，主程式體積壓縮至 **~10–15 MB**、待機記憶體 < 60 MB，並保留完整的 4 套科技感 HUD 皮膚、可拖曳圓形鏡頭泡泡與高穩定 FFmpeg MP4 輸出。

## 核心特色

- **極致輕量與低耗能**：Rust release 最佳化（`opt-level = "s"` + LTO + strip）搭配 Tauri v2 原生視窗，秒開且極省資源。
- **圓形鏡頭泡泡（Camera Bubble）**：無邊框透明置頂獨立視窗，支援自由拖曳並記憶位置、滑鼠懸停一鍵 **S / M / L 縮放**、左右鏡像、正圓／圓角方形、自訂直徑（120–420px）、邊框粗細與顏色、懸浮陰影。
- **全螢幕多顯示器與自訂框選區域**：支援多顯示器快速切換，以及全螢幕 HUD 四角準星框選（自由 / 16:9 / 9:16 / 1:1）。
- **Rust 原生 FFmpeg 錄影與無損暫停合併**：錄影中支援即時**暫停 / 繼續**（自動分段並以 FFmpeg concat 無損合併），停止即輸出高相容性標準 **MP4（H.264 `yuv420p` + AAC + `faststart`）** 或 WebM 直接存至**桌面**。
- **4 套可即時切換科技感 HUD 皮膚與可改色系統**：內建**賽博青光（CYBER）**、**矩陣終端（MATRIX）**、**量子紫光（QUANTUM）**、**鈦銀光學（TITANIUM）**，且**錄影強調色（指示點、錄影鈕、區域框線、倒數環）皆可自由改色**。
- **系統匣「琉璃月輪」常駐與跨平台全域快捷鍵**：錄影自動隱藏主視窗並顯示可防擷取迷你浮動控制列。

## 預設全域快捷鍵

| 功能 | Windows / Linux | macOS |
| :--- | :--- | :--- |
| 開始 / 停止錄影 | `Ctrl + Shift + R` | `Cmd + Shift + R` |
| 暫停 / 繼續錄影 | `Ctrl + Shift + P` | `Cmd + Shift + P` |
| 顯示 / 隱藏圓形鏡頭泡泡 | `Ctrl + Shift + C` | `Cmd + Shift + C` |
| 循環切換泡泡 S / M / L | `Ctrl + Shift + S` | `Cmd + Shift + S` |

## 開發與雲端自動編譯

```bash
# 1. 安裝前端相依套件
npm install

# 2. 啟動 Tauri v2 開發模式（需本機已安裝 Rust 工具鏈）
npm run dev

# 3. 前端型別檢查與 FFmpeg 轉檔驗證
npm run typecheck
npm run test:ffmpeg

# 4. 本機建置發行版（依目前作業系統產出對應安裝包 / AppImage / DMG）
npm run build
```

> **GitHub Actions 三平台雲端編譯**：本專案透過 `.github/workflows/build-release.yml` 自動於雲端編譯 **Linux / Windows / macOS** 三平台執行檔並提供下載，推送 `v*` 標籤時自動建立 GitHub Release。

## 完整文件與交接手冊

- [系統架構與設計思路（docs/ARCHITECTURE.md）](docs/ARCHITECTURE.md)
- [統一設計系統與 4 套科技感皮膚規範（docs/DESIGN_SYSTEM.md）](docs/DESIGN_SYSTEM.md)
- [使用者操作手冊（docs/USER_MANUAL.md）](docs/USER_MANUAL.md)
- [工程交接與開發維運指南（docs/HANDOVER_DEV_GUIDE.md）](docs/HANDOVER_DEV_GUIDE.md)
