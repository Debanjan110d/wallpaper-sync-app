pub mod autostart;
pub mod catalog;
pub mod commands;
pub mod config;
pub mod diagnostics;
pub mod download_manager;
pub mod image_proc;
pub mod live_engine;
pub mod metadata;
pub mod monitors;
pub mod remote_config;
pub mod settings;
pub mod slideshow;
pub mod starter_pack;
pub mod storage_provider;
pub mod tray;
pub mod updater;
pub mod wallpaper_engine;
pub mod watchdog;

use crate::download_manager::GLOBAL_DOWNLOAD_MANAGER;
use crate::settings::load_settings;
use std::time::Duration;
use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            tray::open_or_focus_main_window(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--startup"]),
        ))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_deep_link::init())
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    // Destroy WebView window on close so tray idle RAM stays ~8-18 MB!
                    // Single-instance or tray double-click recreates the window cleanly.
                    let _ = window.app_handle().emit("app:window-hidden", ());
                    let _ = api;
                }
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();
            println!("[tauri] setup() started");

            // 1. Setup native system tray
            tray::setup_tray(&handle)?;
            println!("[tauri] tray setup complete");

            // 2. Register & migrate Windows autostart cleanly (release builds)
            #[cfg(not(debug_assertions))]
            {
                let status = autostart::sync_startup_on_boot(&handle);
                println!(
                    "[tauri] startup state: registered={} enabled={} approved={}",
                    status.registered, status.enabled, status.approved_by_windows
                );
            }

            // 3. Ensure dashboard window visibility matches launch mode
            let is_startup_launch = std::env::args().any(|a| a == "--startup");
            if let Some(win) = handle.get_webview_window("main") {
                if is_startup_launch {
                    println!("[tauri] --startup detected, hiding main window to tray");
                    let _ = win.hide();
                } else {
                    println!("[tauri] showing and focusing main window");
                    let _ = win.unminimize();
                    let _ = win.show();
                    let _ = win.set_focus();
                }
            } else {
                eprintln!("[tauri] WARNING: webview window 'main' not found during setup");
            }

            // 4. Initialize async DownloadManager, Watchdog, Slideshow, Remote Config & Startup Checks
            let h_init = handle.clone();
            tauri::async_runtime::spawn(async move {
                GLOBAL_DOWNLOAD_MANAGER.init(h_init.clone()).await;

                watchdog::start_watchdog_loop(h_init.clone());
                slideshow::restart_slideshow_scheduler(h_init.clone());

                let s = load_settings();

                // One-time non-destructive EXIF orientation thumbnail & render cache self-heal on v6.1.2+
                if !s.orientation_exif_v2_repaired {
                    let h_heal = h_init.clone();
                    tauri::async_runtime::spawn(async move {
                        match commands::run_orientation_repair(Some(&h_heal)).await {
                            Ok(report) => {
                                println!("[tauri] EXIF orientation self-heal complete: {}", report);
                                let mut cur = load_settings();
                                cur.orientation_exif_v2_repaired = true;
                                let _ = settings::save_settings(&cur);
                            }
                            Err(err) => {
                                eprintln!("[tauri] EXIF orientation self-heal skipped: {}", err);
                            }
                        }
                    });
                }

                let api_url = config::resolve_api_url(&s.api_url);
                let token = config::resolve_sync_token(&s.sync_token);

                println!("[tauri] running startup metadata sync against {}", api_url);
                let res = metadata::sync_metadata_with_server(&api_url, &token, |_, _| {}).await;
                println!(
                    "[tauri] startup metadata sync status={} collections={} wallpapers={} new={} err={:?}",
                    res.status, res.collections_count, res.wallpapers_count, res.new_wallpapers_count, res.error
                );
                if res.new_wallpapers_count > 0 {
                    remote_config::notify_new_wallpapers_if_any(
                        Some(&h_init),
                        res.new_wallpapers_count,
                        res.new_collections.clone(),
                    )
                    .await;
                }
                let _ = remote_config::check_remote_broadcasts_and_config(Some(&h_init)).await;
                let _ = h_init.emit("sync-complete", ());

                // Auto-resume active live wallpaper cleanly if enabled
                if s.live_active && !s.live_wallpaper_path.trim().is_empty() {
                    let live_path = s.live_wallpaper_path.clone();
                    let live_fit = s.live_fit_mode.clone();
                    let h_live = h_init.clone();
                    let h_live_inner = h_live.clone();
                    if std::path::Path::new(&live_path).exists() {
                        let _ = h_live.run_on_main_thread(move || {
                            let _ = crate::live_engine::start_live_wallpaper(
                                &h_live_inner,
                                None,
                                &live_path,
                                Some(&live_fit),
                            );
                        });
                    }
                }

                tokio::time::sleep(Duration::from_secs(3)).await;
                if s.notify_app_updates {
                    let _ = updater::check_for_updates(Some(&h_init)).await;
                }
            });

            // 5. Periodic background metadata + update check loop
            let h_loop = handle.clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    let s = load_settings();
                    let iv_ms = s.auto_sync_interval.max(15 * 60 * 1000);
                    tokio::time::sleep(Duration::from_millis(iv_ms)).await;

                    let cur = load_settings();
                    let api_url = config::resolve_api_url(&cur.api_url);
                    let token = config::resolve_sync_token(&cur.sync_token);

                    if cur.auto_sync {
                        let res = metadata::sync_metadata_with_server(&api_url, &token, |_, _| {}).await;
                        if res.new_wallpapers_count > 0 {
                            remote_config::notify_new_wallpapers_if_any(
                                Some(&h_loop),
                                res.new_wallpapers_count,
                                res.new_collections.clone(),
                            )
                            .await;
                        }
                        let _ = h_loop.emit("sync-complete", ());
                    }
                    let _ = remote_config::check_remote_broadcasts_and_config(Some(&h_loop)).await;
                    if cur.notify_app_updates {
                        let _ = updater::check_for_updates(Some(&h_loop)).await;
                    }
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_app_version,
            commands::is_packaged,
            commands::get_settings,
            commands::save_connection_settings,
            commands::get_wallpapers,
            commands::get_wallpaper_count,
            commands::get_local_metadata,
            commands::sync_metadata_now,
            commands::sync_library_full,
            commands::next_wallpaper,
            commands::sync_now,
            commands::preview_starter_pack,
            commands::complete_onboarding,
            commands::update_preferred_categories,
            commands::enqueue_starter_pack,
            commands::enqueue_starter_pack_collections,
            commands::enqueue_wallpapers,
            commands::enqueue_collection,
            commands::enqueue_category,
            commands::enqueue_remaining_wallpapers,
            commands::get_download_queue_status,
            commands::pause_downloads,
            commands::resume_downloads,
            commands::cancel_downloads,
            commands::retry_failed_downloads,
            commands::clear_failed_downloads,
            commands::get_monitors,
            commands::apply_wallpaper_to_monitor,
            commands::set_wallpaper,
            commands::update_enhance_settings,
            commands::clear_enhance_cache,
            commands::repair_library_orientations,
            commands::get_dominant_color,
            commands::toggle_slideshow,
            commands::toggle_random,
            commands::update_interval,
            commands::update_slideshow_source,
            commands::update_slideshow_order,
            commands::toggle_auto_sync,
            commands::update_sync_interval,
            commands::toggle_notify_wallpapers,
            commands::toggle_notify_updates,
            commands::toggle_sync_on_startup,
            commands::get_startup_status,
            commands::toggle_startup,
            commands::toggle_selection,
            commands::upload_wallpapers,
            commands::delete_wallpaper,
            commands::clear_local_wallpapers,
            commands::open_wallpaper_dir,
            commands::get_wallpaper_dir,
            commands::get_watchdog_status,
            commands::toggle_watchdog,
            commands::verify_watchdog_now,
            commands::perform_health_check,
            commands::fix_health_issue,
            commands::trim_memory,
            commands::get_remote_config,
            commands::check_remote_config,
            commands::open_external_url,
            commands::get_notifications_cmd,
            commands::clear_notifications_cmd,
            commands::dismiss_notification_cmd,
            commands::mark_all_notifications_read_cmd,
            commands::get_diagnostics_summary,
            commands::clear_diagnostics,
            commands::toggle_telemetry,
            commands::set_telemetry_prompted,
            commands::send_diagnostics_now,
            commands::submit_review,
            commands::get_update_state,
            commands::check_for_updates_cmd,
            commands::download_update_cmd,
            commands::install_update_cmd,
            commands::ignore_update_cmd,
            commands::clear_ignored_update_cmd,
            commands::get_live_capabilities,
            commands::get_live_status,
            commands::set_live_wallpaper,
            commands::stop_live_wallpaper,
            commands::toggle_live_pause_on_fullscreen,
            commands::toggle_live_pause_on_battery,
            commands::install_live_pack_by_code,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Wallpaper Sync App")
        .run(|app_handle, event| {
            // Keep tray app alive even when dashboard WebView2 window is closed
            match event {
                tauri::RunEvent::ExitRequested { api, code, .. } => {
                    if code.is_none() {
                        api.prevent_exit();
                    }
                }
                tauri::RunEvent::Exit => {
                    let _ = crate::live_engine::stop_live_wallpapers(app_handle);
                }
                _ => {}
            }
        });
}
