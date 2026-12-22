//! 跨平台 Rust 錄影引擎與 FFmpeg 管線模組（recorder.rs）
//!
//! 用途說明：
//! - 負責以原生子行程驅動 FFmpeg 錄製全螢幕或自訂區域，支援即時「暫停 / 繼續」（分段錄製＋無損合併），
//!   並在停止後自動封裝為高相容性標準 MP4（H.264 `yuv420p` + AAC + `faststart`）或 WebM 直接輸出至桌面。
//!
//! 設計思路：
//! - 執行檔本身不綁死 80MB 完整 FFmpeg，改為優先偵測系統 `ffmpeg` 或 `app_data_dir/bin/ffmpeg` 快取，
//!   讓安裝包體積維持在 ~10–15 MB 極致輕量。
//! - 停止分段時透過寫入 `'q'` 至 FFmpeg `stdin` 優雅收尾，確保容器索引完整不毀損。

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use chrono::Local;
use uuid::Uuid;

use crate::models::{AppSettings, RecordingRecord};

/// 單次錄影工作階段狀態（支援多段暫停／繼續）
struct ActiveRecording {
    session_id: String,
    temp_dir: PathBuf,
    segments: Vec<PathBuf>,
    current_child: Option<Child>,
    output_format: String,
    width: u32,
    height: u32,
    fps: u32,
    bitrate_kbps: u32,
    capture_x: i32,
    capture_y: i32,
    display_idx: usize,
    is_region: bool,
    mic_enabled: bool,
    system_audio_enabled: bool,
    mic_volume: f64,
    active_elapsed_ms: u64,
    segment_started_at: Option<Instant>,
    is_paused: bool,
}

/// Rust 錄影引擎管理結構
pub struct RecorderEngine {
    app_data_dir: PathBuf,
    active: Option<ActiveRecording>,
}

impl RecorderEngine {
    pub fn new(app_data_dir: PathBuf) -> Self {
        Self {
            app_data_dir,
            active: None,
        }
    }

    /// 偵測本機或快取目錄可用的 FFmpeg 執行檔路徑
    pub fn resolve_ffmpeg_bin(&self) -> Option<PathBuf> {
        let bin_name = if cfg!(target_os = "windows") {
            "ffmpeg.exe"
        } else {
            "ffmpeg"
        };

        // 1. 優先檢查 AppData 快取目錄
        let cached = self.app_data_dir.join("bin").join(bin_name);
        if cached.exists() {
            return Some(cached);
        }

        // 2. 檢查系統 PATH
        if Command::new(bin_name)
            .arg("-version")
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
        {
            return Some(PathBuf::from(bin_name));
        }

        // 3. macOS 常見 Homebrew / MacPorts / 使用者安裝路徑回退（Finder 啟動的 .app 不含 Homebrew PATH）
        #[cfg(target_os = "macos")]
        {
            let mut candidates: Vec<PathBuf> = vec![
                PathBuf::from("/opt/homebrew/bin/ffmpeg"),
                PathBuf::from("/usr/local/bin/ffmpeg"),
                PathBuf::from("/opt/local/bin/ffmpeg"),
            ];
            if let Some(home) = dirs::home_dir() {
                candidates.push(home.join(".local/bin/ffmpeg"));
            }
            for p in candidates {
                if p.exists() {
                    return Some(p);
                }
            }
        }

        None
    }

    pub fn is_active(&self) -> bool {
        self.active.is_some()
    }

    pub fn is_paused(&self) -> bool {
        self.active.as_ref().map(|a| a.is_paused).unwrap_or(false)
    }

    /// 檢查錄影中 FFmpeg 子行程是否異常退出；若已退出則清理並回傳錯誤訊息
    pub fn check_child_exited(&mut self) -> Option<String> {
        let exited_status = {
            let active = self.active.as_mut()?;
            if active.is_paused {
                return None;
            }
            active
                .current_child
                .as_mut()
                .and_then(|c| c.try_wait().ok().flatten())?
        };
        if let Some(active) = self.active.take() {
            let _ = fs::remove_dir_all(&active.temp_dir);
        }
        Some(format!(
            "FFmpeg 錄影行程意外中斷（exit code {:?}），請檢查螢幕錄製權限或磁碟空間",
            exited_status.code()
        ))
    }

