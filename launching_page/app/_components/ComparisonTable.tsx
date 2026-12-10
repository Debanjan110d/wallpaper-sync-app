const ROWS = [
  {
    feature: "Desktop Runtime",
    ours: "Tauri v2 + Rust core (uses OS WebView2)",
    theirs: "Bundled Chromium (~100 MB+ installer)",
  },
  {
    feature: "First-Launch Downloads",
    ours: "Curated starter pack (~50–80 images) + skip option",
    theirs: "Full archive sync or gated subscription",
  },
  {
    feature: "Multi-Monitor Fit & Rotation",
    ours: "Per-display Windows COM + non-destructive cache",
    theirs: "Destructive image edits or primary display only",
  },
  {
    feature: "Download Integrity & Queue",
    ours: "Shared Rust queue, SHA-256 verification, pause/retry",
    theirs: "Uncoordinated downloads without resume",
  },
  {
    feature: "Privacy & Accounts",
    ours: "No login, zero ads, ISC open-source repository",
    theirs: "Account walls, telemetry bundles, or paid tiers",
  },
];

export default function ComparisonTable() {
  return (
    <section className="section" id="comparison">
      <div className="container">
        <div style={{ maxWidth: "640px", marginBottom: "32px" }}>
          <span className="eyebrow">Architecture</span>
          <h2 className="sectionTitle">How v6.0.0 is structured</h2>
          <p className="sectionSub">
            Migrated to native Rust so tray lifecycles, file hashing, and multi-monitor COM calls stay lean and deterministic.
          </p>
        </div>

        <div className="tableScroll">
          <table className="compareTable">
            <thead>
              <tr>
                <th>Capability</th>
                <th style={{ color: "var(--fg)" }}>Wallpaper Sync v6.0.0</th>
                <th>Typical Wallpaper Tools</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((row) => (
                <tr key={row.feature}>
                  <td style={{ fontWeight: 550, color: "var(--fg)" }}>{row.feature}</td>
                  <td style={{ color: "var(--accent)", fontWeight: 500 }}>{row.ours}</td>
                  <td style={{ color: "var(--muted2)" }}>{row.theirs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
