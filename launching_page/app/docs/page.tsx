import Header from "../_components/Header";
import FooterSection from "../_components/FooterSection";
import { Shield, Keyboard, RefreshCw, Monitor, Download, Sliders } from "lucide-react";

const SHORTCUTS = [
  { key: "Ctrl + K", desc: "Instant search & tag filter" },
  { key: "Alt + S / Space", desc: "Play or pause slideshow" },
  { key: "Alt + N / Right", desc: "Skip to next local wallpaper" },
  { key: "Alt + R", desc: "Apply random offline wallpaper" },
  { key: "Alt + F", desc: "Toggle favorite on active wallpaper" },
  { key: "Ctrl + B", desc: "Collapse left navigation sidebar" },
  { key: "Ctrl + Shift + B", desc: "Collapse right control studio" },
  { key: "? or F1", desc: "Open keyboard shortcuts reference" },
];

export default function DocsPage() {
  return (
    <>
      <Header />
      <main className="section">
        <div className="container" style={{ maxWidth: "880px" }}>
          <div style={{ marginBottom: "40px" }}>
            <span className="eyebrow">Documentation · v6.0.0</span>
            <h1
              style={{
                fontSize: "clamp(1.9rem, 3.6vw, 2.7rem)",
                fontWeight: 700,
                letterSpacing: "-0.03em",
                lineHeight: 1.12,
                margin: "0 0 12px",
              }}
            >
              Architecture, Controls &amp; User Guide
            </h1>
            <p className="sectionSub">
              How Wallpaper Sync handles first-launch starter packs, selective downloads, multi-monitor Windows COM rendering, and in-app updates.
            </p>
          </div>

          <div style={{ display: "grid", gap: "20px" }}>
            <section className="releaseCard">
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
                <Download size={18} color="#E89B5B" />
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 650 }}>
                  First-Launch Starter Pack &amp; Selective Library Sync
                </h2>
              </div>
              <p style={{ margin: "0 0 12px", color: "var(--muted)", lineHeight: 1.6 }}>
                On initial launch, Wallpaper Sync lets you select visual styles (such as Anime, Minimal, Nature, Space, or Cyberpunk) or skip directly to a universal starter pack. Instead of downloading hundreds of full-resolution files upfront, the starter pack queues ~50–80 curated images using the shared Rust download manager.
              </p>
              <ul style={{ margin: 0, paddingLeft: "20px", color: "var(--muted)", lineHeight: 1.7, fontSize: "0.92rem" }}>
                <li>Browse all 750+ cataloged wallpapers via lightweight thumbnails without downloading 4K originals first.</li>
                <li>Queue single images, selected batches, collections, or categories on demand with pause, resume, cancel, and exponential backoff retry.</li>
                <li>Downloaded files are written atomically after SHA-256 checksum validation so local storage never holds partial images.</li>
              </ul>
            </section>

            <section className="releaseCard">
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
                <Monitor size={18} color="#E89B5B" />
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 650 }}>
                  Per-Monitor Targeting &amp; Non-Destructive Orientation
                </h2>
              </div>
              <p style={{ margin: "0 0 12px", color: "var(--muted)", lineHeight: 1.6 }}>
                Desktop gallery cards always stay landscape 16:9. When targeting a specific display via Windows{" "}
                <code>IDesktopWallpaper</code> COM, you can assign scaling modes (Fill, Fit, Span, Center, Tile) and independent display transforms (<code>0° / 90° / 180° / 270°</code>) for vertical or rotated secondary screens.
              </p>
              <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.92rem", lineHeight: 1.6 }}>
                Monitor-adapted images are rendered into a derived local cache folder so your original downloaded 4K library files are never modified.
              </p>
            </section>

            <section className="releaseCard">
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
                <Sliders size={18} color="#E89B5B" />
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 650 }}>
                  Tray Lifecycle, Slideshow &amp; Recovery Watchdog
                </h2>
              </div>
              <p style={{ margin: "0 0 12px", color: "var(--muted)", lineHeight: 1.6 }}>
                Wallpaper Sync runs in the Windows system tray and reads/writes metadata locally for instant search, collection counts, and zero-network slideshow skipping.
              </p>
              <ul style={{ margin: 0, paddingLeft: "20px", color: "var(--muted)", lineHeight: 1.7, fontSize: "0.92rem" }}>
                <li><strong>Single-click tray icon:</strong> Cycles immediately to a random offline wallpaper.</li>
                <li><strong>Double-click tray icon:</strong> Restores the full Studio window.</li>
                <li><strong>Recovery Watchdog:</strong> Periodically verifies active wallpaper state and restores it automatically after Windows lock/sleep resets.</li>
              </ul>
            </section>

            <section className="releaseCard">
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "14px" }}>
                <Keyboard size={18} color="#E89B5B" />
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 650 }}>
                  Keyboard Shortcuts
                </h2>
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: "10px",
                }}
              >
                {SHORTCUTS.map((sc) => (
                  <div
                    key={sc.key}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "12px",
                      padding: "10px 12px",
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--border)",
                      background: "rgba(255, 255, 255, 0.02)",
                    }}
                  >
                    <span style={{ fontSize: "0.86rem", color: "var(--muted)" }}>{sc.desc}</span>
                    <code
                      style={{
                        fontSize: "0.74rem",
                        fontWeight: 600,
                        padding: "3px 7px",
                        borderRadius: "5px",
                        border: "1px solid var(--border-strong)",
                        background: "rgba(255, 255, 255, 0.05)",
                        color: "var(--fg)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {sc.key}
                    </code>
                  </div>
                ))}
              </div>
            </section>

            <section className="releaseCard">
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
                <RefreshCw size={18} color="#E89B5B" />
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 650 }}>
                  In-App Updater &amp; Notification Center
                </h2>
              </div>
              <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.6 }}>
                When a new GitHub release ships, an update prompt lets you inspect changelog notes, download and launch the verified installer, ignore that version, or check manually anytime under <strong>Settings -&gt; Updates</strong>. New wallpaper drops surface cleanly inside the notification drawer and Windows desktop toasts without duplicating already-seen alerts.
              </p>
            </section>

            <section className="releaseCard">
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "12px" }}>
                <Shield size={18} color="#E89B5B" />
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 650 }}>
                  Privacy, Bandwidth Control &amp; Local Paths
                </h2>
              </div>
              <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.6 }}>
                Auto-Sync can be toggled off anytime in Settings to restrict downloads to explicit clicks. Library caches stay inside your local <code>Wallpaper Sync App</code> AppData directory alongside existing v5 downloads so upgrading preserves previously synced files. Diagnostic reporting is strictly opt-in and excludes personal files or usernames.
              </p>
            </section>
          </div>
        </div>
      </main>
      <hr className="hr" />
      <FooterSection />
    </>
  );
}