    /// 計算目前累計有效錄影毫秒數（不含暫停時間）
    pub fn current_elapsed_ms(&self) -> u64 {
        match &self.active {
            Some(a) => {
                let running = a
                    .segment_started_at
                    .map(|t| t.elapsed().as_millis() as u64)
                    .unwrap_or(0);
                a.active_elapsed_ms + running
            }
            None => 0,
        }
    }

    /// 啟動新錄影工作階段（回傳選用的降級提示訊息）
    pub fn start(
        &mut self,
        settings: &AppSettings,
        capture_rect: (i32, i32, u32, u32),
    ) -> Result<Option<String>, String> {
        if self.active.is_some() {
            return Err("錄影已在進行中".to_string());
        }

        let ffmpeg_bin = self.resolve_ffmpeg_bin().ok_or_else(|| {
            "系統尚未安裝 FFmpeg，請先安裝 FFmpeg（Linux: sudo apt install ffmpeg / macOS: brew install ffmpeg / Windows: winget install Gyan.FFmpeg）後即可直接錄影。".to_string()
        })?;

        let session_id = Uuid::new_v4().to_string();
        let temp_dir = std::env::temp_dir()
            .join("aqua-luna-sessions")
            .join(&session_id);
        fs::create_dir_all(&temp_dir).map_err(|e| format!("建立暫存錄影目錄失敗：{e}"))?;

        let (cap_x, cap_y, raw_w, raw_h) = capture_rect;
        // 確保錄影寬高為偶數（H.264 規範要求）
        let cap_w = raw_w.saturating_sub(raw_w % 2).max(2);
        let cap_h = raw_h.saturating_sub(raw_h % 2).max(2);

        let bitrate_kbps = match settings.bitrate_mode.as_str() {
            "standard" => 5_000,
            "high" => 10_000,
            "ultra" => 20_000,
            _ => settings.custom_bitrate_mbps.clamp(2, 50) * 1_000,
        };

        let display_idx = settings
            .selected_source_id
            .strip_prefix("screen:")
            .and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(0);
        let is_region = settings.capture_mode == "region" && settings.region.is_some();

        let first_seg = temp_dir.join("seg_000.mkv");
        let log_path = temp_dir.join("ffmpeg.log");
        let (child, fallback_notice) = spawn_segment_ffmpeg(
            &ffmpeg_bin,
            &first_seg,
            &log_path,
            cap_x,
            cap_y,
            cap_w,
            cap_h,
            display_idx,
            is_region,
            settings.fps,
            bitrate_kbps,
            &settings.resolution,
            settings.mic_enabled,
            settings.system_audio_enabled,
            settings.mic_volume,
        )?;

        self.active = Some(ActiveRecording {
            session_id,
            temp_dir,
            segments: vec![first_seg],
            current_child: Some(child),
            output_format: settings.output_format.clone(),
            width: cap_w,
            height: cap_h,
            fps: settings.fps,
            bitrate_kbps,
            capture_x: cap_x,
            capture_y: cap_y,
            display_idx,
            is_region,
            mic_enabled: settings.mic_enabled,
            system_audio_enabled: settings.system_audio_enabled,
            mic_volume: settings.mic_volume,
            active_elapsed_ms: 0,
            segment_started_at: Some(Instant::now()),
            is_paused: false,
        });

        Ok(fallback_notice)
    }

    /// 切換暫停／繼續（暫停時優雅收尾當前分段，繼續時開啟新分段）
    pub fn toggle_pause(&mut self, settings: &AppSettings) -> Result<bool, String> {
        let ffmpeg_bin = self
            .resolve_ffmpeg_bin()
            .ok_or_else(|| "找不到 FFmpeg 執行檔".to_string())?;

        let active = self
            .active
            .as_mut()
            .ok_or_else(|| "目前沒有進行中的錄影".to_string())?;

        if !active.is_paused {
            // 執行暫停：優雅關閉目前 FFmpeg 分段
            if let Some(started) = active.segment_started_at.take() {
                active.active_elapsed_ms += started.elapsed().as_millis() as u64;
            }
            if let Some(mut child) = active.current_child.take() {
                graceful_stop_ffmpeg(&mut child);
            }
            active.is_paused = true;
            Ok(true)
        } else {
            // 繼續錄影：開啟下一段錄影檔案
            let next_idx = active.segments.len();
            let next_seg = active.temp_dir.join(format!("seg_{next_idx:03}.mkv"));
            let log_path = active.temp_dir.join(format!("ffmpeg_{next_idx:03}.log"));
            let (child, _) = spawn_segment_ffmpeg(
                &ffmpeg_bin,
                &next_seg,
                &log_path,
                active.capture_x,
                active.capture_y,
                active.width,
                active.height,
                active.display_idx,
                active.is_region,
                active.fps,
                active.bitrate_kbps,
                &settings.resolution,
                active.mic_enabled,
                active.system_audio_enabled,
                active.mic_volume,
            )?;
            active.segments.push(next_seg);
            active.current_child = Some(child);
            active.segment_started_at = Some(Instant::now());
            active.is_paused = false;
            Ok(false)
        }
    }

