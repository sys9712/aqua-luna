# 水月留影 · Aqua-Luna v1.0.0 工程交接與開發維運指南（HANDOVER_DEV_GUIDE）

本文件提供接手工程師完整的 **Rust + Tauri v2（v1.0.0）** 開發環境建置、目錄結構、驗證 SOP 與 GitHub Actions 三平台雲端編譯發佈指南。

---

## 1. 本機開發環境需求

- **Node.js**：v20 LTS 或 v22 LTS（建議 v22）
- **Rust 工具鏈**：透過 [rustup](https://rustup.rs/) 安裝最新 stable（`rustc` + `cargo`）
- **系統相依套件**：
  - **Linux（Ubuntu / Debian）**：
    ```bash
    sudo apt-get update
    sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf build-essential curl wget file libssl-dev libgtk-3-dev
    ```
  - **Windows**：Visual Studio C++ Build Tools + WebView2 Runtime（Windows 10/11 預設內建）
  - **macOS**：Xcode Command Line Tools（`xcode-select --install`）
- **FFmpeg**：用於實際錄影與執行 `npm run test:ffmpeg` 自動化驗證。

### 快速啟動開發環境
```bash
npm install
npm run dev
```

---

## 2. 專案目錄導覽（v1.0.0）

```text
├── build/
│   └── icon.png                        # 512×512 琉璃月輪原始品牌圖示
├── docs/                               # 完整架構、設計系統、使用手冊與交接文件
├── src-tauri/                          # Rust + Tauri v2 原生後端
│   ├── Cargo.toml                      # Rust 相依與 release 極致體積最佳化設定
│   ├── tauri.conf.json                 # Tauri v2 視窗、打包與品牌設定
│   ├── capabilities/default.json       # 五大視窗共用 Tauri v2 安全權限清單
│   ├── icons/                          # 由 `npx tauri icon` 自動產生的全平台圖示
│   └── src/
│       ├── main.rs                     # 執行檔進入點（Windows 隱藏主控台）
│       ├── lib.rs                      # Tauri Builder、AppState 與全部 IPC Commands
│       ├── models.rs                   # 前後端共用 Serde 資料結構（camelCase）
│       ├── settings.rs                 # settings.json / recordings.json 原子讀寫
│       ├── windows.rs                  # 五大視窗建立、透明置頂、拖曳與防擷取保護
│       ├── recorder.rs                 # 跨平台 FFmpeg 分段錄影、無損合併與 MP4 輸出
│       ├── tray.rs                     # 系統匣琉璃月輪圖示與右鍵快捷選單
│       └── shortcuts.rs                # 跨平台全域快捷鍵註冊管理
├── src/                                # React 18 + TypeScript + Tailwind 前端
│   ├── api/bridge.ts                   # Tauri v2 invoke / listen / dialog / opener 橋接層
│   ├── types/app.ts                    # 前端共用型別（對應 models.rs）
│   ├── utils/theme.ts                  # 4 套科技感 HUD 皮膚與動態錄影強調色引擎
│   ├── assets/app-icon.png             # 128×128 主控台標題列圖示
│   ├── pages/                          # 5 大視窗頁面（Studio / Bubble / Countdown / Region / FloatingBar）
│   └── components/                     # SourcePicker / SettingsPanel / RecentRecordings
├── scripts/
│   └── test-ffmpeg-remux.mjs           # FFmpeg MP4 轉檔自動化驗證腳本
└── .github/workflows/build-release.yml # GitHub Actions 三平台雲端自動編譯與 Release
```

---

## 3. 驗證與品質檢查 SOP

```bash
# 1. 前端 TypeScript 嚴格型別檢查
npm run typecheck

# 2. Vite 前端生產建置
npm run build:renderer

# 3. Rust 編譯檢查（於已安裝 Rust 之環境）
cargo check --manifest-path src-tauri/Cargo.toml

# 4. FFmpeg MP4 轉檔與奇數尺寸修正自動化測試
npm run test:ffmpeg
```

---

## 4. 跨平台雲端編譯與發佈（GitHub Actions）

本專案透過 `.github/workflows/build-release.yml` 使用官方 `tauri-apps/tauri-action@v0` 於雲端同時編譯三平台：
- **Linux (`ubuntu-latest`)**：產出 `.AppImage` / `.deb`（約 10～15 MB）
- **Windows (`windows-latest`)**：產出 NSIS `.exe` / `.msi`（約 8～12 MB）
- **macOS (`macos-latest`)**：產出 `aarch64` / `x64` `.dmg`（約 10～15 MB）

### 發佈正式版步驟
```bash
git tag v1.0.0
git push origin v1.0.0
```
GitHub Actions 將自動完成三平台編譯，建立名為 `v1.0.0` 的 GitHub Release，並將所有平台安裝檔附加於 Release 頁面。
