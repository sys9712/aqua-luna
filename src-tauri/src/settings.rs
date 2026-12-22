//! 本機設定與歷史錄影紀錄持久化模組（settings.rs）
//!
//! 用途說明：
//! - 以原子寫入（先寫 `.tmp` 再 `rename`）維護 `settings.json` 與 `recordings.json`。
//! - 自動偵測跨平台預設桌面資料夾（Windows / macOS / Linux），若桌面目錄不存在則自動回退使用者家目錄。

use std::fs;
use std::path::{Path, PathBuf};

use crate::models::{AppSettings, RecordingRecord, ShortcutSettings};

/// 解析跨平台預設桌面目錄（若無桌面目錄則回退使用者家目錄）
pub fn resolve_default_desktop_dir() -> String {
    if let Some(desktop) = dirs::desktop_dir() {
        if desktop.exists() {
            return desktop.to_string_lossy().to_string();
        }
    }
    if let Some(home) = dirs::home_dir() {
        let zh_desktop = home.join("桌面");
        if zh_desktop.exists() {
            return zh_desktop.to_string_lossy().to_string();
        }
        return home.to_string_lossy().to_string();
    }
    ".".to_string()
}

/// 建立開箱即用的預設應用程式設定
pub fn create_default_settings() -> AppSettings {
    AppSettings {
        theme_mode: "dark".to_string(),
        tech_skin: "cyber-cyan".to_string(),
        recording_accent_color: "#E11D48".to_string(),

        capture_mode: "screen".to_string(),
        selected_source_id: "screen:0".to_string(),
        region: None,
        show_region_border: true,

        camera_enabled: true,
        camera_device_id: String::new(),
        bubble_size_preset: "M".to_string(),
        bubble_custom_size: 240,
        bubble_shape: "circle".to_string(),
        bubble_border_width: 4,
        bubble_border_color: "#FFFFFF".to_string(),
        bubble_border_sync_accent: false,
        bubble_shadow: true,
        bubble_mirror: true,
        bubble_position: None,

        mic_enabled: true,
        mic_device_id: String::new(),
        mic_volume: 1.0,
        system_audio_enabled: true,
        system_audio_volume: 1.0,
        echo_cancellation: true,
        noise_suppression: true,

        resolution: "1080p".to_string(),
        fps: 30,
        bitrate_mode: "high".to_string(),
        custom_bitrate_mbps: 12,
        output_format: "mp4".to_string(),
        output_dir: resolve_default_desktop_dir(),
        filename_prefix: "水月留影".to_string(),

        countdown_seconds: 3,
        hide_main_on_record: true,
        show_floating_bar: true,
        protect_floating_bar_from_capture: true,
        open_folder_after_export: false,
        show_desktop_notification: true,

        shortcuts: ShortcutSettings {
            toggle_record: "CommandOrControl+Shift+R".to_string(),
            toggle_pause: "CommandOrControl+Shift+P".to_string(),
            toggle_bubble: "CommandOrControl+Shift+C".to_string(),
            cycle_bubble_size: "CommandOrControl+Shift+S".to_string(),
        },
    }
}

/// 本機設定與紀錄管理結構
pub struct SettingsStore {
    settings_path: PathBuf,
    records_path: PathBuf,
    settings: AppSettings,
    records: Vec<RecordingRecord>,
}

impl SettingsStore {
    /// 初始化儲存服務並從磁碟載入既有設定
    pub fn new(app_data_dir: &Path) -> Self {
        let _ = fs::create_dir_all(app_data_dir);
        let settings_path = app_data_dir.join("settings.json");
        let records_path = app_data_dir.join("recordings.json");

        let settings = Self::load_settings(&settings_path);
        let records = Self::load_records(&records_path);

        Self {
            settings_path,
            records_path,
            settings,
            records,
        }
    }

    pub fn get_settings(&self) -> AppSettings {
        self.settings.clone()
    }

    /// 以局部 JSON Value 深度合併並持久化設定（支援前端局部欄位更新）
    pub fn update_partial(&mut self, partial: serde_json::Value) -> AppSettings {
        if let Ok(mut current_val) = serde_json::to_value(&self.settings) {
            merge_json(&mut current_val, partial);
            if let Ok(mut next) = serde_json::from_value::<AppSettings>(current_val) {
                if next.output_dir.trim().is_empty() {
                    next.output_dir = resolve_default_desktop_dir();
                }
                self.settings = next;
                Self::save_json_atomic(&self.settings_path, &self.settings);
            }
        }
        self.settings.clone()
    }

    /// 重設所有設定為預設值
    pub fn reset(&mut self) -> AppSettings {
        self.settings = create_default_settings();
        Self::save_json_atomic(&self.settings_path, &self.settings);
        self.settings.clone()
    }

    pub fn get_records(&self) -> Vec<RecordingRecord> {
        self.records.clone()
    }

    /// 新增錄影紀錄（保留最新 30 筆）
    pub fn add_record(&mut self, record: RecordingRecord) -> Vec<RecordingRecord> {
        self.records.insert(0, record);
        self.records.truncate(30);
        Self::save_json_atomic(&self.records_path, &self.records);
        self.records.clone()
    }

    /// 刪除指定紀錄（可選是否同步刪除實體檔案）
    pub fn remove_record(&mut self, id: &str, delete_file: bool) -> Vec<RecordingRecord> {
        if delete_file {
            if let Some(target) = self.records.iter().find(|r| r.id == id) {
                let _ = fs::remove_file(&target.file_path);
            }
        }
        self.records.retain(|r| r.id != id);
        Self::save_json_atomic(&self.records_path, &self.records);
        self.records.clone()
    }

    fn load_settings(path: &Path) -> AppSettings {
        let defaults = create_default_settings();
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Ok(mut base) = serde_json::to_value(&defaults) {
                    merge_json(&mut base, parsed);
                    if let Ok(merged) = serde_json::from_value::<AppSettings>(base) {
                        return merged;
                    }
                }
            }
        }
        Self::save_json_atomic(path, &defaults);
        defaults
    }

    fn load_records(path: &Path) -> Vec<RecordingRecord> {
        if let Ok(raw) = fs::read_to_string(path) {
            if let Ok(list) = serde_json::from_str::<Vec<RecordingRecord>>(&raw) {
                return list;
            }
        }
        Vec::new()
    }

    fn save_json_atomic<T: serde::Serialize>(path: &Path, data: &T) {
        if let Ok(json) = serde_json::to_string_pretty(data) {
            let tmp = path.with_extension("json.tmp");
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(&tmp, path);
            }
        }
    }
}

/// 遞迴合併兩個 JSON 物件（只覆蓋傳入的非 null 欄位或物件子欄位）
fn merge_json(base: &mut serde_json::Value, patch: serde_json::Value) {
    match (base, patch) {
        (serde_json::Value::Object(b), serde_json::Value::Object(p)) => {
            for (k, v) in p {
                merge_json(b.entry(k).or_insert(serde_json::Value::Null), v);
            }
        }
        (b, p) => {
            *b = p;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::merge_json;
    use serde_json::json;

    #[test]
    fn merge_json_updates_nested_keys_without_clobbering_siblings() {
        let mut base = json!({
            "fps": 30,
            "shortcuts": { "toggleRecord": "A", "togglePause": "B" }
        });
        merge_json(&mut base, json!({ "shortcuts": { "toggleRecord": "C" } }));
        assert_eq!(base["fps"], 30);
        assert_eq!(base["shortcuts"]["toggleRecord"], "C");
        assert_eq!(base["shortcuts"]["togglePause"], "B");
    }
}
