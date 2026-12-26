use crate::autostart::{self, StartupStatus};
use crate::catalog::{self, build_catalog_items, CatalogWallpaperItem, DownloadState};
use crate::config;
use crate::diagnostics::{self, DiagnosticsSummary};
use crate::download_manager::{DownloadQueueStatus, GLOBAL_DOWNLOAD_MANAGER};
use crate::image_proc::{self, DominantColor};
use crate::live_engine::{self, LiveEngineCapabilities, LiveWallpaperStatus};
use crate::metadata::{load_local_metadata, sync_metadata_with_server, LocalMetadata, MetadataSyncResult};
use crate::monitors::{enumerate_monitors, MonitorInfo};
use crate::remote_config::{
    check_remote_broadcasts_and_config, clear_notifications, dismiss_notification,
    get_notifications, mark_all_notifications_read, notify_new_wallpapers_if_any,
    InAppNotification,
};
use crate::settings::{load_settings, save_settings, AppSettings, MonitorProfile, SlideshowSource};
use crate::slideshow::{next_wallpaper_instant, restart_slideshow_scheduler, NextWallpaperResult};
use crate::starter_pack;
use crate::updater::{self, UpdateStateSnapshot};
use crate::wallpaper_engine;
use crate::watchdog::{self, WatchdogStatus};
use serde::Deserialize;
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tauri_plugin_opener::OpenerExt;

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn get_app_version() -> String {
    config::APP_VERSION.to_string()
}

#[tauri::command]
pub fn is_packaged() -> bool {
    !cfg!(debug_assertions)
}

#[tauri::command]
pub fn get_settings() -> AppSettings {
    let mut s = load_settings();
    let live_startup = autostart::get_live_startup_state();
    if live_startup.supported && s.startup_registered != live_startup.enabled {
        s.startup_registered = live_startup.enabled;
        s.open_at_login = live_startup.enabled;
    }
    s
}

