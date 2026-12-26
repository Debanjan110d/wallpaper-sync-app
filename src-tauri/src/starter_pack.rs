use crate::config;
use crate::download_manager::GLOBAL_DOWNLOAD_MANAGER;
use crate::metadata::{load_local_metadata, LocalMetadata, WallpaperMetadataEntry};
use crate::settings::load_settings;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StarterPackManifest {
    #[serde(default = "default_version")]
    pub version: String,
    #[serde(default = "default_universal_count")]
    pub universal_count: usize,
    #[serde(default = "default_preference_count")]
    pub preference_count: usize,
    #[serde(default = "default_max_total")]
    pub max_total: usize,
    #[serde(default)]
    pub universal_hashes: Vec<String>,
    #[serde(default)]
    pub per_category_hashes: HashMap<String, Vec<String>>,
}

fn default_version() -> String {
    "1.0.0".to_string()
}
fn default_universal_count() -> usize {
    10
}
fn default_preference_count() -> usize {
    20
}
fn default_max_total() -> usize {
    30
}

impl Default for StarterPackManifest {
    fn default() -> Self {
        Self {
            version: default_version(),
            universal_count: default_universal_count(),
            preference_count: default_preference_count(),
            max_total: default_max_total(),
            universal_hashes: Vec::new(),
            per_category_hashes: HashMap::new(),
        }
    }
}

