# Release Notes — v6.0.0

**Native Rust & Tauri v2 Architecture, Personalized Starter Packs, Selective Cloud Browsing, and Multi-Monitor Precision**

---

## Highlights

1. **Native Rust + Tauri v2 Desktop Runtime (`src-tauri/`)**
   - Migrated desktop core from Electron/Node to compiled Rust (`wallpaper_engine.rs`, `download_manager.rs`, `catalog.rs`, `starter_pack.rs`, `monitors.rs`, `slideshow.rs`, `watchdog.rs`) with `ui/tauri-bridge.js` compatibility.
   - Preserves existing `%LOCALAPPDATA%\Wallpaper Sync App` libraries, settings, and favorites automatically.

2. **Spotify-Style Personalized Onboarding & Remotely Configurable Starter Pack**
   - First-launch style grid (`Nature`, `Minimal`, `Elegant`, `Cyberpunk`, `Anime`, `Gaming`, `Space`, `Architecture`, `Abstract`, `Technology`, `Automotive`, `Photography`) downloads a ~50–80 curated starter pack instead of pulling all 755+ 4K files at once.
   - Configurable anytime in Settings or skipped with zero account required.

3. **Selective Cloud Library Browsing & Centralized Download Manager**
   - Browse the full 755+ catalog immediately using lightweight CDN thumbnails (`thumb_url`).
   - Download individual wallpapers, multi-select batches, collections, or categories on demand through one shared Rust queue supporting pause, resume, cancel, retry with exponential backoff, SHA-256 verification, and crash recovery.

4. **Non-Destructive Multi-Monitor & Display Orientation Controls**
   - Target specific displays or all monitors via Windows `IDesktopWallpaper` COM APIs with per-monitor fit modes and non-destructive `0°/90°/180°/270°` screen rotation cached in `rendered_monitors\`.
   - Includes a one-click `Repair Sideways Local Library Wallpapers` action in Settings and removes all destructive card/lightbox rotation buttons.

5. **Next.js Admin Upgrades, AI Removal & Provider Abstraction (`web/`)**
   - Cleanly removed broken Gemini/OpenRouter AI indexing routes and dependencies while keeping deterministic collection counting intact.
   - Added `/api/starter-pack`, `/api/metadata-audit`, curated `/api/categories`, bulk category/quality editing, and provider-independent storage fields (`storage_provider`, `object_key`, `content_hash`, `file_size`, `media_type`).

6. **In-App Auto-Updater & Upgraded Notification Center**
   - Added in-app Update Available pop-up (`Download & Install`, `Ignore This Version`, `Install & Restart Now`) plus an **Application Updates** panel in Settings.
   - Upgraded notifications with category filters (`All`, `Updates`, `Wallpapers`, `Alerts`), download/ignore actions directly on update cards, and automatic Windows Toast + Notification Center alerts whenever newly published wallpapers arrive on sync.

7. **System Health & Live Wallpaper Seam**
   - Fixed diagnostics layout and wired live Windows process RAM, disk usage, active desktop validation, and network ping metrics.
   - Added extensible `live_engine.rs` and `wallpapersync://` protocol handling to support upcoming external live wallpaper packs cleanly.
