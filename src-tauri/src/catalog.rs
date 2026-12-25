use crate::config;
use crate::image_proc;
use crate::metadata::{load_local_metadata, LocalMetadata};
use chrono::DateTime;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::UNIX_EPOCH;
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DownloadState {
    CloudOnly,
    Downloading,
    AvailableOffline,
    DownloadFailed,
    UpdateAvailable,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogWallpaperItem {
    pub id: String,
    pub hash: String,
    pub filename: String,
    pub path: String,
    pub thumb_path: String,
    pub remote_url: Option<String>,
    pub thumb_url: Option<String>,
    pub mtime_ms: u64,
    pub size_bytes: u64,
    pub download_state: DownloadState,
    pub progress: u8,
    pub download_error: Option<String>,
    pub primary_category: Option<String>,
    pub quality_score: u32,
    pub orientation: Option<String>,
    pub quality: Option<String>,
    pub storage_provider: Option<String>,
    pub object_key: Option<String>,
    pub media_type: String,
}

#[derive(Debug, Clone, Default)]
pub struct QueueItemStatusSnapshot {
    pub is_downloading: bool,
    pub progress: u8,
    pub failed_error: Option<String>,
}

fn is_supported_image(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".jpg")
        || lower.ends_with(".jpeg")
        || lower.ends_with(".png")
        || lower.ends_with(".webp")
}

fn is_supported_live_media(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".mp4")
        || lower.ends_with(".webm")
        || lower.ends_with(".gif")
        || lower.ends_with(".webp")
}

fn parse_iso_ms(iso: Option<&str>) -> u64 {
    iso.and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.timestamp_millis().max(0) as u64)
        .unwrap_or(0)
}

fn stat_mtime_and_size(path: &Path) -> (u64, u64) {
    match fs::metadata(path) {
        Ok(meta) => {
            let size = meta.len();
            let mtime = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            (mtime, size)
        }
        Err(_) => (0, 0),
    }
}

fn infer_primary_category(entry: &crate::metadata::WallpaperMetadataEntry, metadata: &LocalMetadata) -> Option<String> {
    if let Some(ref cat) = entry.primary_category {
        if !cat.trim().is_empty() {
            return Some(cat.trim().to_string());
        }
    }
    let mut haystack = String::new();
    for col in &metadata.collections {
        if entry.collection_ids.contains(&col.id) || entry.collection_id == Some(col.id) {
            haystack.push(' ');
            haystack.push_str(&col.name.to_ascii_lowercase());
        }
    }
    for tag in &metadata.tags {
        if entry.tags.contains(&tag.id) {
            haystack.push(' ');
            haystack.push_str(&tag.name.to_ascii_lowercase());
        }
    }
    if let Some(ref t) = entry.title {
        haystack.push(' ');
        haystack.push_str(&t.to_ascii_lowercase());
    }
    if haystack.trim().is_empty() {
        return None;
    }

    let rules: &[(&str, &[&str])] = &[
        ("Anime", &["anime", "naruto", "demon slayer", "one piece", "dragon ball", "attack on titan", "solo leveling", "toji", "gojo", "sukuna", "nezuko", "zenitsu", "hashira", "akaza"]),
        ("Superheroes", &["marvel", "spider", "doctor strange", "loki", "venom", "wanda", "joker", "avenger", "iron man", "stranger things", "walter", "dc universe"]),
        ("Sports", &["cricket", "football", "kohli", "dhoni", "rohit", "messi", "neymar", "captain cool"]),
        ("Automotive", &["f1", "ferrari", "hamilton", "verstappen", "vesttappen", "sainz", "leclerc", "automobile", "car", "racing", "asphalt"]),
        ("Space", &["interstellar", "space", "galaxy", "nebula", "cosmos", "planet", "stars", "moon"]),
        ("Devotional", &["krishna", "hanuman", "shiva", "mahadev", "ram", "temple"]),
        ("Cyberpunk", &["cyberpunk", "neon", "synthwave", "futuristic", "sci-fi"]),
        ("Minimal", &["calm", "minimal", "monochrome", "simple", "amoled"]),
        ("Abstract", &["paradox", "abstract", "3d", "geometric", "fractal", "waves"]),
        ("Elegant", &["nari", "blooming", "grace", "beauty", "elegant", "charm", "eyes"]),
        ("Gaming", &["gaming", "game", "valorant", "gta", "elden", "witcher", "hitman"]),
        ("Nature", &["nature", "forest", "mountain", "ocean", "sunset", "rain", "bloom"]),
    ];

    for (cat_name, kws) in rules {
        if kws.iter().any(|kw| haystack.contains(kw)) {
            return Some((*cat_name).to_string());
        }
    }
    None
}

