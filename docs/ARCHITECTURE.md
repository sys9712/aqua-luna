# 水月留影 · Aqua-Luna v1.0.0 系統架構與設計思路（ARCHITECTURE）

本文件記錄「**水月留影 · Aqua-Luna（v1.0.0）**」採用 **Rust + Tauri v2** 的整體系統架構、核心技術選型與關鍵設計決策（ADR），供後續開發與維運團隊快速接手。

---

## 1. 產品定位與架構轉型目標

- **極致輕量**：捨棄動輒 130+ MB 的 Electron + 內建完整版 FFmpeg 捆綁模式，改以 **Rust + Tauri v2** 搭配系統原生 WebView，將安裝包體積壓縮至 **~10–15 MB**、待機記憶體 < 60 MB。
- **高穩定錄影核心**：由 Rust 後端原生驅動跨平台 FFmpeg 擷取與編碼管線，不受不同作業系統 WebView 對瀏覽器 `MediaRecorder` / `getDisplayMedia` 相容性差異影響。
- **統一視覺體驗**：保留 React 18 + Tailwind CSS 打造的 **4 套科技感 HUD 皮膚**與動態可改色錄影強調色系統，並跨 5 個獨立視窗即時同步。

---

## 2. 核心設計決策紀錄（ADR）

| 編號 | 決策主題 | 採用方案 | 設計理由 |
| :--- | :--- | :--- | :--- |
| **ADR-01** | 跨平台桌面框架 | **Rust + Tauri v2 + React 18 + TypeScript** | 原生編譯執行檔極小、啟動迅速、記憶體極低，且原生支援多視窗透明置頂、系統匣、全域快捷鍵與防擷取視窗保護。 |
| **ADR-02** | 螢幕錄影與編碼核心 | **Rust 驅動系統／快取 FFmpeg 管線** | 避免瀏覽器 WebKitGTK / WKWebView 的媒體 API 限制；優先偵測本機 PATH 或 `app_data_dir/bin/` 中的 `ffmpeg`，並以偶數寬高保護濾鏡產出標準 H.264 `yuv420p` + AAC + `faststart` MP4。 |
| **ADR-03** | 暫停／繼續實作方式 | **分段錄製（`seg_000.mkv`...）＋FFmpeg concat 無損合併** | 暫停時以 `q` 指令優雅結束當前分段、繼續時開啟新分段，停止後以 `-f concat -c copy -movflags +faststart` 秒級無損合併為單一 MP4，時間軸 100% 精準不飄移。 |
| **ADR-04** | 跨平台音訊降級保護 | **音訊優先啟動，失敗時自動降級純畫面錄製** | 啟動錄影時若系統音訊／麥克風裝置啟動異常，引擎會於 250ms 內偵測並自動回退純畫面錄製＋顯示溫和提示，絕不中斷使用者錄影流程。 |
| **ADR-05** | 五大視窗協作模式 | **單一 Vite 前端＋Hash 路由＋Rust 事件廣播** | `studio`、`bubble`、`countdown`、`region`、`floating-bar` 共用前端建置產物，透過 `app.emit("settings:changed" / "runtime:changed")` 即時跨視窗同步。 |
| **ADR-06** | 設定與紀錄持久化 | **Rust `serde_json` 原子寫入（`.tmp` → `rename`）** | 儲存於作業系統標準 `app_data_dir`，支援局部 JSON 深度合併與向下相容。 |

---

## 3. 五大視窗與 Rust 核心協作架構

```mermaid
flowchart TD
    Rust["Rust + Tauri v2 核心 (src-tauri)<br/>SettingsStore / RecorderEngine / Tray / GlobalShortcut / WindowManager"]
    Studio["1. 主控制視窗 (#/studio)<br/>顯示器選擇 / 快速開關 / 4 分頁詳細設定 / 最近輸出"]
    Bubble["2. 圓形鏡頭泡泡 (#/bubble)<br/>無邊框透明置頂 / 自由拖曳 / S·M·L 縮放與樣式"]
    Countdown["3. 倒數覆蓋層 (#/countdown)<br/>全螢幕透明滑鼠穿透 / HUD 旋轉倒數環"]
    Region["4. 自訂區域框選 (#/region)<br/>全螢幕遮罩 / 比例鎖定 / HUD 四角準星"]
    Bar["5. 迷你浮動控制列 (#/floating-bar)<br/>等寬計時 / 暫停·繼續 / 停止輸出 / 防擷取保護"]

    Rust <-->|"invoke / emit"| Studio
    Rust <-->|"位置記憶與尺寸同步"| Bubble
    Rust -->|"倒數秒數廣播"| Countdown
    Rust <-->|"回傳實體框選座標"| Region
    Rust <-->|"暫停與停止指令"| Bar
```

---

## 4. 錄影、分段暫停與 MP4 輸出流程

```mermaid
sequenceDiagram
    participant U as 使用者 / 快捷鍵 / 系統匣
    participant R as Rust 核心 (lib.rs)
    participant E as RecorderEngine (FFmpeg)

    U->>R: start_recording()
    R->>U: 廣播 countdown (3→2→1) 顯示倒數 HUD 層
    R->>E: 啟動 seg_000.mkv (x11grab / gdigrab / avfoundation)
    R->>U: 隱藏主視窗 + 顯示防擷取迷你控制列 + 啟動 500ms 計時執行緒
    opt 使用者點擊暫停 / 繼續
        U->>R: toggle_pause_recording()
        R->>E: 寫入 'q' 優雅關閉 seg_000.mkv → 繼續時開啟 seg_001.mkv
    end
    U->>R: stop_recording()
    R->>E: 優雅結束最後分段 → 單段無損封裝或 concat 無損合併為標準 MP4 (+faststart)
    E-->>R: 輸出至桌面並清理暫存目錄 → 寫入 recordings.json
    R->>U: 發送系統桌面通知 + 重新顯示主視窗
```
