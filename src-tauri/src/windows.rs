//! Tauri v2 五大視窗協作管理模組（windows.rs）
//!
//! 用途說明：
//! - 統一管理 5 個獨立視窗的生命週期、位置、尺寸、透明無邊框與滑鼠穿透：
//!   1. `studio`（主控制視窗）
//!   2. `bubble`（圓形鏡頭泡泡：無邊框、透明、置頂、可拖曳與 S/M/L 縮放）
//!   3. `countdown`（倒數計時覆蓋層：全螢幕透明、完全穿透滑鼠事件）
//!   4. `region`（自訂區域框選覆蓋層：全螢幕半透明遮罩）
//!   5. `floating-bar`（錄影中迷你浮動控制列：支援防擷取保護）

use tauri::{
    AppHandle, LogicalPosition, LogicalSize, Manager, PhysicalPosition, WebviewUrl,
    WebviewWindowBuilder,
};

use crate::models::{resolve_bubble_diameter, AppSettings, RecordingRuntimeState};

const BUBBLE_PADDING_X: u32 = 32;
const BUBBLE_PADDING_TOP: u32 = 24;
const BUBBLE_PADDING_BOTTOM: u32 = 64;

/// 顯示並聚焦主控制視窗
pub fn show_studio_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("studio") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

/// 隱藏主控制視窗（例如錄影開始時自動隱藏）
pub fn hide_studio_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("studio") {
        let _ = win.hide();
    }
}

/// 依據設定同步建立、調整尺寸或關閉圓形鏡頭泡泡視窗
pub fn sync_bubble_window(app: &AppHandle, settings: &AppSettings) {
    if !settings.camera_enabled {
        if let Some(win) = app.get_webview_window("bubble") {
            let _ = win.close();
        }
        return;
    }

    let diameter = resolve_bubble_diameter(settings);
    let win_w = (diameter + BUBBLE_PADDING_X * 2) as f64;
    let win_h = (diameter + BUBBLE_PADDING_TOP + BUBBLE_PADDING_BOTTOM) as f64;

    if let Some(win) = app.get_webview_window("bubble") {
        // 縮放時維持泡泡中心點不跳動
        if let (Ok(pos), Ok(size), Ok(scale)) = (
            win.outer_position(),
            win.outer_size(),
            win.scale_factor(),
        ) {
            let cur_w = size.width as f64 / scale;
            let cur_h = size.height as f64 / scale;
            let cur_x = pos.x as f64 / scale;
            let cur_y = pos.y as f64 / scale;
            let next_x = cur_x + (cur_w - win_w) / 2.0;
            let next_y = cur_y + (cur_h - win_h) / 2.0;
            let _ = win.set_size(LogicalSize::new(win_w, win_h));
            let _ = win.set_position(LogicalPosition::new(next_x, next_y));
        } else {
            let _ = win.set_size(LogicalSize::new(win_w, win_h));
        }
        let _ = win.show();
        return;
    }

    // 計算初始預設位置（右下角留白）
    let (default_x, default_y) = if let Ok(Some(mon)) = app.primary_monitor() {
        let scale = mon.scale_factor();
        let sw = mon.size().width as f64 / scale;
        let sh = mon.size().height as f64 / scale;
        let sx = mon.position().x as f64 / scale;
        let sy = mon.position().y as f64 / scale;
        (sx + sw - win_w - 24.0, sy + sh - win_h - 48.0)
    } else {
        (900.0, 500.0)
    };

    let (start_x, start_y) = match &settings.bubble_position {
        Some(p) => (p.x as f64, p.y as f64),
        None => (default_x, default_y),
    };

    let builder = WebviewWindowBuilder::new(
        app,
        "bubble",
        WebviewUrl::App("index.html#/bubble".into()),
    )
    .title("水月留影鏡頭泡泡")
    .inner_size(win_w, win_h)
    .position(start_x, start_y)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .resizable(false)
    .skip_taskbar(true)
    .shadow(false);

    if let Ok(win) = builder.build() {
        let _ = win.show();
    }
}

/// 以相對位移平滑移動圓形鏡頭泡泡並回傳最新邏輯座標
pub fn move_bubble_by(app: &AppHandle, dx: f64, dy: f64) -> Option<(i32, i32)> {
    let win = app.get_webview_window("bubble")?;
    let pos = win.outer_position().ok()?;
    let scale = win.scale_factor().unwrap_or(1.0);
    let next_phys_x = pos.x + (dx * scale).round() as i32;
    let next_phys_y = pos.y + (dy * scale).round() as i32;
    let _ = win.set_position(PhysicalPosition::new(next_phys_x, next_phys_y));
    Some((
        (next_phys_x as f64 / scale).round() as i32,
        (next_phys_y as f64 / scale).round() as i32,
    ))
}