/// Builds a unified, fast in-memory catalog merging local `wall_img/`, user `wallpapers/`,
/// `local_metadata.json` cloud entries, and active `DownloadManager` states.
pub fn build_catalog_items(
    app: Option<&AppHandle>,
    meta_opt: Option<&LocalMetadata>,
    queue_status: &HashMap<String, QueueItemStatusSnapshot>,
) -> Vec<CatalogWallpaperItem> {
    let loaded_meta;
    let metadata = match meta_opt {
        Some(m) => m,
        None => {
            loaded_meta = load_local_metadata();
            &loaded_meta
        }
    };

    let mut by_hash: HashMap<String, CatalogWallpaperItem> = HashMap::new();
    let mut seen_filenames: HashSet<String> = HashSet::new();

    // 1. Seed cloud catalog entries first so full cloud browsing works even when not downloaded
    for (hash, entry) in &metadata.wallpaper_metadata {
        let storage_filename = entry
            .storage_path
            .as_deref()
            .and_then(|p| Path::new(p).file_name())
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| format!("{}.jpg", hash));

        let ts = parse_iso_ms(entry.created_at.as_deref());
        let q_snap = queue_status.get(hash);

        let (state, progress, err) = if let Some(qs) = q_snap {
            if qs.is_downloading {
                (DownloadState::Downloading, qs.progress, None)
            } else if qs.failed_error.is_some() {
                (DownloadState::DownloadFailed, 0, qs.failed_error.clone())
            } else {
                (DownloadState::CloudOnly, 0, None)
            }
        } else {
            (DownloadState::CloudOnly, 0, None)
        };

        by_hash.insert(
            hash.clone(),
            CatalogWallpaperItem {
                id: entry.id.clone().unwrap_or_else(|| hash.clone()),
                hash: hash.clone(),
                filename: storage_filename,
                path: String::new(),
                thumb_path: String::new(),
                remote_url: entry.url.clone(),
                thumb_url: entry.thumb_url.clone().or_else(|| entry.url.clone()),
                mtime_ms: ts,
                size_bytes: entry.file_size.unwrap_or(0),
                download_state: state,
                progress,
                download_error: err,
                primary_category: infer_primary_category(entry, metadata),
                quality_score: entry.quality_score.unwrap_or(40),
                orientation: entry.orientation.clone(),
                quality: entry.quality.clone(),
                storage_provider: entry.storage_provider.clone(),
                object_key: entry.object_key.clone().or_else(|| entry.storage_path.clone()),
                media_type: entry
                    .media_type
                    .clone()
                    .unwrap_or_else(|| "static".to_string()),
            },
        );
    }

    // 2. Scan bundled starter wall_img/
    if let Some(src_dir) = config::bundled_wallpapers_dir(app) {
        if let Ok(entries) = fs::read_dir(src_dir) {
            for ent in entries.flatten() {
                let p = ent.path();
                let name = ent.file_name().to_string_lossy().to_string();
                if !p.is_file() || !is_supported_image(&name) {
                    continue;
                }
                let stem = p
                    .file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| name.clone());
                let (mtime, size) = stat_mtime_and_size(&p);
                let clean_path = crate::wallpaper_engine::strip_unc_prefix(&p.to_string_lossy());
                let thumb = image_proc::get_existing_thumbnail(&p)
                    .map(|tp| crate::wallpaper_engine::strip_unc_prefix(&tp.to_string_lossy()))
                    .unwrap_or_else(|| clean_path.clone());

                seen_filenames.insert(name.clone());
                by_hash.entry(stem.clone()).or_insert_with(|| CatalogWallpaperItem {
                    id: stem.clone(),
                    hash: stem,
                    filename: name,
                    path: clean_path,
                    thumb_path: thumb,
                    remote_url: None,
                    thumb_url: None,
                    mtime_ms: mtime,
                    size_bytes: size,
                    download_state: DownloadState::AvailableOffline,
                    progress: 100,
                    download_error: None,
                    primary_category: None,
                    quality_score: 60,
                    orientation: None,
                    quality: None,
                    storage_provider: Some("local".to_string()),
                    object_key: None,
                    media_type: "static".to_string(),
                });
            }
        }
    }

    // 3. Overlay actual files downloaded to %LOCALAPPDATA%/Wallpaper Sync App/wallpapers/
    let user_dir = config::wallpapers_dir();
    if let Ok(entries) = fs::read_dir(&user_dir) {
        for ent in entries.flatten() {
            let p = ent.path();
            let name = ent.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || !p.is_file() || !is_supported_image(&name) {
                continue;
            }
            let (disk_mtime, size) = stat_mtime_and_size(&p);
            if size == 0 {
                continue;
            }
            let stem = p
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| name.clone());

            let clean_path = crate::wallpaper_engine::strip_unc_prefix(&p.to_string_lossy());
            let thumb = image_proc::get_existing_thumbnail(&p)
                .map(|tp| crate::wallpaper_engine::strip_unc_prefix(&tp.to_string_lossy()))
                .unwrap_or_else(|| clean_path.clone());

            seen_filenames.insert(name.clone());

            if let Some(existing) = by_hash.get_mut(&stem) {
                existing.filename = name;
                existing.path = clean_path;
                existing.thumb_path = thumb;
                existing.size_bytes = size;
                if existing.mtime_ms == 0 {
                    existing.mtime_ms = disk_mtime;
                }
                existing.download_state = DownloadState::AvailableOffline;
                existing.progress = 100;
                existing.download_error = None;
            } else {
                by_hash.insert(
                    stem.clone(),
                    CatalogWallpaperItem {
                        id: stem.clone(),
                        hash: stem,
                        filename: name,
                        path: clean_path,
                        thumb_path: thumb,
                        remote_url: None,
                        thumb_url: None,
                        mtime_ms: disk_mtime,
                        size_bytes: size,
                        download_state: DownloadState::AvailableOffline,
                        progress: 100,
                        download_error: None,
                        primary_category: None,
                        quality_score: 50,
                        orientation: None,
                        quality: None,
                        storage_provider: Some("local".to_string()),
                        object_key: None,
                        media_type: "static".to_string(),
                    },
                );
            }
        }
    }

    // 4. Scan local live_packs/ for animated/video wallpapers (.mp4, .webm, .gif, animated .webp)
    let live_dir = config::live_packs_dir();
    if let Ok(entries) = fs::read_dir(&live_dir) {
        for ent in entries.flatten() {
            let p = ent.path();
            let name = ent.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || !p.is_file() || !is_supported_live_media(&name) {
                continue;
            }
            let (disk_mtime, size) = stat_mtime_and_size(&p);
            if size == 0 {
                continue;
            }
            let stem = p
                .file_stem()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| name.clone());
            let clean_path = crate::wallpaper_engine::strip_unc_prefix(&p.to_string_lossy());
            let lower = name.to_ascii_lowercase();
            let mtype = if lower.ends_with(".mp4") || lower.ends_with(".webm") {
                "video"
            } else {
                "animated"
            };

            let key = format!("live_{}", stem);
            by_hash.entry(key.clone()).or_insert_with(|| CatalogWallpaperItem {
                id: key.clone(),
                hash: key,
                filename: name,
                path: clean_path.clone(),
                thumb_path: clean_path,
                remote_url: None,
                thumb_url: None,
                mtime_ms: disk_mtime,
                size_bytes: size,
                download_state: DownloadState::AvailableOffline,
                progress: 100,
                download_error: None,
                primary_category: Some("Live".to_string()),
                quality_score: 75,
                orientation: Some("landscape".to_string()),
                quality: Some("Live".to_string()),
                storage_provider: Some("local".to_string()),
                object_key: None,
                media_type: mtype.to_string(),
            });
        }
    }

    let mut items: Vec<CatalogWallpaperItem> = by_hash.into_values().collect();
    items.sort_by(|a, b| a.mtime_ms.cmp(&b.mtime_ms));
    items
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::metadata::{MetadataCollection, WallpaperMetadataEntry};

    #[test]
    fn test_infer_primary_category_from_real_db_collections() {
        let mut meta = LocalMetadata::default();
        meta.collections = vec![
            MetadataCollection { id: 379, name: "Anime Art".into(), ..Default::default() },
            MetadataCollection { id: 457, name: "Marvel".into(), ..Default::default() },
            MetadataCollection { id: 440, name: "Cricket".into(), ..Default::default() },
            MetadataCollection { id: 423, name: "F1".into(), ..Default::default() },
            MetadataCollection { id: 447, name: "Interstellar".into(), ..Default::default() },
            MetadataCollection { id: 443, name: "Krishna".into(), ..Default::default() },
        ];

        let e1 = WallpaperMetadataEntry { collection_ids: vec![379], ..Default::default() };
        let e2 = WallpaperMetadataEntry { collection_ids: vec![457], ..Default::default() };
        let e3 = WallpaperMetadataEntry { collection_ids: vec![440], ..Default::default() };
        let e4 = WallpaperMetadataEntry { collection_ids: vec![423], ..Default::default() };
        let e5 = WallpaperMetadataEntry { collection_ids: vec![447], ..Default::default() };
        let e6 = WallpaperMetadataEntry { collection_ids: vec![443], ..Default::default() };

        assert_eq!(infer_primary_category(&e1, &meta).as_deref(), Some("Anime"));
        assert_eq!(infer_primary_category(&e2, &meta).as_deref(), Some("Superheroes"));
        assert_eq!(infer_primary_category(&e3, &meta).as_deref(), Some("Sports"));
        assert_eq!(infer_primary_category(&e4, &meta).as_deref(), Some("Automotive"));
        assert_eq!(infer_primary_category(&e5, &meta).as_deref(), Some("Space"));
        assert_eq!(infer_primary_category(&e6, &meta).as_deref(), Some("Devotional"));
    }
}
