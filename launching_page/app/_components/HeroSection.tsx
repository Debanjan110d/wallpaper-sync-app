import TrackLink from "./TrackLink";
import AppStudioPreview from "./AppStudioPreview";
import {
  GitHubRelease,
  GitHubReleaseAsset,
  formatBytes,
  getLatestReleaseUrl,
  getRepoUrl,
} from "../_lib/githubReleases";
import { Download, ArrowUpRight, CheckCircle2 } from "lucide-react";

interface HeroSectionProps {
  latestRelease: GitHubRelease | null;
  latestReleaseAsset: GitHubReleaseAsset | null;
}

export default function HeroSection({
  latestRelease,
  latestReleaseAsset,
}: HeroSectionProps) {
  const versionLabel = latestRelease?.tag_name || "v6.0.0";
  const assetSizeLabel = latestReleaseAsset
    ? ` (${formatBytes(latestReleaseAsset.size)})`
    : "";
  const primaryDownloadHref =
    latestReleaseAsset?.browser_download_url || getLatestReleaseUrl();

  return (
    <section className="heroWrap">
      <div className="container">
        <div className="heroHeaderGrid">
          <div>
            <span className="eyebrow">
              {versionLabel} · Windows 10 &amp; 11 · Tauri v2 + Rust
            </span>

            <h1
              style={{
                fontSize: "clamp(2.25rem, 4.4vw, 3.35rem)",
                fontWeight: 700,
                lineHeight: 1.06,
                letterSpacing: "-0.03em",
                margin: 0,
                color: "var(--fg)",
                maxWidth: "660px",
              }}
            >
              Native 4K wallpapers without background bloat.
            </h1>

            <p
              style={{
                fontSize: "1.05rem",
                lineHeight: 1.6,
                marginTop: "18px",
                marginBottom: 0,
                color: "var(--muted)",
                maxWidth: "600px",
              }}
            >
              Choose your preferred visual styles on first launch to download a tailored starter pack, browse the cloud library using thumbnails, and apply non-destructive fit and orientation per monitor over Windows COM.
            </p>

            <div
              style={{
                marginTop: "26px",
                display: "flex",
                alignItems: "center",
                gap: "12px",
                flexWrap: "wrap",
              }}
            >
              {latestReleaseAsset ? (
                <TrackLink
                  className="btn btnPrimary"
                  href={primaryDownloadHref}
                  analyticsEvent="download_click"
                >
                  <Download size={16} />
                  <span>
                    Download {versionLabel} (.exe){assetSizeLabel}
                  </span>
                </TrackLink>
              ) : (
                <a
                  className="btn btnPrimary"
                  href={primaryDownloadHref}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Download size={16} />
                  <span>Download for Windows</span>
                </a>
              )}

              <a className="btn btnGhost" href="#download">
                Release Notes &amp; MSI
              </a>

              <a
                href={getRepoUrl()}
                target="_blank"
                rel="noreferrer"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                  fontSize: "0.875rem",
                  color: "var(--muted)",
                  padding: "8px 6px",
                }}
              >
                <span>Source Code</span>
                <ArrowUpRight size={14} />
              </a>
            </div>
          </div>

          <div className="heroFactRail" aria-label="Technical highlights">
            {[
              "Personalized starter pack (~50–80 images)",
              "SHA-256 verified downloads & resume",
              "Per-display Windows COM fit & rotation",
              "No accounts, telemetry lock-in, or ads",
            ].map((item) => (
              <div
                key={item}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  fontSize: "0.84rem",
                  color: "var(--muted)",
                }}
              >
                <CheckCircle2 size={15} color="#E89B5B" style={{ flexShrink: 0 }} />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <AppStudioPreview />
      </div>
    </section>
  );
}
