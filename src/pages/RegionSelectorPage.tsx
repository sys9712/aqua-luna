/**
 * 自訂錄影區域框選覆蓋層（RegionSelectorPage）
 *
 * 用途說明：
 * - 展開全螢幕半透明遮罩，讓使用者以滑鼠拖曳框選任意錄影範圍。
 * - 即時顯示選取範圍的寬高像素（W × H px）並支援常見比例快捷鍵（自由 / 16:9 / 9:16 / 1:1）。
 * - 框選虛線與確認按鈕皆採用使用者自訂的 `--color-recording` 強調色。
 */
import React, { useEffect, useState } from 'react';
import { Check, Crop, X } from '@phosphor-icons/react';
import { appBridge } from '../api/bridge';
import { applyThemeFromSettings } from '../utils/theme';

type AspectMode = 'free' | '16:9' | '9:16' | '1:1';

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const RegionSelectorPage: React.FC = () => {
  const [aspect, setAspect] = useState<AspectMode>('free');
  const [dragging, setDragging] = useState(false);
  const [origin, setOrigin] = useState<{ x: number; y: number } | null>(null);
  const [box, setBox] = useState<Box | null>(null);

  useEffect(() => {
    appBridge.getSettings().then((s) => {
      applyThemeFromSettings(s);
      if (s.region) {
        setBox({
          x: s.region.x,
          y: s.region.y,
          width: s.region.width,
          height: s.region.height,
        });
      }
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        appBridge.cancelRegionSelection();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  /** 依據目前比例鎖定模式計算框選矩形 */
  const computeBox = (startX: number, startY: number, curX: number, curY: number): Box => {
    let dx = curX - startX;
    let dy = curY - startY;

    if (aspect !== 'free') {
      const ratio =
        aspect === '16:9' ? 16 / 9 : aspect === '9:16' ? 9 / 16 : 1;
      const absW = Math.abs(dx);
      const targetH = Math.round(absW / ratio);
      dy = dy >= 0 ? targetH : -targetH;
    }

    return {
      x: Math.round(dx >= 0 ? startX : startX + dx),
      y: Math.round(dy >= 0 ? startY : startY + dy),
      width: Math.max(1, Math.round(Math.abs(dx))),
      height: Math.max(1, Math.round(Math.abs(dy))),
    };
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setDragging(true);
    setOrigin({ x: e.clientX, y: e.clientY });
    setBox({ x: e.clientX, y: e.clientY, width: 1, height: 1 });
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragging || !origin) return;
    setBox(computeBox(origin.x, origin.y, e.clientX, e.clientY));
  };

  const handleMouseUp = () => {
    setDragging(false);
  };

  const handleConfirm = async () => {
    if (!box || box.width < 60 || box.height < 60) return;
    const bounds = await appBridge.getPrimaryDisplayBounds();
    await appBridge.confirmRegionSelection({
      x: Math.round(bounds.x + box.x),
      y: Math.round(bounds.y + box.y),
      width: box.width,
      height: box.height,
      scaleFactor: bounds.scaleFactor || window.devicePixelRatio || 1,
    });
  };

  return (
    <div
      className="relative w-screen h-screen bg-slate-950/55 cursor-crosshair select-none overflow-hidden"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* 頂部科技感 HUD 操作提示與比例快捷膠囊 */}
      <div className="fixed top-5 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2 rounded-full tech-panel text-fg">
        <Crop size={18} className="text-recording" />
        <span className="text-xs font-medium">拖曳框選錄影區域（按 Esc 取消）</span>
        <div className="w-px h-4 bg-border mx-1" />
        {(['free', '16:9', '9:16', '1:1'] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setAspect(mode)}
            className={`px-2.5 py-1 rounded-full text-xs font-mono font-medium cursor-pointer transition-colors ${
              aspect === mode
                ? 'bg-recording text-recording-fg tech-record-glow'
                : 'text-fg-muted hover:text-fg hover:bg-surface-muted'
            }`}
          >
            {mode === 'free' ? '自由' : mode}
          </button>
        ))}
      </div>

      {/* 框選區域高亮顯示（科技感 HUD 四角準星 + 虛線外框） */}
      {box && box.width > 4 && box.height > 4 && (
        <div
          className="fixed pointer-events-none z-10 border-2 border-dashed border-recording"
          style={{
            left: `${box.x}px`,
            top: `${box.y}px`,
            width: `${box.width}px`,
            height: `${box.height}px`,
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.52)',
          }}
        >
          {/* 四角 HUD 準星標記 */}
          <span className="absolute -top-1 -left-1 w-3.5 h-3.5 border-t-2 border-l-2 border-primary" />
          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 border-t-2 border-r-2 border-primary" />
          <span className="absolute -bottom-1 -left-1 w-3.5 h-3.5 border-b-2 border-l-2 border-primary" />
          <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 border-b-2 border-r-2 border-primary" />

          {/* 即時尺寸標籤 */}
          <div className="absolute -top-9 left-0 px-2.5 py-1 rounded-md tech-panel text-fg text-xs font-mono tabular-nums">
            HUD REGION // {box.width} × {box.height} px
          </div>
        </div>
      )}

      {/* 底部確認 / 取消操作列 */}
      <div className="fixed bottom-8 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2.5 rounded-full tech-panel">
        <button
          type="button"
          onClick={() => appBridge.cancelRegionSelection()}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium text-fg-muted hover:text-fg hover:bg-surface-muted cursor-pointer transition-colors"
        >
          <X size={15} weight="bold" />
          取消
        </button>
        <button
          type="button"
          disabled={!box || box.width < 60 || box.height < 60}
          onClick={handleConfirm}
          className="flex items-center gap-1.5 px-5 py-1.5 rounded-full text-xs font-semibold bg-recording hover:bg-recording-hover text-recording-fg tech-record-glow disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <Check size={15} weight="bold" />
          確認錄影範圍
        </button>
      </div>
    </div>
  );
};
