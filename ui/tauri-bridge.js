// Tauri v2 IPC Bridge Adapter preserving window.api compatibility
(function initTauriBridge() {
    if (window.api) return;

    const getInvoke = () => {
        if (window.__TAURI__?.core?.invoke) return window.__TAURI__.core.invoke;
        if (window.__TAURI_INTERNALS__?.invoke) return window.__TAURI_INTERNALS__.invoke;
        throw new Error("Tauri core runtime not ready");
    };

    const invoke = (cmd, args = {}) => getInvoke()(cmd, args);

    const listen = (eventName, cb) => {
        if (window.__TAURI__?.event?.listen) {
            window.__TAURI__.event.listen(eventName, (event) => {
                try {
                    cb(event.payload);
                } catch (err) {
                    console.error(`[tauri-bridge] Listener error for ${eventName}:`, err);
                }
            });
        }
    };

    window.__TAURI_CONVERT_FILE_SRC__ = (filePath) => {
        if (!filePath) return "";
        if (window.__TAURI__?.core?.convertFileSrc) {
            return window.__TAURI__.core.convertFileSrc(filePath);
        }
        const normalized = String(filePath).replace(/\\/g, "/");
        const withSlash = normalized.startsWith("/") ? normalized : `/${normalized}`;
        return encodeURI(`http://asset.localhost${withSlash}`);
    };

    window.api = {
        getAppVersion: () => invoke("get_app_version"),
        isPackaged: () => invoke("is_packaged"),
        getSettings: () => invoke("get_settings"),
        saveConnectionSettings: (apiUrl, syncToken) =>
            invoke("save_connection_settings", { apiUrl, syncToken }),

        toggleSlideshow: (state, explicitInterval = null) =>
            invoke("toggle_slideshow", { state, explicitInterval }),
        toggleRandom: (state) => invoke("toggle_random", { state }),
        updateInterval: (ms) => invoke("update_interval", { ms }),
        updateSlideshowSource: (source) => invoke("update_slideshow_source", { source }),
        updateSlideshowOrder: (order) => invoke("update_slideshow_order", { order }),

        getWallpapers: () => invoke("get_wallpapers"),
        getWallpaperCount: () => invoke("get_wallpaper_count"),
        getMetadata: () => invoke("get_local_metadata"),

        // Instant Next (decoupled from cloud sync) + Apply
        nextWallpaper: () => invoke("next_wallpaper"),
        syncNow: () => invoke("next_wallpaper"),
        setWallpaper: (absolutePath) => invoke("set_wallpaper", { absolutePath }),
        applyWallpaperToMonitor: ({ monitorId = null, path = null, hash = null, rotationDeg = 0, fitMode = "fill", enhance = null }) =>
            invoke("apply_wallpaper_to_monitor", {
                monitorId,
                absolutePath: path,
                hash,
                rotationDeg,
                fitMode,
                enhance,
            }),
        updateEnhanceSettings: (enhance) => invoke("update_enhance_settings", { enhance }),
        clearEnhanceCache: () => invoke("clear_enhance_cache"),

        // Cloud Sync & Selective Download Manager
        syncMetadataNow: () => invoke("sync_metadata_now"),
        fetchFromServer: () => invoke("sync_library_full", { fullReconcile: false }),
        syncFullLibrary: (fullReconcile = false) =>
            invoke("sync_library_full", { fullReconcile }),
        previewStarterPack: (preferredCategories = [], packSize = null) =>
            invoke("preview_starter_pack", { preferredCategories, packSize }),
        completeOnboarding: (preferredCategories = [], skip = false, packSize = null) =>
            invoke("complete_onboarding", { preferredCategories, skip, packSize }),
        updatePreferredCategories: (preferredCategories = []) =>
            invoke("update_preferred_categories", { preferredCategories }),
        enqueueStarterPack: () => invoke("enqueue_starter_pack"),
        enqueueStarterPackCollections: (collectionIds = [], maxTotal = 35) =>
            invoke("enqueue_starter_pack_collections", { collectionIds, maxTotal }),
        enqueueWallpapers: (hashes = []) => invoke("enqueue_wallpapers", { hashes }),
        enqueueCollection: (collectionId) =>
            invoke("enqueue_collection", { collectionId: Number(collectionId) }),
        enqueueCategory: (category) => invoke("enqueue_category", { category }),
        enqueueRemainingWallpapers: (includeIgnored = false) =>
            invoke("enqueue_remaining_wallpapers", { includeIgnored }),
        getDownloadQueueStatus: () => invoke("get_download_queue_status"),
        pauseDownloads: () => invoke("pause_downloads"),
        resumeDownloads: () => invoke("resume_downloads"),
        cancelDownloads: () => invoke("cancel_downloads"),
        retryFailedDownloads: () => invoke("retry_failed_downloads"),
        clearFailedDownloads: () => invoke("clear_failed_downloads"),

        // Multi-Monitor & Library Integrity
        getMonitors: () => invoke("get_monitors"),
        repairLibraryOrientations: () => invoke("repair_library_orientations"),
        getDominantColor: (filePath) => invoke("get_dominant_color", { filePath }),

        // Local Files & Favorites
        uploadWallpapers: (fileDataArray) => {
            const serialized = (fileDataArray || []).map((f) => ({
                name: f.name,
                data: Array.from(new Uint8Array(f.data)),
            }));
            return invoke("upload_wallpapers", { fileDataArray: serialized });
        },
        deleteWallpaper: (absolutePath) => invoke("delete_wallpaper", { absolutePath }),
        clearLocalWallpapers: () => invoke("clear_local_wallpapers"),
        toggleSelection: (absolutePath, isSelected) =>
            invoke("toggle_selection", { absolutePath, isSelected }),
        openWallpaperDir: () => invoke("open_wallpaper_dir"),
        getWallpaperDir: () => invoke("get_wallpaper_dir"),

        // Preferences & Updater
        toggleAutoSync: (enabled) => invoke("toggle_auto_sync", { enabled }),
        updateSyncInterval: (intervalMs) => invoke("update_sync_interval", { intervalMs }),
        toggleNotifyWallpapers: (enabled) => invoke("toggle_notify_wallpapers", { enabled }),
        toggleNotifyUpdates: (enabled) => invoke("toggle_notify_updates", { enabled }),
        toggleSyncOnStartup: (enabled) => invoke("toggle_sync_on_startup", { enabled }),
        getStartupStatus: () => invoke("get_startup_status"),
        toggleStartup: (enabled) => invoke("toggle_startup", { enabled }),
        getUpdateState: () => invoke("get_update_state"),
        checkForUpdates: () => invoke("check_for_updates_cmd"),
        downloadUpdate: () => invoke("download_update_cmd"),
        installUpdate: () => invoke("install_update_cmd"),
        ignoreUpdate: (version = "") => invoke("ignore_update_cmd", { version }),
        clearIgnoredUpdate: () => invoke("clear_ignored_update_cmd"),

        // Watchdog, Health & Diagnostics
        getWatchdogStatus: () => invoke("get_watchdog_status"),
        toggleWatchdog: (enabled) => invoke("toggle_watchdog", { enabled }),
        verifyWatchdogNow: () => invoke("verify_watchdog_now"),
        performHealthCheck: () => invoke("perform_health_check"),
        fixHealthIssue: (action) => invoke("fix_health_issue", { action }),
        trimMemory: () => invoke("trim_memory"),

        getRemoteConfig: () => invoke("get_remote_config"),
        checkRemoteConfig: () => invoke("check_remote_config"),
        openExternalUrl: (url) => invoke("open_external_url", { url }),
        getNotifications: () => invoke("get_notifications_cmd"),
        clearNotifications: () => invoke("clear_notifications_cmd"),
        dismissNotification: (id) => invoke("dismiss_notification_cmd", { id }),
        markAllNotificationsRead: () => invoke("mark_all_notifications_read_cmd"),

        getDiagnosticsSummary: () => invoke("get_diagnostics_summary"),
        clearDiagnostics: () => invoke("clear_diagnostics"),
        toggleTelemetry: (enabled) => invoke("toggle_telemetry", { enabled }),
        setTelemetryPrompted: () => invoke("set_telemetry_prompted"),
        sendDiagnosticsNow: () => invoke("send_diagnostics_now"),
        submitReview: (rating, comment, reviewerName) =>
            invoke("submit_review", { rating, comment, reviewerName }),

        // Live Wallpaper Engine
        getLiveCapabilities: () => invoke("get_live_capabilities"),
        getLiveStatus: () => invoke("get_live_status"),
        setLiveWallpaper: ({ monitorId = null, path, fitMode = "cover" }) =>
            invoke("set_live_wallpaper", { monitorId, absolutePath: path, fitMode }),
        stopLiveWallpaper: () => invoke("stop_live_wallpaper"),
        toggleLivePauseOnFullscreen: (enabled) =>
            invoke("toggle_live_pause_on_fullscreen", { enabled }),
        toggleLivePauseOnBattery: (enabled) =>
            invoke("toggle_live_pause_on_battery", { enabled }),
        installLivePackByCode: (code) => invoke("install_live_pack_by_code", { code }),

        // Event Listeners
        onSyncComplete: (cb) => listen("sync-complete", cb),
        onWallpaperChanged: (cb) => listen("wallpaper:changed", cb),
        onDownloadProgress: (cb) => listen("download-progress", cb),
        onDownloadQueueUpdated: (cb) => listen("download:queue-updated", cb),
        onAppError: (cb) => listen("app-error", cb),
        onUpdateState: (cb) => listen("updater:state-changed", cb),
        onWindowShown: (cb) => listen("app:window-shown", cb),
        onWindowHidden: (cb) => listen("app:window-hidden", cb),
        onMetadataSyncProgress: (cb) => listen("metadata-sync-progress", cb),
        onWatchdogRecovered: (cb) => listen("watchdog:recovered", cb),
        onNotificationsUpdate: (cb) => listen("notifications:update", cb),
        onSyncStatus: (cb) => listen("sync:status", cb),
        onRemoteConfigUpdated: (cb) => listen("remote-config:updated", cb),
        onLiveStatusChanged: (cb) => listen("live:status-changed", cb),
    };
})();
