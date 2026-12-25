use crate::config;
use crate::monitors::{enumerate_monitors, MonitorInfo};
use crate::settings::{load_settings, save_settings};
use crate::wallpaper_engine;
use once_cell::sync::Lazy;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

static LIVE_MONITORS: Lazy<Mutex<HashSet<String>>> = Lazy::new(|| Mutex::new(HashSet::new()));
static LIVE_WINDOWS: Lazy<Mutex<HashMap<String, String>>> = Lazy::new(|| Mutex::new(HashMap::new()));
static CURRENT_LIVE_PATH: Lazy<Mutex<String>> = Lazy::new(|| Mutex::new(String::new()));
static CURRENT_LIVE_KIND: Lazy<Mutex<String>> = Lazy::new(|| Mutex::new(String::new()));
static OPTIMIZER_RUNNING: AtomicBool = AtomicBool::new(false);
static CURRENTLY_PAUSED: AtomicBool = AtomicBool::new(false);
static PAUSE_REASON: Lazy<Mutex<String>> = Lazy::new(|| Mutex::new(String::new()));

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveEngineCapabilities {
    pub live_wallpapers_enabled: bool,
    pub supported_extensions: Vec<String>,
    pub deep_link_scheme: String,
    pub packs_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveWallpaperStatus {
    pub active: bool,
    pub paused: bool,
    pub pause_reason: String,
    pub path: String,
    pub media_kind: String,
    pub fit_mode: String,
    pub pause_on_fullscreen: bool,
    pub pause_on_battery: bool,
    pub active_monitors: Vec<String>,
}

pub fn get_capabilities() -> LiveEngineCapabilities {
    LiveEngineCapabilities {
        live_wallpapers_enabled: true,
        supported_extensions: vec![
            "mp4".into(),
            "webm".into(),
            "gif".into(),
            "webp".into(),
        ],
        deep_link_scheme: "wallpapersync".into(),
        packs_dir: config::live_packs_dir().to_string_lossy().to_string(),
    }
}

pub fn detect_live_media_kind(path: &str) -> Option<&'static str> {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".mp4") || lower.ends_with(".webm") {
        Some("video")
    } else if lower.ends_with(".gif") || (lower.ends_with(".webp") && lower.contains("live_packs")) {
        Some("animated")
    } else {
        None
    }
}

pub fn is_live_media_filename(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".mp4") || lower.ends_with(".webm") || lower.ends_with(".gif")
}

pub fn is_monitor_live(monitor_id: &str) -> bool {
    if let Ok(s) = LIVE_MONITORS.lock() {
        if s.contains(monitor_id) || (!s.is_empty() && monitor_id == "primary") {
            return true;
        }
    }
    false
}

pub fn get_status() -> LiveWallpaperStatus {
    let settings = load_settings();
    let monitors: Vec<String> = LIVE_MONITORS
        .lock()
        .map(|s| s.iter().cloned().collect())
        .unwrap_or_default();
    let active = !monitors.is_empty();
    let path = CURRENT_LIVE_PATH.lock().map(|p| p.clone()).unwrap_or_default();
    let kind = CURRENT_LIVE_KIND.lock().map(|k| k.clone()).unwrap_or_default();
    let reason = PAUSE_REASON.lock().map(|r| r.clone()).unwrap_or_default();

    LiveWallpaperStatus {
        active,
        paused: CURRENTLY_PAUSED.load(Ordering::Relaxed),
        pause_reason: reason,
        path: if active { path } else { settings.live_wallpaper_path },
        media_kind: kind,
        fit_mode: settings.live_fit_mode,
        pause_on_fullscreen: settings.live_pause_on_fullscreen,
        pause_on_battery: settings.live_pause_on_battery,
        active_monitors: monitors,
    }
}

/// Checks whether a fullscreen Windows application/game is active (`QUNS_BUSY` / `QUNS_RUNNING_D3D_FULL_SCREEN`).
pub fn is_fullscreen_app_active() -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::UI::Shell::{
            SHQueryUserNotificationState, QUNS_BUSY, QUNS_RUNNING_D3D_FULL_SCREEN,
        };
        if let Ok(state) = unsafe { SHQueryUserNotificationState() } {
            return state == QUNS_BUSY || state == QUNS_RUNNING_D3D_FULL_SCREEN;
        }
    }
    false
}

