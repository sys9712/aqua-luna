//! 系統匣／選單列常駐控制模組（tray.rs）
//!
//! 用途說明：
//! - 使用 Tauri v2 原生 `TrayIconBuilder` 載入「琉璃月輪（左上紅點版）」常駐圖示。
//! - 提供左鍵點擊喚起主視窗，右鍵選單直接執行開始／停止錄影、暫停／繼續、開關圓形泡泡與結束程式。

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter,
};

use crate::windows;

/// 初始化系統匣常駐圖示與右鍵快捷選單
pub fn init_tray(app: &AppHandle) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, "show_studio", "開啟主控制視窗", true, None::<&str>)?;
    let record_item = MenuItem::with_id(app, "toggle_record", "開始 / 停止錄影", true, None::<&str>)?;
    let pause_item = MenuItem::with_id(app, "toggle_pause", "暫停 / 繼續錄影", true, None::<&str>)?;
    let bubble_item = MenuItem::with_id(app, "toggle_bubble", "顯示 / 隱藏圓形鏡頭泡泡", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "結束水月留影", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &record_item,
            &pause_item,
            &bubble_item,
            &sep,
            &show_item,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id("aqua-luna-tray")
        .menu(&menu)
        .tooltip("水月留影 · Aqua-Luna")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show_studio" => windows::show_studio_window(app),
            "toggle_record" => {
                let _ = app.emit("tray:action", "toggle-record");
            }
            "toggle_pause" => {
                let _ = app.emit("tray:action", "toggle-pause");
            }
            "toggle_bubble" => {
                let _ = app.emit("tray:action", "toggle-bubble");
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                windows::show_studio_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    let _ = builder.build(app)?;
    Ok(())
}
