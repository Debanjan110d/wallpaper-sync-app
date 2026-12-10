import Link from "next/link";
import { getReleasePageUrl, getRepoUrl } from "../_lib/githubReleases";

export default function FooterSection() {
  return (
    <footer className="footer">
      <div
        className="container"
        style={{ display: "flex", flexDirection: "column", gap: "12px", textAlign: "left" }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            color: "var(--muted)",
          }}
        >
          <span>Wallpaper Sync · Windows 10 &amp; 11 · Built with Tauri v2 &amp; Rust</span>
          <div style={{ display: "flex", gap: "18px", flexWrap: "wrap" }}>
            <Link href="/docs">Documentation</Link>
            <Link href="/reviews">Community Reviews</Link>
            <a href={getRepoUrl()} target="_blank" rel="noreferrer">
              Source Code
            </a>
            <a href={getReleasePageUrl()} target="_blank" rel="noreferrer">
              Releases
            </a>
            <a href={`${getRepoUrl()}/issues`} target="_blank" rel="noreferrer">
              Issues
            </a>
          </div>
        </div>
        <p style={{ margin: 0, fontSize: "0.8rem", color: "var(--muted2)", lineHeight: 1.55, maxWidth: "780px" }}>
          Open source under the ISC license. Cataloged wallpapers remain the property of their respective creators and public sources; contact debanjangamedu@gmail.com or open a GitHub issue for attribution or removal requests.
        </p>
      </div>
    </footer>
  );
}
