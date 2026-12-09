/**
 * Tailwind CSS 主題與語意 Token 設定檔
 *
 * 用途說明：
 * - 將 design_system.md 定義的 CSS 變數對應為 Tailwind Utility Class，
 *   統一驅動深色/淺色雙主題與可動態改色的錄影強調色（--color-recording）。
 */
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        display: ['Outfit', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', 'sans-serif'],
        sans: ['Work Sans', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        bg: 'var(--color-bg)',
        surface: 'var(--color-surface)',
        'surface-muted': 'var(--color-surface-muted)',
        fg: 'var(--color-text)',
        'fg-muted': 'var(--color-text-muted)',
        border: 'var(--color-border)',
        primary: 'var(--color-primary)',
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        recording: 'var(--color-recording)',
        'recording-hover': 'var(--color-recording-hover)',
        'recording-fg': 'var(--color-recording-fg)',
      },
      boxShadow: {
        soft: '0 1px 3px rgba(15, 23, 42, 0.06), 0 4px 12px rgba(15, 23, 42, 0.04)',
        floating: '0 12px 32px rgba(15, 23, 42, 0.28)',
      },
    },
  },
  plugins: [],
};
