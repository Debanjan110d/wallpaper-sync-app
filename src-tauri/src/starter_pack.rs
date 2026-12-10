use crate::config;
use crate::download_manager::GLOBAL_DOWNLOAD_MANAGER;
use crate::metadata::{load_local_metadata, LocalMetadata, WallpaperMetadataEntry};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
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
    20
}
fn default_preference_count() -> usize {
    40
}
fn default_max_total() -> usize {
    75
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

/// Deterministically resolves the starter-pack hashes combining universal picks + preference picks.
/// Never hardcodes wallpaper IDs in Rust.
pub fn resolve_starter_pack_hashes(
    meta: &LocalMetadata,
    manifest: &StarterPackManifest,
    preferred_categories: &[String],
) -> Vec<String> {
    let max_total = manifest.max_total.clamp(10, 100);
    let universal_target = manifest.universal_count.min(max_total);
    let pref_target = manifest
        .preference_count
        .min(max_total.saturating_sub(universal_target));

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

pub async fn enqueue_curated_starter_pack(
    api_url: &str,
    sync_token: &str,
    preferred_categories: &[String],
) -> Result<usize, String> {
    let manifest = fetch_remote_starter_pack(api_url, sync_token).await;
    let meta = load_local_metadata();
    let hashes = resolve_starter_pack_hashes(&meta, &manifest, preferred_categories);
    GLOBAL_DOWNLOAD_MANAGER
        .enqueue_hashes(hashes, "starter_pack")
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
