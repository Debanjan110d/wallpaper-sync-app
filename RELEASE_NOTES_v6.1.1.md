# Release Notes — v6.1.1

*(Replaces `v6.1.0`)*

## What's Fixed & Improved
- **Accurate Dynamic Version Labels**: Fixed stale `V6.0.1` badge inside the app — sidebar badge, window title, notification footer, and Settings now all update live from `get_app_version()`.
- **Real DB-Backed Starter Packs (20–40 Wallpapers Each)**: Seeded the live remote starter-pack manifest with real Supabase picks (`universalCount: 10, preferenceCount: 20, maxTotal: 30`) and added 8 one-click **Ready-Made Starter Collections** (*Minimal & Calm · 39*, *Anime Essentials · 35*, *Superheroes Mix · 35*, *Sports Legends · 40*, *F1 & Racing · 35*, *Space & Stylized · 27*, *Devotional · 25*, *Best All-Rounder · 30*) plus `20 / 30 / 40 / 60` custom mix sizing.
- **Guaranteed Starter Pack Visibility**: Automatically shows the Starter Pack Picker on first launch or whenever a user has ≤25 offline wallpapers and ≥100 cloud-only wallpapers, plus fixed 3 stray closing `</div>` tags in `ui/index.html`.
- **High-Visibility Download Controls & Zero Sync Confusion**:
  - Prominent **Offline Library Status Banner** above the hero carousel with progress bar, **`Download All Remaining (N)`**, and **`Pick Starter Pack (20–40)`**.
  - Right Control Panel and Settings clearly separate **`Refresh Cloud Catalog`** *(metadata, tags & thumbnails only)* from **`Download All Remaining (N)`** *(full offline files)*, **`Choose Starter Pack (20–40)`**, and **`Retry Skipped & Missing Files`**.
- **All Core Features Included**: Overhauled Download Manager (ImageKit transform strip + Supabase origin fallback), Non-Destructive Rust Image Enhancement layer (`Off/Crisp/Vivid/AMOLED/Cinema/Soft` + Smart Lanczos3 upscale), Hardened Windows Wallpaper Setting, Live Wallpaper Engine, Instagram Quick-Drop Staging Inbox (`/inbox`), and automated test suite.
