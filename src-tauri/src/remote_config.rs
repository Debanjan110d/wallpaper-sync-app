use crate::catalog::build_catalog_items;
use crate::config;
use crate::image_proc;
use crate::settings::{load_settings, save_settings};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InAppNotification {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub title: String,
    pub body: String,
    pub message: Option<String>,
    pub time: String,
    pub action: Option<String>,
    pub action_type: Option<String>,
    pub action_label: Option<String>,
    pub action_url: Option<String>,
    pub unread: bool,
}

static NOTIFICATIONS: Lazy<Mutex<Vec<InAppNotification>>> =
    Lazy::new(|| Mutex::new(Vec::new()));

pub async fn get_notifications() -> Vec<InAppNotification> {
    NOTIFICATIONS.lock().await.clone()
}

pub async fn clear_notifications(app: Option<&AppHandle>) {
    let mut g = NOTIFICATIONS.lock().await;
    g.clear();
    if let Some(h) = app {
        let _ = h.emit("notifications:update", &*g);
    }
}

pub async fn dismiss_notification(app: Option<&AppHandle>, id: &str) {
    let mut g = NOTIFICATIONS.lock().await;
    g.retain(|n| n.id != id);
    if let Some(h) = app {
        let _ = h.emit("notifications:update", &*g);
    }
}

pub async fn push_notification(app: Option<&AppHandle>, item: InAppNotification) {
    let mut g = NOTIFICATIONS.lock().await;
    if let Some(existing) = g
        .iter_mut()
        .find(|n| n.id == item.id || (n.kind == "updates" && item.kind == "updates"))
    {
        *existing = item;
    } else {
        g.insert(0, item);
        if g.len() > 25 {
            g.truncate(25);
        }
    }
    if let Some(h) = app {
        let _ = h.emit("notifications:update", &*g);
    }
}

pub async fn mark_all_notifications_read(app: Option<&AppHandle>) {
    let mut g = NOTIFICATIONS.lock().await;
    for item in g.iter_mut() {
        item.unread = false;
    }
    if let Some(h) = app {
        let _ = h.emit("notifications:update", &*g);
    }
}

pub async fn notify_new_wallpapers_if_any(
    app: Option<&AppHandle>,
    new_count: usize,
    collection_names: Vec<String>,
) {
    if new_count == 0 {
        return;
    }
    let s = load_settings();
    let col_preview = if collection_names.is_empty() {
        "Latest Cloud Catalog".to_string()
    } else {
        collection_names.join(", ")
    };
    let body = format!(
        "{} new wallpaper(s) added ({}). Browse thumbnails or download them selectively.",
        new_count, col_preview
    );
    let notif = InAppNotification {
        id: format!("new-wallpapers-{}", chrono::Utc::now().timestamp_millis()),
        kind: "wallpapers".to_string(),
        title: format!("{} New Wallpaper(s) Available", new_count),
        body: body.clone(),
        message: Some(body.clone()),
        time: "Just now".to_string(),
        action: Some("browse-new-wallpapers".to_string()),
        action_type: Some("wallpapers".to_string()),
        action_label: Some("Browse New".to_string()),
        action_url: None,
        unread: true,
    };
    push_notification(app, notif).await;

    if s.notify_new_wallpapers {
        if let Some(h) = app {
            let _ = h
                .notification()
                .builder()
                .title(format!("{} New Wallpaper(s) Added", new_count))
                .body(body)
                .show();
        }
    }
}