    /// 停止錄影、合併所有分段並輸出最終 MP4 / WebM 至目標資料夾（預設桌面）
    pub fn stop_and_export(&mut self, settings: &AppSettings) -> Result<RecordingRecord, String> {
        let ffmpeg_bin = self
            .resolve_ffmpeg_bin()
            .ok_or_else(|| "找不到 FFmpeg 執行檔".to_string())?;

        let mut active = self
            .active
            .take()
            .ok_or_else(|| "目前沒有進行中的錄影".to_string())?;

        if let Some(started) = active.segment_started_at.take() {
            active.active_elapsed_ms += started.elapsed().as_millis() as u64;
        }
        if let Some(mut child) = active.current_child.take() {
            graceful_stop_ffmpeg(&mut child);
        }

        // 過濾實際存在且非空的分段檔
        let valid_segments: Vec<PathBuf> = active
            .segments
            .into_iter()
            .filter(|p| fs::metadata(p).map(|m| m.len() > 0).unwrap_or(false))
            .collect();

        if valid_segments.is_empty() {
            let _ = fs::remove_dir_all(&active.temp_dir);
            return Err("錄影分段為空，無法匯出影片。".to_string());
        }

        // 準備輸出檔名與桌面資料夾
        let out_dir = PathBuf::from(&settings.output_dir);
        fs::create_dir_all(&out_dir).map_err(|e| format!("建立輸出資料夾失敗：{e}"))?;

        let prefix = sanitize_prefix(&settings.filename_prefix);
        let stamp = Local::now().format("%Y%m%d_%H%M%S");
        let ext = if active.output_format == "webm" {
            "webm"
        } else {
            "mp4"
        };
        let file_name = format!("{prefix}_{stamp}.{ext}");
        let final_path = out_dir.join(&file_name);

        // 若僅單一分段直接秒級無損封裝；多分段則使用 concat demuxer 無損合併
        let export_res = if valid_segments.len() == 1 {
            remux_single_segment(&ffmpeg_bin, &valid_segments[0], &final_path, ext)
        } else {
            concat_and_export_segments(&ffmpeg_bin, &active.temp_dir, &valid_segments, &final_path, ext)
        };

        // 清理暫存目錄
        let _ = fs::remove_dir_all(&active.temp_dir);
        export_res?;

        let size_bytes = fs::metadata(&final_path).map(|m| m.len()).unwrap_or(0);
        Ok(RecordingRecord {
            id: active.session_id,
            file_name,
            file_path: final_path.to_string_lossy().to_string(),
            format: ext.to_string(),
            duration_ms: active.active_elapsed_ms,
            size_bytes,
            created_at: Local::now().timestamp_millis(),
            width: Some(active.width),
            height: Some(active.height),
        })
    }
}

