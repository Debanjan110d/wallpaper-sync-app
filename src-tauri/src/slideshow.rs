use crate::catalog::{build_catalog_items, CatalogWallpaperItem, DownloadState};
use crate::live_engine;
use crate::metadata::load_local_metadata;
use crate::monitors::enumerate_monitors;
use crate::settings::{load_settings, save_settings, AppSettings};
use crate::wallpaper_engine;
use once_cell::sync::Lazy;
use serde::Serialize;
use std::collections::HashSet;
use std::path::Path;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::sync::Mutex;

static CURRENT_INDEX: AtomicUsize = AtomicUsize::new(0);
static SLIDESHOW_GENERATION: AtomicU64 = AtomicU64::new(0);
static SLIDESHOW_LOCK: Lazy<Mutex<()>> = Lazy::new(|| Mutex::new(()));

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NextWallpaperResult {
    pub success: bool,
    pub path: String,
    pub filename: String,
}

fn filter_offline_pool(
    items: Vec<CatalogWallpaperItem>,
    settings: &AppSettings,
) -> Vec<CatalogWallpaperItem> {
    let mut pool: Vec<CatalogWallpaperItem> = items
        .into_iter()
        .filter(|it| {
            it.download_state == DownloadState::AvailableOffline
                && !it.path.is_empty()
                && it.media_type == "static"
        })
        .collect();

    if pool.is_empty() {
        return pool;
    }

    let src = &settings.slideshow_source;
    let src_type = src.source_type.as_str();

    if src_type == "favorites" {
        let fav_set: HashSet<String> = settings
            .selected_images
            .iter()
            .map(|p| p.replace('\\', "/").to_ascii_lowercase())
            .collect();
        pool.retain(|img| {
            let norm = img.path.replace('\\', "/").to_ascii_lowercase();
            let fn_lower = img.filename.to_ascii_lowercase();
            fav_set.contains(&norm) || fav_set.iter().any(|f| f.ends_with(&fn_lower))
        });
    } else if src_type == "recent" {
        let count = src.count.unwrap_or(10) as usize;
        pool.sort_by(|a, b| b.mtime_ms.cmp(&a.mtime_ms));
        pool.truncate(count);
    } else if src_type == "collection" {
        if let Some(col_id) = src.id.as_ref().and_then(|v| {
            v.as_i64()
                .or_else(|| v.as_str().and_then(|s| s.parse::<i64>().ok()))
        }) {
            let meta = load_local_metadata();
            pool.retain(|img| {
                meta.wallpaper_metadata
                    .get(&img.hash)
                    .map(|m| m.collection_ids.contains(&col_id) || m.collection_id == Some(col_id))
                    .unwrap_or(false)
            });
        }
    } else if src_type == "category" {
        if let Some(cat_name) = src
            .category
            .as_deref()
            .or_else(|| src.id.as_ref().and_then(|v| v.as_str()))
        {
            let target = cat_name.trim().to_ascii_lowercase();
            pool.retain(|img| {
                img.primary_category
                    .as_deref()
                    .map(|p| p.to_ascii_lowercase() == target)
                    .unwrap_or(false)
            });
        }
    }

    pool
}

fn pseudo_random_usize(seed_bound: usize) -> usize {
    if seed_bound <= 1 {
        return 0;
    }
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos() as usize ^ (d.as_secs() as usize).wrapping_mul(2654435761))
        .unwrap_or(7);
    nanos % seed_bound
}

