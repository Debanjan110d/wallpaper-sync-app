use crate::config;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MetadataCategory {
    pub id: String,
    pub name: String,
    pub slug: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct MetadataCollection {
    pub id: i64,
    pub name: String,
    #[serde(default)]
    pub slug: String,
    #[serde(default)]
    pub cover_image: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub wallpaper_count: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct MetadataTag {
    pub id: i64,
    pub name: String,
    #[serde(default)]
    pub slug: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct WallpaperMetadataEntry {
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub file_name: Option<String>,
    #[serde(default)]
    pub storage_path: Option<String>,
    #[serde(default)]
    pub created_at: Option<String>,
    #[serde(default)]
    pub collection_id: Option<i64>,
    #[serde(default)]
    pub collection_ids: Vec<i64>,
    #[serde(default)]
    pub tags: Vec<i64>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub orientation: Option<String>,
    #[serde(default)]
    pub quality: Option<String>,
    #[serde(default)]
    pub primary_category: Option<String>,
    #[serde(default)]
    pub quality_score: Option<u32>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub thumb_url: Option<String>,
    #[serde(default)]
    pub storage_provider: Option<String>,
    #[serde(default)]
    pub object_key: Option<String>,
    #[serde(default)]
    pub content_hash: Option<String>,
    #[serde(default)]
    pub file_size: Option<u64>,
    #[serde(default)]
    pub media_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct LocalMetadata {
    #[serde(default)]
    pub categories: Vec<MetadataCategory>,
    #[serde(default)]
    pub collections: Vec<MetadataCollection>,
    #[serde(default)]
    pub tags: Vec<MetadataTag>,
    #[serde(default)]
    pub wallpaper_metadata: HashMap<String, WallpaperMetadataEntry>,
    #[serde(default)]
    pub etag: String,
    #[serde(default)]
    pub last_synced_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetadataSyncResult {
    pub status: String,
    pub categories_count: usize,
    pub collections_count: usize,
    pub tags_count: usize,
    pub wallpapers_count: usize,
    pub new_wallpapers_count: usize,
    pub new_collections: Vec<String>,
    pub using_cached: bool,
    pub error: Option<String>,
}

pub fn load_local_metadata() -> LocalMetadata {
    let path = config::metadata_path();
    if path.exists() {
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(parsed) = serde_json::from_str::<LocalMetadata>(&raw) {
                return parsed;
            }
        }
    }
    LocalMetadata::default()
}

pub fn save_local_metadata(data: &LocalMetadata) -> Result<(), String> {
    let path = config::metadata_path();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(data).map_err(|e| e.to_string())?;
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(())
}

pub async fn sync_metadata_with_server<F>(
    api_url: &str,
    sync_token: &str,
    on_progress: F,
) -> MetadataSyncResult
where
    F: Fn(&str, u8),
{
    let base = config::base_server_url(api_url);
    if base.is_empty() {
        on_progress("Sync API URL not configured", 0);
        return MetadataSyncResult {
            status: "offline".to_string(),
            categories_count: 0,
            collections_count: 0,
            tags_count: 0,
            wallpapers_count: 0,
            new_wallpapers_count: 0,
            new_collections: Vec::new(),
            using_cached: true,
            error: Some("Sync API URL not configured".to_string()),
        };
    }

    let mut data = load_local_metadata();
    let had_existing_metadata = !data.wallpaper_metadata.is_empty();
    let previous_hashes: std::collections::HashSet<String> = if had_existing_metadata {
        data.wallpaper_metadata.keys().cloned().collect()
    } else {
        std::collections::HashSet::new()
    };
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return MetadataSyncResult {
                status: "offline".to_string(),
                categories_count: data.categories.len(),
                collections_count: data.collections.len(),
                tags_count: data.tags.len(),
                wallpapers_count: data.wallpaper_metadata.len(),
                new_wallpapers_count: 0,
                new_collections: Vec::new(),
                using_cached: true,
                error: Some(e.to_string()),
            };
        }
    };

    on_progress("Checking server connection...", 10);

    // Connectivity probe
    let probe = client
        .get(format!("{}/api/collections", base))
        .timeout(Duration::from_secs(8))
        .header("x-sync-token", sync_token)
        .send()
        .await;

    if let Err(err) = probe {
        on_progress("Server offline - using cached metadata", 100);
        return MetadataSyncResult {
            status: "offline".to_string(),
            categories_count: data.categories.len(),
            collections_count: data.collections.len(),
            tags_count: data.tags.len(),
            wallpapers_count: data.wallpaper_metadata.len(),
            new_wallpapers_count: 0,
            new_collections: Vec::new(),
            using_cached: true,
            error: Some(err.to_string()),
        };
    }

    on_progress("Fetching latest library data...", 50);

    let has_local_wps = !data.wallpaper_metadata.is_empty();
    let mut wps_req = client
        .get(format!("{}/api/wallpapers", base))
        .timeout(Duration::from_secs(30))
        .header("x-sync-token", sync_token);

    if has_local_wps && !data.etag.trim().is_empty() {
        wps_req = wps_req.header("if-none-match", &data.etag);
    }

    let (cats_res, cols_res, tags_res, wps_res) = tokio::join!(
        client
            .get(format!("{}/api/categories", base))
            .timeout(Duration::from_secs(15))
            .header("x-sync-token", sync_token)
            .send(),
        client
            .get(format!("{}/api/collections", base))
            .timeout(Duration::from_secs(15))
            .header("x-sync-token", sync_token)
            .send(),
        client
            .get(format!("{}/api/tags", base))
            .timeout(Duration::from_secs(15))
            .header("x-sync-token", sync_token)
            .send(),
        wps_req.send(),
    );

    if let Ok(resp) = cats_res {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(arr) = json.get("categories") {
                    if let Ok(cats) = serde_json::from_value::<Vec<MetadataCategory>>(arr.clone()) {
                        data.categories = cats;
                    }
                }
            }
        }
    }

    if let Ok(resp) = cols_res {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(arr) = json.get("collections") {
                    if let Ok(cols) = serde_json::from_value::<Vec<MetadataCollection>>(arr.clone())
                    {
                        data.collections = cols;
                    }
                }
            }
        }
    }

    if let Ok(resp) = tags_res {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(arr) = json.get("tags") {
                    if let Ok(tags) = serde_json::from_value::<Vec<MetadataTag>>(arr.clone()) {
                        data.tags = tags;
                    }
                }
            }
        }
    }

    if let Ok(resp) = wps_res {
        let status = resp.status();
        let new_etag = resp
            .headers()
            .get("etag")
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string());

        if status == reqwest::StatusCode::OK {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(arr) = json.get("wallpapers").and_then(|v| v.as_array()) {
                    for sw in arr {
                        let hash = match sw.get("hash").and_then(|v| v.as_str()) {
                            Some(h) if !h.trim().is_empty() => h.to_string(),
                            _ => continue,
                        };

                        let existing = data.wallpaper_metadata.get(&hash).cloned().unwrap_or_default();

                        let col_ids: Vec<i64> = sw
                            .get("collections")
                            .and_then(|v| v.as_array())
                            .map(|list| {
                                list.iter()
                                    .filter_map(|c| c.get("id").and_then(|i| i.as_i64()))
                                    .collect()
                            })
                            .unwrap_or_else(|| {
                                sw.get("collection_id")
                                    .and_then(|v| v.as_i64())
                                    .map(|id| vec![id])
                                    .unwrap_or_else(|| existing.collection_ids.clone())
                            });

                        let tag_ids: Vec<i64> = sw
                            .get("tags")
                            .and_then(|v| v.as_array())
                            .map(|list| {
                                list.iter()
                                    .filter_map(|t| t.get("id").and_then(|i| i.as_i64()))
                                    .collect()
                            })
                            .unwrap_or_else(|| existing.tags.clone());

                        let str_opt = |k: &str| {
                            sw.get(k)
                                .and_then(|v| v.as_str())
                                .map(|s| s.to_string())
                        };

                        data.wallpaper_metadata.insert(
                            hash.clone(),
                            WallpaperMetadataEntry {
                                id: str_opt("id").or(existing.id),
                                file_name: str_opt("file_name").or(existing.file_name),
                                storage_path: str_opt("storage_path").or(existing.storage_path),
                                created_at: str_opt("created_at").or(existing.created_at),
                                collection_id: sw
                                    .get("collection_id")
                                    .and_then(|v| v.as_i64())
                                    .or(existing.collection_id),
                                collection_ids: col_ids,
                                tags: tag_ids,
                                title: str_opt("title").or(existing.title),
                                description: str_opt("description").or(existing.description),
                                orientation: str_opt("orientation").or(existing.orientation),
                                quality: str_opt("quality").or(existing.quality),
                                primary_category: str_opt("primary_category")
                                    .or(existing.primary_category),
                                quality_score: sw
                                    .get("quality_score")
                                    .and_then(|v| v.as_u64())
                                    .map(|q| q as u32)
                                    .or(existing.quality_score),
                                url: str_opt("url").or(existing.url),
                                thumb_url: str_opt("thumb_url").or(existing.thumb_url),
                                storage_provider: str_opt("storage_provider")
                                    .or(existing.storage_provider),
                                object_key: str_opt("object_key").or(existing.object_key),
                                content_hash: str_opt("content_hash").or(existing.content_hash),
                                file_size: sw
                                    .get("file_size")
                                    .and_then(|v| v.as_u64())
                                    .or(existing.file_size),
                                media_type: str_opt("media_type").or(existing.media_type),
                            },
                        );
                    }
                    if let Some(et) = new_etag {
                        data.etag = et;
                    }
                }
            }
        }
    }

    data.last_synced_at = Some(chrono::Utc::now().to_rfc3339());
    let _ = save_local_metadata(&data);
    on_progress("Metadata sync complete!", 100);

    let mut new_wallpapers_count = 0usize;
    let mut new_col_names: Vec<String> = Vec::new();
    let mut seen_cols: std::collections::HashSet<String> = std::collections::HashSet::new();
    if had_existing_metadata {
        for (h, entry) in &data.wallpaper_metadata {
            if !previous_hashes.contains(h) {
                new_wallpapers_count += 1;
                for cid in &entry.collection_ids {
                    if let Some(col) = data.collections.iter().find(|c| c.id == *cid) {
                        if seen_cols.insert(col.name.clone()) && new_col_names.len() < 3 {
                            new_col_names.push(col.name.clone());
                        }
                    }
                }
            }
        }
    }

    MetadataSyncResult {
        status: "connected".to_string(),
        categories_count: data.categories.len(),
        collections_count: data.collections.len(),
        tags_count: data.tags.len(),
        wallpapers_count: data.wallpaper_metadata.len(),
        new_wallpapers_count,
        new_collections: new_col_names,
        using_cached: false,
        error: None,
    }
}
