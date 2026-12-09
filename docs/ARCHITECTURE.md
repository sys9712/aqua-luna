# 水月留影 · Aqua-Luna 系統架構與設計思路（ARCHITECTURE）

本文件記錄「**水月留影 · Aqua-Luna**」的整體系統架構、核心技術選型與關鍵設計決策（ADR），供後續開發與維運團隊快速接手。

---

## 1. 產品定位與設計目標

打造一款**跨平台（Windows / macOS / Linux）、開箱即用且具備完整詳細設定**的本機桌面螢幕與圓形鏡頭錄影器：
- **核心體驗**：可自由拖曳與 S/M/L 縮放的懸浮圓形鏡頭泡泡、倒數計時覆蓋層、錄影中暫停／繼續、停止即自動輸出標準桌面 MP4。
- **視覺識別**：結合「水月留影」東方禪風「琉璃月輪」圖示與 4 套可即時切換的科技感 HUD 皮膚，且所有錄影強調色（指示點、錄影鈕、區域框線、泡泡邊框）皆支援動態改色。
- **本機優先**：所有錄影、混音、轉檔與設定儲存皆完全在本機執行，不依賴任何雲端服務。

---

## 2. 六大核心設計決策紀錄（ADR）

| 編號 | 決策主題 | 採用方案 | 設計理由 |
| :--- | :--- | :--- | :--- |
| **ADR-01** | 跨平台框架選型 | **Electron + React 18 + TypeScript + Tailwind CSS** | 唯一能在 Win / Mac / Linux 穩定提供無邊框透明置頂泡泡視窗、原生螢幕擷取、系統音訊回環與一致毛玻璃 HUD 渲染的成熟架構。 |
| **ADR-02** | 鏡頭泡泡錄影合成策略 | **全螢幕所見即所得；單一視窗／自訂區域自動離屏 Canvas 合成** | 全螢幕時泡泡本就在桌面上，零額外合成負擔；單一視窗／自訂區域則自動啟動離屏 Canvas 裁切並疊加圓形／圓角鏡頭，絕不漏錄。 |
| **ADR-03** | 跨平台系統音訊策略 | **Electron 原生 `loopback` 優先，不支援時平滑降級純麥克風** | 免安裝虛擬音效驅動；透過 Web Audio API 混合為單一立體聲 AAC 音軌確保所有播放器皆能正常發聲；環境不支援時顯示溫和提示且不中斷錄影。 |
| **ADR-04** | MP4 輸出與轉檔管線 | **分塊串流寫入暫存檔＋FFmpeg 智慧秒級無損封裝優先** | `MediaRecorder` 每秒將二進位區塊寫入磁碟避免記憶體爆滿；停止後若來源為 H.264 直接 `-c:v copy -c:a aac -movflags +faststart` 秒出 MP4，否則自動以 `libx264 -preset veryfast` 轉碼並修正奇數解析度。 |
| **ADR-05** | 錄影中控制形態 | **自動隱藏主視窗＋底部極簡迷你浮動控制列（支援防擷取）** | 保持桌面整潔不穿幫，同時保留暫停／繼續、停止輸出、開關泡泡與拖曳／隱藏控制，並搭配系統匣與全域快捷鍵。 |
| **ADR-06** | 視覺主題與可改色機制 | **4 套科技感 HUD 皮膚＋動態 `--color-recording` Token** | 透過 `data-tech-skin` 與 CSS 變數即時跨 5 個視窗同步換膚，並自動計算動態錄影強調色的 WCAG 對比文字色。 |

---

## 3. 五大視窗協作架構

所有視窗共用同一份 Vite 前端建置產物，透過 URL Hash 路由區分角色，由 `electron/windows/windowManager.ts` 統一生命週期管理與狀態廣播：

```mermaid
flowchart TD
    Main["Electron 主行程 (Main Process)<br/>SettingsStore / RecorderService / TrayService / ShortcutService / WindowManager"]
    Studio["1. 主控制視窗 (#/studio)<br/>來源選擇 / 預覽 / 詳細設定 / CaptureEngine 宿主"]
    Bubble["2. 圓形鏡頭泡泡 (#/bubble)<br/>無邊框透明置頂 / 拖曳 / S·M·L 縮放與樣式"]
    Countdown["3. 倒數覆蓋層 (#/countdown)<br/>全螢幕透明穿透 / HUD 旋轉倒數環"]
    Region["4. 自訂區域框選 (#/region)<br/>全螢幕半透明遮罩 / 比例鎖定 / HUD 四角準星"]
    Bar["5. 迷你浮動控制列 (#/floating-bar)<br/>等寬計時 / 暫停·繼續 / 停止輸出 / 防擷取保護"]

    Main <-->|"IPC 設定與狀態廣播"| Studio
    Main <-->|"IPC 位置與樣式同步"| Bubble
    Main -->|"倒數秒數同步"| Countdown
    Main <-->|"回傳框選座標 RegionRect"| Region
    Main <-->|"控制指令轉發"| Bar
```

---

## 4. 錄影與 MP4 匯出資料流

```mermaid
sequenceDiagram
    participant U as 使用者 / 快捷鍵 / 系統匣
    participant M as Main Process (main.ts)
    participant S as Studio (CaptureEngine)
    participant R as RecorderService (FFmpeg)

    U->>M: 觸發開始錄影
    M->>S: recorder:command ('start')
    S->>M: reportRuntimeState (countdown 3→2→1)
    M-->>U: 顯示倒數 HUD 覆蓋層
    S->>S: 擷取螢幕/系統音訊 + 麥克風混音 + 離屏合成(需要時)
    S->>M: recording:startSession (meta)
    M->>R: 建立暫存寫入串流 (os.tmpdir()/aqua-luna-sessions/)
    S->>M: reportRuntimeState (recording)
    M-->>U: 自動隱藏主視窗 + 顯示迷你浮動控制列
    loop 每 1000ms 分塊
        S->>M: recording:appendChunk (Uint8Array)
        M->>R: 串流寫入暫存檔
    end
    U->>M: 觸發停止輸出
    M->>S: recorder:command ('stop')
    S->>M: recording:finishSession (durationMs)
    M->>R: 關閉串流 → FFmpeg 智慧封裝 / 高速轉碼 MP4 (+faststart)
    R-->>M: 即時回報 exportProgress (0~100%)
    R->>M: 輸出至桌面並清理暫存檔 + 發送桌面通知
    M-->>U: 重新顯示主視窗並更新「最近輸出影片」清單
```

---

## 5. IPC 通道與安全設計

- 嚴格啟用 `contextIsolation: true`、`nodeIntegration: false`。
- 所有跨行程呼叫皆透過 `electron/preload.ts` 的 `contextBridge.exposeInMainWorld('electronAPI', ...)` 暴露，共用型別集中於 `electron/types/ipc.ts`。
- 系統設定以原子寫入（先寫 `.tmp` 再 `rename`）保存於 `app.getPath('userData')/settings.json`，歷史紀錄保存於 `recordings.json`，避免異常斷電造成設定檔損毀。
