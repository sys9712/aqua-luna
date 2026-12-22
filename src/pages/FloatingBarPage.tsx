/**
 * 錄影中迷你浮動控制列（FloatingBarPage）
 *
 * 用途說明：
 * - 錄影期間常駐於螢幕底部中央（可自由拖曳或隱藏），提供即時錄影計時、
 *   暫停/繼續、停止並直接輸出桌面 MP4、以及開關圓形鏡頭泡泡。
 * - 錄影狀態指示點與停止按鈕皆套用使用者自訂的 `--color-recording`（可改色）。
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  DotsSixVertical,
  EyeSlash,
  Pause,
  Play,
  Stop,
  VideoCamera,
  VideoCameraSlash,
} from '@phosphor-icons/react';
import { AppSettings, RecordingRuntimeState } from '../types/app';
import { appBridge } from '../api/bridge';
import { applyThemeFromSettings, formatDuration } from '../utils/theme';

export const FloatingBarPage: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [runtime, setRuntime] = useState<RecordingRuntimeState>({
    status: 'recording',
    countdownRemaining: 0,
    elapsedMs: 0,
    exportProgress: 0,
    noticeMessage: null,
    lastRecord: null,
  });

  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    appBridge.getSettings().then((s) => {
      setSettings(s);
      applyThemeFromSettings(s);
    });
    appBridge.getRuntimeState().then(setRuntime);

    const unsubSettings = appBridge.onSettingsChanged((s) => {
      setSettings(s);
      applyThemeFromSettings(s);
    });
    const unsubRuntime = appBridge.onRuntimeStateChanged(setRuntime);

    return () => {
      unsubSettings();
      unsubRuntime();
    };
  }, []);

  const isPaused = runtime.status === 'paused';

  const handleDragDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { active: true, lastX: e.screenX, lastY: e.screenY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.screenX - dragRef.current.lastX;
    const dy = e.screenY - dragRef.current.lastY;
    if (dx !== 0 || dy !== 0) {
      dragRef.current.lastX = e.screenX;
      dragRef.current.lastY = e.screenY;
      appBridge.moveFloatingBar(dx, dy);
    }
  };

  const handleDragUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div className="w-full h-full flex items-center justify-center bg-transparent p-1.5 select-none">
      <div className="flex items-center gap-2 px-3 py-2 rounded-full tech-panel text-fg">
        {/* 可拖曳握把 */}
        <div
          onPointerDown={handleDragDown}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragUp}
          title="按住拖曳控制列位置"
          className="p-1 text-fg-muted hover:text-primary cursor-grab active:cursor-grabbing"
        >
          <DotsSixVertical size={16} weight="bold" />
        </div>

        {/* 錄影狀態指示點（使用可改色 Token）與等寬計時器 */}
        <div className="flex items-center gap-2 pr-1">
          <span
            className={`w-2.5 h-2.5 rounded-full ${
              isPaused ? 'bg-warning' : 'bg-recording animate-pulse tech-record-glow'
            }`}
          />
          <span className="font-mono text-sm font-semibold tabular-nums tracking-tight min-w-[54px]">
            {formatDuration(runtime.elapsedMs)}
          </span>
          {isPaused && (
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-warning/20 text-warning font-mono font-semibold">
              PAUSED
            </span>
          )}
        </div>

        <div className="w-px h-5 bg-border" />

        {/* 暫停 / 繼續按鈕 */}
        <button
          type="button"
          onClick={() => appBridge.togglePauseRecording()}
          aria-label={isPaused ? '繼續錄影' : '暫停錄影'}
          title={isPaused ? '繼續錄影' : '暫停錄影'}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-medium bg-surface-muted hover:border-primary/50 border border-border cursor-pointer transition-colors"
        >
          {isPaused ? <Play size={14} weight="fill" /> : <Pause size={14} weight="fill" />}
          <span>{isPaused ? '繼續' : '暫停'}</span>
        </button>

        {/* 停止並輸出 MP4 按鈕 */}
        <button
          type="button"
          onClick={() => appBridge.stopRecording()}
          aria-label="停止錄影並輸出 MP4"
          title="停止錄影並直接輸出至桌面"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-recording hover:bg-recording-hover text-recording-fg tech-record-glow cursor-pointer transition-colors"
        >
          <Stop size={14} weight="fill" />
          <span>停止輸出</span>
        </button>

        {/* 顯示 / 隱藏圓形鏡頭泡泡 */}
        {settings && (
          <button
            type="button"
            aria-pressed={settings.cameraEnabled}
            onClick={() =>
              appBridge.updateSettings({ cameraEnabled: !settings.cameraEnabled })
            }
            aria-label={settings.cameraEnabled ? '隱藏鏡頭泡泡' : '顯示鏡頭泡泡'}
            title={settings.cameraEnabled ? '隱藏鏡頭泡泡' : '顯示鏡頭泡泡'}
            className={`p-1.5 rounded-full cursor-pointer transition-colors duration-150 ${
              settings.cameraEnabled
                ? 'bg-primary/20 text-primary hover:bg-primary/30'
                : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
            }`}
          >
            {settings.cameraEnabled ? (
              <VideoCamera size={16} weight="fill" />
            ) : (
              <VideoCameraSlash size={16} />
            )}
          </button>
        )}

        {/* 隱藏迷你控制列（可透過系統匣或快捷鍵繼續控制） */}
        <button
          type="button"
          onClick={() => appBridge.hideFloatingBar()}
          aria-label="隱藏控制列"
          title="暫時隱藏控制列（仍可使用快捷鍵或系統匣停止）"
          className="p-1.5 rounded-full text-fg-muted hover:bg-surface-muted hover:text-fg cursor-pointer transition-colors"
        >
          <EyeSlash size={15} />
        </button>
      </div>
    </div>
  );
};
