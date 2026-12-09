# 水月留影 · Aqua-Luna

跨平台（Windows / macOS / Linux）本機螢幕與圓形鏡頭泡泡錄影器，開箱即用並支援完整進階設定與 4 套科技感 HUD 皮膚。

## 核心特色

- **圓形鏡頭泡泡（Camera Bubble）**：無邊框透明置頂視窗，可自由拖曳至螢幕任何位置，滑鼠懸停即可一鍵切換 **S / M / L 縮放**、左右鏡像、正圓／圓角方形與快速隱藏；支援自訂像素大小（120–420px）、邊框粗細與顏色、懸浮陰影。
- **三種畫面來源**：支援**全螢幕**（所見即所得零額外負擔）、**單一視窗**與**自訂框選區域**（支援自由 / 16:9 / 9:16 / 1:1 比例，並自動離屏合成鏡頭泡泡絕不漏錄）。
- **雙軌音訊混音**：支援**麥克風收音**（含增益、背景降噪、回音消除與即時音量表）＋**系統音訊（電腦內部聲音）**；環境不支援系統音訊時自動溫和提示並平滑降級為純麥克風錄製。
- **智慧秒級 MP4 輸出**：錄影中分塊串流寫入暫存檔不佔記憶體，停止後自動透過 FFmpeg 優先無損快速封裝（或自動高速轉碼）為高相容性標準 **MP4（H.264 + AAC + faststart）**，直接輸出至**桌面**（或自訂資料夾）。
- **完整錄影流程控制**：倒數計時全螢幕透明層（關閉 / 3 / 5 / 10 秒）、錄影中即時**暫停 / 繼續**、極簡迷你浮動控制列（支援防擷取與拖曳/隱藏）、系統匣常駐與可自訂跨平台全域快捷鍵。
- **4 套可即時切換科技感 HUD 皮膚與可改色系統**：內建**賽博青光（Cyber HUD）**、**矩陣終端（Matrix Core）**、**量子紫光（Quantum Nebula）**與**鈦銀光學（Titanium Lab）** 4 套科技感主題（含精密藍圖網格、玻璃擬態 HUD 面板、霓虹光暈與旋轉倒數環），主控台頂部即可一鍵切換並同步五大視窗；且**錄影強調色（指示點、錄影鈕、自訂區域外框、系統匣狀態點）皆可自由改色**（預設珊瑚紅，內建 6 組高對比色票＋任意 HEX 自訂色）。

## 預設全域快捷鍵

| 功能 | Windows / Linux | macOS |
| :--- | :--- | :--- |
| 開始 / 停止錄影 | `Ctrl + Shift + R` | `Cmd + Shift + R` |
| 暫停 / 繼續錄影 | `Ctrl + Shift + P` | `Cmd + Shift + P` |
| 顯示 / 隱藏圓形鏡頭泡泡 | `Ctrl + Shift + C` | `Cmd + Shift + C` |
| 循環切換泡泡 S / M / L | `Ctrl + Shift + S` | `Cmd + Shift + S` |

## 開發與跨平台打包指令

```bash
# 安裝相依套件
npm install

# 啟動開發模式（Vite + Electron）
npm run dev

# 型別檢查與編譯
npm run typecheck
npm run build

# 驗證 FFmpeg MP4 匯出管線
npm run test:ffmpeg

# 跨平台打包（輸出於 release/，檔名皆遵循 <程式名>-<平台名>-<CPU架構> 規範）
npm run pack:linux   # -> release/aqua-luna-linux-x86_64.AppImage
npm run pack:win     # -> release/aqua-luna-windows-x64.exe & aqua-luna-windows-x64-setup.exe
npm run pack:mac     # -> release/aqua-luna-macos-arm64.dmg / x64.dmg
```

## GitHub Actions 雲端自動編譯

本專案已內建 `.github/workflows/build-release.yml`：
- **推送至 `main` 或於 Actions 頁手動觸發**：自動編譯 Linux / Windows / macOS 三平台執行檔，並上傳至 Actions Artifacts 供下載。
- **建立正式 Release**：推送標籤（例如 `git tag v1.0.0 && git push origin v1.0.0`）即自動建立 GitHub Release 並掛載所有平台檔案。

## 完整文件與交接手冊

- [系統架構與設計思路（docs/ARCHITECTURE.md）](docs/ARCHITECTURE.md)
- [統一設計系統與 4 套科技感皮膚規範（docs/DESIGN_SYSTEM.md）](docs/DESIGN_SYSTEM.md)
- [使用者操作手冊（docs/USER_MANUAL.md）](docs/USER_MANUAL.md)
- [工程交接與開發維運指南（docs/HANDOVER_DEV_GUIDE.md）](docs/HANDOVER_DEV_GUIDE.md)