pub async fn fetch_remote_starter_pack(api_url: &str, sync_token: &str) -> StarterPackManifest {
    let base = config::base_server_url(api_url);
    let url = format!("{}/api/starter-pack", base);
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
    {
        Ok(c) => c,
        Err(_) => return StarterPackManifest::default(),
    };

    match client.get(url).header("x-sync-token", sync_token).send().await {
        Ok(resp) if resp.status().is_success() => {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if let Some(sp) = json.get("starterPack") {
                    if let Ok(parsed) = serde_json::from_value::<StarterPackManifest>(sp.clone()) {
                        return parsed;
                    }
                }
            }
            StarterPackManifest::default()
        }
        _ => StarterPackManifest::default(),
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StarterPackPreview {
    pub total_selected: usize,
    pub already_offline: usize,
    pub to_download: usize,
    pub universal_count: usize,
    pub preference_matched_count: usize,
}

/// Deterministically resolves the starter-pack hashes combining universal picks + preference picks.
/// Never hardcodes wallpaper IDs in Rust.
pub fn resolve_starter_pack_hashes(
    meta: &LocalMetadata,
    manifest: &StarterPackManifest,
    preferred_categories: &[String],
) -> Vec<String> {
    resolve_starter_pack_hashes_with_limit(meta, manifest, preferred_categories, None)
}

pub fn resolve_starter_pack_hashes_with_limit(
    meta: &LocalMetadata,
    manifest: &StarterPackManifest,
    preferred_categories: &[String],
    max_total_override: Option<usize>,
) -> Vec<String> {
    let base_max = max_total_override.unwrap_or(manifest.max_total).clamp(10, 100);
    let max_total = base_max;
    let universal_target = if preferred_categories.is_empty() {
        manifest.universal_count.min(max_total)
    } else {
        (manifest.universal_count.min(max_total / 3)).max(8).min(max_total)
    };
    let pref_target = if max_total_override.is_some() {
        max_total.saturating_sub(universal_target)
    } else {
        manifest
            .preference_count
            .min(max_total.saturating_sub(universal_target))
    };

    let mut chosen: Vec<String> = Vec::with_capacity(max_total);
    let mut seen: HashSet<String> = HashSet::new();

    // Sort all available metadata entries deterministically (quality_score desc, created_at desc)
    let mut sorted_all: Vec<(&String, &WallpaperMetadataEntry)> =
        meta.wallpaper_metadata.iter().collect();
    sorted_all.sort_by(|(h_a, a), (h_b, b)| {
        let qa = a.quality_score.unwrap_or(40);
        let qb = b.quality_score.unwrap_or(40);
        qb.cmp(&qa)
            .then_with(|| b.created_at.cmp(&a.created_at))
            .then_with(|| h_a.cmp(h_b))
    });

    // 1. Pinned universal hashes from remote manifest first
    for h in &manifest.universal_hashes {
        if chosen.len() >= universal_target {
            break;
        }
        if meta.wallpaper_metadata.contains_key(h) && seen.insert(h.clone()) {
            chosen.push(h.clone());
        }
    }

    // Fill remaining universal slots across diverse entries
    if chosen.len() < universal_target {
        for (h, _) in &sorted_all {
            if chosen.len() >= universal_target {
                break;
            }
            if seen.insert((*h).clone()) {
                chosen.push((*h).clone());
            }
        }
    }

    // 2. Preference-filtered curated subset (balanced across chosen categories)
    if !preferred_categories.is_empty() && pref_target > 0 {
        let cat_count = preferred_categories.len();
        let per_cat_quota = (pref_target / cat_count).max(4);

        for cat in preferred_categories {
            let cat_lower = cat.trim().to_ascii_lowercase();
            let mut added_for_cat = 0usize;

            // Check admin-pinned category hashes first
            if let Some(pinned) = manifest.per_category_hashes.get(cat) {
                for h in pinned {
                    if chosen.len() >= max_total || added_for_cat >= per_cat_quota {
                        break;
                    }
                    if meta.wallpaper_metadata.contains_key(h) && seen.insert(h.clone()) {
                        chosen.push(h.clone());
                        added_for_cat += 1;
                    }
                }
            }

            // Deterministic match against primary_category / collections / tags
            for (h, entry) in &sorted_all {
                if chosen.len() >= max_total || added_for_cat >= per_cat_quota {
                    break;
                }
                let matches_primary = entry
                    .primary_category
                    .as_deref()
                    .map(|p| p.eq_ignore_ascii_case(cat))
                    .unwrap_or(false);

                let matches_col = meta.collections.iter().any(|c| {
                    entry.collection_ids.contains(&c.id)
                        && c.name.to_ascii_lowercase().contains(&cat_lower)
                });

                let matches_tag = meta.tags.iter().any(|t| {
                    entry.tags.contains(&t.id)
                        && t.name.to_ascii_lowercase().contains(&cat_lower)
                });

                if (matches_primary || matches_col || matches_tag) && seen.insert((*h).clone()) {
                    chosen.push((*h).clone());
                    added_for_cat += 1;
                }
            }
        }
    }

    chosen
}

pub fn preview_starter_pack(
    preferred_categories: &[String],
    max_total_override: Option<usize>,
) -> StarterPackPreview {
    let meta = load_local_metadata();
    let settings = load_settings();
    let ignored: HashSet<String> = settings.ignored_server_files.into_iter().collect();

    let mut manifest = StarterPackManifest::default();
    if let Some(m) = max_total_override {
        manifest.max_total = m.clamp(15, 100);
    }

    let chosen = resolve_starter_pack_hashes_with_limit(
        &meta,
        &manifest,
        preferred_categories,
        max_total_override,
    );

    let wp_dir = config::wallpapers_dir();
    let mut already_offline = 0usize;
    let mut to_download = 0usize;

    for h in &chosen {
        if let Some(entry) = meta.wallpaper_metadata.get(h) {
            let filename = entry
                .storage_path
                .as_deref()
                .and_then(|p| Path::new(p).file_name())
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| format!("{}.jpg", h));
            if ignored.contains(&filename) || ignored.contains(h) {
                continue;
            }
            let dest = wp_dir.join(&filename);
            if dest.exists() && fs::metadata(&dest).map(|m| m.len() >= 512).unwrap_or(false) {
                already_offline += 1;
            } else {
                to_download += 1;
            }
        }
    }

    let total_selected = already_offline + to_download;
    let universal_count = if preferred_categories.is_empty() {
        total_selected
    } else {
        (manifest.universal_count.min(total_selected / 3)).min(total_selected)
    };

    StarterPackPreview {
        total_selected,
        already_offline,
        to_download,
        universal_count,
        preference_matched_count: total_selected.saturating_sub(universal_count),
    }
}

pub async fn enqueue_curated_starter_pack(
    api_url: &str,
    sync_token: &str,
    preferred_categories: &[String],
) -> Result<usize, String> {
    enqueue_curated_starter_pack_with_limit(api_url, sync_token, preferred_categories, None).await
}

pub async fn enqueue_curated_starter_pack_with_limit(
    api_url: &str,
    sync_token: &str,
    preferred_categories: &[String],
    max_total_override: Option<usize>,
) -> Result<usize, String> {
    let manifest = fetch_remote_starter_pack(api_url, sync_token).await;
    let meta = load_local_metadata();
    let hashes = resolve_starter_pack_hashes_with_limit(
        &meta,
        &manifest,
        preferred_categories,
        max_total_override,
    );
    GLOBAL_DOWNLOAD_MANAGER
        .enqueue_hashes(hashes, "starter_pack")
        .await
}

