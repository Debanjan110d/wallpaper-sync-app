use crate::live_engine;
use crate::settings::{load_settings, save_settings};
use crate::wallpaper_engine;
use once_cell::sync::Lazy;
use serde::Serialize;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::sync::Mutex;

static LAST_CHECKED_TIME: AtomicU64 = AtomicU64::new(0);
static LAST_RECOVERED_TIME: AtomicU64 = AtomicU64::new(0);
static RECOVERY_COUNT: AtomicU64 = AtomicU64::new(0);
static IS_RECOVERING: AtomicBool = AtomicBool::new(false);
static IS_MATCHING_STATE: AtomicBool = AtomicBool::new(true);
static LAST_SYS_WP: Lazy<Mutex<String>> = Lazy::new(|| Mutex::new(String::new()));

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WatchdogStatus {
    pub enabled: bool,
    pub is_matching_state: bool,
    pub last_checked_time: u64,
    pub last_recovered_time: u64,
    pub recovery_count: u64,
    pub current_windows_wallpaper: String,
    pub expected_wallpaper: String,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn normalize_path(p: &str) -> String {
    wallpaper_engine::strip_unc_prefix(p)
        .replace('\\', "/")
        .to_ascii_lowercase()
}

pub async fn get_status() -> WatchdogStatus {
    let settings = load_settings();
    let sys = LAST_SYS_WP.lock().await.clone();
    WatchdogStatus {
        enabled: settings.recovery_watchdog,
        is_matching_state: IS_MATCHING_STATE.load(Ordering::Relaxed),
        last_checked_time: LAST_CHECKED_TIME.load(Ordering::Relaxed),
        last_recovered_time: LAST_RECOVERED_TIME.load(Ordering::Relaxed),
        recovery_count: RECOVERY_COUNT.load(Ordering::Relaxed),
        current_windows_wallpaper: sys,
        expected_wallpaper: settings.active_wallpaper,
    }
}

pub async fn verify_and_recover_now(app: Option<&AppHandle>) -> WatchdogStatus {
    if IS_RECOVERING.swap(true, Ordering::SeqCst) {
        return get_status().await;
    }

    LAST_CHECKED_TIME.store(now_ms(), Ordering::Relaxed);
    let settings = load_settings();

    if !settings.recovery_watchdog || settings.active_wallpaper.trim().is_empty() {
        IS_MATCHING_STATE.store(true, Ordering::Relaxed);
        IS_RECOVERING.store(false, Ordering::SeqCst);
        return get_status().await;
    }

    if !Path::new(&settings.active_wallpaper).exists() {
        IS_MATCHING_STATE.store(true, Ordering::Relaxed);
        IS_RECOVERING.store(false, Ordering::SeqCst);
        return get_status().await;
    }

    // Do not overwrite live-wallpaper monitors
    if !live_engine::get_status().active_monitors.is_empty() {
        IS_MATCHING_STATE.store(true, Ordering::Relaxed);
        IS_RECOVERING.store(false, Ordering::SeqCst);
        return get_status().await;
    }

    let sys_wp = wallpaper_engine::get_current_system_wallpaper(None);
    {
        let mut g = LAST_SYS_WP.lock().await;
        *g = sys_wp.clone();
    }

    let norm_sys = normalize_path(&sys_wp);
    let norm_expected = normalize_path(&settings.active_wallpaper);

    // Note: if per-monitor rotated/wincompat render exists in rendered_monitors/, match filename stem or exact path
    let is_rendered_match = norm_sys.contains("rendered_monitors")
        && Path::new(&settings.active_wallpaper)
            .file_stem()
            .and_then(|s| s.to_str())
            .map(|stem| norm_sys.contains(&stem.to_ascii_lowercase()))
            .unwrap_or(false);

    if !norm_sys.is_empty() && !norm_expected.is_empty() && norm_sys != norm_expected && !is_rendered_match {
        IS_MATCHING_STATE.store(false, Ordering::Relaxed);
        // Preserve saved per-monitor fit_mode and rotation_deg if configured
        let default_profile = settings.monitors.values().next();
        let saved_rot = default_profile.map(|p| p.rotation_deg).unwrap_or(0);
        let saved_fit = default_profile.map(|p| p.fit_mode.as_str()).unwrap_or("fill");
        if wallpaper_engine::set_wallpaper_for_monitor(None, &settings.active_wallpaper, saved_rot, saved_fit).is_ok() {
            let now = now_ms();
            LAST_RECOVERED_TIME.store(now, Ordering::Relaxed);
            let count = RECOVERY_COUNT.fetch_add(1, Ordering::Relaxed) + 1;
            IS_MATCHING_STATE.store(true, Ordering::Relaxed);

            if let Some(handle) = app {
                let _ = handle.emit(
                    "watchdog:recovered",
                    serde_json::json!({
                        "activeWallpaper": settings.active_wallpaper,
                        "previousWallpaper": sys_wp,
                        "timestamp": now,
                        "recoveryCount": count
                    }),
                );
                let _ = handle.emit("sync-complete", ());
            }
        }
    } else {
        IS_MATCHING_STATE.store(true, Ordering::Relaxed);
    }

    IS_RECOVERING.store(false, Ordering::SeqCst);
    get_status().await
}

pub fn toggle_watchdog(enabled: bool) -> WatchdogStatus {
    let mut s = load_settings();
    s.recovery_watchdog = enabled;
    let _ = save_settings(&s);
    WatchdogStatus {
        enabled,
        is_matching_state: IS_MATCHING_STATE.load(Ordering::Relaxed),
        last_checked_time: LAST_CHECKED_TIME.load(Ordering::Relaxed),
        last_recovered_time: LAST_RECOVERED_TIME.load(Ordering::Relaxed),
        recovery_count: RECOVERY_COUNT.load(Ordering::Relaxed),
        current_windows_wallpaper: String::new(),
        expected_wallpaper: s.active_wallpaper,
    }
}

pub fn start_watchdog_loop(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(5)).await;
        verify_and_recover_now(Some(&app)).await;

        loop {
            tokio::time::sleep(Duration::from_secs(45)).await;
            let s = load_settings();
            if s.recovery_watchdog {
                verify_and_recover_now(Some(&app)).await;
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_path_handles_unc_slashes_and_case() {
        assert_eq!(
            normalize_path(r"\\?\C:\Users\Demo\WallPapers\ABC.JPG"),
            "c:/users/demo/wallpapers/abc.jpg"
        );
    }
}
