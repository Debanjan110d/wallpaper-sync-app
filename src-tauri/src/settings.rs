use crate::config;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlideshowSource {
    #[serde(rename = "type", default = "default_source_type")]
    pub source_type: String,
    #[serde(default)]
    pub id: Option<Value>,
    #[serde(default)]
    pub count: Option<u32>,
    #[serde(default)]
    pub category: Option<String>,
}

fn default_source_type() -> String {
    "all".to_string()
}

impl Default for SlideshowSource {
    fn default() -> Self {
        Self {
            source_type: "all".to_string(),
            id: None,
            count: None,
            category: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorProfile {
    pub monitor_id: String,
    #[serde(default)]
    pub wallpaper_path: String,
    #[serde(default)]
    pub rotation_deg: u16,
    #[serde(default = "default_fit_mode")]
    pub fit_mode: String,
    #[serde(default = "default_media_type")]
    pub media_type: String,
    #[serde(default)]
    pub slideshow_enabled: bool,
    #[serde(default)]
    pub slideshow_source: SlideshowSource,
    #[serde(default = "default_slideshow_interval")]
    pub slideshow_interval: u64,
    #[serde(default = "default_slideshow_order")]
    pub slideshow_order: String,
}

fn default_fit_mode() -> String {
    "fill".to_string()
}

fn default_media_type() -> String {
    "static".to_string()
}

fn default_slideshow_interval() -> u64 {
    1_800_000
}

fn default_slideshow_order() -> String {
    "sequential".to_string()
}

fn default_true() -> bool {
    true
}

fn default_auto_sync_interval() -> u64 {
    21_600_000
}

fn default_app_version() -> String {
    config::APP_VERSION.to_string()
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_true")]
    pub auto_sync: bool,
    #[serde(default = "default_auto_sync_interval")]
    pub auto_sync_interval: u64,
    #[serde(default = "default_true")]
    pub sync_on_startup: bool,
    #[serde(default = "default_true")]
    pub notify_new_wallpapers: bool,
    #[serde(default = "default_true")]
    pub notify_app_updates: bool,
    #[serde(default)]
    pub slideshow: bool,
    #[serde(default)]
    pub slideshow_random: bool,
    #[serde(default = "default_slideshow_interval")]
    pub slideshow_interval: u64,
    #[serde(default)]
    pub slideshow_source: SlideshowSource,
    #[serde(default = "default_slideshow_order")]
    pub slideshow_order: String,
    #[serde(default)]
    pub last_sync_date: u64,
    #[serde(default)]
    pub last_sync_cursor: String,
    #[serde(default)]
    pub ignored_server_files: Vec<String>,
    #[serde(default)]
    pub selected_images: Vec<String>,
    #[serde(default)]
    pub active_wallpaper: String,
    #[serde(default)]
    pub wallpaper_changes_count: u64,
    #[serde(default)]
    pub api_url: String,
    #[serde(default)]
    pub sync_token: String,
    #[serde(default = "default_app_version")]
    pub app_version: String,
    #[serde(default)]
    pub already_reviewed: bool,
    #[serde(default = "now_millis")]
    pub first_used_at: u64,
    #[serde(default)]
    pub review_remind_after: u64,
    #[serde(default = "default_true")]
    pub recovery_watchdog: bool,
    #[serde(default)]
    pub received_broadcasts: Vec<String>,
    #[serde(default)]
    pub executed_remote_commands: Vec<String>,
    #[serde(default)]
    pub remote_config: Option<Value>,
    #[serde(default)]
    pub telemetry_enabled: bool,
    #[serde(default)]
    pub telemetry_prompted: bool,
    #[serde(default)]
    pub last_telemetry_sent: u64,
    #[serde(default = "default_true")]
    pub open_at_login: bool,
    #[serde(default)]
    pub startup_registered: bool,
    #[serde(default)]
    pub startup_registered_exec_path: String,
    #[serde(default)]
    pub startup_v6_migrated: bool,

    // v6 Onboarding, Selective Sync & Multi-Monitor fields
    #[serde(default)]
    pub onboarding_completed: bool,
    #[serde(default)]
    pub starter_pack_completed: bool,
    #[serde(default)]
    pub preferred_categories: Vec<String>,
    #[serde(default)]
    pub auto_download_new_wallpapers: bool,
    #[serde(default)]
    pub per_monitor_orientation_adapt: bool,
    #[serde(default)]
    pub orientation_exif_v2_repaired: bool,
    #[serde(default)]
    pub ignored_update_version: String,
    #[serde(default)]
    pub live_active: bool,
    #[serde(default)]
    pub live_wallpaper_path: String,
    #[serde(default = "default_live_fit_mode")]
    pub live_fit_mode: String,
    #[serde(default = "default_true")]
    pub live_pause_on_fullscreen: bool,
    #[serde(default = "default_true")]
    pub live_pause_on_battery: bool,
    #[serde(default)]
    pub enhance: crate::image_proc::EnhanceSettings,
    #[serde(default)]
    pub monitors: HashMap<String, MonitorProfile>,
}

fn default_live_fit_mode() -> String {
    "cover".to_string()
}

impl Default for AppSettings {
    fn default() -> Self {
        let now = now_millis();
        Self {
            auto_sync: true,
            auto_sync_interval: default_auto_sync_interval(),
            sync_on_startup: true,
            notify_new_wallpapers: true,
            notify_app_updates: true,
            slideshow: false,
            slideshow_random: false,
            slideshow_interval: default_slideshow_interval(),
            slideshow_source: SlideshowSource::default(),
            slideshow_order: default_slideshow_order(),
            last_sync_date: now,
            last_sync_cursor: String::new(),
            ignored_server_files: Vec::new(),
            selected_images: Vec::new(),
            active_wallpaper: String::new(),
            wallpaper_changes_count: 0,
            api_url: String::new(),
            sync_token: String::new(),
            app_version: default_app_version(),
            already_reviewed: false,
            first_used_at: now,
            review_remind_after: 0,
            recovery_watchdog: true,
            received_broadcasts: Vec::new(),
            executed_remote_commands: Vec::new(),
            remote_config: None,
            telemetry_enabled: false,
            telemetry_prompted: false,
            last_telemetry_sent: 0,
            open_at_login: true,
            startup_registered: false,
            startup_registered_exec_path: String::new(),
            startup_v6_migrated: false,
            onboarding_completed: false,
            starter_pack_completed: false,
            preferred_categories: Vec::new(),
            auto_download_new_wallpapers: false,
            per_monitor_orientation_adapt: false,
            orientation_exif_v2_repaired: false,
            ignored_update_version: String::new(),
            live_active: false,
            live_wallpaper_path: String::new(),
            live_fit_mode: default_live_fit_mode(),
            live_pause_on_fullscreen: true,
            live_pause_on_battery: true,
            enhance: crate::image_proc::EnhanceSettings::default(),
            monitors: HashMap::new(),
        }
    }
}

pub fn load_settings() -> AppSettings {
    let path = config::settings_path();
    let mut settings = if path.exists() {
        match fs::read_to_string(&path) {
            Ok(raw) => serde_json::from_str::<AppSettings>(&raw).unwrap_or_default(),
            Err(_) => AppSettings::default(),
        }
    } else {
        AppSettings::default()
    };

    let mut dirty = false;
    if settings.slideshow_interval == 10_000 {
        settings.slideshow_interval = default_slideshow_interval();
        dirty = true;
    }
    if settings.first_used_at == 0 {
        settings.first_used_at = now_millis();
        dirty = true;
    }

    // Existing v5 users upgrading with wallpapers already on disk should never be forced
    // into first-run onboarding or starter-pack re-downloads.
    if !settings.onboarding_completed {
        let wp_dir = config::wallpapers_dir();
        if let Ok(entries) = fs::read_dir(&wp_dir) {
            let existing_count = entries
                .flatten()
                .filter(|ent| {
                    let p = ent.path();
                    if !p.is_file() {
                        return false;
                    }
                    let name = ent.file_name().to_string_lossy().to_ascii_lowercase();
                    let valid_ext = name.ends_with(".jpg")
                        || name.ends_with(".jpeg")
                        || name.ends_with(".png")
                        || name.ends_with(".webp");
                    valid_ext && ent.metadata().map(|m| m.len() >= 512).unwrap_or(false)
                })
                .take(10)
                .count();

            if existing_count >= 10 {
                settings.onboarding_completed = true;
                settings.starter_pack_completed = true;
                dirty = true;
            }
        }
    }

    if settings.app_version != config::APP_VERSION {
        settings.app_version = config::APP_VERSION.to_string();
        dirty = true;
    }
    if dirty || !path.exists() {
        let _ = save_settings(&settings);
    }
    settings
}

pub fn save_settings(settings: &AppSettings) -> Result<(), String> {
    let path = config::settings_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_legacy_settings_json_deserializes_with_safe_defaults() {
        let legacy = r#"{ "autoSync": false, "slideshow": true, "activeWallpaper": "C:\\old.jpg" }"#;
        let parsed: AppSettings = serde_json::from_str(legacy).unwrap();
        assert!(!parsed.auto_sync);
        assert!(parsed.slideshow);
        assert_eq!(parsed.enhance.preset, "off");
        assert!(parsed.enhance.is_noop());
        assert!(!parsed.onboarding_completed);
        assert!(!parsed.live_active);
    }
}
