# Wallpaper Sync v6.1.2 — Release Notes

**Release Date:** 2026-12-26

> **Recommended hotfix replacing `v6.1.1`:** Fixes sideways gallery thumbnails and rotated/enhanced desktop renders caused by Rust's `image::open()` ignoring EXIF Orientation tags (`6` and `8`), restores the Settings orientation repair button with automatic first-launch self-heal, and hides all Starter Pack prompts once every wallpaper is downloaded offline.

---

## What's Fixed

### 1. EXIF-Aware Thumbnails & Monitor Renders
- Original wallpaper files in your library and database are **untouched** — no DB images are edited and no user wallpapers or legacy thumbnails are deleted.
- Rust now reads EXIF Orientation tags (`6`, `8`, etc.) and applies them physically **before** generating thumbnails, applying image enhancements, converting WebP→JPEG, or applying explicit monitor rotation (`0°/90°/180°/270°`).
- New upright thumbnails are written as `thumb_v2_<hash>.webp` (and monitor renders use a `v2_` prefix) so WebView2 never serves stale sideways cached images from `v6.1.1`.
- Setting a wallpaper at `0°` with enhancement presets (`Crisp`, `Vivid`, `AMOLED`, etc.) now stays upright, and explicit `90°/180°/270°` rotations rotate relative to the upright image.

### 2. Working Orientation Repair & Automatic Upgrade Self-Heal
- The **Repair Sideways Local Library Wallpapers** button in Settings now detects orientation mismatches between EXIF-oriented originals and thumbnails, rebuilds upright `thumb_v2_*.webp` thumbnails in parallel via `rayon`, clears stale `rendered_monitors/` cache entries, and reports exact counts.
- Existing `v6.1.1` users are healed automatically once in the background on first launch of `v6.1.2`.
- Original files are never deleted by repair.

### 3. Clean UI Once Fully Downloaded
- When all catalog wallpapers are available offline (`remaining === 0` and nothing downloading), all Starter Pack buttons and banners are automatically hidden across the dashboard, right panel, and Settings. If new cloud wallpapers are published later, they reappear cleanly.

---

## Branch Scope Note
- In-progress Live Wallpaper v2 features (video rotation, physical-DPI `WorkerW` tweaks, mouse parallax) are kept isolated on a separate branch (`feature/live-wallpaper-v2`) until fully tested and are **not** shipped in `v6.1.2`.

---

## Verification Summary
- **Rust (`cargo test`):** 27 passed, 0 failed (includes new EXIF Orientation `8` and `6` tests covering dimension detection, upright thumbnail generation, mismatch detection, `0°` + enhancement, and `90°` relative rotation).
- **Node (`node --test`):** 12 passed, 0 failed (JS syntax, IPC contracts, DOM IDs, HTML balance, pure helpers, security & live read-only API checks).
