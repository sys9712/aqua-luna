/**
 * 錄影畫面來源選擇元件（SourcePicker — Tauri v2 版）
 *
 * 用途說明：
 * - 提供「全螢幕（多螢幕切換）」與「自訂框選區域」兩種原生高穩定錄影模式。
 * - 在全螢幕模式列出 Tauri 原生偵測到的所有顯示器解析度與座標；在自訂區域模式顯示框選範圍並可一鍵重新框選。
 */
import React from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  Crop,
  Monitor,
} from '@phosphor-icons/react';
import {
  AppSettings,
  CaptureMode,
  CaptureSourceInfo,
} from '../types/app';

interface SourcePickerProps {
  settings: AppSettings;
  sources: CaptureSourceInfo[];
  loading: boolean;
  onRefresh: () => void;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  onOpenRegionSelector: () => void;
}

export const SourcePicker: React.FC<SourcePickerProps> = ({
  settings,
  sources,
  loading,
  onRefresh,
  onUpdateSettings,
  onOpenRegionSelector,
}) => {
  const modes: Array<{ id: CaptureMode; label: string; icon: React.ReactNode }> = [
    { id: 'screen', label: '全螢幕顯示器', icon: <Monitor size={16} /> },
    { id: 'region', label: '自訂區域', icon: <Crop size={16} /> },
  ];

  return (
    <section className="rounded-xl tech-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-[10px] font-mono uppercase tracking-widest text-fg-muted hidden sm:inline">
            擷取來源
          </span>
          <div
            className="inline-flex items-center p-1 rounded-lg bg-surface-muted border border-border/60"
            role="group"
            aria-label="選擇擷取模式"
          >
            {modes.map((m) => {
              const active = settings.captureMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    if (m.id === 'region') {
                      onUpdateSettings({ captureMode: 'region' });
                      if (!settings.region) {
                        onOpenRegionSelector();
                      }
                    } else {
                      const first = sources[0];
                      onUpdateSettings({
                        captureMode: 'screen',
                        selectedSourceId: first ? first.id : settings.selectedSourceId,
                      });
                    }
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-all duration-150 ${
                    active
                      ? 'bg-surface text-fg shadow-sm border border-primary/30'
                      : 'text-fg-muted hover:text-fg border border-transparent'
                  }`}
                >
                  {m.icon}
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="重新整理顯示器來源"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-fg-muted hover:text-fg hover:bg-surface-muted border border-transparent hover:border-border cursor-pointer transition-colors duration-150 disabled:opacity-50"
        >
          <ArrowsClockwise size={14} className={loading ? 'animate-spin' : ''} />
          <span>重新掃描</span>
        </button>
      </div>

      {settings.captureMode === 'region' ? (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-surface-muted/70 border border-dashed border-recording/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-recording/15 text-recording flex items-center justify-center shrink-0">
              <Crop size={22} weight="duotone" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-fg tabular-nums">
                {settings.region
                  ? `已選取自訂區域：${settings.region.width} × ${settings.region.height} px`
                  : '尚未框選錄影區域'}
              </p>
              <p className="text-xs text-fg-muted mt-0.5 truncate">
                {settings.region
                  ? `起點座標 (${settings.region.x}, ${settings.region.y})，由 Rust 原生管線精準擷取`
                  : '點擊右側按鈕展開全螢幕 HUD 框選器，支援自由或 16:9 / 9:16 / 1:1 比例'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenRegionSelector}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-recording hover:bg-recording-hover text-recording-fg tech-record-glow cursor-pointer transition-all duration-150 shrink-0"
          >
            {settings.region ? '重新框選範圍' : '開始框選範圍'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {sources.length === 0 ? (
            <div className="col-span-full py-6 text-center text-xs text-fg-muted">
              {loading ? '正在偵測顯示器...' : '未偵測到顯示器，請點擊右上角重新掃描'}
            </div>
          ) : (
            sources.map((src, idx) => {
              const selected =
                settings.selectedSourceId === src.id ||
                (!settings.selectedSourceId && idx === 0);
              return (
                <button
                  key={src.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onUpdateSettings({ selectedSourceId: src.id })}
                  className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left cursor-pointer transition-all duration-150 ${
                    selected
                      ? 'border-primary bg-primary/15 tech-primary-glow'
                      : 'border-border bg-surface-muted/50 hover:border-primary/50 hover:bg-surface-muted/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        selected ? 'bg-primary text-white' : 'bg-surface text-fg-muted border border-border/60'
                      }`}
                    >
                      <Monitor size={20} weight="duotone" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-fg truncate" title={src.name}>
                          {src.name || `顯示器 ${idx + 1}`}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-fg-muted mt-0.5">
                        {src.width && src.height ? `${src.width} × ${src.height} px` : '全螢幕'}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <CheckCircle size={18} weight="fill" className="text-primary shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