#[tauri::command]
pub fn save_connection_settings(api_url: String, sync_token: String) -> Result<Value, String> {
    let mut s = load_settings();
    s.api_url = api_url;
    s.sync_token = sync_token;
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
pub async fn get_wallpapers(app: AppHandle) -> Vec<CatalogWallpaperItem> {
    let q_map = GLOBAL_DOWNLOAD_MANAGER.get_item_snapshots().await;
    tokio::task::spawn_blocking(move || build_catalog_items(Some(&app), None, &q_map))
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub async fn get_wallpaper_count(app: AppHandle) -> Value {
    let q_map = GLOBAL_DOWNLOAD_MANAGER.get_item_snapshots().await;
    let items = tokio::task::spawn_blocking(move || build_catalog_items(Some(&app), None, &q_map))
        .await
        .unwrap_or_default();
    let offline_count = items
        .iter()
        .filter(|i| i.download_state == DownloadState::AvailableOffline)
        .count();
    serde_json::json!({
        "count": items.len(),
        "offlineCount": offline_count
    })
}

#[tauri::command]
pub fn get_local_metadata() -> LocalMetadata {
    load_local_metadata()
}

#[tauri::command]
pub async fn sync_metadata_now(app: AppHandle) -> MetadataSyncResult {
    let s = load_settings();
    let api_url = config::resolve_api_url(&s.api_url);
    let token = config::resolve_sync_token(&s.sync_token);
    let _ = app.emit(
        "sync:status",
        serde_json::json!({ "phase": "metadata", "message": "Synchronizing collections, tags & cloud catalog..." }),
    );
    let res = sync_metadata_with_server(&api_url, &token, |status, percent| {
        let _ = app.emit(
            "metadata-sync-progress",
            serde_json::json!({ "status": status, "percent": percent }),
        );
    })
    .await;

    let mut updated = load_settings();
    updated.last_sync_date = now_millis();
    let _ = save_settings(&updated);

    if res.new_wallpapers_count > 0 {
        notify_new_wallpapers_if_any(
            Some(&app),
            res.new_wallpapers_count,
            res.new_collections.clone(),
        )
        .await;
    }

    let _ = check_remote_broadcasts_and_config(Some(&app)).await;
    let _ = app.emit(
        "sync-complete",
        serde_json::json!({ "downloadCount": 0, "serverDeletedCount": 0 }),
    );
    res
}

/// Syncs cloud metadata + starter/new wallpapers respecting user preference.
/// Never bulk-downloads all 755 files unless explicitly invoked via `download_all_missing` = true.
#[tauri::command]
pub async fn sync_library_full(
    app: AppHandle,
    full_reconcile: Option<bool>,
) -> Result<Value, String> {
    let meta_res = sync_metadata_now(app.clone()).await;
    if meta_res.status == "offline" {
        return Ok(serde_json::json!({
            "downloadCount": 0,
            "serverDeletedCount": 0,
            "error": meta_res.error,
            "metadataSynced": false
        }));
    }

    let settings = load_settings();
    let mut enqueued = 0usize;
    let items_snapshot = catalog::build_catalog_items(Some(&app), None, &GLOBAL_DOWNLOAD_MANAGER.get_item_snapshots().await);
    let offline_count = items_snapshot
        .iter()
        .filter(|it| it.download_state == catalog::DownloadState::AvailableOffline)
        .count();
    let cloud_only_count = items_snapshot
        .iter()
        .filter(|it| it.download_state == catalog::DownloadState::CloudOnly)
        .count();

    // Only auto-download curated starter pack on startup if not completed yet
    if !settings.starter_pack_completed && settings.onboarding_completed {
        let api_url = config::resolve_api_url(&settings.api_url);
        let token = config::resolve_sync_token(&settings.sync_token);
        enqueued = starter_pack::enqueue_curated_starter_pack(
            &api_url,
            &token,
            &settings.preferred_categories,
        )
        .await
        .unwrap_or(0);
        let mut s2 = load_settings();
        s2.starter_pack_completed = true;
        let _ = save_settings(&s2);
    } else if full_reconcile.unwrap_or(false)
        && (settings.auto_download_new_wallpapers || offline_count >= 200)
    {
        // Download only newly published wallpapers not already verified on disk
        let missing_hashes: Vec<String> = items_snapshot
            .iter()
            .filter(|it| it.download_state == catalog::DownloadState::CloudOnly)
            .map(|it| it.hash.clone())
            .collect();
        if !missing_hashes.is_empty() {
            enqueued = GLOBAL_DOWNLOAD_MANAGER
                .enqueue_hashes(missing_hashes, "manual_sync")
                .await
                .unwrap_or(0);
        }
    }

    Ok(serde_json::json!({
        "downloadCount": enqueued,
        "offlineCount": offline_count,
        "cloudOnlyCount": cloud_only_count,
        "serverDeletedCount": 0,
        "error": serde_json::Value::Null,
        "metadataSynced": true
    }))
}

#[tauri::command]
pub async fn next_wallpaper(app: AppHandle) -> Result<NextWallpaperResult, String> {
    next_wallpaper_instant(Some(&app)).await
}

#[tauri::command]
pub async fn sync_now(app: AppHandle) -> Result<NextWallpaperResult, String> {
    next_wallpaper_instant(Some(&app)).await
}

#[tauri::command]
pub fn preview_starter_pack(
    preferred_categories: Vec<String>,
    pack_size: Option<usize>,
) -> starter_pack::StarterPackPreview {
    starter_pack::preview_starter_pack(&preferred_categories, pack_size)
}

#[tauri::command]
pub async fn complete_onboarding(
    app: AppHandle,
    preferred_categories: Vec<String>,
    skip: bool,
    pack_size: Option<usize>,
) -> Result<Value, String> {
    let mut settings = load_settings();
    settings.onboarding_completed = true;
    settings.preferred_categories = if skip { Vec::new() } else { preferred_categories.clone() };
    save_settings(&settings)?;

    let api_url = config::resolve_api_url(&settings.api_url);
    let token = config::resolve_sync_token(&settings.sync_token);

    // Ensure metadata exists locally before resolving starter pack; skip blocking fetch if already populated
    if load_local_metadata().wallpaper_metadata.is_empty() {
        let _ = sync_metadata_with_server(&api_url, &token, |_, _| {}).await;
    }

    let enqueued = starter_pack::enqueue_curated_starter_pack_with_limit(
        &api_url,
        &token,
        &settings.preferred_categories,
        if skip { None } else { pack_size },
    )
    .await
    .unwrap_or(0);

    settings = load_settings();
    settings.starter_pack_completed = true;
    let _ = save_settings(&settings);

    let _ = app.emit(
        "sync-complete",
        serde_json::json!({ "downloadCount": enqueued, "serverDeletedCount": 0 }),
    );

    Ok(serde_json::json!({
        "success": true,
        "enqueuedCount": enqueued,
        "skipped": skip
    }))
}

#[tauri::command]
pub fn update_preferred_categories(preferred_categories: Vec<String>) -> Result<Value, String> {
    let mut settings = load_settings();
    settings.preferred_categories = preferred_categories;
    save_settings(&settings)?;
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
pub async fn enqueue_starter_pack() -> Result<usize, String> {
    let settings = load_settings();
    let api_url = config::resolve_api_url(&settings.api_url);
    let token = config::resolve_sync_token(&settings.sync_token);
    starter_pack::enqueue_curated_starter_pack(&api_url, &token, &settings.preferred_categories)
        .await
}

#[tauri::command]
pub async fn enqueue_starter_pack_collections(
    app: AppHandle,
    collection_ids: Vec<i64>,
    max_total: Option<usize>,
) -> Result<Value, String> {
    let limit = max_total.unwrap_or(35).clamp(15, 60);
    let enqueued = starter_pack::enqueue_starter_pack_collections(&collection_ids, limit).await?;
    let mut settings = load_settings();
    settings.onboarding_completed = true;
    settings.starter_pack_completed = true;
    let _ = save_settings(&settings);
    let _ = app.emit(
        "sync-complete",
        serde_json::json!({ "downloadCount": enqueued, "serverDeletedCount": 0 }),
    );
    Ok(serde_json::json!({
        "success": true,
        "enqueuedCount": enqueued,
        "limit": limit
    }))
}

#[tauri::command]
pub async fn enqueue_wallpapers(hashes: Vec<String>) -> Result<usize, String> {
    GLOBAL_DOWNLOAD_MANAGER
        .enqueue_hashes(hashes, "manual_selection")
        .await
}

#[tauri::command]
pub async fn enqueue_collection(collection_id: i64) -> Result<usize, String> {
    let meta = load_local_metadata();
    let hashes: Vec<String> = meta
        .wallpaper_metadata
        .iter()
        .filter(|(_, m)| m.collection_ids.contains(&collection_id) || m.collection_id == Some(collection_id))
        .map(|(h, _)| h.clone())
        .collect();
    GLOBAL_DOWNLOAD_MANAGER
        .enqueue_hashes(hashes, &format!("collection_{}", collection_id))
        .await
}

#[tauri::command]
pub async fn enqueue_category(app: AppHandle, category: String) -> Result<usize, String> {
    let target = category.trim().to_ascii_lowercase();
    let snapshot = catalog::build_catalog_items(Some(&app), None, &HashMap::new());
    let hashes: Vec<String> = snapshot
        .into_iter()
        .filter(|it| {
            it.primary_category
                .as_deref()
                .map(|c| c.to_ascii_lowercase() == target)
                .unwrap_or(false)
        })
        .map(|it| it.hash)
        .collect();
    GLOBAL_DOWNLOAD_MANAGER
        .enqueue_hashes(hashes, &format!("category_{}", target))
        .await
}

#[tauri::command]
pub async fn enqueue_remaining_wallpapers(
    app: AppHandle,
    include_ignored: Option<bool>,
) -> Result<Value, String> {
    let force_ignored = include_ignored.unwrap_or(false);
    let q_map = GLOBAL_DOWNLOAD_MANAGER.get_item_snapshots().await;
    let snapshot = catalog::build_catalog_items(Some(&app), None, &q_map);
    let remaining_hashes: Vec<String> = snapshot
        .into_iter()
        .filter(|it| {
            matches!(
                it.download_state,
                catalog::DownloadState::CloudOnly | catalog::DownloadState::DownloadFailed
            )
        })
        .map(|it| it.hash)
        .collect();

    let total_candidates = remaining_hashes.len();
    let enqueued = GLOBAL_DOWNLOAD_MANAGER
        .enqueue_hashes_with_options(remaining_hashes, "download_all_remaining", force_ignored)
        .await?;

    Ok(serde_json::json!({
        "success": true,
        "enqueuedCount": enqueued,
        "totalCandidates": total_candidates
    }))
}

#[tauri::command]
pub async fn clear_failed_downloads() -> DownloadQueueStatus {
    GLOBAL_DOWNLOAD_MANAGER.clear_failed().await;
    GLOBAL_DOWNLOAD_MANAGER.get_status().await
}

#[tauri::command]
pub async fn get_download_queue_status() -> DownloadQueueStatus {
    GLOBAL_DOWNLOAD_MANAGER.get_status().await
}

#[tauri::command]
pub async fn pause_downloads() -> DownloadQueueStatus {
    GLOBAL_DOWNLOAD_MANAGER.pause_all().await;
    GLOBAL_DOWNLOAD_MANAGER.get_status().await
}

#[tauri::command]
pub async fn resume_downloads() -> DownloadQueueStatus {
    GLOBAL_DOWNLOAD_MANAGER.resume_all().await;
    GLOBAL_DOWNLOAD_MANAGER.get_status().await
}

#[tauri::command]
pub async fn cancel_downloads() -> DownloadQueueStatus {
    GLOBAL_DOWNLOAD_MANAGER.cancel_all().await;
    GLOBAL_DOWNLOAD_MANAGER.get_status().await
}

#[tauri::command]
pub async fn retry_failed_downloads() -> Result<usize, String> {
    Ok(GLOBAL_DOWNLOAD_MANAGER.retry_failed().await)
}

#[tauri::command]
pub fn get_monitors() -> Vec<MonitorInfo> {
    let settings = load_settings();
    let mut monitors = enumerate_monitors();
    for m in &mut monitors {
        if let Some(prof) = settings.monitors.get(&m.id) {
            m.fit_mode = prof.fit_mode.clone();
            m.rotation_deg = prof.rotation_deg;
            m.media_type = prof.media_type.clone();
        }
    }
    monitors
}

#[tauri::command]
pub async fn apply_wallpaper_to_monitor(
    app: AppHandle,
    monitor_id: Option<String>,
    absolute_path: Option<String>,
    hash: Option<String>,
    rotation_deg: Option<u16>,
    fit_mode: Option<String>,
    enhance: Option<image_proc::EnhanceSettings>,
) -> Result<Value, String> {
    let mut target_path = absolute_path.unwrap_or_default();

    // If clicked on a cloud-only wallpaper, download that single wallpaper cleanly on-demand first!
    if (target_path.trim().is_empty() || !Path::new(&target_path).exists()) && hash.is_some() {
        let h = hash.clone().unwrap();
        let meta = load_local_metadata();
        let entry = meta
            .wallpaper_metadata
            .get(&h)
            .ok_or_else(|| "Wallpaper metadata not found for download.".to_string())?;
        let filename = entry
            .storage_path
            .as_deref()
            .and_then(|p| Path::new(p).file_name())
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| format!("{}.jpg", h));
        let expected_dest = config::wallpapers_dir().join(&filename);
        if !expected_dest.exists() {
            GLOBAL_DOWNLOAD_MANAGER
                .enqueue_hashes(vec![h.clone()], "apply_on_demand")
                .await?;
            // Poll up to 45s, returning immediately if download manager reports failure
            let mut failed_reason: Option<String> = None;
            for _ in 0..225 {
                if expected_dest.exists() {
                    if let Ok(m) = fs::metadata(&expected_dest) {
                        if m.len() >= 512 {
                            break;
                        }
                    }
                }
                let q_map = GLOBAL_DOWNLOAD_MANAGER.get_item_snapshots().await;
                if let Some(snap) = q_map.get(&h) {
                    if let Some(err) = &snap.failed_error {
                        failed_reason = Some(err.clone());
                        break;
                    }
                }
                tokio::time::sleep(Duration::from_millis(200)).await;
            }
            if let Some(reason) = failed_reason {
                return Err(format!("Failed downloading wallpaper: {}", reason));
            }
        }
        if !expected_dest.exists() {
            return Err("Download did not finish in time; check download queue.".to_string());
        }
        target_path = wallpaper_engine::strip_unc_prefix(&expected_dest.to_string_lossy());
    }

    let rot = rotation_deg.unwrap_or(0);
    let fit = fit_mode.unwrap_or_else(|| "fill".to_string());
    let mon_opt = monitor_id.as_deref();

    // Handle live video / animated wallpapers seamlessly if chosen directly
    if live_engine::detect_live_media_kind(&target_path).is_some() {
        let live_st = live_engine::start_live_wallpaper(&app, mon_opt, &target_path, Some(&fit))?;
        let filename = Path::new(&target_path)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();

        let _ = app.emit(
            "wallpaper:changed",
            serde_json::json!({
                "path": target_path,
                "appliedPath": target_path,
                "filename": filename,
                "monitorId": monitor_id,
                "mediaType": live_st.media_kind,
                "live": true
            }),
        );
        return Ok(serde_json::json!({
            "success": true,
            "path": target_path,
            "appliedPath": target_path,
            "live": true,
            "liveStatus": live_st
        }));
    }

    // Switching back to a static wallpaper stops any active WorkerW live video overlay
    if !live_engine::get_status().active_monitors.is_empty() {
        let _ = live_engine::stop_live_wallpapers(&app);
    }

    let applied_enhance = enhance.unwrap_or_else(|| load_settings().enhance);
    let applied_path = tokio::task::spawn_blocking({
        let mon_s = monitor_id.clone();
        let tp = target_path.clone();
        let fit_c = fit.clone();
        let enh_c = applied_enhance.clone();
        move || wallpaper_engine::set_wallpaper_for_monitor_enhanced(mon_s.as_deref(), &tp, rot, &fit_c, &enh_c)
    })
    .await
    .map_err(|e| e.to_string())??;

    let mut settings = load_settings();
    settings.active_wallpaper = target_path.clone();
    settings.wallpaper_changes_count += 1;

    if let Some(mid) = mon_opt.filter(|s| !s.trim().is_empty() && *s != "all") {
        let entry = settings
            .monitors
            .entry(mid.to_string())
            .or_insert_with(|| MonitorProfile {
                monitor_id: mid.to_string(),
                wallpaper_path: target_path.clone(),
                rotation_deg: rot,
                fit_mode: fit.clone(),
                media_type: "static".to_string(),
                slideshow_enabled: false,
                slideshow_source: SlideshowSource::default(),
                slideshow_interval: 1_800_000,
                slideshow_order: "sequential".to_string(),
            });
        entry.wallpaper_path = target_path.clone();
        entry.rotation_deg = rot;
        entry.fit_mode = fit.clone();
    }
    save_settings(&settings)?;

    let filename = Path::new(&target_path)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();

    let _ = app.emit(
        "wallpaper:changed",
        serde_json::json!({
            "path": target_path,
            "appliedPath": applied_path,
            "filename": filename,
            "monitorId": monitor_id,
            "rotationDeg": rot
        }),
    );

    Ok(serde_json::json!({ "success": true, "path": target_path, "appliedPath": applied_path }))
}

#[tauri::command]
pub async fn set_wallpaper(app: AppHandle, absolute_path: String) -> Result<Value, String> {
    apply_wallpaper_to_monitor(app, None, Some(absolute_path), None, Some(0), Some("fill".to_string()), None).await
}

#[tauri::command]
pub fn update_enhance_settings(enhance: image_proc::EnhanceSettings) -> Result<Value, String> {
    let mut s = load_settings();
    s.enhance = enhance.resolved();
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true, "enhance": s.enhance }))
}

