# Wallpaper Sync (v6.1.0)

<p align="center">
  <img src="ui/icon.png" alt="Wallpaper Sync Logo" width="140" height="140" />
</p>

<p align="center">
  <strong>A native Rust &amp; Tauri v2 Windows desktop companion that curates, personalizes, and synchronizes 4K multi-monitor wallpapers with minimal memory footprint.</strong>
</p>

<p align="center">
  <a href="https://wallpaper-sync-app-pyu4.vercel.app/">
    <img src="https://img.shields.io/badge/Website-wallpaper--sync--app-e89b5b?style=flat-square" alt="Product Website" />
  </a>
  &nbsp;
  <a href="https://github.com/Debanjan110d/wallpaper-sync-app/releases">
    <img src="https://img.shields.io/github/v/release/Debanjan110d/wallpaper-sync-app?color=7c3aed&label=Release&style=flat-square" alt="GitHub release" />
  </a>
  &nbsp;
  <img src="https://img.shields.io/badge/Platform-Windows%2010%20%7C%2011-blue?style=flat-square" alt="Windows 10/11" />
  &nbsp;
  <img src="https://img.shields.io/badge/Core-Tauri%20v2%20%2B%20Rust-orange?style=flat-square" alt="Tauri v2 Rust" />
  &nbsp;
  <img src="https://img.shields.io/badge/License-ISC-green?style=flat-square" alt="License" />
</p>

---

## 💡 What is Wallpaper Sync?

Wallpaper Sync runs quietly in your Windows system tray using a native Rust backend (`src-tauri/`) and WebView2 UI, eliminating Chromium/Electron runtime bloat.

- **Spotify-Style First-Launch Onboarding**: Choose preferred categories (`Nature`, `Minimal`, `Anime`, `Cyberpunk`, `Space`, and more) or skip to immediately download a curated starter pack (~50–80 wallpapers) instead of pulling the entire ~755-image archive upfront.
- **Selective Cloud Library Browsing**: Browse all cloud wallpapers via lightweight thumbnails without auto-downloading 4K originals until you choose a single image, selection, collection, or category.
- **Centralized Rust Download Manager**: Single shared queue with concurrency 3, pause/resume/cancel/retry controls, SHA-256 verification, atomic writes, and crash recovery.
- **Non-Destructive Multi-Monitor Controls**: Target all monitors or individual displays via Windows `IDesktopWallpaper` COM APIs with per-monitor fit mode (`Fill`, `Fit`, `Span`, `Center`, `Stretch`) and non-destructive `0°/90°/180°/270°` screen rotation cached in `rendered_monitors\`.

---

## 🚀 Key Features

- **⚡ Native Tauri v2 + Rust Architecture**: Replaces Electron main/renderer processes with compiled Rust services (`wallpaper_engine.rs`, `download_manager.rs`, `catalog.rs`, `monitors.rs`, `slideshow.rs`, `watchdog.rs`).
- **🖥️ Per-Monitor & Screen Rotation Controls**: Target landscape or portrait monitors independently from the drawer without mutating source wallpaper files. Includes one-click repair (`repair_library_orientations`) for legacy sideways files.
- **🎨 Hibernation-Aware Dynamic Ambient Hue**: Reads the dominant color profile of whichever wallpaper is active and adapts glow, borders, and surfaces across both Dark and Light themes while pausing when minimized to tray.
- **🌗 Dual Handcrafted Themes**:
  - **Deep Plum Dark Mode**: Velvet midnight canvas (`#2C2C2C`), plum surfaces (`#612D53`), and rose highlights (`#853953`).
  - **Warm Terracotta Light Mode**: Cream canvas (`#FFEAD3`), soft mint accents (`#BFE7EA`), and rust buttons (`#D46743`).
