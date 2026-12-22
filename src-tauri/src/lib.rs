//! 水月留影 · Aqua-Luna Rust + Tauri v2 後端核心進入點（lib.rs）
//!
//! 用途說明：
//! - 整合設定持久化、五大視窗協作、系統匣常駐圖示、全域快捷鍵與跨平台 FFmpeg 錄影引擎。
//! - 提供所有前端呼叫的 `#[tauri::command]` IPC 介面，並透過事件廣播同步所有開啟視窗的狀態。

mod models;
mod recorder;
mod settings;
mod shortcuts;
mod tray;
mod windows;

use std::sync::{Arc, Mutex};
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_opener::OpenerExt;

use crate::models::{
    AppSettings, BubblePosition, CaptureSourceInfo, DisplayBounds, RecordingRecord,
    RecordingRuntimeState, RegionRect,
};
use crate::recorder::RecorderEngine;
use crate::settings::SettingsStore;

/// 全域受控應用程式狀態
pub struct AppState {
    pub store: Arc<Mutex<SettingsStore>>,
    pub runtime: Arc<Mutex<RecordingRuntimeState>>,
    pub recorder: Arc<Mutex<RecorderEngine>>,
}

/// 廣播最新錄影運行狀態至全部視窗並同步倒數層與迷你控制列
fn broadcast_runtime(app: &AppHandle, state: &AppState, next: RecordingRuntimeState) {
    let settings = state.store.lock().unwrap().get_settings();
    {
        let mut rt = state.runtime.lock().unwrap();
        *rt = next.clone();
    }
    windows::sync_by_runtime_state(app, &next, &settings);
    let _ = app.emit("runtime:changed", next);
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> AppSettings {
    state.store.lock().unwrap().get_settings()
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    partial: serde_json::Value,
) -> AppSettings {
    let has_shortcuts = partial.get("shortcuts").is_some();
    let updated = state.store.lock().unwrap().update_partial(partial);
    windows::sync_bubble_window(&app, &updated);
    let _ = app.emit("settings:changed", updated.clone());
    if has_shortcuts {
        shortcuts::register_all_shortcuts(&app, &updated.shortcuts);
    }
    updated
}

#[tauri::command]
fn reset_settings(app: AppHandle, state: State<'_, AppState>) -> AppSettings {
    let reset = state.store.lock().unwrap().reset();
    windows::sync_bubble_window(&app, &reset);
    let _ = app.emit("settings:changed", reset.clone());
    shortcuts::register_all_shortcuts(&app, &reset.shortcuts);
    reset
}

#[tauri::command]
fn get_capture_sources(app: AppHandle) -> Vec<CaptureSourceInfo> {
    let mut list = Vec::new();
    if let Ok(monitors) = app.available_monitors() {
        for (idx, mon) in monitors.into_iter().enumerate() {
            let name = mon
                .name()
                .cloned()
                .unwrap_or_else(|| format!("顯示器 {}", idx + 1));
            let size = mon.size();
            let pos = mon.position();
            list.push(CaptureSourceInfo {
                id: format!("screen:{idx}"),
                name,
                source_type: "screen".to_string(),
                thumbnail_data_url: String::new(),
                display_id: idx.to_string(),
                width: Some(size.width),
                height: Some(size.height),
                x: Some(pos.x),
                y: Some(pos.y),
            });
        }
    }
    list
}

#[tauri::command]
fn get_primary_display_bounds(app: AppHandle) -> DisplayBounds {
    if let Ok(Some(mon)) = app.primary_monitor() {
        let scale = mon.scale_factor();
        return DisplayBounds {
            width: (mon.size().width as f64 / scale).round() as u32,
            height: (mon.size().height as f64 / scale).round() as u32,
            scale_factor: scale,
            x: (mon.position().x as f64 / scale).round() as i32,
            y: (mon.position().y as f64 / scale).round() as i32,
        };
    }
    DisplayBounds {
        width: 1920,
        height: 1080,
        scale_factor: 1.0,
        x: 0,
        y: 0,
    }
}

#[tauri::command]
fn open_region_selector(app: AppHandle) {
    windows::open_region_selector(&app);
}

#[tauri::command]
fn confirm_region_selection(
    app: AppHandle,
    state: State<'_, AppState>,
    rect: RegionRect,
) -> AppSettings {
    windows::close_region_selector(&app);
    let patch = serde_json::json!({
        "captureMode": "region",
        "region": rect,
    });
    let updated = state.store.lock().unwrap().update_partial(patch);
    let _ = app.emit("settings:changed", updated.clone());
    windows::show_studio_window(&app);
    updated
}

#[tauri::command]
fn cancel_region_selection(app: AppHandle) {
    windows::close_region_selector(&app);
}

#[tauri::command]
fn move_bubble_window(
    app: AppHandle,
    state: State<'_, AppState>,
    delta_x: f64,
    delta_y: f64,
) {
    if let Some((x, y)) = windows::move_bubble_by(&app, delta_x, delta_y) {
        let _ = state.store.lock().unwrap().update_partial(serde_json::json!({
            "bubblePosition": BubblePosition { x, y }
        }));
    }
}

#[tauri::command]
fn move_floating_bar(app: AppHandle, delta_x: f64, delta_y: f64) {
    windows::move_floating_bar_by(&app, delta_x, delta_y);
}

#[tauri::command]
fn hide_floating_bar(app: AppHandle, state: State<'_, AppState>) {
    let settings = state.store.lock().unwrap().get_settings();
    windows::set_floating_bar_visible(&app, false, &settings);
}

#[tauri::command]
fn show_studio_window(app: AppHandle) {
    windows::show_studio_window(&app);
}

#[tauri::command]
fn get_runtime_state(state: State<'_, AppState>) -> RecordingRuntimeState {
    state.runtime.lock().unwrap().clone()
}

#[tauri::command]
fn get_recent_recordings(state: State<'_, AppState>) -> Vec<RecordingRecord> {
    state.store.lock().unwrap().get_records()
}

#[tauri::command]
fn delete_recording_record(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
    delete_file: bool,
) -> Vec<RecordingRecord> {
    let next = state.store.lock().unwrap().remove_record(&id, delete_file);
    let _ = app.emit("records:changed", next.clone());
    next
}

#[tauri::command]
fn cycle_bubble_size(app: AppHandle, state: State<'_, AppState>) -> AppSettings {
    let cur = state.store.lock().unwrap().get_settings();
    let next_preset = match cur.bubble_size_preset.as_str() {
        "S" => "M",
        "M" => "L",
        _ => "S",
    };
    let updated = state.store.lock().unwrap().update_partial(serde_json::json!({
        "cameraEnabled": true,
        "bubbleSizePreset": next_preset,
    }));
    windows::sync_bubble_window(&app, &updated);
    let _ = app.emit("settings:changed", updated.clone());
    updated
}

/// 啟動錄影（含倒數計時、擷取區域計算、Rust FFmpeg 錄影啟動與背景計時執行緒）
#[tauri::command]
fn start_recording(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    {
        let rt = state.runtime.lock().unwrap();
        if rt.status != "idle" {
            return Ok(());
        }
    }

    let settings = state.store.lock().unwrap().get_settings();
    let capture_rect = resolve_capture_rect(&app, &settings);

    let store_arc = Arc::clone(&state.store);
    let runtime_arc = Arc::clone(&state.runtime);
    let recorder_arc = Arc::clone(&state.recorder);
    let app_clone = app.clone();

    std::thread::spawn(move || {
        // 步驟 1：執行倒數計時
        if settings.countdown_seconds > 0 {
            for sec in (1..=settings.countdown_seconds).rev() {
                let next = RecordingRuntimeState {
                    status: "countdown".to_string(),
                    countdown_remaining: sec,
                    elapsed_ms: 0,
                    export_progress: 0,
                    notice_message: None,
                    last_record: None,
                };
                {
                    *runtime_arc.lock().unwrap() = next.clone();
                }
                windows::sync_by_runtime_state(&app_clone, &next, &settings);
                let _ = app_clone.emit("runtime:changed", next);
                std::thread::sleep(Duration::from_secs(1));
            }
        }

        // 步驟 2：啟動 Rust FFmpeg 錄影核心
        let start_res = recorder_arc
            .lock()
            .unwrap()
            .start(&settings, capture_rect);

        match start_res {
            Ok(fallback_notice) => {
                if settings.hide_main_on_record {
                    windows::hide_studio_window(&app_clone);
                }

                let next = RecordingRuntimeState {
                    status: "recording".to_string(),
                    countdown_remaining: 0,
                    elapsed_ms: 0,
                    export_progress: 0,
                    notice_message: fallback_notice,
                    last_record: None,
                };
                {
                    *runtime_arc.lock().unwrap() = next.clone();
                }
                windows::sync_by_runtime_state(&app_clone, &next, &settings);
                let _ = app_clone.emit("runtime:changed", next);

                // 步驟 3：背景計時執行緒（每 500ms 廣播有效錄影時長並監控 FFmpeg 存活）
                loop {
                    std::thread::sleep(Duration::from_millis(500));
                    let (active, paused, elapsed, crashed_err) = {
                        let mut rec = recorder_arc.lock().unwrap();
                        let crashed = rec.check_child_exited();
                        (rec.is_active(), rec.is_paused(), rec.current_elapsed_ms(), crashed)
                    };
                    if let Some(err_msg) = crashed_err {
                        let cur_settings = store_arc.lock().unwrap().get_settings();
                        let failed = RecordingRuntimeState {
                            status: "idle".to_string(),
                            countdown_remaining: 0,
                            elapsed_ms: 0,
                            export_progress: 0,
                            notice_message: Some(err_msg),
                            last_record: None,
                        };
                        *runtime_arc.lock().unwrap() = failed.clone();
                        windows::sync_by_runtime_state(&app_clone, &failed, &cur_settings);
                        let _ = app_clone.emit("runtime:changed", failed);
                        windows::show_studio_window(&app_clone);
                        break;
                    }
                    if !active {
                        break;
                    }
                    if !paused {
                        let mut rt = runtime_arc.lock().unwrap();
                        if rt.status == "recording" {
                            rt.elapsed_ms = elapsed;
                            let _ = app_clone.emit("runtime:changed", rt.clone());
                        }
                    }
                }
            }
            Err(err_msg) => {
                let next = RecordingRuntimeState {
                    status: "idle".to_string(),
                    countdown_remaining: 0,
                    elapsed_ms: 0,
                    export_progress: 0,
                    notice_message: Some(err_msg),
                    last_record: None,
                };
                let cur_settings = store_arc.lock().unwrap().get_settings();
                {
                    *runtime_arc.lock().unwrap() = next.clone();
                }
                windows::sync_by_runtime_state(&app_clone, &next, &cur_settings);
                let _ = app_clone.emit("runtime:changed", next);
            }
        }
    });

    Ok(())
}

/// 切換暫停／繼續錄影
#[tauri::command]
fn toggle_pause_recording(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let settings = state.store.lock().unwrap().get_settings();
    let paused = state.recorder.lock().unwrap().toggle_pause(&settings)?;
    let elapsed = state.recorder.lock().unwrap().current_elapsed_ms();

    let mut next = state.runtime.lock().unwrap().clone();
    next.status = if paused {
        "paused".to_string()
    } else {
        "recording".to_string()
    };
    next.elapsed_ms = elapsed;
    broadcast_runtime(&app, &state, next);
    Ok(())
}

/// 停止錄影並匯出標準 MP4 / WebM 至桌面
#[tauri::command]
fn stop_recording(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let settings = state.store.lock().unwrap().get_settings();
    let exporting = RecordingRuntimeState {
        status: "exporting".to_string(),
        countdown_remaining: 0,
        elapsed_ms: state.recorder.lock().unwrap().current_elapsed_ms(),
        export_progress: 45,
        notice_message: Some("正在封裝並輸出標準影片至目標資料夾...".to_string()),
        last_record: None,
    };
    broadcast_runtime(&app, &state, exporting);

    let store_arc = Arc::clone(&state.store);
    let runtime_arc = Arc::clone(&state.runtime);
    let recorder_arc = Arc::clone(&state.recorder);
    let app_clone = app.clone();

    std::thread::spawn(move || {
        let result = recorder_arc.lock().unwrap().stop_and_export(&settings);
        match result {
            Ok(record) => {
                let records = store_arc.lock().unwrap().add_record(record.clone());
                let _ = app_clone.emit("records:changed", records);

                if settings.show_desktop_notification {
                    let _ = app_clone
                        .notification()
                        .builder()
                        .title("水月留影：錄影已輸出")
                        .body(format!("已儲存至：{}", record.file_name))
                        .show();
                }

                if settings.open_folder_after_export {
                    let _ = app_clone.opener().reveal_item_in_dir(&record.file_path);
                }

                let done = RecordingRuntimeState {
                    status: "idle".to_string(),
                    countdown_remaining: 0,
                    elapsed_ms: 0,
                    export_progress: 100,
                    notice_message: Some(format!("已輸出至：{}", record.file_name)),
                    last_record: Some(record),
                };
                {
                    *runtime_arc.lock().unwrap() = done.clone();
                }
                windows::sync_by_runtime_state(&app_clone, &done, &settings);
                let _ = app_clone.emit("runtime:changed", done);
                windows::show_studio_window(&app_clone);
            }
            Err(err_msg) => {
                let failed = RecordingRuntimeState {
                    status: "idle".to_string(),
                    countdown_remaining: 0,
                    elapsed_ms: 0,
                    export_progress: 0,
                    notice_message: Some(err_msg),
                    last_record: None,
                };
                {
                    *runtime_arc.lock().unwrap() = failed.clone();
                }
                windows::sync_by_runtime_state(&app_clone, &failed, &settings);
                let _ = app_clone.emit("runtime:changed", failed);
                windows::show_studio_window(&app_clone);
            }
        }
    });

    Ok(())
}

/// 計算實際要擷取的實體像素座標 `(x, y, width, height)`
fn resolve_capture_rect(app: &AppHandle, settings: &AppSettings) -> (i32, i32, u32, u32) {
    if settings.capture_mode == "region" {
        if let Some(reg) = &settings.region {
            let sf = if reg.scale_factor > 0.0 {
                reg.scale_factor
            } else {
                1.0
            };
            return (
                (reg.x as f64 * sf).round() as i32,
                (reg.y as f64 * sf).round() as i32,
                (reg.width as f64 * sf).round().max(64.0) as u32,
                (reg.height as f64 * sf).round().max(64.0) as u32,
            );
        }
    }

    if let Ok(monitors) = app.available_monitors() {
        let idx = settings
            .selected_source_id
            .strip_prefix("screen:")
            .and_then(|s| s.parse::<usize>().ok())
            .unwrap_or(0);
        if let Some(mon) = monitors.get(idx).or_else(|| monitors.first()) {
            return (
                mon.position().x,
                mon.position().y,
                mon.size().width,
                mon.size().height,
            );
        }
    }
    (0, 0, 1920, 1080)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "linux")]
    if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let handle = app.handle();
            let app_data_dir = handle
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("aqua-luna"));

            let store = SettingsStore::new(&app_data_dir);
            let initial_settings = store.get_settings();
            let recorder = RecorderEngine::new(app_data_dir);

            app.manage(AppState {
                store: Arc::new(Mutex::new(store)),
                runtime: Arc::new(Mutex::new(RecordingRuntimeState::default())),
                recorder: Arc::new(Mutex::new(recorder)),
            });

            // 建立系統匣常駐圖示、全域快捷鍵與初始圓形鏡頭泡泡
            let _ = tray::init_tray(handle);
            shortcuts::register_all_shortcuts(handle, &initial_settings.shortcuts);
            windows::sync_bubble_window(handle, &initial_settings);

            // 主控制視窗點擊關閉時縮至系統匣常駐
            if let Some(studio) = app.get_webview_window("studio") {
                let studio_clone = studio.clone();
                studio.on_window_event(move |event| {
                    if let WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = studio_clone.hide();
                    }
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            reset_settings,
            get_capture_sources,
            get_primary_display_bounds,
            open_region_selector,
            confirm_region_selection,
            cancel_region_selection,
            move_bubble_window,
            move_floating_bar,
            hide_floating_bar,
            show_studio_window,
            get_runtime_state,
            get_recent_recordings,
            delete_recording_record,
            cycle_bubble_size,
            start_recording,
            toggle_pause_recording,
            stop_recording,
        ])
        .run(tauri::generate_context!())
        .expect("啟動水月留影（Aqua-Luna）失敗");
}
