use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StorageProviderKind {
    Supabase,
    ImagekitSupabase,
    R2,
    Cdn,
    Local,
}

impl StorageProviderKind {
    pub fn from_str_lossy(raw: Option<&str>) -> Self {
        match raw.unwrap_or("").to_lowercase().as_str() {
            "r2" => Self::R2,
            "imagekit_supabase" => Self::ImagekitSupabase,
            "cdn" => Self::Cdn,
            "local" => Self::Local,
            _ => Self::Supabase,
        }
    }
}

/// Provider-agnostic wallpaper storage reference.
/// Desktop client never embeds storage credentials and resolves assets strictly
/// from server-provided `url` / `thumb_url` endpoints.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WallpaperReference {
    pub id: String,
    pub storage_provider: String,
    pub object_key: String,
    pub content_hash: String,
    pub file_size: Option<u64>,
    pub download_url: String,
    pub thumb_url: Option<String>,
}