#[tauri::command]
pub fn clear_enhance_cache() -> Result<Value, String> {
    let removed = image_proc::clear_rendered_cache();
    Ok(serde_json::json!({ "success": true, "removedCount": removed }))
}

/// Shared EXIF-aware orientation repair routine (non-destructive on original wallpapers and legacy thumbs).
/// - Clears stale `rendered_monitors/` cache so old sideways enhanced/rotated renders cannot be reused.
/// - Rebuilds `thumb_v2_<stem>.webp` in parallel whenever missing, corrupt, or orientation-mismatched vs EXIF.
/// - Queues cloud re-download (atomic replace) ONLY if an original file's SHA-256 mismatches its hash filename.
pub async fn run_orientation_repair(app: Option<&AppHandle>) -> Result<Value, String> {
    use rayon::prelude::*;

    let cleared_renders = image_proc::clear_rendered_cache();
    let wp_dir = config::wallpapers_dir();
    let thumb_dir = config::thumbnails_dir();
    let meta = load_local_metadata();

    let files: Vec<std::path::PathBuf> = match fs::read_dir(&wp_dir) {
        Ok(entries) => entries
            .flatten()
            .map(|e| e.path())
            .filter(|p| p.is_file())
            .collect(),
        Err(_) => Vec::new(),
    };

    let checked = files.len();

    // Check SHA-256 mismatches (only queues re-download; never deletes originals!)
    let mut to_redownload: Vec<String> = Vec::new();
    let mut to_rebuild_thumbs: Vec<std::path::PathBuf> = Vec::new();

    for p in &files {
        let name = p.file_name().and_then(|s| s.to_str()).unwrap_or("");
        if name.starts_with('.') {
            continue;
        }
        let stem = match p.file_stem().and_then(|s| s.to_str()) {
            Some(s) => s.to_string(),
            None => continue,
        };
        let lower = name.to_ascii_lowercase();
        let is_img = lower.ends_with(".jpg")
            || lower.ends_with(".jpeg")
            || lower.ends_with(".png")
            || lower.ends_with(".webp");
        if !is_img {
            continue;
        }

        if let Some(m) = meta.wallpaper_metadata.get(&stem) {
            if stem.len() == 64 && stem.chars().all(|c| c.is_ascii_hexdigit()) {
                if let Ok(actual) = image_proc::compute_file_sha256(p) {
                    if !actual.eq_ignore_ascii_case(&stem) && m.url.is_some() {
                        to_redownload.push(stem.clone());
                    }
                }
            }
        }

        let thumb_v2 = thumb_dir.join(format!("thumb_v2_{}.webp", stem));
        if image_proc::is_thumbnail_orientation_mismatched(p, &thumb_v2) {
            to_rebuild_thumbs.push(p.clone());
        }
    }

    let rebuilt_thumbs = if !to_rebuild_thumbs.is_empty() {
        tokio::task::spawn_blocking(move || {
            to_rebuild_thumbs
                .par_iter()
                .filter(|p| image_proc::ensure_webp_thumbnail_force(p).is_some())
                .count()
        })
        .await
        .unwrap_or(0)
    } else {
        0
    };

    let redownloaded = to_redownload.len();
    if redownloaded > 0 {
        GLOBAL_DOWNLOAD_MANAGER
            .enqueue_hashes(to_redownload, "repair_orientations")
            .await?;
    } else if let Some(h) = app {
        let _ = h.emit("sync-complete", ());
    }

    let repaired = rebuilt_thumbs + redownloaded;
    Ok(serde_json::json!({
        "success": true,
        "checked": checked,
        "repaired": repaired,
        "rebuiltThumbs": rebuilt_thumbs,
        "redownloaded": redownloaded,
        "clearedRenders": cleared_renders,
        "skipped": checked.saturating_sub(rebuilt_thumbs.min(checked)),
        "requeuedCount": redownloaded
    }))
}