/// macOS 動態查詢 AVFoundation 螢幕與音訊裝置索引（避免寫死 1:0 導致抓不到螢幕）
#[cfg(target_os = "macos")]
fn resolve_macos_avfoundation_devices(ffmpeg_bin: &Path, display_idx: usize) -> (String, Option<String>) {
    let output = Command::new(ffmpeg_bin)
        .args(["-f", "avfoundation", "-list_devices", "true", "-i", ""])
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output();

    let Ok(out) = output else {
        return ("1".to_string(), Some("0".to_string()));
    };
    let text = String::from_utf8_lossy(&out.stderr);
    let target_screen = format!("Capture screen {display_idx}");

    let mut in_video = false;
    let mut in_audio = false;
    let mut matched_screen: Option<String> = None;
    let mut first_screen: Option<String> = None;
    let mut first_audio: Option<String> = None;

    for line in text.lines() {
        if line.contains("AVFoundation video devices:") {
            in_video = true;
            in_audio = false;
            continue;
        }
        if line.contains("AVFoundation audio devices:") {
            in_video = false;
            in_audio = true;
            continue;
        }
        if let Some((idx, name)) = parse_avfoundation_device_line(line) {
            if in_video {
                if name.contains(&target_screen) {
                    matched_screen = Some(idx.to_string());
                } else if first_screen.is_none() && name.contains("Capture screen") {
                    first_screen = Some(idx.to_string());
                }
            } else if in_audio && first_audio.is_none() {
                first_audio = Some(idx.to_string());
            }
        }
    }

    let video_idx = matched_screen
        .or(first_screen)
        .unwrap_or_else(|| "1".to_string());
    (video_idx, first_audio)
}

#[cfg(target_os = "macos")]
fn parse_avfoundation_device_line(line: &str) -> Option<(&str, &str)> {
    // 範例：[AVFoundation indev @ 0x...] [2] Capture screen 0
    let mut rest = line;
    let mut last_bracket: Option<(&str, &str)> = None;
    while let Some(open) = rest.find('[') {
        let after_open = &rest[open + 1..];
        let close = after_open.find(']')?;
        let inside = &after_open[..close];
        let tail = after_open[close + 1..].trim();
        if !inside.is_empty() && inside.chars().all(|c| c.is_ascii_digit()) {
            last_bracket = Some((inside, tail));
        }
        rest = &after_open[close + 1..];
    }
    last_bracket
}

/// Windows 查詢第一個可用的 DirectShow 音訊擷取裝置名稱
#[cfg(target_os = "windows")]
fn resolve_windows_dshow_audio(ffmpeg_bin: &Path) -> Option<String> {
    let output = Command::new(ffmpeg_bin)
        .args(["-list_devices", "true", "-f", "dshow", "-i", "dummy"])
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&output.stderr);
    for line in text.lines() {
        if line.contains("(audio)") {
            if let Some(start) = line.find('"') {
                if let Some(end) = line[start + 1..].find('"') {
                    let name = &line[start + 1..start + 1 + end];
                    if !name.is_empty() {
                        return Some(name.to_string());
                    }
                }
            }
        }
    }
    None
}

/// 啟動單一分段 FFmpeg 擷取行程（依作業系統組合最佳擷取參數）
#[allow(clippy::too_many_arguments)]
fn spawn_segment_ffmpeg(
    ffmpeg_bin: &Path,
    out_path: &Path,
    log_path: &Path,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    display_idx: usize,
    is_region: bool,
    fps: u32,
    bitrate_kbps: u32,
    resolution: &str,
    mic_enabled: bool,
    system_audio_enabled: bool,
    mic_volume: f64,
) -> Result<(Child, Option<String>), String> {
    let want_audio = mic_enabled || system_audio_enabled;
    let video_filter = build_video_filter(resolution, is_region, x, y, w, h);

    // 嘗試含音訊啟動；若音訊裝置啟動失敗，回收失敗行程並優雅降級為純影像錄製
    if want_audio {
        if let Ok(mut child) = build_os_ffmpeg_cmd(
            ffmpeg_bin,
            out_path,
            log_path,
            x,
            y,
            w,
            h,
            display_idx,
            fps,
            bitrate_kbps,
            &video_filter,
            true,
            mic_volume,
        )
        .spawn()
        {
            std::thread::sleep(Duration::from_millis(350));
            if child.try_wait().ok().flatten().is_none() {
                return Ok((child, None));
            }
            let _ = child.wait();
        }
    }

    let mut child = build_os_ffmpeg_cmd(
        ffmpeg_bin,
        out_path,
        log_path,
        x,
        y,
        w,
        h,
        display_idx,
        fps,
        bitrate_kbps,
        &video_filter,
        false,
        mic_volume,
    )
    .spawn()
    .map_err(|e| format!("無法啟動 FFmpeg 錄影行程：{e}"))?;

    // 檢查純影像模式是否立即異常結束，若是則回傳具體錯誤訊息
    std::thread::sleep(Duration::from_millis(350));
    if let Ok(Some(status)) = child.try_wait() {
        let stderr_tail = fs::read_to_string(log_path)
            .ok()
            .and_then(|s| {
                s.lines()
                    .rev()
                    .find(|l| !l.trim().is_empty())
                    .map(|l| l.trim().to_string())
            })
            .unwrap_or_else(|| format!("exit code {:?}", status.code()));

        #[cfg(target_os = "macos")]
        {
            return Err(format!(
                "FFmpeg 螢幕擷取啟動失敗（請確認「系統設定 → 隱私權與安全性 → 螢幕錄製」已允許 Aqua-Luna）：{stderr_tail}"
            ));
        }
        #[cfg(not(target_os = "macos"))]
        {
            return Err(format!("FFmpeg 錄影啟動失敗：{stderr_tail}"));
        }
    }

    let notice = if want_audio {
        Some("音訊擷取裝置暫不可用，已自動降級為純畫面錄製".to_string())
    } else {
        None
    };
    Ok((child, notice))
}

