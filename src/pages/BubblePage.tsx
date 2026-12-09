/**
 * 圓形鏡頭泡泡獨立懸浮視窗（BubblePage）
 *
 * 用途說明：
 * - 渲染於無邊框透明置頂視窗中，可自由拖曳至螢幕任意位置。
 * - 滑鼠移入時顯示迷你懸浮工具列，提供 S / M / L 一鍵縮放、左右鏡像翻轉、
 *   正圓/圓角方形切換與快速隱藏功能。
 *
 * 設計思路：
 * - 使用 Pointer Events（`setPointerCapture`）搭配主行程相對位移 IPC，
 *   確保在 Windows / macOS / Linux（X11/Wayland）都能流暢拖曳且不會在快速移動時脫手。
 * - 若系統未連接實體攝影機或權限未開啟，仍呈現優雅的占位畫面與可拖曳外框，方便排版測試。
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Circle,
  FlipHorizontal,
  Square,
  VideoCameraSlash,
  X,
} from '@phosphor-icons/react';
import {
  AppSettings,
  BubbleSizePreset,
  resolveBubbleDiameter,
} from '../types/app';
import { appBridge } from '../api/bridge';
import { applyThemeFromSettings } from '../utils/theme';

export const BubblePage: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [hovered, setHovered] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  // 載入初始設定並訂閱即時設定變更
  useEffect(() => {
    appBridge.getSettings().then((s) => {
      setSettings(s);
      applyThemeFromSettings(s);
    });
    return appBridge.onSettingsChanged((s) => {
      setSettings(s);
      applyThemeFromSettings(s);
    });
  }, []);

  // 依選擇的攝影機裝置啟動即時鏡頭串流
  useEffect(() => {
    if (!settings) return;
    let cancelled = false;
    let activeStream: MediaStream | null = null;

    const startCamera = async () => {
      try {
        setCameraError(null);
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              deviceId: settings.cameraDeviceId
                ? { exact: settings.cameraDeviceId }
                : undefined,
              width: { ideal: 720 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch (err) {
          // 若指定 deviceId 在 macOS WKWebView 重啟後失效，自動回退至系統預設攝影機
          if (settings.cameraDeviceId) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                width: { ideal: 720 },
                height: { ideal: 720 },
              },
              audio: false,
            });
          } else {
            throw err;
          }
        }
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        activeStream = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch (err) {
        if (!cancelled) {
          const name = err instanceof DOMException ? err.name : '';
          setCameraError(
            name === 'NotAllowedError' || name === 'PermissionDeniedError'
              ? '請允許攝影機權限'
              : '未偵測到攝影機'
          );
        }
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      activeStream?.getTracks().forEach((t) => t.stop());
    };
  }, [settings?.cameraDeviceId]);

  if (!settings) return null;

  const diameter = resolveBubbleDiameter(settings);
  const borderColor = settings.bubbleBorderSyncAccent
    ? settings.recordingAccentColor
    : settings.bubbleBorderColor;
  const borderRadius = settings.bubbleShape === 'circle' ? '9999px' : `${Math.round(diameter * 0.22)}px`;

  /** 開始拖曳泡泡視窗 */
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    dragRef.current = { active: true, lastX: e.screenX, lastY: e.screenY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  /** 拖曳移動時將位移同步至主行程 */
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.screenX - dragRef.current.lastX;
    const dy = e.screenY - dragRef.current.lastY;
    if (dx !== 0 || dy !== 0) {
      dragRef.current.lastX = e.screenX;
      dragRef.current.lastY = e.screenY;
      appBridge.moveBubbleWindow(dx, dy);
    }
  };

  /** 結束拖曳 */
  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  /** 切換 S / M / L 預設尺寸 */
  const selectSizePreset = (preset: BubbleSizePreset) => {
    appBridge.updateSettings({ bubbleSizePreset: preset });
  };

  return (
    <div
      className="w-full h-full flex flex-col items-center justify-start pt-6 select-none bg-transparent"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {/* 圓形 / 圓角方形鏡頭泡泡本體 */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        title="按住拖曳移動圓形鏡頭位置"
        className="relative overflow-hidden cursor-grab active:cursor-grabbing transition-all duration-200 bg-slate-900 flex items-center justify-center"
        style={{
          width: `${diameter}px`,
          height: `${diameter}px`,
          borderRadius,
          border:
            settings.bubbleBorderWidth > 0
              ? `${settings.bubbleBorderWidth}px solid ${borderColor}`
              : 'none',
          boxShadow: settings.bubbleShadow
            ? '0 14px 36px rgba(15, 23, 42, 0.42)'
            : 'none',
        }}
      >
        {cameraError ? (
          <div className="flex flex-col items-center justify-center gap-2 text-slate-300 px-4 text-center">
            <VideoCameraSlash size={32} weight="duotone" />
            <span className="text-xs font-medium">{cameraError}</span>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover pointer-events-none"
            style={{
              transform: settings.bubbleMirror ? 'scaleX(-1)' : 'none',
            }}
          />
        )}
      </div>

      {/* 滑鼠懸停時出現的科技感迷你 HUD 工具列（S/M/L 縮放、鏡像、形狀、關閉） */}
      <div
        className={`mt-2.5 flex items-center gap-1 px-2 py-1 rounded-full tech-panel transition-all duration-150 ${
          hovered ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1 pointer-events-none'
        }`}
      >
        {(['S', 'M', 'L'] as const).map((preset) => {
          const active = settings.bubbleSizePreset === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => selectSizePreset(preset)}
              aria-label={`切換為 ${preset} 尺寸`}
              className={`w-6 h-6 rounded-full text-[11px] font-display font-semibold cursor-pointer transition-colors ${
                active
                  ? 'bg-recording text-recording-fg tech-record-glow'
                  : 'text-fg hover:bg-surface-muted'
              }`}
            >
              {preset}
            </button>
          );
        })}

        <div className="w-px h-3.5 bg-border mx-0.5" />

        <button
          type="button"
          onClick={() =>
            appBridge.updateSettings({ bubbleMirror: !settings.bubbleMirror })
          }
          aria-label="切換左右鏡像"
          title="左右鏡像翻轉"
          className={`p-1 rounded-full cursor-pointer transition-colors ${
            settings.bubbleMirror
              ? 'text-primary bg-primary/15'
              : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
          }`}
        >
          <FlipHorizontal size={14} weight="bold" />
        </button>

        <button
          type="button"
          onClick={() =>
            appBridge.updateSettings({
              bubbleShape: settings.bubbleShape === 'circle' ? 'rounded' : 'circle',
            })
          }
          aria-label="切換圓形或圓角方形"
          title={settings.bubbleShape === 'circle' ? '切換為圓角方形' : '切換為正圓形'}
          className="p-1 rounded-full text-fg hover:bg-surface-muted cursor-pointer transition-colors"
        >
          {settings.bubbleShape === 'circle' ? (
            <Square size={14} weight="bold" />
          ) : (
            <Circle size={14} weight="bold" />
          )}
        </button>

        <button
          type="button"
          onClick={() => appBridge.updateSettings({ cameraEnabled: false })}
          aria-label="隱藏鏡頭泡泡"
          title="隱藏鏡頭泡泡"
          className="p-1 rounded-full text-fg-muted hover:bg-surface-muted hover:text-fg cursor-pointer transition-colors"
        >
          <X size={14} weight="bold" />
        </button>
      </div>
    </div>
  );
};