/// Downloads a curated 20–40 wallpaper starter pack pulled deterministically from real DB collection IDs.
pub async fn enqueue_starter_pack_collections(
    collection_ids: &[i64],
    max_total: usize,
) -> Result<usize, String> {
    let limit = max_total.clamp(10, 80);
    let meta = load_local_metadata();
    let settings = load_settings();
    let ignored: HashSet<String> = settings.ignored_server_files.into_iter().collect();
    let wp_dir = config::wallpapers_dir();

    let mut matched: Vec<(&String, &WallpaperMetadataEntry)> = meta
        .wallpaper_metadata
        .iter()
        .filter(|(h, entry)| {
            let filename = entry
                .storage_path
                .as_deref()
                .and_then(|p| Path::new(p).file_name())
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_else(|| format!("{}.jpg", h));
            if ignored.contains(&filename) || ignored.contains(*h) {
                return false;
            }
            let in_col = collection_ids.iter().any(|cid| {
                entry.collection_ids.contains(cid) || entry.collection_id == Some(*cid)
            });
            in_col
        })
        .collect();

    matched.sort_by(|(ha, a), (hb, b)| {
        let qa = a.quality_score.unwrap_or(40);
        let qb = b.quality_score.unwrap_or(40);
        qb.cmp(&qa)
            .then_with(|| b.created_at.cmp(&a.created_at))
            .then_with(|| ha.cmp(hb))
    });

    // Prioritize wallpapers not already downloaded on disk so pack stays fresh and useful
    let mut to_queue: Vec<String> = Vec::with_capacity(limit);
    for (h, entry) in matched {
        if to_queue.len() >= limit {
            break;
        }
        let filename = entry
            .storage_path
            .as_deref()
            .and_then(|p| Path::new(p).file_name())
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| format!("{}.jpg", h));
        let dest = wp_dir.join(&filename);
        let already_ok = dest.exists() && fs::metadata(&dest).map(|m| m.len() >= 512).unwrap_or(false);
        if !already_ok {
            to_queue.push(h.clone());
        }
    }

    GLOBAL_DOWNLOAD_MANAGER
        .enqueue_hashes(to_queue, "starter_pack_collection")
        .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::metadata::{MetadataCollection, MetadataTag};

    fn make_entry(primary_category: &str, score: u32, col_ids: Vec<i64>, tags: Vec<i64>) -> WallpaperMetadataEntry {
        WallpaperMetadataEntry {
            id: Some("uuid".to_string()),
            file_name: Some("wall.jpg".to_string()),
            created_at: Some("2026-12-01T00:00:00Z".to_string()),
            title: Some("Sample".to_string()),
            primary_category: Some(primary_category.to_string()),
            quality: Some("4K".to_string()),
            quality_score: Some(score),
            orientation: Some("landscape".to_string()),
            collection_id: col_ids.first().copied(),
            collection_ids: col_ids,
            tags,
            ..Default::default()
        }
    }

    #[test]
    fn test_resolve_starter_pack_personalization_and_dedup() {
        let mut meta = LocalMetadata::default();
        meta.collections = vec![MetadataCollection {
            id: 1,
            name: "Anime Art".into(),
            slug: "anime-art".into(),
            ..Default::default()
        }];
        meta.tags = vec![MetadataTag {
            id: 10,
            name: "Cyberpunk".into(),
            slug: "cyberpunk".into(),
        }];

        for i in 0..30 {
            let cat = if i % 3 == 0 { "Anime" } else if i % 3 == 1 { "Cyberpunk" } else { "Nature" };
            meta.wallpaper_metadata.insert(format!("hash_{:02}", i), make_entry(cat, 80 - i, vec![1], vec![10]));
        }

        let manifest = StarterPackManifest {
            version: "1.0.0".into(),
            universal_count: 6,
            preference_count: 10,
            max_total: 16,
            universal_hashes: vec!["hash_29".into(), "hash_28".into()],
            per_category_hashes: HashMap::new(),
        };

        let prefs = vec!["Anime".to_string(), "Cyberpunk".to_string()];
        let picked = resolve_starter_pack_hashes(&meta, &manifest, &prefs);

        assert!(picked.len() <= 16);
        assert!(picked.contains(&"hash_29".to_string()));
        assert!(picked.contains(&"hash_28".to_string()));
        let unique: HashSet<&String> = picked.iter().collect();
        assert_eq!(unique.len(), picked.len(), "Starter pack hashes must be deduplicated");
    }

    #[test]
    fn test_resolve_starter_pack_skip_uses_universal_only() {
        let mut meta = LocalMetadata::default();
        for i in 0..25 {
            meta.wallpaper_metadata.insert(format!("u_{:02}", i), make_entry("Nature", 50 + i, vec![], vec![]));
        }
        let manifest = StarterPackManifest {
            universal_count: 8,
            preference_count: 12,
            max_total: 20,
            ..Default::default()
        };

        let picked = resolve_starter_pack_hashes(&meta, &manifest, &[]);
        assert_eq!(picked.len(), 8);
    }
}