/// 開啟或關閉全螢幕透明倒數覆蓋層（完全穿透滑鼠事件）
pub fn set_countdown_visible(app: &AppHandle, visible: bool) {
    if !visible {
        if let Some(win) = app.get_webview_window("countdown") {
            let _ = win.close();
        }
        return;
    }

    if let Some(win) = app.get_webview_window("countdown") {
        let _ = win.show();
        return;
    }

    let (x, y, w, h) = primary_monitor_logical_rect(app);
    let builder = WebviewWindowBuilder::new(
        app,
        "countdown",
        WebviewUrl::App("index.html#/countdown".into()),
    )
    .title("倒數計時")
    .inner_size(w, h)
    .position(x, y)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .resizable(false)
    .skip_taskbar(true)
    .shadow(false);

    if let Ok(win) = builder.build() {
        let _ = win.set_ignore_cursor_events(true);
        let _ = win.show();
    }
}

/// 開啟全螢幕自訂區域框選覆蓋層
pub fn open_region_selector(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("region") {
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    let (x, y, w, h) = primary_monitor_logical_rect(app);
    let builder = WebviewWindowBuilder::new(
        app,
        "region",
        WebviewUrl::App("index.html#/region".into()),
    )
    .title("自訂區域框選")
    .inner_size(w, h)
    .position(x, y)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .resizable(false)
    .skip_taskbar(true)
    .shadow(false);

    if let Ok(win) = builder.build() {
        let _ = win.show();
        let _ = win.set_focus();
    }
}

/// 關閉自訂區域框選視窗
pub fn close_region_selector(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("region") {
        let _ = win.close();
    }
}

/// 開啟或關閉錄影中迷你浮動控制列
pub fn set_floating_bar_visible(app: &AppHandle, visible: bool, settings: &AppSettings) {
    if !visible || !settings.show_floating_bar {
        if let Some(win) = app.get_webview_window("floating-bar") {
            let _ = win.close();
        }
        return;
    }

    if let Some(win) = app.get_webview_window("floating-bar") {
        let _ = win.set_content_protected(settings.protect_floating_bar_from_capture);
        let _ = win.show();
        return;
    }

    let (mx, my, mw, mh) = primary_monitor_logical_rect(app);
    let bar_w = 430.0;
    let bar_h = 66.0;
    let start_x = mx + (mw - bar_w) / 2.0;
    let start_y = my + mh - bar_h - 32.0;

    let builder = WebviewWindowBuilder::new(
        app,
        "floating-bar",
        WebviewUrl::App("index.html#/floating-bar".into()),
    )
    .title("錄影控制列")
    .inner_size(bar_w, bar_h)
    .position(start_x, start_y)
    .decorations(false)
    .transparent(true)
    .always_on_top(true)
    .resizable(false)
    .skip_taskbar(true)
    .shadow(false);

    if let Ok(win) = builder.build() {
        let _ = win.set_content_protected(settings.protect_floating_bar_from_capture);
        let _ = win.show();
    }
}

/// 移動迷你浮動控制列
pub fn move_floating_bar_by(app: &AppHandle, dx: f64, dy: f64) {
    if let Some(win) = app.get_webview_window("floating-bar") {
        if let Ok(pos) = win.outer_position() {
            let scale = win.scale_factor().unwrap_or(1.0);
            let next_x = pos.x + (dx * scale).round() as i32;
            let next_y = pos.y + (dy * scale).round() as i32;
            let _ = win.set_position(PhysicalPosition::new(next_x, next_y));
        }
    }
}

/// 依執行狀態同步倒數層與迷你控制列顯示
pub fn sync_by_runtime_state(
    app: &AppHandle,
    state: &RecordingRuntimeState,
    settings: &AppSettings,
) {
    set_countdown_visible(app, state.status == "countdown");
    let active = state.status == "recording" || state.status == "paused";
    set_floating_bar_visible(app, active, settings);
}

/// 取得主顯示器邏輯像素邊界
fn primary_monitor_logical_rect(app: &AppHandle) -> (f64, f64, f64, f64) {
    if let Ok(Some(mon)) = app.primary_monitor() {
        let scale = mon.scale_factor();
        return (
            mon.position().x as f64 / scale,
            mon.position().y as f64 / scale,
            mon.size().width as f64 / scale,
            mon.size().height as f64 / scale,
        );
    }
    (0.0, 0.0, 1920.0, 1080.0)
}
