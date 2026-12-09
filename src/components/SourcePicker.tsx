/**
 * 錄影畫面來源選擇元件（SourcePicker）
 *
 * 用途說明：
 * - 提供「全螢幕」、「單一視窗」與「自訂區域」三種錄影模式切換。
 * - 在全螢幕 / 單一視窗模式中載入即時縮圖卡片供點選；在自訂區域模式顯示已框選的座標與像素尺寸，並可一鍵重新框選。
 */
import React from 'react';
import {
  AppWindow,
  ArrowsClockwise,
  CheckCircle,
  Crop,
  Monitor,
} from '@phosphor-icons/react';
import {
  AppSettings,
  CaptureMode,
  CaptureSourceInfo,
} from '../../electron/types/ipc';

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
    { id: 'screen', label: '全螢幕', icon: <Monitor size={16} /> },
    { id: 'window', label: '單一視窗', icon: <AppWindow size={16} /> },
    { id: 'region', label: '自訂區域', icon: <Crop size={16} /> },
  ];

  const filteredSources = sources.filter((s) =>
    settings.captureMode === 'window' ? s.type === 'window' : s.type === 'screen'
  );

  return (
    <section className="rounded-xl tech-panel p-4">
      {/* 標題與模式分段切換 */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="inline-flex items-center p-1 rounded-lg bg-surface-muted border border-border/60">
          {modes.map((m) => {
            const active = settings.captureMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.id === 'region') {
                    onUpdateSettings({ captureMode: 'region' });
                    if (!settings.region) {
                      onOpenRegionSelector();
                    }
                  } else {
                    const first = sources.find((s) => s.type === m.id);
                    onUpdateSettings({
                      captureMode: m.id,
                      selectedSourceId: first ? first.id : settings.selectedSourceId,
                    });
                  }
                }}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-all ${
                  active
                    ? 'bg-surface text-fg shadow-sm'
                    : 'text-fg-muted hover:text-fg'
                }`}
              >
                {m.icon}
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="重新整理畫面來源"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-fg-muted hover:text-fg hover:bg-surface-muted cursor-pointer transition-colors"
        >
          <ArrowsClockwise size={14} className={loading ? 'animate-spin' : ''} />
          <span>重新整理</span>
        </button>
      </div>

      {/* 自訂區域模式內容 */}
      {settings.captureMode === 'region' ? (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-surface-muted/70 border border-dashed border-recording/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-recording/15 text-recording flex items-center justify-center shrink-0">
              <Crop size={22} weight="duotone" />
            </div>
            <div>
              <p className="text-sm font-semibold text-fg">
                {settings.region
                  ? `已選取自訂區域：${settings.region.width} × ${settings.region.height} px`
                  : '尚未框選錄影區域'}
              </p>
              <p className="text-xs text-fg-muted mt-0.5">
                {settings.region
                  ? `起點座標 (${settings.region.x}, ${settings.region.y})，錄影時將自動離屏裁切並疊加鏡頭泡泡`
                  : '點擊右側按鈕展開全螢幕框選器，支援自由或 16:9 / 9:16 / 1:1 比例'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenRegionSelector}
            className="px-4 py-2 rounded-lg text-xs font-semibold bg-recording hover:bg-recording-hover text-recording-fg cursor-pointer transition-colors shrink-0"
          >
            {settings.region ? '重新框選範圍' : '開始框選範圍'}
          </button>
        </div>
      ) : (
        /* 全螢幕或單一視窗縮圖卡片清單 */
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[210px] overflow-y-auto pr-1">
          {filteredSources.length === 0 ? (
            <div className="col-span-full py-8 text-center text-xs text-fg-muted">
              {loading ? '正在掃描螢幕與視窗...' : '未偵測到可用畫面來源，請點擊右上角重新整理'}
            </div>
          ) : (
            filteredSources.map((src) => {
              const selected =
                settings.selectedSourceId === src.id ||
                (!settings.selectedSourceId && filteredSources[0]?.id === src.id);
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onUpdateSettings({ selectedSourceId: src.id })}
                  className={`group relative flex flex-col rounded-xl overflow-hidden border text-left cursor-pointer transition-all ${
                    selected
                      ? 'border-primary ring-2 ring-primary/30 bg-primary/5'
                      : 'border-border bg-surface-muted/40 hover:border-fg-muted/50'
                  }`}
                >
                  <div className="relative aspect-video w-full bg-slate-900 overflow-hidden">
                    <img
                      src={src.thumbnailDataUrl}
                      alt={src.name}
                      className="w-full h-full object-cover"
                    />
                    {selected && (
                      <div className="absolute top-1.5 right-1.5 rounded-full bg-surface text-primary shadow-sm">
                        <CheckCircle size={18} weight="fill" />
                      </div>
                    )}
                  </div>
                  <div className="px-2.5 py-2 flex items-center justify-between gap-1">
                    <span className="text-xs font-medium text-fg truncate" title={src.name}>
                      {src.name}
                    </span>
                    {src.width && src.height && (
                      <span className="text-[10px] font-mono text-fg-muted shrink-0">
                        {src.width}×{src.height}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
