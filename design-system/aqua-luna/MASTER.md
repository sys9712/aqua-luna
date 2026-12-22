# Aqua-Luna（水月留影）Design System Master

> **LOGIC:** When building or updating a page, check `design-system/aqua-luna/pages/[page-name].md` first.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Aqua-Luna（水月留影）
**Category:** Desktop Screen & Circular Camera Recorder Studio (Tauri v2 + React + Tailwind CSS)
**Updated:** 2026-12-17

---

## Global Rules

### 1. Multi-Skin HUD Color System

Aqua-Luna supports **4 switchable HUD skins** via `data-tech-skin` on `:root`, plus a **user-customizable recording accent** (`--color-recording`) with automatic WCAG contrast foreground calculation (`getContrastTextColor`).

| Skin ID | Name | Mode | `--color-bg` | `--color-primary` | `--color-text` | `--color-text-muted` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `cyber-cyan` (default) | 賽博青光 (CYBER) | Dark | `#050914` | `#06B6D4` | `#E2F4FF` | `#8AB4D8` |
| `matrix-emerald` | 矩陣終端 (MATRIX) | Dark | `#030A07` | `#10B981` | `#DCFCE7` | `#6EE7B7` |
| `quantum-violet` | 量子紫光 (QUANTUM) | Dark | `#080514` | `#A855F7` | `#F3E8FF` | `#C4B5FD` |
| `titanium-light` | 鈦銀光學 (TITANIUM) | Light | `#EDF2F8` | `#2563EB` | `#0F172A` | `#475569` |

#### Dynamic Recording Accent Tokens
- `--color-recording`: User-selected hex (default `#E11D48` Coral Rose)
- `--color-recording-hover`: 14% darkened variant
- `--color-recording-fg`: `#FFFFFF` or `#0F172A` (auto-computed for ≥ 4.5:1 contrast)
- `--color-recording-glow`: `${accent}66`

---

### 2. Typography

- **Display / Headings:** `'Outfit', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif`
- **Body / UI:** `'Work Sans', 'Noto Sans TC', 'PingFang TC', 'Microsoft JhengHei', sans-serif`
- **Telemetry / Timers / Specs:** `'JetBrains Mono', ui-monospace, SFMono-Regular, monospace` + `.tabular-nums`

---

### 3. Spacing, Radii & Elevation

| Token / Class | Value | Usage |
| :--- | :--- | :--- |
| Panel Radius | `rounded-xl` (`12px`) | `.tech-panel` cards, settings aside |
| Sub-card Radius | `rounded-xl` / `rounded-lg` (`8px–12px`) | Quick controls, monitor cards, recording rows |
| Pill Controls | `rounded-full` | Skin switcher, status telemetry badge, floating bar, toggle switches |
| `.tech-panel` | `backdrop-filter: blur(16px)` + `1px solid var(--color-border)` + inset top highlight | Primary HUD glass container |
| `.tech-primary-glow` | `0 0 18px var(--color-primary-glow)` | Active skin, selected monitor, active tab |
| `.tech-record-glow` | `0 0 22px var(--color-recording-glow)` | Primary record CTA, stop button, live REC dot |

---

### 4. Interaction, Accessibility & Pre-Delivery Checklist

- **Native Semantics:** Always use `<button type="button">` for interactive controls; never clickable `<div>` for actions.
- **State Exposure:** Expose `aria-pressed` on toggle chips/presets, `role="switch"` + `aria-checked` on switches, `role="tablist"` / `role="tab"` + `aria-selected` on tabs, and `aria-expanded` on collapsible panels.
- **Focus Visibility:** Every focusable control uses `2px solid var(--color-ring)` with `outline-offset: 2px` (`:focus-visible`).
- **Contrast:** Maintain ≥ 4.5:1 text contrast on both dark HUD skins and `titanium-light`.
- **Resilient Text & Numbers:** Use `tabular-nums` on all timers, FPS, percentages, and file sizes; use `min-w-0` + `truncate` with `title` for long file paths and device names.
- **Motion:** Smooth `150ms–200ms` transitions; honor `@media (prefers-reduced-motion: reduce)`.
- **Icons:** Use `@phosphor-icons/react` SVG icons consistently (never raw emojis as UI icons).
