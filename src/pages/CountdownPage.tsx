/**
 * 全螢幕透明倒數計時覆蓋層（CountdownPage）
 *
 * 用途說明：
 * - 在錄影開始前於螢幕中央呈現醒目且不阻擋滑鼠事件的 3-2-1 倒數動畫。
 * - 外環顏色自動套用使用者設定的 `--color-recording`（可改色）。
 */
import React, { useEffect, useState } from 'react';
import { RecordingRuntimeState } from '../../electron/types/ipc';
import { applyThemeFromSettings } from '../utils/theme';

export const CountdownPage: React.FC = () => {
  const [remaining, setRemaining] = useState<number>(3);

  useEffect(() => {
    window.electronAPI.getSettings().then(applyThemeFromSettings);
    window.electronAPI.getRuntimeState().then((st) => {
      if (st.countdownRemaining > 0) setRemaining(st.countdownRemaining);
    });

    const unsubSettings = window.electronAPI.onSettingsChanged(applyThemeFromSettings);
    const unsubRuntime = window.electronAPI.onRuntimeStateChanged(
      (st: RecordingRuntimeState) => {
        if (st.countdownRemaining > 0) {
          setRemaining(st.countdownRemaining);
        }
      }
    );

    return () => {
      unsubSettings();
      unsubRuntime();
    };
  }, []);

  return (
    <div className="w-screen h-screen flex items-center justify-center bg-transparent pointer-events-none select-none">
      <div className="relative flex items-center justify-center w-64 h-64">
        {/* 科技感旋轉分段 HUD 外環 */}
        <div
          className="absolute inset-0 rounded-full border-2 border-dashed border-primary/70 animate-hud-spin"
        />
        <div className="relative flex flex-col items-center justify-center w-52 h-52 rounded-full tech-panel border-4 border-recording tech-record-glow">
          <span
            key={remaining}
            className="font-display font-bold text-[108px] leading-none text-fg tabular-nums drop-shadow-md"
          >
            {remaining}
          </span>
          <span className="mt-1 text-[11px] font-mono font-semibold tracking-widest text-primary uppercase">
            REC INIT // T-{remaining}
          </span>
        </div>
      </div>
    </div>
  );
};
