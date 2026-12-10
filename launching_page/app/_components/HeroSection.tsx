import TrackLink from "./TrackLink";
import AppStudioPreview from "./AppStudioPreview";
import {
  GitHubRelease,
  GitHubReleaseAsset,
  formatBytes,
  getReleasePageUrl,
} from "../_lib/githubReleases";
import { Download, ExternalLink } from "lucide-react";

interface HeroSectionProps {
  latestRelease: GitHubRelease | null;
  latestReleaseAsset: GitHubReleaseAsset | null;
  releasesError: string | null;
}

export default function HeroSection({
  latestRelease,
  latestReleaseAsset,
}: HeroSectionProps) {
  const versionLabel = latestRelease?.tag_name || "v6.0.0";
  const assetSizeLabel = latestReleaseAsset ? ` (${formatBytes(latestReleaseAsset.size)})` : "";

  return (
    <section className="hero" style={{ paddingTop: "56px", paddingBottom: "48px" }}>
      <div className="container">
        <div className="heroGrid" style={{ alignItems: "center", gap: "48px" }}>
          <div>
            <div
              style={{
                display: "inline-block",
                fontSize: "0.75rem",
                fontWeight: 600,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: "#E89B5B",
                marginBottom: "14px",
                fontFamily: "var(--font-geist-mono), monospace",
              }}
            >
              {versionLabel} · Windows 10 &amp; 11 · Tauri v2 + Rust
            </div>

            <h1
              className="hTitle"
              style={{
                fontSize: "clamp(2.2rem, 4.2vw, 3.3rem)",
                fontWeight: 700,
                lineHeight: 1.08,
                letterSpacing: "-0.03em",
                margin: 0,
                color: "#F4F4F5",
              }}
            >
              Desktop wallpapers, engineered in Rust.
            </h1>

            <p
              className="hSub"
              style={{
                fontSize: "1.05rem",
                lineHeight: 1.6,
                marginTop: "18px",
                color: "var(--muted)",
                maxWidth: "520px",
              }}
            >
              Personalize your starter pack on first launch, browse full cloud collections via lightweight thumbnails, and control multi-monitor orientation without background bloat.
            </p>

            <div className="actions" style={{ marginTop: "28px", display: "flex", gap: "12px", flexWrap: "wrap" }}>
              {latestReleaseAsset ? (
                <TrackLink
                  className="btn btnPrimary"
                  href={latestReleaseAsset.browser_download_url}
                  analyticsEvent="download_click"
                  style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}
                >
                  <Download size={16} />
                  <span>Download {versionLabel} (.exe){assetSizeLabel}</span>
                </TrackLink>
              ) : (
                <a
                  className="btn btnPrimary"
                  href={`${getReleasePageUrl()}/latest`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}
                >
                  <Download size={16} />
                  <span>Download for Windows</span>
                </a>
              )}

              <a
                className="btn btnGhost"
                href="https://github.com/Debanjan110d/wallpaper-sync-app"
                target="_blank"
                rel="noreferrer"
                style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}
              >
                <ExternalLink size={15} />
                <span>Source on GitHub</span>
              </a>
            </div>

            <div
              style={{
                marginTop: "24px",
                display: "flex",
                flexWrap: "wrap",
                gap: "16px",
                fontSize: "0.82rem",
                color: "var(--muted2)",
              }}
            >
              <span>No account required</span>
              <span>·</span>
              <span>SHA-256 verified downloads</span>
              <span>·</span>
              <span>Multi-monitor COM engine</span>
            </div>
          </div>

          <div className="heroCards">
            <AppStudioPreview />
          </div>
        </div>
      </div>
    </section>
  );
}