/// Repairs sideways gallery thumbnails & cached monitor renders using EXIF orientation (non-destructive).
#[tauri::command]
pub async fn repair_library_orientations(app: AppHandle) -> Result<Value, String> {
    run_orientation_repair(Some(&app)).await
}

#[tauri::command]
pub async fn get_dominant_color(file_path: String) -> Option<DominantColor> {
    tokio::task::spawn_blocking(move || image_proc::extract_dominant_color(&file_path))
        .await
        .ok()
        .flatten()
}

#[tauri::command]
pub fn toggle_slideshow(
    app: AppHandle,
    state: bool,
    explicit_interval: Option<u64>,
) -> Result<Value, String> {
    let mut s = load_settings();
    s.slideshow = state;
    if let Some(iv) = explicit_interval {
        if iv >= 5_000 {
            s.slideshow_interval = iv;
        }
    }
    save_settings(&s)?;
    restart_slideshow_scheduler(app);
    Ok(serde_json::json!({ "success": true, "slideshow": s.slideshow }))
}

#[tauri::command]
pub fn toggle_random(state: bool) -> Result<Value, String> {
    let mut s = load_settings();
    s.slideshow_random = state;
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
pub fn update_interval(app: AppHandle, ms: u64) -> Result<Value, String> {
    let mut s = load_settings();
    s.slideshow_interval = if ms >= 5_000 { ms } else { 1_800_000 };
    save_settings(&s)?;
    restart_slideshow_scheduler(app);
    Ok(serde_json::json!({ "success": true, "interval": s.slideshow_interval }))
}

#[tauri::command]
pub fn update_slideshow_source(app: AppHandle, source: SlideshowSource) -> Result<Value, String> {
    let mut s = load_settings();
    s.slideshow_source = source;
    save_settings(&s)?;
    restart_slideshow_scheduler(app);
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
pub fn update_slideshow_order(app: AppHandle, order: String) -> Result<Value, String> {
    let mut s = load_settings();
    s.slideshow_order = order;
    save_settings(&s)?;
    restart_slideshow_scheduler(app);
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
pub fn toggle_auto_sync(enabled: bool) -> Result<Value, String> {
    let mut s = load_settings();
    s.auto_sync = enabled;
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true, "autoSync": s.auto_sync }))
}