/// Checks whether the laptop is currently running on DC battery power (`ACLineStatus == 0`).
pub fn is_on_battery_power() -> bool {
    #[cfg(windows)]
    {
        use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
        let mut status = SYSTEM_POWER_STATUS::default();
        if unsafe { GetSystemPowerStatus(&mut status) }.is_ok() {
            return status.ACLineStatus == 0;
        }
    }
    false
}

#[cfg(windows)]
mod win_desktop {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, RECT, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GetWindowLongPtrW, GetWindowRect,
        SendMessageTimeoutW, SetParent, SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, GWL_STYLE,
        HWND_BOTTOM, SMTO_NORMAL, SWP_NOACTIVATE, SWP_SHOWWINDOW, WS_CHILD, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_POPUP,
    };

    fn to_wide_null(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe extern "system" fn enum_workerw_cb(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let defview_w = to_wide_null("SHELLDLL_DefView");
        if let Ok(shell_view) =
            FindWindowExW(hwnd, HWND::default(), PCWSTR(defview_w.as_ptr()), PCWSTR::null())
        {
            if !shell_view.0.is_null() {
                let workerw_w = to_wide_null("WorkerW");
                if let Ok(next_worker) = FindWindowExW(
                    HWND::default(),
                    hwnd,
                    PCWSTR(workerw_w.as_ptr()),
                    PCWSTR::null(),
                ) {
                    if !next_worker.0.is_null() {
                        let target_ptr = lparam.0 as *mut HWND;
                        *target_ptr = next_worker;
                        return BOOL(0);
                    }
                }
            }
        }
        BOOL(1)
    }

    pub fn find_desktop_workerw() -> Result<HWND, String> {
        unsafe {
            let progman_w = to_wide_null("Progman");
            let progman = FindWindowW(PCWSTR(progman_w.as_ptr()), PCWSTR::null())
                .map_err(|_| "Windows Progman desktop shell window was not found.".to_string())?;
            if progman.0.is_null() {
                return Err("Windows Progman desktop shell window was not found.".to_string());
            }

            let mut msg_res = 0usize;
            let _ = SendMessageTimeoutW(
                progman,
                0x052C,
                WPARAM(0x000D),
                LPARAM(0x0001),
                SMTO_NORMAL,
                1000,
                Some(&mut msg_res),
            );

            let mut workerw = HWND::default();
            let _ = EnumWindows(Some(enum_workerw_cb), LPARAM(&mut workerw as *mut HWND as isize));

            if !workerw.0.is_null() {
                return Ok(workerw);
            }

            // Windows 11 24H2 fallback: WorkerW may live directly inside Progman
            let workerw_w = to_wide_null("WorkerW");
            if let Ok(child_worker) =
                FindWindowExW(progman, HWND::default(), PCWSTR(workerw_w.as_ptr()), PCWSTR::null())
            {
                if !child_worker.0.is_null() {
                    return Ok(child_worker);
                }
            }

            // Fallback second spawn signature
            let _ = SendMessageTimeoutW(
                progman,
                0x052C,
                WPARAM(0),
                LPARAM(0),
                SMTO_NORMAL,
                1000,
                Some(&mut msg_res),
            );
            let _ = EnumWindows(Some(enum_workerw_cb), LPARAM(&mut workerw as *mut HWND as isize));
            if !workerw.0.is_null() {
                return Ok(workerw);
            }

            Ok(progman)
        }
    }

    pub fn attach_window_to_desktop(
        raw_hwnd: isize,
        monitor_x: i32,
        monitor_y: i32,
        monitor_w: i32,
        monitor_h: i32,
    ) -> Result<(), String> {
        let workerw = find_desktop_workerw()?;
        unsafe {
            let child = HWND(raw_hwnd as *mut core::ffi::c_void);
            let mut parent_rect = RECT::default();
            let _ = GetWindowRect(workerw, &mut parent_rect);

            let rel_x = monitor_x - parent_rect.left;
            let rel_y = monitor_y - parent_rect.top;

            let style = GetWindowLongPtrW(child, GWL_STYLE) as u32;
            let new_style = (style & !WS_POPUP.0) | WS_CHILD.0;
            SetWindowLongPtrW(child, GWL_STYLE, new_style as isize);

            let ex_style = GetWindowLongPtrW(child, GWL_EXSTYLE) as u32;
            let new_ex_style =
                ex_style | WS_EX_TOOLWINDOW.0 | WS_EX_NOACTIVATE.0 | WS_EX_TRANSPARENT.0;
            SetWindowLongPtrW(child, GWL_EXSTYLE, new_ex_style as isize);

            SetParent(child, workerw)
                .map_err(|e| format!("Failed attaching live window to Windows desktop: {}", e))?;
            SetWindowPos(
                child,
                HWND_BOTTOM,
                rel_x,
                rel_y,
                monitor_w.max(320),
                monitor_h.max(200),
                SWP_NOACTIVATE | SWP_SHOWWINDOW,
            )
            .map_err(|e| format!("Failed positioning live background window: {}", e))?;
        }
        Ok(())
    }
}

