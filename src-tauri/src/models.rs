//! 主行程（Rust）與前端（React）共用資料模型定義（models.rs）
//!
//! 用途說明：
//! - 定義所有透過 Tauri IPC 傳遞與 JSON 持久化的結構體，並以 `#[serde(rename_all = "camelCase")]`
//!   與 TypeScript 前端型別保持 100% 欄位對齊。

use serde::{Deserialize, Serialize};

/// 自訂區域框選座標（邏輯像素，相對於目標螢幕左上角）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RegionRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub display_id: Option<String>,
}

/// 圓形鏡頭泡泡停靠座標
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BubblePosition {
    pub x: i32,
    pub y: i32,
}

/// 全域快捷鍵設定
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutSettings {
    pub toggle_record: String,
    pub toggle_pause: String,
    pub toggle_bubble: String,
    pub cycle_bubble_size: String,
}

/// 應用程式完整持久化設定
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub theme_mode: String,
    pub tech_skin: String,
    pub recording_accent_color: String,

    pub capture_mode: String,
    pub selected_source_id: String,
    pub region: Option<RegionRect>,
    pub show_region_border: bool,

    pub camera_enabled: bool,
    pub camera_device_id: String,
    pub bubble_size_preset: String,
    pub bubble_custom_size: u32,
    pub bubble_shape: String,
    pub bubble_border_width: u32,
    pub bubble_border_color: String,
    pub bubble_border_sync_accent: bool,
    pub bubble_shadow: bool,
    pub bubble_mirror: bool,
    pub bubble_position: Option<BubblePosition>,

    pub mic_enabled: bool,
    pub mic_device_id: String,
    pub mic_volume: f64,
    pub system_audio_enabled: bool,
    pub system_audio_volume: f64,
    pub echo_cancellation: bool,
    pub noise_suppression: bool,

    pub resolution: String,
    pub fps: u32,
    pub bitrate_mode: String,
    pub custom_bitrate_mbps: u32,
    pub output_format: String,
    pub output_dir: String,
    pub filename_prefix: String,

    pub countdown_seconds: u32,
    pub hide_main_on_record: bool,
    pub show_floating_bar: bool,
    pub protect_floating_bar_from_capture: bool,
    pub open_folder_after_export: bool,
    pub show_desktop_notification: bool,

    pub shortcuts: ShortcutSettings,
}

/// 系統可擷取的螢幕或視窗來源資訊
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSourceInfo {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub source_type: String,
    pub thumbnail_data_url: String,
    pub display_id: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub x: Option<i32>,
    pub y: Option<i32>,
}

/// 歷史錄影輸出紀錄
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingRecord {
    pub id: String,
    pub file_name: String,
    pub file_path: String,
    pub format: String,
    pub duration_ms: u64,
    pub size_bytes: u64,
    pub created_at: i64,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

/// 跨視窗即時同步的錄影運行狀態
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingRuntimeState {
    pub status: String,
    pub countdown_remaining: u32,
    pub elapsed_ms: u64,
    pub export_progress: u32,
    pub notice_message: Option<String>,
    pub last_record: Option<RecordingRecord>,
}

/// 主顯示器邊界資訊
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayBounds {
    pub width: u32,
    pub height: u32,
    pub scale_factor: f64,
    pub x: i32,
    pub y: i32,
}

impl Default for RecordingRuntimeState {
    fn default() -> Self {
        Self {
            status: "idle".to_string(),
            countdown_remaining: 0,
            elapsed_ms: 0,
            export_progress: 0,
            notice_message: None,
            last_record: None,
        }
    }
}

/// 依據設定計算圓形泡泡實際像素直徑
pub fn resolve_bubble_diameter(settings: &AppSettings) -> u32 {
    match settings.bubble_size_preset.as_str() {
        "S" => 160,
        "M" => 240,
        "L" => 320,
        _ => settings.bubble_custom_size.clamp(120, 420),
    }
}
