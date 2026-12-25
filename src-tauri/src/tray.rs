use crate::slideshow;
use crate::updater;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub fn open_or_focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        let _ = app.emit("app:window-shown", ());
        return;
    }

    // Zero-waste tray mode: recreate lightweight WebView2 window on demand when closed previously
    if let Ok(builder) = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Wallpaper Sync v6.0.1 - Desktop Wallpaper Manager")
        .inner_size(1220.0, 820.0)
        .min_inner_size(860.0, 600.0)
        .center()
        .visible(true)
        .build()
    {
        let _ = builder.set_focus();
    }
}

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let open_item = MenuItem::with_id(app, "open_dashboard", "Open Dashboard", true, None::<&str>)?;
    let next_item = MenuItem::with_id(app, "next_wallpaper", "Next Wallpaper", true, None::<&str>)?;
    let check_item = MenuItem::with_id(app, "check_updates", "Check for updates", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit_app", "Quit", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&open_item, &next_item, &check_item, &sep, &quit_item])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Wallpaper Sync")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open_dashboard" => open_or_focus_main_window(app),
            "next_wallpaper" => {
                let h = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = slideshow::next_wallpaper_instant(Some(&h)).await;
                });
            }
            "check_updates" => {
                let h = app.clone();
                tauri::async_runtime::spawn(async move {
                    updater::check_for_updates(Some(&h)).await;
                });
            }
            "quit_app" => {
                crate::live_engine::stop_live_wallpapers(app);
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
                open_or_focus_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}