/// 依作業系統（Linux / Windows / macOS）組裝 FFmpeg 擷取指令
#[allow(clippy::too_many_arguments)]
fn build_os_ffmpeg_cmd(
    ffmpeg_bin: &Path,
    out_path: &Path,
    log_path: &Path,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
    display_idx: usize,
    fps: u32,
    bitrate_kbps: u32,
    video_filter: &str,
    with_audio: bool,
    mic_volume: f64,
) -> Command {
    let mut cmd = Command::new(ffmpeg_bin);
    let stderr_stdio = fs::File::create(log_path)
        .map(Stdio::from)
        .unwrap_or_else(|_| Stdio::null());

    cmd.stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(stderr_stdio);

    cmd.args(["-y", "-loglevel", "error"]);

    let mut has_audio_stream = false;

    #[cfg(target_os = "linux")]
    {
        let display = std::env::var("DISPLAY").unwrap_or_else(|_| ":0.0".to_string());
        cmd.args([
            "-f",
            "x11grab",
            "-framerate",
            &fps.to_string(),
            "-video_size",
            &format!("{w}x{h}"),
            "-i",
            &format!("{display}+{x},{y}"),
        ]);
        if with_audio {
            cmd.args(["-f", "pulse", "-i", "default"]);
            has_audio_stream = true;
        }
        let _ = display_idx;
    }

    #[cfg(target_os = "windows")]
    {
        cmd.args([
            "-f",
            "gdigrab",
            "-framerate",
            &fps.to_string(),
            "-offset_x",
            &x.to_string(),
            "-offset_y",
            &y.to_string(),
            "-video_size",
            &format!("{w}x{h}"),
            "-i",
            "desktop",
        ]);
        if with_audio {
            if let Some(audio_dev) = resolve_windows_dshow_audio(ffmpeg_bin) {
                cmd.args(["-f", "dshow", "-i", &format!("audio={audio_dev}")]);
                has_audio_stream = true;
            }
        }
        let _ = display_idx;
    }

    #[cfg(target_os = "macos")]
    {
        let (video_idx, audio_idx) = resolve_macos_avfoundation_devices(ffmpeg_bin, display_idx);
        let input_spec = if with_audio {
            if let Some(a_idx) = audio_idx {
                has_audio_stream = true;
                format!("{video_idx}:{a_idx}")
            } else {
                format!("{video_idx}:none")
            }
        } else {
            format!("{video_idx}:none")
        };
        cmd.args([
            "-f",
            "avfoundation",
            "-framerate",
            &fps.to_string(),
            "-capture_cursor",
            "1",
            "-i",
            &input_spec,
        ]);
        let _ = (x, y, w, h);
    }

    cmd.args([
        "-vf",
        video_filter,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-b:v",
        &format!("{bitrate_kbps}k"),
        "-pix_fmt",
        "yuv420p",
    ]);

    if has_audio_stream {
        let vol = mic_volume.clamp(0.0, 2.0);
        if (vol - 1.0).abs() > 0.01 {
            cmd.args(["-af", &format!("volume={vol:.2}")]);
        }
        cmd.args(["-c:a", "aac", "-b:a", "192k"]);
    }

    cmd.arg(out_path);
    cmd
}

