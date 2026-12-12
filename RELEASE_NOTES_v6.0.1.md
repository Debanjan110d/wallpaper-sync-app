# Release Notes — v6.0.1

## What's Fixed & Improved
1. **Windows Startup Apps Registration & Toggle (`src-tauri/src/autostart.rs`):**
   - Automatically removes leftover Electron `electron.app.Wallpaper Sync App` startup entries and registers `"Wallpaper Sync App"` cleanly under `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` and `StartupApproved\Run`.
   - Appears properly in Windows Settings -> Apps -> Startup and Task Manager -> Startup apps, defaults to enabled on v6.0.1 migration, and includes a synced **Start Automatically with Windows** toggle in Settings.
2. **Seamless In-App Updates (`src-tauri/src/updater.rs`):**
   - Clicking **Download & Install** downloads the NSIS installer and runs a silent background upgrade (`/S`) followed by automatic relaunch after the running instance exits.
3. **Removed Legacy Announcement Strip:**
   - Removed the in-app OTA announcement banner (`#remoteAppBanner`) from the dashboard workspace.
4. **Settings Persistence Fix:**
   - Fixed the **Sync on App Launch** toggle in Settings to persist changes properly in `settings.json`.