fn resolve_target_monitors(monitor_id: Option<&str>) -> Vec<MonitorInfo> {
    let all = enumerate_monitors();
    if let Some(mid) = monitor_id.filter(|s| !s.trim().is_empty() && *s != "all") {
        let matched: Vec<MonitorInfo> = all.iter().filter(|m| m.id == mid).cloned().collect();
        if !matched.is_empty() {
            return matched;
        }
    }
    all
}

pub fn encode_uri_component(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 2);
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            _ => {
                out.push('%');
                out.push_str(&format!("{:02X}", b));
            }
        }
    }
    out
}

pub fn build_player_url(path: &str, kind: &str, fit_mode: &str) -> String {
    let mapped_fit = match fit_mode.to_ascii_lowercase().as_str() {
        "fit" => "contain",
        "stretch" => "fill",
        _ => "cover",
    };
    format!(
        "live-player.html?path={}&kind={}&fit={}",
        encode_uri_component(path),
        encode_uri_component(kind),
        encode_uri_component(mapped_fit),
    )
}

fn spawn_optimizer_loop_if_needed(app: AppHandle) {
    if OPTIMIZER_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }

    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_millis(1500)).await;

            let any_live = LIVE_MONITORS
                .lock()
                .map(|s| !s.is_empty())
                .unwrap_or(false);
            if !any_live {
                OPTIMIZER_RUNNING.store(false, Ordering::SeqCst);
                CURRENTLY_PAUSED.store(false, Ordering::Relaxed);
                break;
            }

            let settings = load_settings();
            let mut pause_reason = String::new();

            if settings.live_pause_on_fullscreen && is_fullscreen_app_active() {
                pause_reason = "Paused for fullscreen app/game".to_string();
            } else if settings.live_pause_on_battery && is_on_battery_power() {
                pause_reason = "Paused on battery power".to_string();
            }

            let should_pause = !pause_reason.is_empty();
            let prev_paused = CURRENTLY_PAUSED.swap(should_pause, Ordering::Relaxed);
            if prev_paused != should_pause {
                if let Ok(mut r) = PAUSE_REASON.lock() {
                    *r = pause_reason.clone();
                }
                let _ = app.emit(
                    "live:playback-control",
                    serde_json::json!({
                        "paused": should_pause,
                        "reason": pause_reason,
                    }),
                );
            }
        }
    });
}

pub fn stop_live_wallpapers(app: &AppHandle) -> LiveWallpaperStatus {
    let labels: Vec<String> = if let Ok(mut wmap) = LIVE_WINDOWS.lock() {
        let vals: Vec<String> = wmap.values().cloned().collect();
        wmap.clear();
        vals
    } else {
        Vec::new()
    };

    for label in labels {
        if let Some(win) = app.get_webview_window(&label) {
            let _ = win.destroy();
        }
    }

    if let Ok(mut mons) = LIVE_MONITORS.lock() {
        mons.clear();
    }
    if let Ok(mut p) = CURRENT_LIVE_PATH.lock() {
        p.clear();
    }
    if let Ok(mut k) = CURRENT_LIVE_KIND.lock() {
        k.clear();
    }
    if let Ok(mut r) = PAUSE_REASON.lock() {
        r.clear();
    }
    CURRENTLY_PAUSED.store(false, Ordering::Relaxed);
    OPTIMIZER_RUNNING.store(false, Ordering::SeqCst);

    let mut settings = load_settings();
    settings.live_active = false;
    let _ = save_settings(&settings);

    let st = get_status();
    let _ = app.emit("live:status-changed", &st);
    st
}