/// 組合解析度縮放與偶數寬高保護濾鏡（macOS 自訂區域額外加上 crop）
fn build_video_filter(
    resolution: &str,
    is_region: bool,
    x: i32,
    y: i32,
    w: u32,
    h: u32,
) -> String {
    let scale = build_scale_filter(resolution);
    #[cfg(target_os = "macos")]
    if is_region {
        let cx = x.max(0);
        let cy = y.max(0);
        return format!("crop={w}:{h}:{cx}:{cy},{scale}");
    }
    let _ = (is_region, x, y, w, h);
    scale
}

/// 組合解析度縮放與偶數寬高保護濾鏡
fn build_scale_filter(resolution: &str) -> String {
    match resolution {
        "2160p" => "scale=-2:'min(2160,ih)',scale=trunc(iw/2)*2:trunc(ih/2)*2".to_string(),
        "1080p" => "scale=-2:'min(1080,ih)',scale=trunc(iw/2)*2:trunc(ih/2)*2".to_string(),
        "720p" => "scale=-2:'min(720,ih)',scale=trunc(iw/2)*2:trunc(ih/2)*2".to_string(),
        _ => "scale=trunc(iw/2)*2:trunc(ih/2)*2".to_string(),
    }
}

/// 透過 stdin 寫入 'q' 優雅結束 FFmpeg，逾時則強制終止
fn graceful_stop_ffmpeg(child: &mut Child) {
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(b"q\n");
        let _ = stdin.flush();
    }
    for _ in 0..40 {
        if child.try_wait().ok().flatten().is_some() {
            return;
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// 單一分段秒級無損封裝輸出（MP4 +faststart 或 WebM）
fn remux_single_segment(
    ffmpeg_bin: &Path,
    src: &Path,
    dst: &Path,
    ext: &str,
) -> Result<(), String> {
    let mut cmd = Command::new(ffmpeg_bin);
    cmd.args(["-y", "-i"]).arg(src);
    if ext == "webm" {
        cmd.args(["-c:v", "libvpx-vp9", "-crf", "30", "-b:v", "0", "-c:a", "libopus"]);
    } else {
        cmd.args(["-c", "copy", "-movflags", "+faststart"]);
    }
    cmd.arg(dst);

    let status = cmd
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|e| format!("封裝輸出失敗：{e}"))?;

    if status.success() {
        Ok(())
    } else {
        Err("FFmpeg 封裝影片失敗".to_string())
    }
}

/// 多段錄影無損合併並輸出最終影片
fn concat_and_export_segments(
    ffmpeg_bin: &Path,
    temp_dir: &Path,
    segments: &[PathBuf],
    dst: &Path,
    ext: &str,
) -> Result<(), String> {
    let list_path = temp_dir.join("concat.txt");
    let mut content = String::new();
    for seg in segments {
        let escaped = seg
            .to_string_lossy()
            .replace('\\', "/")
            .replace('\'', "'\\''");
        content.push_str(&format!("file '{escaped}'\n"));
    }
    fs::write(&list_path, content).map_err(|e| format!("寫入合併清單失敗：{e}"))?;

    let mut cmd = Command::new(ffmpeg_bin);
    cmd.args(["-y", "-f", "concat", "-safe", "0", "-i"])
        .arg(&list_path);
    if ext == "webm" {
        cmd.args(["-c:v", "libvpx-vp9", "-crf", "30", "-b:v", "0", "-c:a", "libopus"]);
    } else {
        cmd.args(["-c", "copy", "-movflags", "+faststart"]);
    }
    cmd.arg(dst);

    let status = cmd
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|e| format!("合併分段失敗：{e}"))?;

    if status.success() {
        Ok(())
    } else {
        Err("FFmpeg 合併分段影片失敗".to_string())
    }
}

/// 清理檔名前綴中的非法字元
fn sanitize_prefix(prefix: &str) -> String {
    let cleaned: String = prefix
        .chars()
        .map(|c| match c {
            '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        "水月留影".to_string()
    } else {
        trimmed.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::{build_scale_filter, sanitize_prefix};

    #[test]
    fn sanitize_prefix_strips_illegal_chars_and_falls_back_on_empty() {
        assert_eq!(sanitize_prefix("my:rec/01*"), "my_rec_01_");
        assert_eq!(sanitize_prefix("   "), "水月留影");
    }

    #[test]
    fn build_scale_filter_preserves_even_dimensions() {
        assert!(build_scale_filter("1080p").contains("min(1080,ih)"));
        assert!(build_scale_filter("source").contains("trunc(iw/2)*2"));
    }
}
