use crate::config;
use serde::Serialize;
use std::collections::HashSet;
use std::sync::Mutex;
use once_cell::sync::Lazy;

static LIVE_MONITORS: Lazy<Mutex<HashSet<String>>> = Lazy::new(|| Mutex::new(HashSet::new()));

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveEngineCapabilities {
    pub live_wallpapers_enabled: bool,
    pub supported_extensions: Vec<String>,
    pub deep_link_scheme: String,
    pub packs_dir: String,
}

pub fn get_capabilities() -> LiveEngineCapabilities {
    LiveEngineCapabilities {
        live_wallpapers_enabled: false, // Clean seam reserved for external code-site rollout
        supported_extensions: vec!["mp4".into(), "webm".into()],
        deep_link_scheme: "wallpapersync".into(),
        packs_dir: config::live_packs_dir().to_string_lossy().to_string(),
    }
}

pub fn is_monitor_live(monitor_id: &str) -> bool {
    LIVE_MONITORS
        .lock()
        .map(|s| s.contains(monitor_id))
        .unwrap_or(false)
}

/// Checks whether a fullscreen Windows application/game is active (`QUNS_BUSY` / `QUNS_RUNNING_D3D_FULL_SCREEN`).
/// Used by slideshow/live-engine pause rules.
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