pub fn start_live_wallpaper(
    app: &AppHandle,
    monitor_id: Option<&str>,
    source_path: &str,
    fit_mode: Option<&str>,
) -> Result<LiveWallpaperStatus, String> {
    let clean_path = wallpaper_engine::strip_unc_prefix(source_path);
    let path_ref = Path::new(&clean_path);
    if !path_ref.exists() {
        return Err(format!("Live wallpaper file does not exist: {}", clean_path));
    }

    let kind = detect_live_media_kind(&clean_path).unwrap_or("video");
    let fit = fit_mode.unwrap_or("cover").to_string();
    let targets = resolve_target_monitors(monitor_id);

    // Tear down any previous live wallpaper windows before attaching cleanly
    stop_live_wallpapers(app);

    let url_str = build_player_url(&clean_path, kind, &fit);

    for mon in &targets {
        let label = format!("live_bg_{}", mon.index);
        let builder = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(url_str.clone().into()))
            .title("Wallpaper Sync Live Background")
            .decorations(false)
            .resizable(false)
            .skip_taskbar(true)
            .focused(false)
            .visible(true)
            .position(mon.x as f64, mon.y as f64)
            .inner_size(mon.width.max(320) as f64, mon.height.max(200) as f64);

        let win = builder
            .build()
            .map_err(|e| format!("Failed creating live wallpaper WebView ({}): {}", label, e))?;

        #[cfg(windows)]
        {
            if let Ok(hwnd) = win.hwnd() {
                if let Err(err) = win_desktop::attach_window_to_desktop(
                    hwnd.0 as isize,
                    mon.x,
                    mon.y,
                    mon.width,
                    mon.height,
                ) {
                    let _ = win.destroy();
                    return Err(err);
                }
            }
        }

        if let Ok(mut wmap) = LIVE_WINDOWS.lock() {
            wmap.insert(mon.id.clone(), label);
        }
        if let Ok(mut mons) = LIVE_MONITORS.lock() {
            mons.insert(mon.id.clone());
        }
    }

    if let Ok(mut p) = CURRENT_LIVE_PATH.lock() {
        *p = clean_path.clone();
    }
    if let Ok(mut k) = CURRENT_LIVE_KIND.lock() {
        *k = kind.to_string();
    }

    let mut settings = load_settings();
    settings.live_active = true;
    settings.live_wallpaper_path = clean_path.clone();
    settings.live_fit_mode = fit;
    let _ = save_settings(&settings);

    spawn_optimizer_loop_if_needed(app.clone());

    let st = get_status();
    let _ = app.emit("live:status-changed", &st);
    Ok(st)
}

/// Extension hook for future external Live Wallpaper website handoff (`wallpapersync://install?code=...`).
pub fn install_live_pack_by_code(code: &str) -> Result<String, String> {
    let trimmed = code.trim();
    if trimmed.is_empty() {
        return Err("Live wallpaper pack code cannot be empty.".to_string());
    }
    Err(format!(
        "Live wallpaper code pack '{}' received. External pack delivery will be activated in the upcoming Live Store update.",
        trimmed
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_detect_live_media_kind() {
        assert_eq!(detect_live_media_kind("C:\\loops\\cyber.mp4"), Some("video"));
        assert_eq!(detect_live_media_kind("C:\\loops\\aurora.WEBM"), Some("video"));
        assert_eq!(detect_live_media_kind("C:\\loops\\pixel.gif"), Some("animated"));
        assert_eq!(
            detect_live_media_kind("C:\\Users\\x\\AppData\\Local\\Wallpaper Sync App\\live_packs\\wave.webp"),
            Some("animated")
        );
        assert_eq!(detect_live_media_kind("C:\\wallpapers\\static.jpg"), None);
    }

    #[test]
    fn test_build_player_url_encoding() {
        let url = build_player_url("C:\\My Wallpapers\\clip #1.mp4", "video", "fit");
        assert!(url.starts_with("live-player.html?path=C%3A%5CMy%20Wallpapers%5Cclip%20%231.mp4"));
        assert!(url.contains("&kind=video&fit=contain"));
    }
}
