# 水月留影 · Aqua-Luna 工程交接與開發維運手冊（HANDOVER_DEV_GUIDE）

本文件提供接手開發者完整的環境建置、程式碼導覽、自動化測試、跨平台打包 SOP 與已知注意事項。

---

## 1. 開發環境需求

- **Node.js**：建議 v20 LTS 或 v22+（本專案已於 Node v26.14.0 驗證通過）
- **npm**：v10+
- **FFmpeg**：專案已透過 `ffmpeg-static` 內建，本機安裝系統 `ffmpeg` / `ffprobe` 可額外輔助執行自動化驗證腳本。
- **Python 3**（選用）：僅於需要重新透過 `scripts/generate-icon.py` 產生佔位圖示時使用（現行正式圖示為 `build/icon.png`）。

### 快速啟動開發環境
```bash
git clone <your-private-repo-url>
cd <repo-dir>
npm install
npm run dev
```

> **Node v26 安裝 Electron 注意事項**：若在 Node v26 環境下執行 `npm install` 時發現 `node_modules/electron/path.txt` 遺漏（因上游 `extract-zip` 相容性），可手動從 `~/.cache/electron/` 解壓縮 `electron-v33.*.zip` 至 `node_modules/electron/dist` 並寫入 `printf "electron" > node_modules/electron/path.txt`。

---

## 2. 專案目錄導覽

```text
├── build/
│   └── icon.png                       # 512×512 正式品牌圖示（琉璃月輪紅點版）
├── docs/                              # 完整架構、設計系統、使用手冊與交接文件
├── electron/
│   ├── main.ts                        # Electron 主行程進入點、IPC 註冊、權限與 DisplayMedia 處理
│   ├── preload.ts                     # contextBridge 安全 API 橋接層
│   ├── types/ipc.ts                   # 主行程與渲染行程共用 TypeScript 型別
│   ├── windows/windowManager.ts       # 5 大視窗建立、拖曳、縮放、位置記憶與事件廣播
│   └── services/
│       ├── settingsStore.ts           # settings.json / recordings.json 原子讀寫持久化
│       ├── recorderService.ts         # 分塊串流寫檔 + FFmpeg 智慧封裝/轉碼服務
│       ├── trayService.ts             # 系統匣常駐圖示（asarUnpack 路徑解析）與右鍵選單
│       └── shortcutService.ts         # 跨平台全域快捷鍵管理
├── src/
│   ├── main.tsx                       # Hash 路由分發 5 種視窗
│   ├── index.css                      # 4 套科技感 HUD 皮膚 Token 與共用視覺特效
│   ├── assets/app-icon.png            # 128×128 主控台標題列品牌圖示
│   ├── utils/theme.ts                 # 主題切換、動態錄影強調色亮度對比計算與格式化工具
│   ├── engine/
│   │   ├── audioMixer.ts              # Web Audio API 雙軌混音器與即時音量偵測
│   │   └── captureEngine.ts           # 螢幕/區域擷取、離屏 Canvas 合成與 MediaRecorder 控管
│   ├── pages/
│   │   ├── StudioPage.tsx             # 主控制視窗
│   │   ├── BubblePage.tsx             # 圓形鏡頭泡泡視窗
│   │   ├── CountdownPage.tsx          # 全螢幕 HUD 倒數覆蓋層
│   │   ├── RegionSelectorPage.tsx     # 自訂區域框選視窗
│   │   └── FloatingBarPage.tsx        # 錄影中迷你浮動控制列
│   └── components/
│       ├── SourcePicker.tsx           # 全螢幕 / 視窗 / 自訂區域選擇卡片
│       ├── SettingsPanel.tsx          # 4 分頁式詳細設定面板
│       └── RecentRecordings.tsx       # 最近輸出影片清單
├── scripts/
│   └── test-ffmpeg-remux.mjs          # FFmpeg MP4 轉檔與奇數解析度修正自動化驗證腳本
├── electron-builder.yml               # Win / Mac / Linux 跨平台打包設定
└── package.json                       # 開發、驗證與跨平台打包腳本
```

---

## 3. 驗證與品質檢查 SOP

每次修改程式碼後，請依序執行以下指令確認零錯誤：

```bash
# 1. 前後端 TypeScript 嚴格型別檢查
npm run typecheck

# 2. 編譯 Vite 前端與 Electron 主行程
npm run build

# 3. 執行 FFmpeg 轉檔管線自動化測試（含奇數尺寸 641x361 自動修正為偶數 H.264 + AAC 驗證）
npm run test:ffmpeg
```

---

## 4. 跨平台打包與命名規範

所有產出檔案皆遵循 `<程式名>-<平台名>-<CPU架構>.<副檔名>` 命名規範，輸出於 `release/`：

```bash
# Linux x86_64 AppImage（已實機驗證）
npm run pack:linux   # -> release/aqua-luna-linux-x86_64.AppImage

# Windows x64（建議於 Windows 環境或 Wine 環境建置）
npm run pack:win     # -> release/aqua-luna-windows-x64.exe

# macOS arm64 / x64（需於 macOS 環境建置與簽章公證）
npm run pack:mac     # -> release/aqua-luna-macos-arm64.dmg / aqua-luna-macos-x64.dmg
```

### 打包關鍵設定提醒（`electron-builder.yml`）
- `asarUnpack` 必須保留 `**/node_modules/ffmpeg-static/**` 與 `build/icon.png`：
  - `ffmpeg-static` 為原生執行檔，不可留在 asar 壓縮包內執行。
  - `build/icon.png` 解包後可確保 Linux AppIndicator 系統匣與視窗圖示在 AppImage 內穩定顯示。

---

## 5. 未來演進方向參考

若未來有「極致輕量（< 20 MB）與低記憶體（< 80 MB）」需求，建議演進路線為 **Rust + Tauri v2**：
- 前端 `src/` 的 React 元件與 4 套科技感 HUD 皮膚可直接沿用。
- 後端擷取管線改由 Rust 依平台對接原生硬體加速擷取（Windows `windows-capture` / WASAPI、macOS `ScreenCaptureKit`、Linux `PipeWire` / X11）。