- **⚡ Instant Local "Next Wallpaper"**: Decoupled from cloud network syncing so slideshow next-switching happens immediately from offline files.
- **💾 Resilient Offline Metadata & Downloads**: Preserves `%LOCALAPPDATA%\Wallpaper Sync App` user data continuity cleanly across upgrades from v5.x.
- **🔔 Native Windows Toast Notifications, In-App Updater & Remote Directives**: Includes an in-app update pop-up + Settings updater (download/install or ignore versions), category-filtered notification center with new-wallpaper alerts, broadcast announcements, and remotely configurable starter-pack manifests.

---

## ⌨️ Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| <kbd>Ctrl</kbd> + <kbd>K</kbd> | Focus global wallpaper search |
| <kbd>Space</kbd> or <kbd>Alt</kbd> + <kbd>S</kbd> | Play / Pause wallpaper slideshow |
| <kbd>→</kbd> or <kbd>Alt</kbd> + <kbd>N</kbd> | Skip to next wallpaper immediately |
| <kbd>Alt</kbd> + <kbd>R</kbd> | Apply a random wallpaper |
| <kbd>Alt</kbd> + <kbd>F</kbd> | Favorite / unfavorite current wallpaper |
| <kbd>Ctrl</kbd> + <kbd>B</kbd> | Toggle left navigation sidebar |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>B</kbd> | Toggle right control studio |
| <kbd>Ctrl</kbd> + <kbd>,</kbd> | Open Settings &amp; Cloud Sync modal |
| <kbd>?</kbd> or <kbd>F1</kbd> | Open keyboard shortcuts cheatsheet |
| <kbd>Esc</kbd> | Close active drawer, lightbox, or modal |

---

## 🛠️ Installation & Getting Started

### Download the Windows Installer
Download the latest Windows installer (`.exe` NSIS / `.msi`) from the [Releases Page](https://github.com/Debanjan110d/wallpaper-sync-app/releases).

1. Run the installer and launch Wallpaper Sync.
2. Pick your preferred wallpaper styles on first launch (or skip for the universal starter pack).
3. Browse cloud thumbnails, selectively download favorites/collections, and configure per-monitor fit or rotation in the details drawer.

---

## 💻 Developer Setup & Local Development

### Prerequisites
- [Rust Toolchain](https://rustup.rs/) (`stable`) + Microsoft Visual Studio C++ Build Tools.
- [Node.js](https://nodejs.org/) v20+ (for `@tauri-apps/cli`, `web/`, and `launching_page/`).
- Windows 10 or 11 (WebView2 runtime preinstalled).

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/Debanjan110d/wallpaper-sync-app.git
cd wallpaper-sync-app
npm ci
```

### 2. Run Tauri Desktop App Locally
```bash
npm run dev
```

### 3. Run Rust Unit Tests
```bash
cd src-tauri
cargo test
```

### 4. Run Admin Portal (`web/`) or Showcase (`launching_page/`)
```bash
cd launching_page
npm install
npm run dev
```
Open `http://localhost:3000` to view the showcase landing page and releases hub.
npm install
npm run dev
```
Open `http://localhost:3000` to view the landing page, live studio preview, and reviews center.

---

## ⚙️ Configuration & Paths

- **Local Wallpapers Directory**: `%LOCALAPPDATA%\Wallpaper Sync App\wallpapers`
- **Cached Thumbnails Directory**: `%LOCALAPPDATA%\Wallpaper Sync App\thumbnails`
- **Settings File**: `%LOCALAPPDATA%\Wallpaper Sync App\settings.json`
- **Environment Overrides**:
  - `WALLPAPER_SYNC_API_URL`: Override the cloud sync server endpoint.
  - `WALLPAPER_SYNC_TOKEN`: Set a custom authorization sync bearer token.

---

## 🤝 Contributing

Contributions, feature ideas, and bug reports are welcome!
1. Fork the repository.
2. Create your feature branch (`git checkout -b feature/amazing-feature`).
3. Commit your changes (`git commit -m 'feat: add amazing feature'`).
4. Push to the branch (`git push origin feature/amazing-feature`).
5. Open a Pull Request.

---

## 📄 License

Distributed under the **ISC License**. Built with care by [Debanjan Dutta](https://github.com/Debanjan110d).
