/**
 * 分頁式詳細設定面板（SettingsPanel）
 *
 * 用途說明：
 * - 提供四大分類設定：
 *   1. 外觀與鏡頭（深淺主題、可改色錄影強調色調色盤、鏡頭裝置、S/M/L 與自訂直徑、圓形/圓角方形、邊框、陰影、鏡像）
 *   2. 音訊混音（麥克風裝置與音量、系統音訊開關與音量、降噪與回音消除）
 *   3. 畫質與輸出（解析度、FPS、位元率、MP4/WebM 格式、輸出資料夾預設桌面、檔名前綴、倒數秒數）
 *   4. 流程與快捷鍵（自動隱藏主視窗、迷你控制列防擷取、自動開啟資料夾、桌面通知、全域快捷鍵自訂與一鍵重設）
 */
import React, { useState } from 'react';
import {
  ArrowCounterClockwise,
  FolderOpen,
  Keyboard,
  Palette,
  SlidersHorizontal,
  SpeakerHigh,
  VideoCamera,
} from '@phosphor-icons/react';
import {
  AppSettings,
  BitrateMode,
  BubbleSizePreset,
  CountdownSeconds,
  FpsPreset,
  OutputFormat,
  ResolutionPreset,
} from '../../electron/types/ipc';
import {
  ACCENT_COLOR_PRESETS,
  BUBBLE_BORDER_PRESETS,
  TECH_SKINS,
} from '../utils/theme';

type SettingsTab = 'camera' | 'audio' | 'output' | 'workflow';

interface SettingsPanelProps {
  settings: AppSettings;
  cameras: MediaDeviceInfo[];
  mics: MediaDeviceInfo[];
  onUpdate: (partial: Partial<AppSettings>) => void;
  onSelectOutputDir: () => void;
  onReset: () => void;
}

