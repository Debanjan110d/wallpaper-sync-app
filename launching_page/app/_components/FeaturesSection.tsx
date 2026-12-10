import { Download, Monitor, RefreshCw, Shield } from "lucide-react";

const FEATURES = [
  {
    icon: Download,
    title: "Curated Starter Packs & Selective Sync",
    description: "Select preferred genres on first run to download a compact starter set while browsing the full 750+ catalog via thumbnails.",
  },
  {
    icon: Monitor,
    title: "Per-Monitor Display & Orientation Controls",
    description: "Target specific screens or all displays through Windows IDesktopWallpaper COM with Fill/Fit/Span modes and non-destructive 0°/90°/180°/270° renders.",
  },
  {
    icon: RefreshCw,
    title: "Instant Slideshow & Queue Manager",
    description: "Skip locally without waiting for cloud syncs. Downloads share one queue with pause, resume, cancel, exponential backoff retry, and SHA-256 verification.",
  },
  {
    icon: Shield,
    title: "Native Tray Lifecycle & In-App Updates",
    description: "Built on Tauri v2 + Rust with recovery watchdog, new-wallpaper notifications, and direct in-app installer updates you can download or ignore.",
  },
];

export default function FeaturesSection() {
  return (
    <section className="section" id="features" style={{ padding: "64px 0" }}>
      <div className="container">
        <div style={{ maxWidth: "620px", marginBottom: "40px" }}>
          <div
            style={{
              fontSize: "0.75rem",
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#E89B5B",
              marginBottom: "8px",
              fontFamily: "var(--font-geist-mono), monospace",
            }}
          >
            Core Capabilities
          </div>
          <h2 className="sectionTitle" style={{ margin: "0 0 10px 0", fontSize: "1.9rem", letterSpacing: "-0.02em" }}>
            Designed for low overhead and direct control.
          </h2>
          <p className="sectionSub" style={{ margin: 0, color: "var(--muted)", lineHeight: 1.6 }}>
            Every workflow runs locally in compiled Rust without accounts, ads, or bloated Electron windows staying resident in memory.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: "16px",
          }}
        >
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                style={{
                  padding: "24px",
                  borderRadius: "12px",
                  background: "rgba(255, 255, 255, 0.025)",
                  border: "1px solid rgba(255, 255, 255, 0.08)",
                }}
              >
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "8px",
                    background: "rgba(232, 155, 91, 0.12)",
                    border: "1px solid rgba(232, 155, 91, 0.25)",
                    color: "#E89B5B",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: "16px",
                  }}
                >
                  <Icon size={18} />
                </div>
                <h3 style={{ fontSize: "1.05rem", fontWeight: 600, color: "#F4F4F5", margin: "0 0 8px 0" }}>
                  {item.title}
                </h3>
                <p style={{ color: "var(--muted)", fontSize: "0.92rem", lineHeight: 1.55, margin: 0 }}>
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
