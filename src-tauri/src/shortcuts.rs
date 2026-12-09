//! 跨平台全域快捷鍵管理模組（shortcuts.rs）
//!
//! 用途說明：
//! - 透過 `tauri-plugin-global-shortcut` 註冊 4 組全域快捷鍵：
//!   1. 開始 / 停止錄影
//!   2. 暫停 / 繼續錄影
//!   3. 顯示 / 隱藏圓形鏡頭泡泡
//!   4. 循環切換 S / M / L 泡泡尺寸

use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use crate::models::ShortcutSettings;

/// 清除舊綁定並重新註冊所有全域快捷鍵
pub fn register_all_shortcuts(app: &AppHandle, shortcuts: &ShortcutSettings) {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();

    try_register(app, &shortcuts.toggle_record, "toggle-record");
    try_register(app, &shortcuts.toggle_pause, "toggle-pause");
    try_register(app, &shortcuts.toggle_bubble, "toggle-bubble");
    try_register(app, &shortcuts.cycle_bubble_size, "cycle-bubble-size");
}

fn try_register(app: &AppHandle, accel: &str, action: &'static str) {
    let trimmed = accel.trim();
    if trimmed.is_empty() {
        return;
    }
    let _ = app.global_shortcut().on_shortcut(trimmed, move |app, _sc, event| {
        if event.state() == ShortcutState::Pressed {
            let _ = app.emit("tray:action", action);
        }
    });
}