#[tauri::command]
pub fn update_sync_interval(interval_ms: u64) -> Result<Value, String> {
    let mut s = load_settings();
    if interval_ms >= 60_000 {
        s.auto_sync_interval = interval_ms;
        save_settings(&s)?;
    }
    Ok(serde_json::json!({ "success": true, "autoSyncInterval": s.auto_sync_interval }))
}

#[tauri::command]
pub fn toggle_notify_wallpapers(enabled: bool) -> Result<Value, String> {
    let mut s = load_settings();
    s.notify_new_wallpapers = enabled;
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true, "notifyNewWallpapers": s.notify_new_wallpapers }))
}

#[tauri::command]
pub fn toggle_notify_updates(enabled: bool) -> Result<Value, String> {
    let mut s = load_settings();
    s.notify_app_updates = enabled;
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true, "notifyAppUpdates": s.notify_app_updates }))
}

#[tauri::command]
pub fn toggle_sync_on_startup(enabled: bool) -> Result<Value, String> {
    let mut s = load_settings();
    s.sync_on_startup = enabled;
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true, "syncOnStartup": s.sync_on_startup }))
}

#[tauri::command]
pub fn get_startup_status() -> StartupStatus {
    autostart::get_live_startup_state()
}

#[tauri::command]
pub fn toggle_startup(app: AppHandle, enabled: bool) -> Result<StartupStatus, String> {
    autostart::set_startup_enabled(Some(&app), enabled)
}

#[tauri::command]
pub fn toggle_selection(absolute_path: String, is_selected: bool) -> Result<(), String> {
    let mut s = load_settings();
    if is_selected {
        if !s.selected_images.contains(&absolute_path) {
            s.selected_images.push(absolute_path);
        }
    } else {
        s.selected_images.retain(|p| p != &absolute_path);
    }
    save_settings(&s)
}

#[derive(Debug, Deserialize)]
pub struct UploadedFilePayload {
    pub name: String,
    pub data: Vec<u8>,
}