/** 通用開關列元件 */
const ToggleRow: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, hint, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 py-1.5 cursor-pointer">
    <div>
      <div className="text-xs font-medium text-fg">{label}</div>
      {hint && <div className="text-[11px] text-fg-muted mt-0.5">{hint}</div>}
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
        checked ? 'bg-primary' : 'bg-border'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  cameras,
  mics,
  onUpdate,
  onSelectOutputDir,
  onReset,
}) => {
  const [tab, setTab] = useState<SettingsTab>('camera');

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ReactNode }> = [
    { id: 'camera', label: '鏡頭與色彩', icon: <Palette size={15} /> },
    { id: 'audio', label: '音訊混音', icon: <SpeakerHigh size={15} /> },
    { id: 'output', label: '畫質與輸出', icon: <SlidersHorizontal size={15} /> },
    { id: 'workflow', label: '流程快捷鍵', icon: <Keyboard size={15} /> },
  ];

  return (
    <aside className="flex flex-col h-full rounded-xl tech-panel overflow-hidden">
      {/* 分頁列 */}
      <div className="grid grid-cols-4 border-b border-border bg-surface-muted/40 p-1 gap-1">
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-[11px] font-medium cursor-pointer transition-all ${
                active
                  ? 'bg-surface text-fg shadow-sm'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 分頁內容區 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* === 分頁 1：鏡頭泡泡與主題色彩 === */}
        {tab === 'camera' && (
          <>
            {/* 4 套可切換科技感介面皮膚 */}
            <div className="space-y-3 pb-3 border-b border-border">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-fg">科技感介面皮膚</span>
                  <span className="text-[10px] font-mono uppercase text-primary">
                    4 套即時切換
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {TECH_SKINS.map((skin) => {
                    const active = (settings.techSkin || 'cyber-cyan') === skin.id;
                    return (
                      <button
                        key={skin.id}
                        type="button"
                        onClick={() => onUpdate({ techSkin: skin.id })}
                        className={`p-2 rounded-xl border text-left cursor-pointer transition-all ${
                          active
                            ? 'border-primary bg-primary/15 tech-primary-glow'
                            : 'border-border bg-surface-muted/60 hover:border-primary/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-semibold text-fg">{skin.name}</span>
                          <span
                            className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                            style={{ backgroundColor: skin.primaryHex }}
                          />
                        </div>
                        <div className="text-[10px] font-mono text-fg-muted mt-0.5 truncate">
                          {skin.code} • {skin.isLight ? '亮色' : '深色'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 錄影強調色（紅色可改色） */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-fg">
                    錄影強調色（指示點 / 錄影鈕 / 區域框線）
                  </span>
                  <span className="text-[11px] font-mono text-fg-muted">
                    {settings.recordingAccentColor.toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center flex-wrap gap-2">
                  {ACCENT_COLOR_PRESETS.map((c) => {
                    const active =
                      settings.recordingAccentColor.toLowerCase() === c.hex.toLowerCase();
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.name}
                        aria-label={`設定錄影強調色為 ${c.name}`}
                        onClick={() => onUpdate({ recordingAccentColor: c.hex })}
                        className={`w-6 h-6 rounded-full cursor-pointer transition-transform ${
                          active ? 'scale-110 ring-2 ring-offset-2 ring-offset-surface ring-primary' : 'hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    );
                  })}
                  <label
                    title="自訂任意 HEX 顏色"
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-surface-muted border border-border text-[11px] text-fg cursor-pointer hover:border-fg-muted/60"
                  >
                    <input
                      type="color"
                      value={settings.recordingAccentColor}
                      onChange={(e) => onUpdate({ recordingAccentColor: e.target.value })}
                      className="w-4 h-4 rounded border-0 bg-transparent cursor-pointer p-0"
                    />
                    <span>自訂色</span>
                  </label>
                </div>
              </div>
            </div>

            {/* 圓形鏡頭泡泡詳細設定 */}
            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-fg">
                <VideoCamera size={15} className="text-primary" />
                <span>圓形鏡頭泡泡設定</span>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-fg-muted">攝影機裝置</label>
                <select
                  value={settings.cameraDeviceId}
                  onChange={(e) => onUpdate({ cameraDeviceId: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-surface-muted border border-border text-fg"
                >
                  <option value="">系統預設攝影機</option>
                  {cameras.map((cam, idx) => (
                    <option key={cam.deviceId} value={cam.deviceId}>
                      {cam.label || `攝影機 ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>

              {/* S / M / L / 自訂尺寸 */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-medium text-fg-muted">泡泡尺寸（S / M / L 縮放）</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'S', label: 'S (160)' },
                      { id: 'M', label: 'M (240)' },
                      { id: 'L', label: 'L (320)' },
                      { id: 'custom', label: '自訂' },
                    ] as Array<{ id: BubbleSizePreset; label: string }>
                  ).map((sz) => (
                    <button
                      key={sz.id}
                      type="button"
                      onClick={() => onUpdate({ bubbleSizePreset: sz.id })}
                      className={`py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer transition-colors ${
                        settings.bubbleSizePreset === sz.id
                          ? 'bg-primary text-white border-primary'
                          : 'bg-surface-muted border-border text-fg hover:border-fg-muted/60'
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
                {settings.bubbleSizePreset === 'custom' && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="range"
                      min={120}
                      max={420}
                      step={4}
                      value={settings.bubbleCustomSize}
                      onChange={(e) =>
                        onUpdate({ bubbleCustomSize: Number(e.target.value) })
                      }
                      className="flex-1 accent-primary cursor-pointer"
                    />
                    <span className="text-xs font-mono tabular-nums text-fg w-12 text-right">
                      {settings.bubbleCustomSize}px
                    </span>
                  </div>
                )}
              </div>

              {/* 外型切換 */}
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-fg">泡泡外型</span>
                <div className="inline-flex p-0.5 rounded-lg bg-surface-muted border border-border/60">
                  <button
                    type="button"
                    onClick={() => onUpdate({ bubbleShape: 'circle' })}
                    className={`px-3 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                      settings.bubbleShape === 'circle'
                        ? 'bg-surface text-fg shadow-sm'
                        : 'text-fg-muted'
                    }`}
                  >
                    正圓形
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdate({ bubbleShape: 'rounded' })}
                    className={`px-3 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                      settings.bubbleShape === 'rounded'
                        ? 'bg-surface text-fg shadow-sm'
                        : 'text-fg-muted'
                    }`}
                  >
                    圓角方形
                  </button>
                </div>
              </div>

              {/* 邊框粗細 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-fg">邊框粗細</span>
                  <span className="font-mono tabular-nums text-fg-muted">
                    {settings.bubbleBorderWidth}px
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  step={1}
                  value={settings.bubbleBorderWidth}
                  onChange={(e) =>
                    onUpdate({ bubbleBorderWidth: Number(e.target.value) })
                  }
                  className="w-full accent-primary cursor-pointer"
                />
              </div>

              {/* 邊框顏色 */}
              <ToggleRow
                label="泡泡邊框同步錄影強調色"
                checked={settings.bubbleBorderSyncAccent}
                onChange={(v) => onUpdate({ bubbleBorderSyncAccent: v })}
              />

              {!settings.bubbleBorderSyncAccent && (
                <div className="flex items-center flex-wrap gap-2">
                  {BUBBLE_BORDER_PRESETS.map((c) => {
                    const active =
                      settings.bubbleBorderColor.toLowerCase() === c.hex.toLowerCase();
                    return (
                      <button
                        key={c.hex}
                        type="button"
                        title={c.name}
                        onClick={() => onUpdate({ bubbleBorderColor: c.hex })}
                        className={`w-5 h-5 rounded-full border border-border cursor-pointer ${
                          active ? 'ring-2 ring-offset-2 ring-offset-surface ring-primary' : ''
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    );
                  })}
                  <input
                    type="color"
                    value={settings.bubbleBorderColor}
                    onChange={(e) => onUpdate({ bubbleBorderColor: e.target.value })}
                    title="自訂泡泡邊框顏色"
                    className="w-6 h-6 rounded border border-border bg-transparent cursor-pointer p-0"
                  />
                </div>
              )}

              <ToggleRow
                label="左右鏡像翻轉"
                checked={settings.bubbleMirror}
                onChange={(v) => onUpdate({ bubbleMirror: v })}
              />
              <ToggleRow
                label="泡泡懸浮陰影"
                checked={settings.bubbleShadow}
                onChange={(v) => onUpdate({ bubbleShadow: v })}
              />
            </div>
          </>
        )}

        {/* === 分頁 2：音訊混音 === */}
        {tab === 'audio' && (
          <div className="space-y-4">
            <ToggleRow
              label="啟用麥克風收音"
              hint="錄製旁白人聲，支援即時增益與降噪"
              checked={settings.micEnabled}
              onChange={(v) => onUpdate({ micEnabled: v })}
            />

            {settings.micEnabled && (
              <div className="space-y-3 pl-2 border-l-2 border-primary/40">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-fg-muted">麥克風裝置</label>
                  <select
                    value={settings.micDeviceId}
                    onChange={(e) => onUpdate({ micDeviceId: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-surface-muted border border-border text-fg"
                  >
                    <option value="">系統預設麥克風</option>
                    {mics.map((m, idx) => (
                      <option key={m.deviceId} value={m.deviceId}>
                        {m.label || `麥克風 ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-fg">麥克風音量增益</span>
                    <span className="font-mono tabular-nums text-fg-muted">
                      {Math.round(settings.micVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={settings.micVolume}
                    onChange={(e) => onUpdate({ micVolume: Number(e.target.value) })}
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>

                <ToggleRow
                  label="背景降噪（Noise Suppression）"
                  checked={settings.noiseSuppression}
                  onChange={(v) => onUpdate({ noiseSuppression: v })}
                />
                <ToggleRow
                  label="回音消除（Echo Cancellation）"
                  checked={settings.echoCancellation}
                  onChange={(v) => onUpdate({ echoCancellation: v })}
                />
              </div>
            )}

            <div className="pt-3 border-t border-border space-y-3">
              <ToggleRow
                label="錄製系統音訊（電腦內部聲音）"
                hint="Win / Linux / macOS 13+ 免裝虛擬音效卡；若環境不支援將自動降級為純麥克風"
                checked={settings.systemAudioEnabled}
                onChange={(v) => onUpdate({ systemAudioEnabled: v })}
              />

              {settings.systemAudioEnabled && (
                <div className="space-y-1 pl-2 border-l-2 border-primary/40">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-fg">系統音訊音量</span>
                    <span className="font-mono tabular-nums text-fg-muted">
                      {Math.round(settings.systemAudioVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={settings.systemAudioVolume}
                    onChange={(e) =>
                      onUpdate({ systemAudioVolume: Number(e.target.value) })
                    }
                    className="w-full accent-primary cursor-pointer"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* === 分頁 3：畫質與輸出 === */}
        {tab === 'output' && (
          <div className="space-y-3.5">
            {/* 解析度 */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-fg">輸出解析度</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'source', label: '原始' },
                    { id: '2160p', label: '4K' },
                    { id: '1080p', label: '1080p' },
                    { id: '720p', label: '720p' },
                  ] as Array<{ id: ResolutionPreset; label: string }>
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onUpdate({ resolution: r.id })}
                    className={`py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                      settings.resolution === r.id
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface-muted border-border text-fg'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* FPS */}
            <div className="space-y-1">
              <label className="text-xs font-medium text-fg">幀率（FPS）</label>
              <div className="grid grid-cols-3 gap-1.5">
                {([24, 30, 60] as FpsPreset[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onUpdate({ fps: f })}
                    className={`py-1.5 rounded-lg text-xs font-mono font-medium border cursor-pointer ${
                      settings.fps === f
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface-muted border-border text-fg'
                    }`}
                  >
                    {f} FPS
                  </button>
                ))}
              </div>
            </div>

            {/* 位元率 */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-fg">畫質位元率</label>
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'standard', label: '標準 5M' },
                    { id: 'high', label: '高畫質 10M' },
                    { id: 'ultra', label: '極致 20M' },
                    { id: 'custom', label: '自訂' },
                  ] as Array<{ id: BitrateMode; label: string }>
                ).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onUpdate({ bitrateMode: b.id })}
                    className={`py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      settings.bitrateMode === b.id
                        ? 'bg-primary text-white border-primary'
                        : 'bg-surface-muted border-border text-fg'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              {settings.bitrateMode === 'custom' && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="range"
                    min={2}
                    max={50}
                    step={1}
                    value={settings.customBitrateMbps}
                    onChange={(e) =>
                      onUpdate({ customBitrateMbps: Number(e.target.value) })
                    }
                    className="flex-1 accent-primary cursor-pointer"
                  />
                  <span className="text-xs font-mono tabular-nums text-fg w-14 text-right">
                    {settings.customBitrateMbps} Mbps
                  </span>
                </div>
              )}
            </div>

            {/* 輸出格式 & 倒數秒數 */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-fg">輸出格式</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['mp4', 'webm'] as OutputFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => onUpdate({ outputFormat: fmt })}
                      className={`py-1.5 rounded-lg text-xs font-mono uppercase font-medium border cursor-pointer ${
                        settings.outputFormat === fmt
                          ? 'bg-primary text-white border-primary'
                          : 'bg-surface-muted border-border text-fg'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-fg">錄影前倒數</label>
                <select
                  value={settings.countdownSeconds}
                  onChange={(e) =>
                    onUpdate({
                      countdownSeconds: Number(e.target.value) as CountdownSeconds,
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-surface-muted border border-border text-fg"
                >
                  <option value={0}>不倒數（立即開始）</option>
                  <option value={3}>3 秒（預設）</option>
                  <option value={5}>5 秒</option>
                  <option value={10}>10 秒</option>
                </select>
              </div>
            </div>

            {/* 輸出資料夾與檔名前綴 */}
            <div className="space-y-1.5 pt-2 border-t border-border">
              <label className="text-xs font-medium text-fg">輸出資料夾（預設直接輸出至桌面）</label>
              <div className="flex items-center gap-2">
                <div
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-mono bg-surface-muted border border-border text-fg-muted truncate"
                  title={settings.outputDir}
                >
                  {settings.outputDir}
                </div>
                <button
                  type="button"
                  onClick={onSelectOutputDir}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-surface-muted hover:bg-border/60 border border-border text-fg cursor-pointer shrink-0"
                >
                  <FolderOpen size={14} />
                  <span>變更</span>
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-fg">檔名前綴</label>
              <input
                type="text"
                value={settings.filenamePrefix}
                onChange={(e) => onUpdate({ filenamePrefix: e.target.value })}
                placeholder="水月留影"
                className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-surface-muted border border-border text-fg"
              />
            </div>
          </div>
        )}

        {/* === 分頁 4：流程與全域快捷鍵 === */}
        {tab === 'workflow' && (
          <div className="space-y-3">
            <ToggleRow
              label="開始錄影時自動隱藏主視窗"
              hint="避免主控台被錄進桌面，結束時會自動重新顯示"
              checked={settings.hideMainOnRecord}
              onChange={(v) => onUpdate({ hideMainOnRecord: v })}
            />
            <ToggleRow
              label="顯示錄影中迷你浮動控制列"
              checked={settings.showFloatingBar}
              onChange={(v) => onUpdate({ showFloatingBar: v })}
            />
            <ToggleRow
              label="迷你控制列啟用防擷取保護"
              hint="支援防擷取的作業系統上不會將控制列錄進影片"
              checked={settings.protectFloatingBarFromCapture}
              onChange={(v) => onUpdate({ protectFloatingBarFromCapture: v })}
            />
            <ToggleRow
              label="匯出完成後發送桌面通知"
              checked={settings.showDesktopNotification}
              onChange={(v) => onUpdate({ showDesktopNotification: v })}
            />
            <ToggleRow
              label="匯出完成後自動開啟所在資料夾"
              checked={settings.openFolderAfterExport}
              onChange={(v) => onUpdate({ openFolderAfterExport: v })}
            />

            {/* 全域快捷鍵自訂 */}
            <div className="pt-3 border-t border-border space-y-2.5">
              <div className="text-xs font-semibold text-fg">全域快捷鍵（Electron 格式）</div>
              {(
                [
                  { key: 'toggleRecord', label: '開始 / 停止錄影' },
                  { key: 'togglePause', label: '暫停 / 繼續錄影' },
                  { key: 'toggleBubble', label: '顯示 / 隱藏鏡頭泡泡' },
                  { key: 'cycleBubbleSize', label: '循環切換 S / M / L' },
                ] as const
              ).map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-2">
                  <span className="text-xs text-fg-muted">{item.label}</span>
                  <input
                    type="text"
                    value={settings.shortcuts[item.key]}
                    onChange={(e) =>
                      onUpdate({
                        shortcuts: {
                          ...settings.shortcuts,
                          [item.key]: e.target.value,
                        },
                      })
                    }
                    className="w-44 px-2 py-1 rounded-md text-[11px] font-mono bg-surface-muted border border-border text-fg text-right"
                  />
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-border">
              <button
                type="button"
                onClick={onReset}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium text-fg-muted hover:text-fg bg-surface-muted hover:bg-border/60 border border-border cursor-pointer transition-colors"
              >
                <ArrowCounterClockwise size={14} />
                <span>重設所有設定為預設值</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
