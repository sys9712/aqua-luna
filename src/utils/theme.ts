/**
 * 主題、動態錄影強調色與格式化工具模組（theme.ts）
 *
 * 用途說明：
 * - 依據使用者設定即時切換「淺色 / 深色 / 跟隨系統」主題。
 * - 將使用者自訂的「錄影強調色（recordingAccentColor）」動態寫入 CSS 變數
 *   `--color-recording`、`--color-recording-hover` 與 `--color-recording-fg`，
 *   自動計算最佳對比文字色（確保 WCAG AA 可讀性），實現全介面「紅色可改色」。
 */
import { AppSettings, TechSkin } from '../../electron/types/ipc';

/** 4 套可切換的科技感視覺皮膚定義 */
export const TECH_SKINS: Array<{
  id: TechSkin;
  name: string;
  code: string;
  description: string;
  primaryHex: string;
  bgHex: string;
  isLight: boolean;
}> = [
  {
    id: 'cyber-cyan',
    name: '賽博青光',
    code: 'CYBER',
    description: '深邃太空藍＋電光青 HUD 網格',
    primaryHex: '#06B6D4',
    bgHex: '#050914',
    isLight: false,
  },
  {
    id: 'matrix-emerald',
    name: '矩陣終端',
    code: 'MATRIX',
    description: '極致終端黑＋螢光翡翠核心',
    primaryHex: '#10B981',
    bgHex: '#040C08',
    isLight: false,
  },
  {
    id: 'quantum-violet',
    name: '量子紫光',
    code: 'QUANTUM',
    description: '星際深紫＋量子霓虹光暈',
    primaryHex: '#A855F7',
    bgHex: '#090616',
    isLight: false,
  },
  {
    id: 'titanium-light',
    name: '鈦銀光學',
    code: 'TITANIUM',
    description: '未來實驗室白銀＋精密藍圖線',
    primaryHex: '#2563EB',
    bgHex: '#EEF3F9',
    isLight: true,
  },
];

/** 內建高對比錄影強調色票清單 */
export const ACCENT_COLOR_PRESETS: Array<{ name: string; hex: string }> = [
  { name: '珊瑚紅（預設）', hex: '#E11D48' },
  { name: '電光藍', hex: '#2563EB' },
  { name: '翡翠綠', hex: '#059669' },
  { name: '琥珀橘', hex: '#D97706' },
  { name: '霓虹紫', hex: '#7C3AED' },
  { name: '櫻花粉', hex: '#DB2777' },
];

/** 內建鏡頭泡泡邊框色票清單 */
export const BUBBLE_BORDER_PRESETS: Array<{ name: string; hex: string }> = [
  { name: '純白', hex: '#FFFFFF' },
  { name: '極致黑', hex: '#0F172A' },
  { name: '靛藍', hex: '#6366F1' },
  { name: '珊瑚紅', hex: '#E11D48' },
  { name: '翡翠綠', hex: '#10B981' },
  { name: '琥珀金', hex: '#F59E0B' },
];

/** 將 #RRGGBB 解析為 RGB 數值 */
function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return [225, 29, 72]; // 預設回退 #E11D48
}

/** 計算比原色暗指定比例的 Hover 色碼 */
function darkenHex(hex: string, factor = 0.14): string {
  const [r, g, b] = parseHexColor(hex);
  const toHex = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * (1 - factor))))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** 依相對亮度自動決定前景文字色（深色背景配白字、淺色背景配深石板色字） */
export function getContrastTextColor(hex: string): '#FFFFFF' | '#0F172A' {
  const [r, g, b] = parseHexColor(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
}

/** 套用科技感視覺皮膚、深淺色模式與動態錄影強調色至根節點 */
export function applyThemeFromSettings(settings: AppSettings): void {
  const root = document.documentElement;
  const skin: TechSkin = settings.techSkin || 'cyber-cyan';
  const skinMeta = TECH_SKINS.find((s) => s.id === skin) ?? TECH_SKINS[0];

  root.setAttribute('data-tech-skin', skinMeta.id);
  root.classList.toggle('dark', !skinMeta.isLight);

  const accent = /^#[0-9a-fA-F]{6}$/.test(settings.recordingAccentColor)
    ? settings.recordingAccentColor
    : '#E11D48';

  root.style.setProperty('--color-recording', accent);
  root.style.setProperty('--color-recording-hover', darkenHex(accent, 0.14));
  root.style.setProperty('--color-recording-fg', getContrastTextColor(accent));
  root.style.setProperty('--color-recording-glow', `${accent}66`);
}

/** 將毫秒數格式化為 HH:MM:SS 或 MM:SS */
export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/** 將位元組數格式化為人類可讀大小（KB / MB / GB） */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
