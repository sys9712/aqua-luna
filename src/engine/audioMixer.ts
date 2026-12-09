/**
 * Web Audio API 雙軌音訊混音器與即時音量監測器（AudioMixer）
 *
 * 用途說明：
 * - 將「麥克風輸入」與「系統音訊（電腦內部聲音）」即時混合為單一立體聲音軌，
 *   輸出供 `MediaRecorder` 錄製為高相容性標準影片。
 * - 提供獨立音量增益調整（`micVolume` / `systemAudioVolume`）與即時音量數值（0~100%），
 *   供介面上的雙軌 VU Meter 即時顯示收音狀態。
 *
 * 設計思路：
 * - 即使只有麥克風、只有系統音訊、或兩者同時開啟，都統一經過 `MediaStreamAudioDestinationNode`，
 *   避免多音軌在一般播放器中只播出單一軌道的相容性問題。
 */
export class AudioMixer {
  private context: AudioContext | null = null;
  private destination: MediaStreamAudioDestinationNode | null = null;
  private micGain: GainNode | null = null;
  private sysGain: GainNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private sysAnalyser: AnalyserNode | null = null;
  private micBuffer: Uint8Array<ArrayBuffer> | null = null;
  private sysBuffer: Uint8Array<ArrayBuffer> | null = null;

  /**
   * 建立混音管線並回傳混合後的音軌（若兩者皆無音軌則回傳 null）
   */
  public connect(params: {
    micStream: MediaStream | null;
    systemStream: MediaStream | null;
    micVolume: number;
    systemVolume: number;
  }): MediaStreamTrack | null {
    this.dispose();

    const hasMic = Boolean(params.micStream && params.micStream.getAudioTracks().length > 0);
    const hasSys = Boolean(params.systemStream && params.systemStream.getAudioTracks().length > 0);

    if (!hasMic && !hasSys) {
      return null;
    }

    const ctx = new AudioContext();
    const dest = ctx.createMediaStreamDestination();
    this.context = ctx;
    this.destination = dest;

    // 連接麥克風來源
    if (hasMic && params.micStream) {
      const micSource = ctx.createMediaStreamSource(params.micStream);
      const gain = ctx.createGain();
      gain.gain.value = params.micVolume;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      micSource.connect(gain);
      gain.connect(analyser);
      analyser.connect(dest);

      this.micGain = gain;
      this.micAnalyser = analyser;
      this.micBuffer = new Uint8Array(analyser.frequencyBinCount);
    }

    // 連接系統音訊來源
    if (hasSys && params.systemStream) {
      const sysAudioOnly = new MediaStream(params.systemStream.getAudioTracks());
      const sysSource = ctx.createMediaStreamSource(sysAudioOnly);
      const gain = ctx.createGain();
      gain.gain.value = params.systemVolume;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;

      sysSource.connect(gain);
      gain.connect(analyser);
      analyser.connect(dest);

      this.sysGain = gain;
      this.sysAnalyser = analyser;
      this.sysBuffer = new Uint8Array(analyser.frequencyBinCount);
    }

    return dest.stream.getAudioTracks()[0] ?? null;
  }

  /** 即時調整麥克風與系統音訊音量 */
  public setVolumes(micVolume: number, systemVolume: number): void {
    if (this.micGain) this.micGain.gain.value = micVolume;
    if (this.sysGain) this.sysGain.gain.value = systemVolume;
  }

  /** 讀取目前雙軌即時音量百分比（0 ~ 100） */
  public getLevels(): { micLevel: number; systemLevel: number } {
    return {
      micLevel: this.computeLevel(this.micAnalyser, this.micBuffer),
      systemLevel: this.computeLevel(this.sysAnalyser, this.sysBuffer),
    };
  }

  /** 釋放 AudioContext 資源 */
  public dispose(): void {
    if (this.context) {
      this.context.close().catch(() => undefined);
      this.context = null;
    }
    this.destination = null;
    this.micGain = null;
    this.sysGain = null;
    this.micAnalyser = null;
    this.sysAnalyser = null;
    this.micBuffer = null;
    this.sysBuffer = null;
  }

  /** 從時域波形計算 RMS 音量並正規化至 0~100 */
  private computeLevel(
    analyser: AnalyserNode | null,
    buffer: Uint8Array<ArrayBuffer> | null
  ): number {
    if (!analyser || !buffer) return 0;
    analyser.getByteTimeDomainData(buffer);
    let sumSquares = 0;
    for (let i = 0; i < buffer.length; i++) {
      const normalized = (buffer[i] - 128) / 128;
      sumSquares += normalized * normalized;
    }
    const rms = Math.sqrt(sumSquares / buffer.length);
    return Math.min(100, Math.round(rms * 280));
  }
}