#[tauri::command]
pub async fn upload_wallpapers(
    app: AppHandle,
    file_data_array: Vec<UploadedFilePayload>,
) -> Result<(), String> {
    let static_dir = config::wallpapers_dir();
    let live_dir = config::live_packs_dir();
    for item in file_data_array {
        let ext = Path::new(&item.name)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("jpg");
        let ext_lower = ext.to_ascii_lowercase();
        let is_live = ext_lower == "mp4" || ext_lower == "webm" || ext_lower == "gif";
        let dest_dir = if is_live { &live_dir } else { &static_dir };
        let clean_stem = Path::new(&item.name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("wallpaper")
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .collect::<String>();
        let prefix = if clean_stem.is_empty() { "wp" } else { &clean_stem };
        let name = format!("{}_{}.{}", prefix, now_millis(), ext_lower);
        let dest = dest_dir.join(name);
        if fs::write(&dest, &item.data).is_ok() && !is_live {
            let _ = image_proc::ensure_webp_thumbnail(&dest);
        }
    }
    let _ = app.emit("sync-complete", ());
    Ok(())
}

#[tauri::command]
pub fn delete_wallpaper(app: AppHandle, absolute_path: String) -> Result<(), String> {
    let p = Path::new(&absolute_path);
    if p.exists() {
        let _ = fs::remove_file(p);
    }
    if let Some(stem) = p.file_stem().and_then(|s| s.to_str()) {
        let thumb_webp = config::thumbnails_dir().join(format!("thumb_{}.webp", stem));
        let _ = fs::remove_file(thumb_webp);
    }
    if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
        let thumb_legacy = config::thumbnails_dir().join(format!("thumb_{}", name));
        let _ = fs::remove_file(thumb_legacy);

        let mut s = load_settings();
        if !s.ignored_server_files.contains(&name.to_string()) {
            s.ignored_server_files.push(name.to_string());
        }
        s.selected_images.retain(|x| x != &absolute_path);
        let _ = save_settings(&s);
    }
    let _ = app.emit("sync-complete", ());
    Ok(())
}

#[tauri::command]
pub fn clear_local_wallpapers(app: AppHandle) -> Result<Value, String> {
    let mut deleted = 0usize;
    for dir in [
        config::wallpapers_dir(),
        config::thumbnails_dir(),
        config::rendered_monitors_dir(),
    ] {
        if let Ok(entries) = fs::read_dir(&dir) {
            for ent in entries.flatten() {
                if ent.path().is_file() && fs::remove_file(ent.path()).is_ok() {
                    deleted += 1;
                }
            }
        }
    }

    let mut s = load_settings();
    s.selected_images.clear();
    s.active_wallpaper.clear();
    s.last_sync_cursor.clear();
    s.ignored_server_files.clear();
    s.last_sync_date = now_millis();
    save_settings(&s)?;

    let _ = app.emit("sync-complete", ());
    Ok(serde_json::json!({ "success": true, "deletedCount": deleted }))
}

#[tauri::command]
pub fn open_wallpaper_dir(app: AppHandle) -> Result<Value, String> {
    let dir = config::wallpapers_dir();
    let dir_str = dir.to_string_lossy().to_string();
    let _ = app.opener().open_path(&dir_str, None::<&str>);
    Ok(serde_json::json!({ "success": true, "path": dir_str }))
}

#[tauri::command]
pub fn get_wallpaper_dir() -> String {
    config::wallpapers_dir().to_string_lossy().to_string()
}

#[tauri::command]
pub async fn get_watchdog_status() -> WatchdogStatus {
    watchdog::get_status().await
}

#[tauri::command]
pub fn toggle_watchdog(enabled: bool) -> WatchdogStatus {
    watchdog::toggle_watchdog(enabled)
}

#[tauri::command]
pub async fn verify_watchdog_now(app: AppHandle) -> WatchdogStatus {
    watchdog::verify_and_recover_now(Some(&app)).await
}

fn current_process_rss_mb() -> f64 {
    #[cfg(windows)]
    {
        use windows::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
        use windows::Win32::System::Threading::GetCurrentProcess;
        let mut pmc = PROCESS_MEMORY_COUNTERS::default();
        pmc.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        if unsafe { GetProcessMemoryInfo(GetCurrentProcess(), &mut pmc, pmc.cb) }.is_ok() {
            return (pmc.WorkingSetSize as f64 / (1024.0 * 1024.0) * 10.0).round() / 10.0;
        }
    }
    0.0
}

