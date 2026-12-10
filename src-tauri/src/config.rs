use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

pub const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const DEFAULT_API_URL: &str = "https://wallpaper-sync-app.vercel.app/api/wallpapers";
pub const DEFAULT_SYNC_TOKEN: &str = "sync_secret_token_123";
pub const APP_FOLDER_NAME: &str = "Wallpaper Sync App";

pub fn user_data_dir() -> PathBuf {
    let base = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| env::var_os("APPDATA").map(PathBuf::from))
        .unwrap_or_else(|| env::temp_dir());
    let dir = base.join(APP_FOLDER_NAME);
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn wallpapers_dir() -> PathBuf {
    let d = user_data_dir().join("wallpapers");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn thumbnails_dir() -> PathBuf {
    let d = user_data_dir().join("thumbnails");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn rendered_monitors_dir() -> PathBuf {
    let d = user_data_dir().join("rendered_monitors");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn live_packs_dir() -> PathBuf {
    let d = user_data_dir().join("live_packs");
    let _ = fs::create_dir_all(&d);
    d
}

pub fn settings_path() -> PathBuf {
    user_data_dir().join("settings.json")
}

pub fn metadata_path() -> PathBuf {
    user_data_dir().join("local_metadata.json")
}

pub fn download_queue_path() -> PathBuf {
    user_data_dir().join("download_queue.json")
}

pub fn diagnostics_path() -> PathBuf {
    user_data_dir().join("diagnostics.log")
}

pub fn bundled_wallpapers_dir(app: Option<&AppHandle>) -> Option<PathBuf> {
    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            let candidate = res_dir.join("wall_img");
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }
    // Dev fallback relative to workspace root / src-tauri
    let dev_candidates = [
        Path::new("wall_img").to_path_buf(),
        Path::new("../wall_img").to_path_buf(),
    ];
    for c in dev_candidates {
        if c.exists() {
            return Some(c);
        }
    }
    None
}

pub fn resolve_api_url(saved: &str) -> String {
    let s = saved.trim();
    if !s.is_empty() {
        return s.to_string();
    }
    if let Ok(v) = env::var("WALLPAPER_SYNC_API_URL") {
        if !v.trim().is_empty() {
            return v.trim().to_string();
        }
    }
    DEFAULT_API_URL.to_string()
}

pub fn resolve_sync_token(saved: &str) -> String {
    let s = saved.trim();
    if !s.is_empty() {
        return s.to_string();
    }
    if let Ok(v) = env::var("WALLPAPER_SYNC_TOKEN") {
        if !v.trim().is_empty() {
            return v.trim().to_string();
        }
    }
    DEFAULT_SYNC_TOKEN.to_string()
}

pub fn base_server_url(api_url: &str) -> String {
    let mut clean = api_url.trim().trim_end_matches('/').to_string();
    if let Some(stripped) = clean.strip_suffix("/api/wallpapers") {
        clean = stripped.trim_end_matches('/').to_string();
    }
    clean
}
