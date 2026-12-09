# 水月留影 · Aqua-Luna 統一設計系統規範（DESIGN_SYSTEM）

本規範以 `ui-ux-pro-max` 設計原則為基底，結合「水月留影」東方禪風品牌識別與 4 套可切換科技感 HUD 皮膚，作為全專案 5 個視窗的唯一視覺規範來源。

---

## 1. 品牌識別與圖示

- **品牌名稱**：水月留影 · Aqua-Luna
- **品牌圖示**：**琉璃月輪（左上紅點版）**
  - 磨砂琉璃圓球象徵「明月」與「圓形鏡頭泡泡」，外圍青藍圓相（Ensō）筆觸光環象徵「科技 HUD」，下方暗夜水波映月，左上角點綴溫潤發光的硃砂紅點（`#E11D48`）同時呼應傳統落款與錄影指示燈。
  - 檔案位置：`build/icon.png`（512×512，供主視窗、系統匣常駐圖示與跨平台打包使用）、`src/assets/app-icon.png`（128×128，供主控台標題列顯示）。
- **功能圖示庫**：全專案統一使用 **`@phosphor-icons/react`** 向量圖示，嚴禁以 Emoji 取代介面圖示。

---

## 2. 四套可即時切換科技感 HUD 皮膚

透過 `<html data-tech-skin="...">` 驅動，五個視窗同步變換：

| 皮膚代號 | 名稱 | 主互動色 (`--color-primary`) | 畫布底色 (`--color-bg`) | 視覺特色 |
| :--- | :--- | :--- | :--- | :--- |
| `cyber-cyan` | **賽博青光（CYBER）**（預設） | `#06B6D4` | `#050914` | 深邃太空藍＋電光青 HUD 精密藍圖網格與霓虹光暈 |
| `matrix-emerald` | **矩陣終端（MATRIX）** | `#10B981` | `#030A07` | 極致終端黑＋螢光翡翠核心光柵 |
| `quantum-violet` | **量子紫光（QUANTUM）** | `#A855F7` | `#080514` | 星際深紫＋量子霓虹紫光玻璃擬態 |
| `titanium-light` | **鈦銀光學（TITANIUM）** | `#2563EB` | `#EDF2F8` | 未來實驗室白銀＋鈷藍精密藍圖線（日間亮色科技風） |

---

## 3. 動態可改色錄影強調系統（`--color-recording`）

所有傳統「紅色」錄影視覺元素（錄影按鈕、錄影脈衝點、自訂區域虛線框、倒數外環與可選同步的鏡頭泡泡邊框）皆由動態 CSS 變數控制：
- `--color-recording`：使用者選定之 HEX 色碼（預設珊瑚紅 `#E11D48`）
- `--color-recording-hover`：自動調暗 14% 作為 Hover 回饋色
- `--color-recording-fg`：依相對亮度自動計算 `#FFFFFF` 或 `#0F172A`，確保按鈕文字對比度符合 WCAG AA
- `--color-recording-glow`：自動套用 40% 透明度發光光暈

**內建 6 組高對比色票**：珊瑚紅 `#E11D48`、電光藍 `#2563EB`、翡翠綠 `#059669`、琥珀橘 `#D97706`、霓虹紫 `#7C3AED`、櫻花粉 `#DB2777`，並支援原生 `<input type="color">` 自訂任意 HEX 色碼。

---

## 4. 字體、排版與動效規範

- **標題與大字計時**：`'Outfit', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif`
- **介面內文**：`'Work Sans', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif`
- **遙測數值／時間碼／解析度／快捷鍵**：`'JetBrains Mono', ui-monospace, monospace` 搭配 `font-variant-numeric: tabular-nums`（確保計時器數字跳動不位移）。
- **無障礙與減弱動態**：所有互動元件皆具鍵盤 `focus-visible` 外框環與 `aria-label`，並支援 `@media (prefers-reduced-motion: reduce)` 自動停用動畫。