#[tauri::command]
pub async fn perform_health_check(app: AppHandle) -> Value {
    let mut total_files = 0usize;
    let mut readable_files = 0usize;
    let mut corrupted_files = 0usize;
    let mut total_bytes = 0u64;
    let mut seen = HashSet::new();

    for dir_opt in [
        config::bundled_wallpapers_dir(Some(&app)),
        Some(config::wallpapers_dir()),
    ] {
        if let Some(dir) = dir_opt {
            if let Ok(entries) = fs::read_dir(&dir) {
                for ent in entries.flatten() {
                    let p = ent.path();
                    if !p.is_file() {
                        continue;
                    }
                    let ps = p.to_string_lossy().to_string();
                    if !seen.insert(ps) {
                        continue;
                    }
                    total_files += 1;
                    if let Ok(m) = fs::metadata(&p) {
                        if m.len() >= 512 {
                            readable_files += 1;
                            total_bytes += m.len();
                        } else {
                            corrupted_files += 1;
                        }
                    } else {
                        corrupted_files += 1;
                    }
                }
            }
        }
    }

    let s = load_settings();
    let wd = watchdog::get_status().await;
    let monitors = get_monitors();
    let disk_usage_mb = (total_bytes as f64 / (1024.0 * 1024.0) * 10.0).round() / 10.0;

    let active_trimmed = s.active_wallpaper.trim();
    let active_wallpaper_valid = if active_trimmed.is_empty() {
        false
    } else if Path::new(active_trimmed).exists() {
        fs::metadata(active_trimmed).map(|m| m.len() >= 512).unwrap_or(false)
    } else if let Some(fname) = Path::new(active_trimmed).file_name() {
        let candidate = config::wallpapers_dir().join(fname);
        candidate.exists() && fs::metadata(&candidate).map(|m| m.len() >= 512).unwrap_or(false)
    } else {
        false
    };

    let active_title = if active_trimmed.is_empty() {
        "None configured".to_string()
    } else {
        let stem = Path::new(active_trimmed)
            .file_stem()
            .and_then(|st| st.to_str())
            .unwrap_or("");
        let meta = load_local_metadata();
        meta.wallpaper_metadata
            .get(stem)
            .and_then(|e| e.title.clone().or_else(|| e.file_name.clone()))
            .unwrap_or_else(|| {
                Path::new(active_trimmed)
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| active_trimmed.to_string())
            })
    };

    // Fast cloud reachability check
    let api_url = config::resolve_api_url(&s.api_url);
    let base = config::base_server_url(&api_url);
    let mut network_online = false;
    let mut ping_ms = 0u64;
    if !base.is_empty() {
        if let Ok(cli) = reqwest::Client::builder().timeout(Duration::from_secs(3)).build() {
            let start = std::time::Instant::now();
            if let Ok(resp) = cli
                .get(format!("{}/api/categories", base))
                .header("x-sync-token", config::resolve_sync_token(&s.sync_token))
                .send()
                .await
            {
                if resp.status().is_success() {
                    network_online = true;
                    ping_ms = start.elapsed().as_millis() as u64;
                }
            }
        }
    }

    let mut issues: Vec<Value> = Vec::new();
    if corrupted_files > 0 {
        issues.push(serde_json::json!({
            "severity": "warning",
            "title": format!("{} Corrupted Wallpaper File(s)", corrupted_files),
            "description": "Empty or incomplete files detected on disk. Click Repair to remove them."
        }));
    }
    if !active_wallpaper_valid && readable_files > 0 {
        issues.push(serde_json::json!({
            "severity": "warning",
            "title": "Active Desktop Wallpaper Missing",
            "description": "Current active wallpaper path was not found locally. Click Repair to apply a verified wallpaper."
        }));
    }

    let healthy = corrupted_files == 0 && (active_wallpaper_valid || readable_files == 0);

    let live_startup = autostart::get_live_startup_state();
    serde_json::json!({
        "healthy": healthy,
        "totalFiles": total_files,
        "readableFiles": readable_files,
        "corruptedFiles": corrupted_files,
        "diskUsageMB": disk_usage_mb,
        "totalStorageMB": disk_usage_mb,
        "watchdogEnabled": wd.enabled,
        "recoveryCount": wd.recovery_count,
        "watchdogStatus": {
            "enabled": wd.enabled,
            "recoveryCount": wd.recovery_count
        },
        "autoStartEnabled": if live_startup.supported { live_startup.enabled } else { s.startup_registered },
        "networkOnline": network_online,
        "pingMs": ping_ms,
        "memoryRssMB": current_process_rss_mb(),
        "version": config::APP_VERSION,
        "platform": std::env::consts::OS,
        "monitorsCount": monitors.len(),
        "activeWallpaper": s.active_wallpaper,
        "activeWallpaperTitle": active_title,
        "activeWallpaperValid": active_wallpaper_valid,
        "issues": issues
    })
}

#[tauri::command]
pub async fn fix_health_issue(app: AppHandle, action: String) -> Result<Value, String> {
    let mut cleaned = 0usize;
    let mut fixed_active = false;

    if action == "clean_corrupted" || action == "optimize-all" {
        let wp_dir = config::wallpapers_dir();
        if let Ok(entries) = fs::read_dir(&wp_dir) {
            for ent in entries.flatten() {
                let p = ent.path();
                if p.is_file() {
                    if let Ok(m) = fs::metadata(&p) {
                        if m.len() < 512 && fs::remove_file(&p).is_ok() {
                            cleaned += 1;
                        }
                    }
                }
            }
        }
    }

    if action == "reapply_active" || action == "optimize-all" {
        let s = load_settings();
        let active_ok = !s.active_wallpaper.trim().is_empty()
            && Path::new(s.active_wallpaper.trim()).exists();
        if action == "reapply_active" || !active_ok {
            if next_wallpaper_instant(Some(&app)).await.is_ok() {
                fixed_active = true;
            }
        }
    }

    if action == "enable_startup" || action == "optimize-all" {
        let _ = autostart::set_startup_enabled(Some(&app), true);
    }

    Ok(serde_json::json!({ "success": true, "cleaned": cleaned, "fixedActive": fixed_active }))
}

#[tauri::command]
pub fn trim_memory() -> Value {
    serde_json::json!({ "success": true })
}

#[tauri::command]
pub fn get_remote_config() -> Option<Value> {
    load_settings().remote_config
}

#[tauri::command]
pub async fn check_remote_config(app: AppHandle) -> Option<Value> {
    check_remote_broadcasts_and_config(Some(&app)).await
}

