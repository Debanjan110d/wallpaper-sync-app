import TrackLink from "./TrackLink";
import {
  GitHubRelease,
  GitHubReleaseAsset,
  extractHighlights,
  formatBytes,
  formatDate,
  getLatestReleaseUrl,
  getReleasePageUrl,
  pickPrimaryAsset,
} from "../_lib/githubReleases";
import { Download, ExternalLink, ShieldCheck } from "lucide-react";

interface DownloadSectionProps {
  latestRelease: GitHubRelease | null;
  latestReleaseAsset: GitHubReleaseAsset | null;
  olderReleases: GitHubRelease[];
  releasesError: string | null;
}

export default function DownloadSection({
  latestRelease,
  latestReleaseAsset,
  olderReleases,
}: DownloadSectionProps) {
  const versionTag = latestRelease?.tag_name || "v6.0.0";
  const primaryHref =
    latestReleaseAsset?.browser_download_url || getLatestReleaseUrl();

  const installerAssets = (latestRelease?.assets || []).filter((a) => {
    const lower = a.name.toLowerCase();
    return (
      lower.endsWith(".exe") ||
      lower.endsWith(".msi") ||
      lower.endsWith(".zip") ||
      lower.endsWith(".json") ||
      lower.endsWith(".sig")
    );
  });

  return (
    <section className="section" id="download">
      <div className="container" style={{ maxWidth: "920px" }}>
        <div style={{ marginBottom: "28px" }}>
          <span className="eyebrow">Downloads</span>
          <h2 className="sectionTitle">Install Wallpaper Sync on Windows</h2>
          <p className="sectionSub">
            Supports Windows 10 and Windows 11 (x64). No account or license key required.
          </p>
        </div>

        <div className="releaseCard">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "16px",
            }}
          >
            <div>
              <div
                style={{
                  fontSize: "1.4rem",
                  fontWeight: 650,
                  color: "var(--fg)",
                  letterSpacing: "-0.02em",
                }}
              >
                {latestRelease ? `Release ${latestRelease.tag_name}` : "Latest Windows Release"}
              </div>
              <div style={{ marginTop: "4px", fontSize: "0.875rem", color: "var(--muted)" }}>
                {latestRelease?.published_at
                  ? `Published ${formatDate(latestRelease.published_at)}`
                  : "Hosted directly on GitHub Releases"}
              </div>
            </div>

            {latestReleaseAsset ? (
              <TrackLink
                className="btn btnPrimary"
                href={primaryHref}
                analyticsEvent="download_click"
              >
                <Download size={16} />
                <span>
                  Download {versionTag} ({formatBytes(latestReleaseAsset.size)})
                </span>
              </TrackLink>
            ) : (
              <a
                className="btn btnPrimary"
                href={primaryHref}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={16} />
                <span>Open Latest Release</span>
              </a>
            )}
          </div>

          {installerAssets.length > 0 && (
            <div
              style={{
                marginTop: "24px",
                paddingTop: "20px",
                borderTop: "1px solid var(--border)",
                display: "grid",
                gap: "8px",
              }}
            >
              <div
                style={{
                  fontSize: "0.8rem",
                  fontWeight: 600,
                  color: "var(--muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  marginBottom: "4px",
                }}
              >
                Release Artifacts
              </div>
              {installerAssets.map((asset) => (
                <div className="assetRow" key={asset.id}>
                  <TrackLink
                    href={asset.browser_download_url}
                    analyticsEvent="download_click"
                    style={{
                      fontWeight: 600,
                      fontSize: "0.9rem",
                      color: "var(--fg)",
                    }}
                  >
                    {asset.name}
                  </TrackLink>
                  <span style={{ fontSize: "0.82rem", color: "var(--muted2)" }}>
                    {formatBytes(asset.size)}
                    {asset.download_count > 0 ? ` · ${asset.download_count} downloads` : ""}
                  </span>
                </div>
              ))}
            </div>
          )}

          {latestRelease?.body && (
            <div
              style={{
                marginTop: "24px",
                paddingTop: "20px",
                borderTop: "1px solid var(--border)",
              }}
            >
              <div
                style={{
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  color: "var(--fg)",
                  marginBottom: "10px",
                }}
              >
                Release Notes
              </div>
              <ul
                style={{
                  margin: 0,
                  paddingLeft: "18px",
                  display: "grid",
                  gap: "6px",
                  fontSize: "0.88rem",
                  color: "var(--muted)",
                  lineHeight: 1.55,
                }}
              >
                {extractHighlights(latestRelease.body, 6).map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          <div
            style={{
              marginTop: "20px",
              padding: "12px 14px",
              borderRadius: "var(--radius-md)",
              background: "rgba(255, 255, 255, 0.025)",
              border: "1px solid var(--border)",
              display: "flex",
              alignItems: "flex-start",
              gap: "10px",
              fontSize: "0.82rem",
              color: "var(--muted)",
              lineHeight: 1.55,
            }}
          >
            <ShieldCheck size={16} color="#E89B5B" style={{ flexShrink: 0, marginTop: "2px" }} />
            <span>
              Open-source installers without an EV signing certificate may trigger a Windows SmartScreen notice on initial launch (select <em>More info -&gt; Run anyway</em>). In-app updates verify SHA-256 checksums before execution.
            </span>
          </div>
        </div>

        {olderReleases.length > 0 && (
          <details style={{ marginTop: "20px" }}>
            <summary
              style={{
                cursor: "pointer",
                padding: "10px 4px",
                fontSize: "0.88rem",
                fontWeight: 600,
                color: "var(--muted)",
              }}
            >
              Previous Releases ({olderReleases.length})
            </summary>
            <div style={{ marginTop: "10px", display: "grid", gap: "8px" }}>
              {olderReleases.map((r) => {
                const a = pickPrimaryAsset(r.assets || []);
                return (
                  <div className="assetRow" key={r.id}>
                    <div>
                      <span style={{ fontWeight: 600, fontSize: "0.92rem" }}>{r.tag_name}</span>
                      <span style={{ marginLeft: "12px", fontSize: "0.8rem", color: "var(--muted2)" }}>
                        {formatDate(r.published_at)}
                      </span>
                    </div>
                    {a ? (
                      <TrackLink
                        className="btn btnGhost"
                        href={a.browser_download_url}
                        analyticsEvent="download_click"
                        style={{ padding: "6px 12px", fontSize: "0.8rem" }}
                      >
                        Download ({formatBytes(a.size)})
                      </TrackLink>
                    ) : (
                      <a
                        className="btn btnGhost"
                        href={r.html_url || getReleasePageUrl()}
                        target="_blank"
                        rel="noreferrer"
                        style={{ padding: "6px 12px", fontSize: "0.8rem" }}
                      >
                        View Release
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
