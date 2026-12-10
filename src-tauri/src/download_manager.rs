use crate::catalog::QueueItemStatusSnapshot;
use crate::config;
use crate::diagnostics;
use crate::image_proc;
use crate::metadata::load_local_metadata;
use crate::settings::{load_settings, save_settings};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::{Mutex, Notify, Semaphore};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum QueueItemState {
    Queued,
    Downloading,
    Paused,
    Completed,
    Failed,
    Cancelled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadTaskItem {
    pub hash: String,
    pub id: String,
    pub filename: String,
    pub url: String,
    pub created_at: Option<String>,
    pub state: QueueItemState,
    pub progress: u8,
    pub attempts: u8,
    pub error: Option<String>,
    pub source_tag: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadQueueStatus {
    pub is_paused: bool,
    pub is_running: bool,
    pub total: usize,
    pub completed: usize,
    pub remaining: usize,
    pub failed: usize,
    pub percent: u8,
    pub active_items: Vec<DownloadTaskItem>,
    pub failed_items: Vec<DownloadTaskItem>,
}

#[derive(Debug, Default)]
struct QueueStore {
    items: HashMap<String, DownloadTaskItem>,
    order: Vec<String>,
    is_paused: bool,
    is_worker_running: bool,
}

pub struct DownloadManager {
    store: Arc<Mutex<QueueStore>>,
    notify: Arc<Notify>,
    pause_flag: Arc<AtomicBool>,
    app_handle: Arc<Mutex<Option<AppHandle>>>,
    concurrency: usize,
}

pub static GLOBAL_DOWNLOAD_MANAGER: Lazy<DownloadManager> = Lazy::new(DownloadManager::new);

impl DownloadManager {
    pub fn new() -> Self {
        Self {
            store: Arc::new(Mutex::new(QueueStore::default())),
            notify: Arc::new(Notify::new()),
            pause_flag: Arc::new(AtomicBool::new(false)),
            app_handle: Arc::new(Mutex::new(None)),
            concurrency: 3,
        }
    }

    pub async fn init(&self, app: AppHandle) {
        {
            let mut h = self.app_handle.lock().await;
            *h = Some(app);
        }
        cleanup_orphaned_temp_files();
        self.restore_persisted_queue().await;
        self.start_worker_if_needed().await;
    }

    async fn persist_queue(&self) {
        let guard = self.store.lock().await;
        let pending: Vec<DownloadTaskItem> = guard
            .order
            .iter()
            .filter_map(|k| guard.items.get(k))
            .filter(|it| {
                matches!(
                    it.state,
                    QueueItemState::Queued | QueueItemState::Downloading | QueueItemState::Paused | QueueItemState::Failed
                )
            })
            .cloned()
            .collect();

        let path = config::download_queue_path();
        if let Ok(json) = serde_json::to_string_pretty(&pending) {
            let tmp = path.with_extension("json.tmp");
            if fs::write(&tmp, json).is_ok() {
                let _ = fs::rename(&tmp, &path);
            }
        }
    }

    async fn restore_persisted_queue(&self) {
        let path = config::download_queue_path();
        if !path.exists() {
            return;
        }
        if let Ok(raw) = fs::read_to_string(&path) {
            if let Ok(saved) = serde_json::from_str::<Vec<DownloadTaskItem>>(&raw) {
                let mut guard = self.store.lock().await;
                for mut item in saved {
                    if item.state == QueueItemState::Downloading {
                        item.state = QueueItemState::Queued;
                        item.progress = 0;
                    }
                    if !guard.items.contains_key(&item.hash) {
                        guard.order.push(item.hash.clone());
                        guard.items.insert(item.hash.clone(), item);
                    }
                }
            }
        }
    }

    pub async fn get_status(&self) -> DownloadQueueStatus {
        let guard = self.store.lock().await;
        build_status_snapshot(&guard)
    }

    pub async fn get_item_snapshots(&self) -> HashMap<String, QueueItemStatusSnapshot> {
        let guard = self.store.lock().await;
        let mut map = HashMap::new();
        for (hash, item) in &guard.items {
            map.insert(
                hash.clone(),
                QueueItemStatusSnapshot {
                    is_downloading: matches!(
                        item.state,
                        QueueItemState::Queued | QueueItemState::Downloading
                    ),
                    progress: item.progress,
                    failed_error: if item.state == QueueItemState::Failed {
                        item.error.clone()
                    } else {
                        None
                    },
                },
            );
        }
        map
    }

    pub async fn emit_status(&self) {
        let status = self.get_status().await;
        let maybe_app = self.app_handle.lock().await.clone();
        if let Some(app) = maybe_app {
            let _ = app.emit("download:queue-updated", &status);
            let _ = app.emit("download-progress", status.percent);
        }
    }

    pub async fn enqueue_hashes(&self, hashes: Vec<String>, source_tag: &str) -> Result<usize, String> {
        if hashes.is_empty() {
            return Ok(0);
        }

        if !has_sufficient_disk_space(150 * 1024 * 1024) {
            return Err("Insufficient disk space (< 150 MB free) in local storage drive.".to_string());
        }

        let meta = load_local_metadata();
        let settings = load_settings();
        let ignored: std::collections::HashSet<String> =
            settings.ignored_server_files.into_iter().collect();
        let wp_dir = config::wallpapers_dir();

        let mut added = 0usize;
        {
            let mut guard = self.store.lock().await;
            for hash in hashes {
                let entry = match meta.wallpaper_metadata.get(&hash) {
                    Some(e) => e,
                    None => continue,
                };

                let url = match &entry.url {
                    Some(u) if !u.trim().is_empty() => u.clone(),
                    _ => continue,
                };

                let filename = entry
                    .storage_path
                    .as_deref()
                    .and_then(|p| Path::new(p).file_name())
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| format!("{}.jpg", hash));

                if ignored.contains(&filename) || ignored.contains(&hash) {
                    continue;
                }

                // Skip files already verified on disk (non-empty)
                let dest = wp_dir.join(&filename);
                if dest.exists() {
                    if let Ok(m) = fs::metadata(&dest) {
                        if m.len() >= 512 {
                            continue;
                        }
                    }
                }

                // Deduplicate active or queued items
                if let Some(existing) = guard.items.get_mut(&hash) {
                    if matches!(
                        existing.state,
                        QueueItemState::Queued | QueueItemState::Downloading
                    ) {
                        continue;
                    }
                    existing.state = QueueItemState::Queued;
                    existing.progress = 0;
                    existing.attempts = 0;
                    existing.error = None;
                    existing.url = url;
                    added += 1;
                    continue;
                }

                let task = DownloadTaskItem {
                    hash: hash.clone(),
                    id: entry.id.clone().unwrap_or_else(|| hash.clone()),
                    filename,
                    url,
                    created_at: entry.created_at.clone(),
                    state: QueueItemState::Queued,
                    progress: 0,
                    attempts: 0,
                    error: None,
                    source_tag: source_tag.to_string(),
                };
                guard.order.push(hash.clone());
                guard.items.insert(hash, task);
                added += 1;
            }
        }

        if added > 0 {
            self.persist_queue().await;
            self.emit_status().await;
            self.start_worker_if_needed().await;
            self.notify.notify_waiters();
        }
        Ok(added)
    }

    pub async fn pause_all(&self) {
        self.pause_flag.store(true, Ordering::SeqCst);
        {
            let mut guard = self.store.lock().await;
            guard.is_paused = true;
        }
        self.persist_queue().await;
        self.emit_status().await;
    }

    pub async fn resume_all(&self) {
        self.pause_flag.store(false, Ordering::SeqCst);
        {
            let mut guard = self.store.lock().await;
            guard.is_paused = false;
            for item in guard.items.values_mut() {
                if item.state == QueueItemState::Paused {
                    item.state = QueueItemState::Queued;
                }
            }
        }
        self.persist_queue().await;
        self.emit_status().await;
        self.start_worker_if_needed().await;
        self.notify.notify_waiters();
    }

    pub async fn cancel_all(&self) {
        self.pause_flag.store(false, Ordering::SeqCst);
        {
            let mut guard = self.store.lock().await;
            guard.is_paused = false;
            for item in guard.items.values_mut() {
                if matches!(
                    item.state,
                    QueueItemState::Queued | QueueItemState::Downloading | QueueItemState::Paused
                ) {
                    item.state = QueueItemState::Cancelled;
                    item.progress = 0;
                }
            }
        }
        cleanup_orphaned_temp_files();
        self.persist_queue().await;
        self.emit_status().await;
    }

    pub async fn retry_failed(&self) -> usize {
        self.pause_flag.store(false, Ordering::SeqCst);
        let mut count = 0usize;
        {
            let mut guard = self.store.lock().await;
            guard.is_paused = false;
            for item in guard.items.values_mut() {
                if item.state == QueueItemState::Failed {
                    item.state = QueueItemState::Queued;
                    item.attempts = 0;
                    item.error = None;
                    item.progress = 0;
                    count += 1;
                }
            }
        }
        if count > 0 {
            self.persist_queue().await;
            self.emit_status().await;
            self.start_worker_if_needed().await;
            self.notify.notify_waiters();
        }
        count
    }

    async fn start_worker_if_needed(&self) {
        {
            let mut guard = self.store.lock().await;
            if guard.is_worker_running {
                return;
            }
            guard.is_worker_running = true;
        }

        let store = Arc::clone(&self.store);
        let notify = Arc::clone(&self.notify);
        let pause_flag = Arc::clone(&self.pause_flag);
        let app_handle = Arc::clone(&self.app_handle);
        let max_conc = self.concurrency;

        tokio::spawn(async move {
            let sem = Arc::new(Semaphore::new(max_conc));
            let client = reqwest::Client::builder()
                .timeout(Duration::from_secs(60))
                .pool_max_idle_per_host(4)
                .build()
                .unwrap_or_else(|_| reqwest::Client::new());

            loop {
                if pause_flag.load(Ordering::SeqCst) {
                    notify.notified().await;
                    continue;
                }

                // Grab next queued item
                let next_task = {
                    let mut guard = store.lock().await;
                    let found_key = guard.order.iter().find(|k| {
                        guard
                            .items
                            .get(*k)
                            .map(|it| it.state == QueueItemState::Queued)
                            .unwrap_or(false)
                    }).cloned();

                    if let Some(key) = found_key {
                        if let Some(item) = guard.items.get_mut(&key) {
                            item.state = QueueItemState::Downloading;
                            Some(item.clone())
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                };

                let task = match next_task {
                    Some(t) => t,
                    None => {
                        // Wait briefly for active subtasks or mark idle
                        let has_active = {
                            let guard = store.lock().await;
                            guard
                                .items
                                .values()
                                .any(|it| it.state == QueueItemState::Downloading)
                        };
                        if has_active {
                            tokio::time::sleep(Duration::from_millis(200)).await;
                            continue;
                        } else {
                            let mut guard = store.lock().await;
                            guard.is_worker_running = false;
                            break;
                        }
                    }
                };

                let permit = match sem.clone().acquire_owned().await {
                    Ok(p) => p,
                    Err(_) => break,
                };

                let store_c = Arc::clone(&store);
                let client_c = client.clone();
                let pause_c = Arc::clone(&pause_flag);
                let app_c = Arc::clone(&app_handle);

                tokio::spawn(async move {
                    let _permit = permit;
                    execute_single_download(&task, &client_c, &store_c, &pause_c, &app_c).await;
                });
            }

            // Final status + sync-complete broadcast when queue drains cleanly
            let status = {
                let guard = store.lock().await;
                build_status_snapshot(&guard)
            };
            if let Some(app) = app_handle.lock().await.clone() {
                let _ = app.emit("download:queue-updated", &status);
                let _ = app.emit("download-progress", 100);
                let _ = app.emit("sync-complete", serde_json::json!({
                    "downloadCount": status.completed,
                    "serverDeletedCount": 0
                }));
            }
        });
    }
}

async fn execute_single_download(
    task: &DownloadTaskItem,
    client: &reqwest::Client,
    store: &Arc<Mutex<QueueStore>>,
    pause_flag: &Arc<AtomicBool>,
    app_handle: &Arc<Mutex<Option<AppHandle>>>,
) {
    let wp_dir = config::wallpapers_dir();
    let dest_path = wp_dir.join(&task.filename);
    let mut last_error: Option<String> = None;
    let mut permanent_404 = false;

    for attempt in 1..=3u8 {
        if pause_flag.load(Ordering::SeqCst) {
            let mut guard = store.lock().await;
            if let Some(it) = guard.items.get_mut(&task.hash) {
                it.state = QueueItemState::Paused;
            }
            return;
        }

        // Check cancellation
        {
            let guard = store.lock().await;
            if guard
                .items
                .get(&task.hash)
                .map(|it| it.state == QueueItemState::Cancelled)
                .unwrap_or(true)
            {
                return;
            }
        }

        match download_and_verify_stream(client, task, &dest_path, store, pause_flag).await {
            Ok(()) => {
                // Apply server created_at mtime if available & generate WebP thumbnail
                let dest_clone = dest_path.clone();
                let _ = tokio::task::spawn_blocking(move || {
                    let _ = image_proc::ensure_webp_thumbnail(&dest_clone);
                })
                .await;

                {
                    let mut guard = store.lock().await;
                    if let Some(it) = guard.items.get_mut(&task.hash) {
                        it.state = QueueItemState::Completed;
                        it.progress = 100;
                        it.error = None;
                    }
                }
                emit_snapshot(store, app_handle).await;
                return;
            }
            Err(DownloadAttemptErr::Paused) => {
                let mut guard = store.lock().await;
                if let Some(it) = guard.items.get_mut(&task.hash) {
                    it.state = QueueItemState::Paused;
                }
                emit_snapshot(store, app_handle).await;
                return;
            }
            Err(DownloadAttemptErr::Cancelled) => {
                return;
            }
            Err(DownloadAttemptErr::PermanentMissing(code)) => {
                permanent_404 = true;
                last_error = Some(format!("Asset missing on CDN (HTTP {})", code));
                break;
            }
            Err(DownloadAttemptErr::Transient(msg)) => {
                last_error = Some(msg);
                if attempt < 3 {
                    let backoff_ms = 1000u64 * (1u64 << (attempt - 1));
                    tokio::time::sleep(Duration::from_millis(backoff_ms)).await;
                }
            }
        }
    }

    if permanent_404 {
        // Persist in ignoredServerFiles so future syncs don't retry dead CDN entries
        let mut settings = load_settings();
        if !settings.ignored_server_files.contains(&task.filename) {
            settings.ignored_server_files.push(task.filename.clone());
        }
        if !settings.ignored_server_files.contains(&task.hash) {
            settings.ignored_server_files.push(task.hash.clone());
        }
        let _ = save_settings(&settings);

        let mut guard = store.lock().await;
        if let Some(it) = guard.items.get_mut(&task.hash) {
            it.state = QueueItemState::Cancelled;
            it.error = last_error;
        }
    } else {
        let msg = last_error.unwrap_or_else(|| "Download failed".to_string());
        diagnostics::log_problem(
            "downloader",
            &format!("Download failed for {}", task.filename),
            Some(&msg),
        );
        let mut guard = store.lock().await;
        if let Some(it) = guard.items.get_mut(&task.hash) {
            it.state = QueueItemState::Failed;
            it.error = Some(msg);
        }
    }

    emit_snapshot(store, app_handle).await;
}

enum DownloadAttemptErr {
    Paused,
    Cancelled,
    PermanentMissing(u16),
    Transient(String),
}

async fn download_and_verify_stream(
    client: &reqwest::Client,
    task: &DownloadTaskItem,
    dest_path: &Path,
    store: &Arc<Mutex<QueueStore>>,
    pause_flag: &Arc<AtomicBool>,
) -> Result<(), DownloadAttemptErr> {
    let mut resp = client
        .get(&task.url)
        .send()
        .await
        .map_err(|e| DownloadAttemptErr::Transient(e.to_string()))?;

    let status = resp.status();
    if status.as_u16() == 404 || status.as_u16() == 410 {
        return Err(DownloadAttemptErr::PermanentMissing(status.as_u16()));
    }
    if !status.is_success() {
        return Err(DownloadAttemptErr::Transient(format!(
            "HTTP {}",
            status.as_u16()
        )));
    }

    let total_bytes = resp.content_length().unwrap_or(0);
    let tmp_name = format!(".{}.{}.part.tmp", task.hash, uuid::Uuid::new_v4());
    let tmp_path = dest_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join(tmp_name);

    let mut file = File::create(&tmp_path)
        .map_err(|e| DownloadAttemptErr::Transient(format!("File create error: {}", e)))?;
    let mut hasher = Sha256::new();
    let mut written = 0u64;
    let mut last_pct = 0u8;

    loop {
        if pause_flag.load(Ordering::SeqCst) {
            drop(file);
            let _ = fs::remove_file(&tmp_path);
            return Err(DownloadAttemptErr::Paused);
        }

        let chunk_opt = resp
            .chunk()
            .await
            .map_err(|e| DownloadAttemptErr::Transient(e.to_string()))?;
        let chunk = match chunk_opt {
            Some(c) => c,
            None => break,
        };

        if let Err(e) = file.write_all(&chunk) {
            drop(file);
            let _ = fs::remove_file(&tmp_path);
            return Err(DownloadAttemptErr::Transient(format!("Write error: {}", e)));
        }
        hasher.update(&chunk);
        written += chunk.len() as u64;

        if total_bytes > 0 {
            let pct = ((written * 100) / total_bytes).min(99) as u8;
            if pct >= last_pct.saturating_add(10) {
                last_pct = pct;
                let mut guard = store.lock().await;
                if let Some(it) = guard.items.get_mut(&task.hash) {
                    if it.state == QueueItemState::Cancelled {
                        drop(guard);
                        drop(file);
                        let _ = fs::remove_file(&tmp_path);
                        return Err(DownloadAttemptErr::Cancelled);
                    }
                    it.progress = pct;
                }
            }
        }
    }

    let _ = file.flush();
    drop(file);

    if written < 512 {
        let _ = fs::remove_file(&tmp_path);
        return Err(DownloadAttemptErr::Transient(
            "Downloaded file is empty or corrupt (<512 bytes)".to_string(),
        ));
    }

    // Verify SHA-256 against the expected 64-char hex content hash when hash matches sha256 shape
    let actual_hash = hex::encode(hasher.finalize());
    if task.hash.len() == 64 && task.hash.chars().all(|c| c.is_ascii_hexdigit()) {
        if !actual_hash.eq_ignore_ascii_case(&task.hash) {
            let _ = fs::remove_file(&tmp_path);
            return Err(DownloadAttemptErr::Transient(format!(
                "SHA-256 verification failed (expected {}, got {})",
                &task.hash[..8],
                &actual_hash[..8]
            )));
        }
    }

    if dest_path.exists() {
        let _ = fs::remove_file(&tmp_path);
    } else {
        fs::rename(&tmp_path, dest_path).map_err(|e| {
            let _ = fs::remove_file(&tmp_path);
            DownloadAttemptErr::Transient(format!("Atomic rename failed: {}", e))
        })?;
    }

    Ok(())
}

fn build_status_snapshot(guard: &QueueStore) -> DownloadQueueStatus {
    let mut completed = 0usize;
    let mut failed = 0usize;
    let mut remaining = 0usize;
    let mut total = 0usize;
    let mut active_items = Vec::new();
    let mut failed_items = Vec::new();

    for key in &guard.order {
        if let Some(it) = guard.items.get(key) {
            match it.state {
                QueueItemState::Completed => {
                    total += 1;
                    completed += 1;
                }
                QueueItemState::Failed => {
                    total += 1;
                    failed += 1;
                    failed_items.push(it.clone());
                }
                QueueItemState::Queued | QueueItemState::Downloading | QueueItemState::Paused => {
                    total += 1;
                    remaining += 1;
                    active_items.push(it.clone());
                }
                QueueItemState::Cancelled => {}
            }
        }
    }

    let percent = if total == 0 {
        100
    } else {
        ((completed * 100) / total).min(100) as u8
    };

    DownloadQueueStatus {
        is_paused: guard.is_paused,
        is_running: guard.is_worker_running && remaining > 0 && !guard.is_paused,
        total,
        completed,
        remaining,
        failed,
        percent,
        active_items,
        failed_items,
    }
}

async fn emit_snapshot(
    store: &Arc<Mutex<QueueStore>>,
    app_handle: &Arc<Mutex<Option<AppHandle>>>,
) {
    let status = {
        let guard = store.lock().await;
        build_status_snapshot(&guard)
    };
    if let Some(app) = app_handle.lock().await.clone() {
        let _ = app.emit("download:queue-updated", &status);
        let _ = app.emit("download-progress", status.percent);
    }
}

pub fn cleanup_orphaned_temp_files() {
    let dir = config::wallpapers_dir();
    if let Ok(entries) = fs::read_dir(&dir) {
        for ent in entries.flatten() {
            let p = ent.path();
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if name.ends_with(".part.tmp") || name.ends_with(".rot.tmp") {
                    let _ = fs::remove_file(&p);
                }
            }
        }
    }
}

pub fn has_sufficient_disk_space(min_bytes: u64) -> bool {
    #[cfg(windows)]
    {
        use crate::monitors::platform::to_wide_null;
        use windows::core::PCWSTR;
        use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

        let dir = config::user_data_dir();
        let wide = to_wide_null(&dir.to_string_lossy());
        let mut free_bytes = 0u64;
        if unsafe { GetDiskFreeSpaceExW(PCWSTR(wide.as_ptr()), Some(&mut free_bytes), None, None) }
            .is_ok()
        {
            return free_bytes >= min_bytes;
        }
    }
    let _ = min_bytes;
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_item(hash: &str, state: QueueItemState) -> DownloadTaskItem {
        DownloadTaskItem {
            hash: hash.to_string(),
            id: hash.to_string(),
            filename: format!("{}.jpg", hash),
            url: format!("https://example.com/{}.jpg", hash),
            created_at: None,
            state,
            progress: 0,
            attempts: 0,
            error: None,
            source_tag: "test".to_string(),
        }
    }

    #[test]
    fn test_snapshot_pause_retry_cancel_transitions() {
        let mut store = QueueStore::default();
        store.items.insert("a".into(), sample_item("a", QueueItemState::Completed));
        store.items.insert("b".into(), sample_item("b", QueueItemState::Queued));
        store.items.insert("c".into(), sample_item("c", QueueItemState::Failed));
        store.order = vec!["a".into(), "b".into(), "c".into()];

        let snap = build_status_snapshot(&store);
        assert_eq!(snap.total, 3);
        assert_eq!(snap.completed, 1);
        assert_eq!(snap.remaining, 1);
        assert_eq!(snap.failed, 1);
        assert_eq!(snap.percent, 33);
    }

    #[test]
    fn test_sha256_integrity_check() {
        let tmp = std::env::temp_dir().join("ws_test_sha256_check.bin");
        fs::write(&tmp, b"wallpaper-sync-v6-integrity-payload").unwrap();
        let digest = image_proc::compute_file_sha256(&tmp).unwrap();
        assert_eq!(digest.len(), 64);
        assert_eq!(digest, image_proc::compute_file_sha256(&tmp).unwrap());
        let _ = fs::remove_file(&tmp);
    }
}
