import { getReleasePageUrl } from "../_lib/githubReleases";

export default function FooterSection() {
  return (
    <footer className="footer" style={{ padding: "40px 0 56px 0", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
      <div className="container" style={{ display: "flex", flexDirection: "column", gap: "12px", textAlign: "left" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", fontSize: "0.88rem", color: "var(--muted)" }}>
          <span>Wallpaper Sync · Windows 10 &amp; 11 · Tauri v2 + Rust</span>
          <div style={{ display: "flex", gap: "16px" }}>
            <a href="https://github.com/Debanjan110d/wallpaper-sync-app" target="_blank" rel="noreferrer">Source</a>
            <a href={getReleasePageUrl()} target="_blank" rel="noreferrer">Releases</a>
            <a href="https://github.com/Debanjan110d/wallpaper-sync-app/issues" target="_blank" rel="noreferrer">Issues</a>
          </div>
        </div>
        <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--muted2)", lineHeight: 1.5, maxWidth: "740px" }}>
          Disclaimer: Cataloged wallpapers belong to their respective creators and public sources. Contact debanjangamedu@gmail.com or open a GitHub issue for attribution or removal.
        </p>
      </div>
    </footer>
  );
}
