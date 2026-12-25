# Release Notes — v6.1.0

## Highlights
- **Download Manager Overhaul & Download All Remaining**: Smart multi-candidate URL chain (strips ImageKit transform params + automatic Supabase public origin fallback on `400/403/404/410/5xx`, SHA-256 mismatch, and transient failures), improved streaming timeouts, atomic corrupt-file replacement, persistent queue updates, expandable **`Errors (N)`** inspector, and one-click **`Download Remaining (N)`** controls.
- **Non-Destructive Image Enhancement Layer**: Pure-Rust DSP enhancement with 6 fine-tuned presets (`Off`, `Crisp`, `Vivid`, `AMOLED`, `Cinema`, `Soft`), custom sliders (Sharpness, Contrast, Vibrance, Brightness), smart Lanczos3 display upscaling, luma-only unsharp masking, live CSS preview + **Hold-to-Compare Original**, and automatic cache pruning in `rendered_monitors/`.
- **Hardened Wallpaper Setting**: Automatic `.webp` → cached `.jpg` conversion for Windows desktop compatibility, resilient multi-monitor apply with Win32 `SystemParametersInfoW` fallback, accurate monitor labels, and watchdog/slideshow profile preservation.
- **Live Wallpaper Engine**: Lightweight Windows `WorkerW` playback for `.mp4`, `.webm`, `.gif`, and animated `.webp` with auto-pause on fullscreen apps and battery power.
- **Instagram Staging Inbox & Mobile Quick-Drop (`/inbox`)**: Save vertical or soft Instagram posts on phone, paste via `Ctrl+V` on PC, auto-detect duplicates, batch rotate or center-crop to 16:9, apply optional `Crisp IG` / `Vivid` enhancement, tag across searchable collections/tags, and publish in one click.
- **Automated Verification Suite**: Added 26 Rust unit/integration tests and 12 Node IPC/DOM/security/API contract tests.