pub async fn check_remote_broadcasts_and_config(app: Option<&AppHandle>) -> Option<Value> {
    let mut settings = load_settings();
    let api_url = config::resolve_api_url(&settings.api_url);
    let token = config::resolve_sync_token(&settings.sync_token);
    let base = config::base_server_url(&api_url);

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .ok()?;

    let (bc_res, rc_res) = tokio::join!(
        client
            .get(format!("{}/api/broadcasts", base))
            .header("x-sync-token", &token)
            .send(),
        client
            .get(format!("{}/api/remote-config", base))
            .header("x-sync-token", &token)
            .send(),
    );

    if let Ok(resp) = bc_res {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(arr) = json.get("broadcasts").and_then(|v| v.as_array()) {
                    let mut received: HashSet<String> =
                        settings.received_broadcasts.iter().cloned().collect();
                    let mut updated = false;
                    for bc in arr {
                        let id = match bc.get("id").and_then(|v| v.as_str()) {
                            Some(s) if !s.is_empty() && !received.contains(s) => s.to_string(),
                            _ => continue,
                        };
                        let title = bc
                            .get("title")
                            .and_then(|v| v.as_str())
                            .unwrap_or("Announcement")
                            .to_string();
                        let msg = bc
                            .get("message")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();

                        push_notification(
                            app,
                            InAppNotification {
                                id: id.clone(),
                                kind: bc
                                    .get("type")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("announcement")
                                    .to_string(),
                                title,
                                body: msg.clone(),
                                message: Some(msg),
                                time: "Just now".to_string(),
                                action: None,
                                action_type: bc
                                    .get("actionType")
                                    .and_then(|v| v.as_str())
                                    .map(|s| s.to_string()),
                                action_label: bc
                                    .get("actionLabel")
                                    .and_then(|v| v.as_str())
                                    .map(|s| s.to_string()),
                                action_url: bc
                                    .get("actionUrl")
                                    .and_then(|v| v.as_str())
                                    .map(|s| s.to_string()),
                                unread: true,
                            },
                        )
                        .await;
                        received.insert(id);
                        updated = true;
                    }
                    if updated {
                        settings.received_broadcasts = received.into_iter().collect();
                        let _ = save_settings(&settings);
                    }
                }
            }
        }
    }

    if let Ok(resp) = rc_res {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<Value>().await {
                if let Some(cfg) = json.get("config") {
                    settings.remote_config = Some(cfg.clone());
                    let _ = save_settings(&settings);

                    if let Some(h) = app {
                        let _ = h.emit("remote-config:updated", cfg);
                    }

                    if let Some(cmds) = cfg.get("remoteCommands").and_then(|v| v.as_array()) {
                        let mut executed: HashSet<String> =
                            settings.executed_remote_commands.iter().cloned().collect();
                        let mut changed = false;
                        for cmd in cmds {
                            let id = match cmd.get("id").and_then(|v| v.as_str()) {
                                Some(s) if !s.is_empty() && !executed.contains(s) => s.to_string(),
                                _ => continue,
                            };
                            let action = cmd.get("action").and_then(|v| v.as_str()).unwrap_or("");
                            if action == "clear_thumbnail_cache" {
                                let thumb_dir = config::thumbnails_dir();
                                if let Ok(entries) = fs::read_dir(&thumb_dir) {
                                    for ent in entries.flatten() {
                                        let _ = fs::remove_file(ent.path());
                                    }
                                }
                                let empty = std::collections::HashMap::new();
                                let items = build_catalog_items(app, None, &empty);
                                for it in items {
                                    if !it.path.is_empty() {
                                        let _ = image_proc::ensure_webp_thumbnail(std::path::Path::new(&it.path));
                                    }
                                }
                            } else if action == "force_resync" {
                                let _ = crate::metadata::sync_metadata_with_server(
                                    &api_url,
                                    &token,
                                    |_, _| {},
                                )
                                .await;
                                if let Some(h) = app {
                                    let _ = h.emit("sync-complete", ());
                                }
                            }
                            executed.insert(id);
                            changed = true;
                        }
                        if changed {
                            settings.executed_remote_commands = executed.into_iter().collect();
                            let _ = save_settings(&settings);
                        }
                    }

                    return Some(cfg.clone());
                }
            }
        }
    }

    settings.remote_config
}
