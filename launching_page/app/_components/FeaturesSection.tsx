import { Download, Monitor, RefreshCw, Shield } from "lucide-react";

const FEATURES = [
  {
    icon: Download,
    title: "Curated Starter Packs & Selective Sync",
    description:
      "Select preferred categories on first run to download a compact starter set while browsing the full cloud catalog via lightweight thumbnails.",
  },
  {
    icon: Monitor,
    title: "Per-Monitor Display & Orientation Controls",
    description:
      "Target specific monitors or all displays using Windows IDesktopWallpaper COM with Fill/Fit/Span modes and non-destructive 0°/90°/180°/270° caches.",
  },
  {
    icon: RefreshCw,
    title: "Unified Rust Download Manager & Instant Skip",
    description:
      "All downloads share one queue with pause, resume, cancel, backoff retries, and SHA-256 checks. Slideshow skips stay purely local and instant.",
  },
  {
    icon: Shield,
    title: "System Tray Watchdog & In-App Updates",
    description:
      "Runs quietly in the Windows tray, guards against lockscreen wallpaper resets, notifies on new drops, and lets you install or ignore app updates inline.",
  },
];

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Personalize first launch",
    body: "Pick categories like Minimal, Anime, Nature, or Space (or skip) to fetch a balanced ~50–80 image starter pack instead of waiting for hundreds of 4K files.",
  },
  {
    step: "02",
    title: "Browse thumbnails cleanly",
    body: "Search across offline-cached metadata immediately. Originals only download when explicitly queued, with atomic disk writes and integrity hashes.",
  },
  {
    step: "03",
    title: "Apply across every screen",
    body: "Send wallpapers to one display or all monitors. Portrait side-screens receive rotated cached renders while your gallery stays clean 16:9.",
  },
];

export default function FeaturesSection() {
  return (
    <section className="section" id="features">
      <div className="container">
        <div style={{ maxWidth: "640px", marginBottom: "36px" }}>
          <span className="eyebrow">Core Capabilities</span>
          <h2 className="sectionTitle">
            Built for direct control and predictable disk usage.
          </h2>
          <p className="sectionSub">
            Core wallpaper application, integrity verification, and tray scheduling run inside compiled Rust without bundled Chromium processes idling in memory.
          </p>
        </div>

        <div className="featureGrid">
          {FEATURES.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                style={{
                  padding: "24px",
                  borderRadius: "var(--radius)",
                  background: "var(--card)",
                  border: "1px solid var(--border)",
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
                <h3
                  style={{
                    fontSize: "1.05rem",
                    fontWeight: 600,
                    color: "var(--fg)",
                    margin: "0 0 8px",
                  }}
                >
                  {item.title}
                </h3>
                <p
                  style={{
                    color: "var(--muted)",
                    fontSize: "0.92rem",
                    lineHeight: 1.58,
                    margin: 0,
                  }}
                >
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>

        <div id="workflow" style={{ marginTop: "64px", paddingTop: "48px", borderTop: "1px solid var(--border)" }}>
          <div style={{ marginBottom: "28px" }}>
            <span className="eyebrow">Workflow</span>
            <h2 className="sectionTitle" style={{ fontSize: "clamp(1.4rem, 2.4vw, 1.8rem)" }}>
              From install to multi-monitor setup in under a minute
            </h2>
          </div>

          <div className="workflowGrid">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                style={{
                  padding: "20px",
                  borderRadius: "var(--radius)",
                  border: "1px solid var(--border)",
                  background: "var(--bg-elevated)",
                }}
              >
                <span
                  style={{
                    fontFamily: "var(--font-geist-mono), monospace",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    color: "var(--accent)",
                  }}
                >
                  STEP {item.step}
                </span>
                <h3
                  style={{
                    fontSize: "1rem",
                    fontWeight: 600,
                    margin: "8px 0 6px",
                    color: "var(--fg)",
                  }}
                >
                  {item.title}
                </h3>
                <p
                  style={{
                    margin: 0,
                    fontSize: "0.88rem",
                    color: "var(--muted)",
                    lineHeight: 1.55,
                  }}
                >
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