/// Switches wallpaper immediately locally (<50ms) without triggering any cloud network sync.
pub async fn next_wallpaper_instant(app: Option<&AppHandle>) -> Result<NextWallpaperResult, String> {
    let _guard = SLIDESHOW_LOCK.lock().await;
    let mut settings = load_settings();

    let empty_q = std::collections::HashMap::new();
    let all = build_catalog_items(app, None, &empty_q);
    let mut pool = filter_offline_pool(all, &settings);

    if pool.is_empty() {
        return Err("No offline wallpapers available matching the selected slideshow source.".to_string());
    }

    let len = pool.len();
    let order = settings.slideshow_order.clone();
    if order == "newest" {
        pool.sort_by(|a, b| b.mtime_ms.cmp(&a.mtime_ms));
    }

    let max_tries = len.min(4);
    let mut last_err = None;
    let monitors = enumerate_monitors();

    for try_num in 0..max_tries {
        let mut idx = CURRENT_INDEX.load(Ordering::Relaxed);
        if try_num > 0 {
            idx = (idx + 1) % len;
        } else if order == "random" || settings.slideshow_random {
            let mut next = pseudo_random_usize(len);
            if len > 1 && next == idx {
                next = (idx + 1) % len;
            }
            idx = next;
        } else if order == "shuffle" {
            let step = (pseudo_random_usize(len.max(2)) % len).max(1);
            idx = (idx + step) % len;
        } else {
            idx = (idx + 1) % len;
        }

        if idx >= len {
            idx = 0;
        }
        CURRENT_INDEX.store(idx, Ordering::Relaxed);

        let chosen = &pool[idx];

        // Apply per-monitor respecting user's non-destructive monitor orientation & fit overrides
        let apply_res: Result<(), String> = if monitors.len() > 1 && settings.per_monitor_orientation_adapt {
            let mut applied_any = false;
            let mut inner_err = None;
            for mon in &monitors {
                if live_engine::is_monitor_live(&mon.id) {
                    continue;
                }
                let profile = settings.monitors.get(&mon.id);
                let rot = profile.map(|p| p.rotation_deg).unwrap_or(0);
                let fit = profile.map(|p| p.fit_mode.as_str()).unwrap_or("fill");
                match wallpaper_engine::set_wallpaper_for_monitor(Some(&mon.id), &chosen.path, rot, fit) {
                    Ok(_) => applied_any = true,
                    Err(e) => inner_err = Some(e),
                }
            }
            if applied_any { Ok(()) } else { Err(inner_err.unwrap_or_else(|| "No monitor updated".into())) }
        } else {
            let mon_profile = monitors
                .first()
                .and_then(|m| settings.monitors.get(&m.id))
                .or_else(|| settings.monitors.values().next());
            let rot = mon_profile.map(|p| p.rotation_deg).unwrap_or(0);
            let fit = mon_profile.map(|p| p.fit_mode.as_str()).unwrap_or("fill");
            wallpaper_engine::set_wallpaper_for_monitor(None, &chosen.path, rot, fit).map(|_| ())
        };

        match apply_res {
            Ok(()) => {
                settings.active_wallpaper = chosen.path.clone();
                settings.wallpaper_changes_count += 1;
                let _ = save_settings(&settings);

                if let Some(handle) = app {
                    let _ = handle.emit(
                        "wallpaper:changed",
                        serde_json::json!({
                            "path": chosen.path,
                            "filename": Path::new(&chosen.path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| chosen.filename.clone())
                        }),
                    );
                }

                return Ok(NextWallpaperResult {
                    success: true,
                    path: chosen.path.clone(),
                    filename: chosen.filename.clone(),
                });
            }
            Err(e) => {
                last_err = Some(e);
            }
        }
    }

    Err(last_err.unwrap_or_else(|| "Failed to apply any wallpaper from pool.".to_string()))
}

pub fn restart_slideshow_scheduler(app: AppHandle) {
    let gen = SLIDESHOW_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    let settings = load_settings();
    if !settings.slideshow {
        return;
    }

    let interval_ms = settings.slideshow_interval.max(5_000);
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(std::time::Duration::from_millis(interval_ms)).await;
            if SLIDESHOW_GENERATION.load(Ordering::SeqCst) != gen {
                break;
            }
            let cur = load_settings();
            if !cur.slideshow {
                break;
            }
            if live_engine::is_fullscreen_app_active() {
                continue;
            }
            let _ = next_wallpaper_instant(Some(&app)).await;
        }
    });
}
