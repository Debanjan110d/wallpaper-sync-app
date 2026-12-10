export default function ComparisonTable() {
  const ROWS = [
    {
      feature: "Desktop Runtime",
      ours: "Tauri v2 + Rust Core (~3.4 MB setup)",
      theirs: "Bundled Chromium / Heavy Suites",
    },
    {
      feature: "First-Launch Downloads",
      ours: "Curated Starter Pack (~50–80 images)",
      theirs: "Full archive sync or gated cloud",
    },
    {
      feature: "Multi-Monitor Fit & Rotation",
      ours: "Per-display COM API + non-destructive cache",
      theirs: "Destructive file crops or single monitor",
    },
    {
      feature: "Download Integrity",
      ours: "Shared queue, SHA-256 verification, pause/retry",
      theirs: "Basic HTTP downloads, no resume",
    },
    {
      feature: "Privacy & Licensing",
      ours: "Zero ads, no accounts, ISC open source",
      theirs: "Telemetry, accounts, or paid tiers",
    },
  ];

  return (
    <section className="section" id="comparison" style={{ padding: "64px 0" }}>
      <div className="container" style={{ maxWidth: "960px" }}>
        <div style={{ marginBottom: "28px" }}>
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
            Technical Comparison
          </div>
          <h2 className="sectionTitle" style={{ margin: "0 0 8px 0", fontSize: "1.8rem", letterSpacing: "-0.02em" }}>
            How v6.0.0 compares
          </h2>
          <p className="sectionSub" style={{ margin: 0, color: "var(--muted)" }}>
            Rewritten from Electron to native Rust for fast startup, smaller installers, and predictable offline storage.
          </p>
        </div>

        <div
          style={{
            background: "rgba(255, 255, 255, 0.02)",
            border: "1px solid rgba(255, 255, 255, 0.08)",
            borderRadius: "12px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1.3fr 1.3fr 1fr",
              padding: "14px 20px",
              background: "rgba(255, 255, 255, 0.03)",
              borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              fontWeight: 600,
              fontSize: "0.84rem",
              color: "var(--muted2)",
            }}
          >
            <span>Capability</span>
            <span style={{ color: "#F4F4F5" }}>Wallpaper Sync v6.0.0</span>
            <span>Typical Desktop Tools</span>
          </div>

          {ROWS.map((row, idx) => (
            <div
              key={row.feature}
              style={{
                display: "grid",
                gridTemplateColumns: "1.3fr 1.3fr 1fr",
                padding: "14px 20px",
                borderBottom: idx < ROWS.length - 1 ? "1px solid rgba(255, 255, 255, 0.06)" : "none",
                fontSize: "0.9rem",
                alignItems: "center",
                gap: "12px",
              }}
            >
              <span style={{ fontWeight: 500, color: "#E4E4E7" }}>{row.feature}</span>
              <span style={{ color: "#E89B5B", fontWeight: 500 }}>{row.ours}</span>
              <span style={{ color: "var(--muted2)" }}>{row.theirs}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