#[tauri::command]
pub fn open_external_url(app: AppHandle, url: String) -> Result<Value, String> {
    app.opener()
        .open_url(&url, None::<&str>)
        .map_err(|e| e.to_string())?;
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
pub async fn get_notifications_cmd() -> Vec<InAppNotification> {
    get_notifications().await
}

#[tauri::command]
pub async fn clear_notifications_cmd(app: AppHandle) -> Value {
    clear_notifications(Some(&app)).await;
    serde_json::json!({ "success": true })
}

#[tauri::command]
pub async fn dismiss_notification_cmd(app: AppHandle, id: String) -> Value {
    dismiss_notification(Some(&app), &id).await;
    serde_json::json!({ "success": true })
}

#[tauri::command]
pub async fn mark_all_notifications_read_cmd(app: AppHandle) -> Value {
    mark_all_notifications_read(Some(&app)).await;
    serde_json::json!({ "success": true })
}

#[tauri::command]
pub fn get_diagnostics_summary() -> Value {
    let sum: DiagnosticsSummary = diagnostics::get_summary();
    let s = load_settings();
    serde_json::json!({
        "totalLines": sum.total_lines,
        "sizeBytes": sum.size_bytes,
        "recentLogs": sum.recent_logs,
        "telemetryEnabled": s.telemetry_enabled,
        "telemetryPrompted": s.telemetry_prompted,
        "lastTelemetrySent": s.last_telemetry_sent
    })
}

#[tauri::command]
pub fn clear_diagnostics() -> bool {
    diagnostics::clear_logs()
}

#[tauri::command]
pub fn toggle_telemetry(enabled: bool) -> Result<Value, String> {
    let mut s = load_settings();
    s.telemetry_enabled = enabled;
    s.telemetry_prompted = true;
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true, "telemetryEnabled": s.telemetry_enabled }))
}

#[tauri::command]
pub fn set_telemetry_prompted() -> Result<Value, String> {
    let mut s = load_settings();
    s.telemetry_prompted = true;
    save_settings(&s)?;
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
pub async fn send_diagnostics_now() -> Value {
    let mut s = load_settings();
    let sent = diagnostics::maybe_send_weekly_diagnostics(&mut s).await;
    serde_json::json!({ "sent": sent })
}

#[tauri::command]
pub async fn submit_review(
    rating: i32,
    comment: String,
    reviewer_name: String,
) -> Result<Value, String> {
    let mut s = load_settings();
    if rating == 0 {
        let ten_days_ms = 10u64 * 24 * 60 * 60 * 1000;
        s.review_remind_after = now_millis() + ten_days_ms;
        s.wallpaper_changes_count = 0;
        save_settings(&s)?;
        return Ok(serde_json::json!({
            "success": true,
            "dismissed": true,
            "remindAfter": s.review_remind_after
        }));
    }

    let api_url = config::resolve_api_url(&s.api_url);
    let base = config::base_server_url(&api_url);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|e| e.to_string())?;

    let resp = client
        .post(format!("{}/api/reviews", base))
        .json(&serde_json::json!({
            "rating": rating,
            "comment": comment,
            "reviewer_name": if reviewer_name.trim().is_empty() { "Anonymous" } else { reviewer_name.trim() }
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !resp.status().is_success() {
        return Err(format!("Review submission failed (HTTP {})", resp.status()));
    }

    s.already_reviewed = true;
    save_settings(&s)?;
    let data = resp.json::<Value>().await.unwrap_or(Value::Null);
    Ok(serde_json::json!({ "success": true, "data": data }))
}

#[tauri::command]
pub async fn get_update_state() -> UpdateStateSnapshot {
    updater::get_state().await
}

#[tauri::command]
pub async fn check_for_updates_cmd(app: AppHandle) -> UpdateStateSnapshot {
    updater::check_for_updates(Some(&app)).await
}

#[tauri::command]
pub async fn download_update_cmd(app: AppHandle) -> Result<UpdateStateSnapshot, String> {
    updater::download_update(Some(&app)).await
}

#[tauri::command]
pub async fn install_update_cmd(app: AppHandle) -> Result<Value, String> {
    updater::install_update(Some(&app)).await?;
    Ok(serde_json::json!({ "success": true }))
}

#[tauri::command]
pub async fn ignore_update_cmd(app: AppHandle, version: String) -> UpdateStateSnapshot {
    updater::ignore_update(Some(&app), &version).await
}

#[tauri::command]
pub async fn clear_ignored_update_cmd(app: AppHandle) -> UpdateStateSnapshot {
    updater::clear_ignored_update(Some(&app)).await
}

#[tauri::command]
pub fn get_live_capabilities() -> LiveEngineCapabilities {
    live_engine::get_capabilities()
}

#[tauri::command]
pub fn get_live_status() -> LiveWallpaperStatus {
    live_engine::get_status()
}

#[tauri::command]
pub fn set_live_wallpaper(
    app: AppHandle,
    monitor_id: Option<String>,
    absolute_path: String,
    fit_mode: Option<String>,
) -> Result<LiveWallpaperStatus, String> {
    live_engine::start_live_wallpaper(&app, monitor_id.as_deref(), &absolute_path, fit_mode.as_deref())
}

#[tauri::command]
pub fn stop_live_wallpaper(app: AppHandle) -> LiveWallpaperStatus {
    live_engine::stop_live_wallpapers(&app)
}

#[tauri::command]
pub fn toggle_live_pause_on_fullscreen(app: AppHandle, enabled: bool) -> Result<LiveWallpaperStatus, String> {
    let mut s = load_settings();
    s.live_pause_on_fullscreen = enabled;
    save_settings(&s)?;
    let st = live_engine::get_status();
    let _ = app.emit("live:status-changed", &st);
    Ok(st)
}

#[tauri::command]
pub fn toggle_live_pause_on_battery(app: AppHandle, enabled: bool) -> Result<LiveWallpaperStatus, String> {
    let mut s = load_settings();
    s.live_pause_on_battery = enabled;
    save_settings(&s)?;
    let st = live_engine::get_status();
    let _ = app.emit("live:status-changed", &st);
    Ok(st)
}

#[tauri::command]
pub fn install_live_pack_by_code(code: String) -> Result<String, String> {
    live_engine::install_live_pack_by_code(&code)
}
