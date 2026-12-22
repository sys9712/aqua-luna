/**
 * 主控制視窗（StudioPage）
 *
 * 用途說明：
 * - 應用程式主要操作介面，完整呈現「本機螢幕＋圓形鏡頭錄影器」：
 *   - 頂部標題與狀態徽章（可改色錄影指示點）
 *   - 左欄：畫面來源選擇器（全螢幕 / 視窗 / 自訂區域）、快速開關列（圓形鏡頭泡泡 + S/M/L 快捷、
 *     麥克風、系統音訊、即時麥克風音量條）、主要錄影操作列（開始 / 暫停 / 停止輸出 MP4）與最近輸出清單
 *   - 右欄：可隨時細調的分頁式詳細設定面板（支援折疊或展開）
 *
 * 設計思路：
 * - 主控制視窗同時承載 `CaptureEngine` 實例，並訂閱來自系統匣與全域快捷鍵的 `onRecorderCommand` 事件，
 *   確保即使主視窗隱藏在系統匣中，也能透過全域快捷鍵或迷你浮動控制列穩定啟動、暫停與停止錄影。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle,
  Microphone,
  MicrophoneSlash,
  Pause,
  Play,
  Record,
  SlidersHorizontal,
  SpeakerHigh,
  SpeakerSlash,
  Stop,
  VideoCamera,
  VideoCameraSlash,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  AppSettings,
  BubbleSizePreset,
  CaptureSourceInfo,
  RecordingRecord,
  RecordingRuntimeState,
} from '../types/app';
import { appBridge } from '../api/bridge';
import { RecentRecordings } from '../components/RecentRecordings';
import { SettingsPanel } from '../components/SettingsPanel';
import { SourcePicker } from '../components/SourcePicker';
import {
  applyThemeFromSettings,
  formatDuration,
  TECH_SKINS,
} from '../utils/theme';
import appIconUrl from '../assets/app-icon.png';

export const StudioPage: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [sources, setSources] = useState<CaptureSourceInfo[]>([]);
  const [loadingSources, setLoadingSources] = useState(false);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [records, setRecords] = useState<RecordingRecord[]>([]);
  const [showSettings, setShowSettings] = useState(true);
  const [micPreviewLevel, setMicPreviewLevel] = useState(0);

  const [runtime, setRuntime] = useState<RecordingRuntimeState>({
    status: 'idle',
    countdownRemaining: 0,
    elapsedMs: 0,
    exportProgress: 0,
    noticeMessage: null,
    lastRecord: null,
  });

  const latestSettingsRef = useRef<AppSettings | null>(null);
  const latestRuntimeRef = useRef<RecordingRuntimeState>(runtime);

  /** 重新掃描系統可擷取的顯示器來源 */
  const refreshSources = useCallback(async () => {
    setLoadingSources(true);
    try {
      const list = await appBridge.getCaptureSources();
      setSources(list);
    } finally {
      setLoadingSources(false);
    }
  }, []);

  /** 掃描攝影機與麥克風裝置（macOS WKWebView 需先取得一次媒體權限才能列舉完整裝置） */
  const refreshMediaDevices = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      let devices = await navigator.mediaDevices.enumerateDevices();
      const hasLabeledCamera = devices.some(
        (d) => d.kind === 'videoinput' && d.deviceId && d.label
      );
      if (!hasLabeledCamera && navigator.mediaDevices.getUserMedia) {
        try {
          const probe = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
          probe.getTracks().forEach((t) => t.stop());
          devices = await navigator.mediaDevices.enumerateDevices();
        } catch {
          // 使用者尚未授權或無攝影機時維持現有列舉結果
        }
      }
      setCameras(devices.filter((d) => d.kind === 'videoinput' && d.deviceId));
      setMics(devices.filter((d) => d.kind === 'audioinput' && d.deviceId));
    } catch {
      // 略過裝置列舉失敗
    }
  }, []);

  /** 更新設定（寫入 Rust 後端持久化並同步所有視窗） */
  const handleUpdateSettings = useCallback(async (partial: Partial<AppSettings>) => {
    const updated = await appBridge.updateSettings(partial);
    setSettings(updated);
    latestSettingsRef.current = updated;
    applyThemeFromSettings(updated);
  }, []);

  // 初始化載入與跨視窗事件訂閱
  useEffect(() => {
    appBridge.getSettings().then((s) => {
      setSettings(s);
      latestSettingsRef.current = s;
      applyThemeFromSettings(s);
    });
    appBridge.getRuntimeState().then((st) => {
      setRuntime(st);
      latestRuntimeRef.current = st;
    });
    appBridge.getRecentRecordings().then(setRecords);
    refreshSources();
    refreshMediaDevices();

    const unsubSettings = appBridge.onSettingsChanged((s) => {
      setSettings(s);
      latestSettingsRef.current = s;
      applyThemeFromSettings(s);
    });
    const unsubRuntime = appBridge.onRuntimeStateChanged((st) => {
      setRuntime(st);
      latestRuntimeRef.current = st;
    });
    const unsubRecords = appBridge.onRecentRecordingsChanged(setRecords);
    const unsubTray = appBridge.onTrayAction((action) => {
      const curSettings = latestSettingsRef.current;
      const curRuntime = latestRuntimeRef.current;
      if (action === 'toggle-record') {
        if (curRuntime.status === 'idle') {
          void appBridge.startRecording();
        } else if (curRuntime.status === 'recording' || curRuntime.status === 'paused') {
          void appBridge.stopRecording();
        }
      } else if (action === 'toggle-pause') {
        if (curRuntime.status === 'recording' || curRuntime.status === 'paused') {
          void appBridge.togglePauseRecording();
        }
      } else if (action === 'toggle-bubble' && curSettings) {
        void appBridge.updateSettings({ cameraEnabled: !curSettings.cameraEnabled });
      } else if (action === 'cycle-bubble-size') {
        void appBridge.cycleBubbleSize();
      }
    });

    // 監聽系統深淺色主題變化
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemTheme = () => {
      if (latestSettingsRef.current) {
        applyThemeFromSettings(latestSettingsRef.current);
      }
    };
    mq.addEventListener('change', handleSystemTheme);

    return () => {
      unsubSettings();
      unsubRuntime();
      unsubRecords();
      unsubTray();
      mq.removeEventListener('change', handleSystemTheme);
    };
  }, [refreshSources, refreshMediaDevices]);

  // 待機時提供即時麥克風收音音量條預覽
  useEffect(() => {
    if (!settings?.micEnabled || runtime.status !== 'idle') {
      setMicPreviewLevel(0);
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let rafId = 0;

    const startMeter = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: settings.micDeviceId ? { exact: settings.micDeviceId } : undefined,
          },
          video: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        audioCtx = new AudioContext();
        const src = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        const tick = () => {
          if (cancelled) return;
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / buf.length);
          setMicPreviewLevel(Math.min(100, Math.round(rms * 300)));
          rafId = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setMicPreviewLevel(0);
      }
    };

    startMeter();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
      audioCtx?.close().catch(() => undefined);
    };
  }, [settings?.micEnabled, settings?.micDeviceId, runtime.status]);

  if (!settings) {
    return (
      <div className="w-screen h-screen bg-bg text-fg flex items-center justify-center text-sm">
        正在載入錄影器設定...
      </div>
    );
  }

  const isRecording = runtime.status === 'recording';
  const isPaused = runtime.status === 'paused';
  const isExporting = runtime.status === 'exporting';
  const isCountdown = runtime.status === 'countdown';
  const isBusy = isRecording || isPaused || isExporting || isCountdown;

  const handleStart = () => {
    if (settings.captureMode === 'region' && !settings.region) {
      void appBridge.openRegionSelector();
      return;
    }
    void appBridge.startRecording().catch(console.error);
  };

  const handleTogglePause = () => {
    void appBridge.togglePauseRecording().catch(console.error);
  };

  const handleStop = () => {
    void appBridge.stopRecording().catch(console.error);
  };

  return (
    <div className="w-screen h-screen tech-canvas-bg text-fg flex flex-col overflow-hidden">
      {/* === 頂部科技感 HUD 標題列（含一鍵皮膚切換器） === */}
      <header className="px-6 py-3.5 tech-panel border-x-0 border-t-0 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative shrink-0">
            <img
              src={appIconUrl}
              alt="水月留影 Aqua-Luna"
              className={`w-10 h-10 rounded-xl border shadow-soft object-cover transition-all duration-200 ${
                isRecording
                  ? 'border-recording tech-record-glow'
                  : 'border-primary/40 tech-primary-glow'
              }`}
            />
            {isRecording && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-recording border-2 border-bg animate-pulse"
              />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display font-bold text-xl tracking-tight text-fg leading-none">
                水月留影
              </h1>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono tracking-wider uppercase bg-primary/15 text-primary border border-primary/30">
                AQUA-LUNA
              </span>
            </div>
            <p className="text-xs text-fg-muted mt-1 truncate">
              支援拖曳泡泡、S/M/L 縮放、倒數計時與停止直接輸出桌面 MP4
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* 一鍵切換 4 套科技感主題皮膚 */}
          <div
            className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-muted border border-border"
            role="group"
            aria-label="切換科技感介面皮膚"
          >
            {TECH_SKINS.map((skin) => {
              const active = (settings.techSkin || 'cyber-cyan') === skin.id;
              return (
                <button
                  key={skin.id}
                  type="button"
                  aria-pressed={active}
                  title={`${skin.name}：${skin.description}`}
                  onClick={() => handleUpdateSettings({ techSkin: skin.id })}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer transition-all duration-150 ${
                    active
                      ? 'bg-primary text-white tech-primary-glow'
                      : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0 border border-white/40"
                    style={{ backgroundColor: skin.primaryHex }}
                  />
                  <span className="hidden sm:inline">{skin.name}</span>
                </button>
              );
            })}
          </div>

          {/* 狀態遙測徽章 */}
          <div
            role="status"
            aria-live="polite"
            className="px-3 py-1.5 rounded-full bg-surface-muted border border-border text-xs font-mono font-medium flex items-center gap-2"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                isRecording
                  ? 'bg-recording animate-pulse tech-record-glow'
                  : isPaused
                  ? 'bg-warning'
                  : isExporting
                  ? 'bg-primary animate-pulse'
                  : 'bg-success'
              }`}
            />
            <span className="tabular-nums">
              {isRecording
                ? `REC ${formatDuration(runtime.elapsedMs)}`
                : isPaused
                ? `PAUSE ${formatDuration(runtime.elapsedMs)}`
                : isCountdown
                ? `T-${runtime.countdownRemaining}s`
                : isExporting
                ? `EXPORT ${runtime.exportProgress}%`
                : 'SYS READY'}
            </span>
          </div>

          {/* 展開 / 收合詳細設定按鈕 */}
          <button
            type="button"
            aria-expanded={showSettings}
            onClick={() => setShowSettings((v) => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer transition-all duration-150 ${
              showSettings
                ? 'bg-primary/15 border-primary/50 text-primary tech-primary-glow'
                : 'bg-surface-muted border-border text-fg-muted hover:text-fg hover:border-primary/40'
            }`}
          >
            <SlidersHorizontal size={15} />
            <span>{showSettings ? '收合設定' : '詳細設定'}</span>
          </button>
        </div>
      </header>

      {/* === 系統提示或降級橫幅 === */}
      {runtime.noticeMessage && (
        <div
          role="status"
          className="mx-6 mt-3 px-3.5 py-2.5 rounded-xl tech-panel border-border flex items-center justify-between gap-2 text-xs shrink-0"
        >
          <div className="flex items-center gap-2 text-fg min-w-0">
            {runtime.noticeMessage.includes('已輸出至') ? (
              <CheckCircle size={16} weight="fill" className="text-success shrink-0" />
            ) : (
              <WarningCircle size={16} weight="fill" className="text-warning shrink-0" />
            )}
            <span className="truncate" title={runtime.noticeMessage}>
              {runtime.noticeMessage}
            </span>
          </div>
          {runtime.lastRecord && runtime.noticeMessage.includes('已輸出至') && (
            <button
              type="button"
              onClick={() =>
                appBridge.revealRecordingInFolder(runtime.lastRecord!.filePath)
              }
              className="text-primary font-semibold hover:underline cursor-pointer shrink-0"
            >
              開啟資料夾
            </button>
          )}
        </div>
      )}

      {/* === 主內容雙欄工作區 === */}
      <main className="flex-1 min-h-0 px-6 py-4 flex gap-4 overflow-hidden">
        {/* 左欄：來源、快捷控制、開始錄影操作與最近輸出 */}
        <div className="flex-1 min-w-0 flex flex-col gap-4 overflow-y-auto pr-1">
          {/* 1. 來源選擇卡片 */}
          <SourcePicker
            settings={settings}
            sources={sources}
            loading={loadingSources}
            onRefresh={refreshSources}
            onUpdateSettings={handleUpdateSettings}
            onOpenRegionSelector={() => appBridge.openRegionSelector()}
          />

          {/* 2. 開箱即用快速控制列（鏡頭泡泡 + S/M/L、麥克風、系統音訊） */}
          <section className="rounded-xl tech-panel p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-widest text-fg-muted">
                裝置與錄影控制
              </span>
              <span className="text-[11px] font-mono text-fg-muted tabular-nums">
                {settings.cameraEnabled ? 'CAM ON' : 'CAM OFF'} •{' '}
                {settings.micEnabled ? 'MIC ON' : 'MIC MUTE'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* 圓形鏡頭開關與 S/M/L 快捷 */}
              <div
                className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition-colors duration-150 ${
                  settings.cameraEnabled
                    ? 'bg-primary/10 border-primary/40'
                    : 'bg-surface-muted/60 border-border/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-fg flex items-center gap-1.5">
                    {settings.cameraEnabled ? (
                      <VideoCamera size={16} weight="fill" className="text-primary" />
                    ) : (
                      <VideoCameraSlash size={16} className="text-fg-muted" />
                    )}
                    圓形鏡頭泡泡
                  </span>
                  <button
                    type="button"
                    aria-pressed={settings.cameraEnabled}
                    onClick={() =>
                      handleUpdateSettings({ cameraEnabled: !settings.cameraEnabled })
                    }
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors duration-150 ${
                      settings.cameraEnabled
                        ? 'bg-primary text-white'
                        : 'bg-border text-fg-muted hover:text-fg'
                    }`}
                  >
                    {settings.cameraEnabled ? '開啟' : '關閉'}
                  </button>
                </div>

                <div className="flex items-center gap-1" role="group" aria-label="鏡頭泡泡尺寸">
                  {(['S', 'M', 'L'] as BubbleSizePreset[]).map((sz) => {
                    const isSizeActive = settings.bubbleSizePreset === sz && settings.cameraEnabled;
                    return (
                      <button
                        key={sz}
                        type="button"
                        aria-pressed={isSizeActive}
                        disabled={!settings.cameraEnabled}
                        onClick={() => handleUpdateSettings({ bubbleSizePreset: sz })}
                        className={`flex-1 py-1 rounded-md text-[11px] font-display font-semibold cursor-pointer transition-all duration-150 disabled:opacity-40 ${
                          isSizeActive
                            ? 'bg-recording text-recording-fg shadow-sm'
                            : 'bg-surface border border-border text-fg-muted hover:text-fg'
                        }`}
                      >
                        {sz}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 麥克風開關與即時音量表 */}
              <div
                className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition-colors duration-150 ${
                  settings.micEnabled
                    ? 'bg-success/10 border-success/40'
                    : 'bg-surface-muted/60 border-border/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-fg flex items-center gap-1.5">
                    {settings.micEnabled ? (
                      <Microphone size={16} weight="fill" className="text-success" />
                    ) : (
                      <MicrophoneSlash size={16} className="text-fg-muted" />
                    )}
                    麥克風收音
                  </span>
                  <button
                    type="button"
                    aria-pressed={settings.micEnabled}
                    onClick={() => handleUpdateSettings({ micEnabled: !settings.micEnabled })}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors duration-150 ${
                      settings.micEnabled
                        ? 'bg-success text-white'
                        : 'bg-border text-fg-muted hover:text-fg'
                    }`}
                  >
                    {settings.micEnabled ? '開啟' : '靜音'}
                  </button>
                </div>

                {/* 即時音量條 + 數值 */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-fg-muted">
                    <span>INPUT LEVEL</span>
                    <span>{settings.micEnabled ? `${micPreviewLevel}%` : 'MUTED'}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-border overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-75"
                      style={{
                        width: `${settings.micEnabled ? micPreviewLevel : 0}%`,
                        backgroundColor:
                          micPreviewLevel > 80
                            ? 'var(--color-recording)'
                            : micPreviewLevel > 55
                            ? 'var(--color-warning)'
                            : 'var(--color-success)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* 系統音訊開關 */}
              <div
                className={`p-3 rounded-xl border flex flex-col justify-between gap-2.5 transition-colors duration-150 ${
                  settings.systemAudioEnabled
                    ? 'bg-primary/10 border-primary/40'
                    : 'bg-surface-muted/60 border-border/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-fg flex items-center gap-1.5">
                    {settings.systemAudioEnabled ? (
                      <SpeakerHigh size={16} weight="fill" className="text-primary" />
                    ) : (
                      <SpeakerSlash size={16} className="text-fg-muted" />
                    )}
                    系統音訊
                  </span>
                  <button
                    type="button"
                    aria-pressed={settings.systemAudioEnabled}
                    onClick={() =>
                      handleUpdateSettings({
                        systemAudioEnabled: !settings.systemAudioEnabled,
                      })
                    }
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors duration-150 ${
                      settings.systemAudioEnabled
                        ? 'bg-primary text-white'
                        : 'bg-border text-fg-muted hover:text-fg'
                    }`}
                  >
                    {settings.systemAudioEnabled ? '開啟' : '關閉'}
                  </button>
                </div>
                <div className="text-[11px] text-fg-muted leading-snug">
                  錄製電腦內部播放的影片與簡報聲音
                </div>
              </div>
            </div>

            {/* 3. 核心錄影控制列（開始 / 暫停 / 停止輸出 MP4） */}
            <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-fg-muted space-y-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-primary/15 text-primary font-mono text-[11px] font-semibold">
                    {settings.outputFormat.toUpperCase()}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-surface-muted border border-border font-mono text-[11px] text-fg">
                    {settings.resolution}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-surface-muted border border-border font-mono text-[11px] text-fg tabular-nums">
                    {settings.fps} FPS
                  </span>
                </div>
                <div className="text-[11px] font-mono truncate max-w-[320px]" title={settings.outputDir}>
                  儲存至：{settings.outputDir}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {!isRecording && !isPaused ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleStart}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-display font-semibold bg-recording hover:bg-recording-hover text-recording-fg tech-record-glow disabled:opacity-50 cursor-pointer transition-all duration-150 active:scale-[0.98]"
                  >
                    <Record size={18} weight="fill" />
                    <span className="tabular-nums">
                      {isCountdown
                        ? `倒數中 (${runtime.countdownRemaining})...`
                        : isExporting
                        ? `正在輸出 ${settings.outputFormat.toUpperCase()} (${runtime.exportProgress}%)...`
                        : '開始錄影'}
                    </span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleTogglePause}
                      className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-muted hover:bg-border/60 border border-border text-fg cursor-pointer transition-colors duration-150"
                    >
                      {isPaused ? <Play size={16} weight="fill" /> : <Pause size={16} weight="fill" />}
                      <span>{isPaused ? '繼續錄影' : '暫停'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStop}
                      className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-sm font-display font-semibold bg-recording hover:bg-recording-hover text-recording-fg tech-record-glow cursor-pointer transition-all duration-150 active:scale-[0.98]"
                    >
                      <Stop size={16} weight="fill" />
                      <span>停止並輸出 {settings.outputFormat.toUpperCase()}</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 匯出進度條 */}
            {isExporting && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-fg-muted font-mono tabular-nums">
                  <span>正在封裝 / 轉檔為標準 {settings.outputFormat.toUpperCase()}...</span>
                  <span>{runtime.exportProgress}%</span>
                </div>
                <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                  <div
                    className="h-full bg-recording transition-all duration-200"
                    style={{ width: `${runtime.exportProgress}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* 4. 最近錄影輸出清單 */}
          <RecentRecordings
            records={records}
            onPlay={(fp) => appBridge.openRecordingFile(fp)}
            onReveal={(fp) => appBridge.revealRecordingInFolder(fp)}
            onDelete={(id) => appBridge.deleteRecordingRecord(id, false)}
          />
        </div>

        {/* 右欄：可收合分頁式詳細設定面板 */}
        {showSettings && (
          <div className="w-[340px] shrink-0 h-full">
            <SettingsPanel
              settings={settings}
              cameras={cameras}
              mics={mics}
              onUpdate={handleUpdateSettings}
              onSelectOutputDir={async () => {
                const chosen = await appBridge.selectOutputDir();
                if (chosen) handleUpdateSettings({ outputDir: chosen });
              }}
              onReset={async () => {
                const reset = await appBridge.resetSettings();
                setSettings(reset);
                latestSettingsRef.current = reset;
                applyThemeFromSettings(reset);
              }}
            />
          </div>
        )}
      </main>
    </div>
  );
};
