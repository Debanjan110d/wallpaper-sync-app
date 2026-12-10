export type GitHubReleaseAsset = {
  id: number;
  name: string;
  size: number;
  download_count: number;
  browser_download_url: string;
};

export type GitHubRelease = {
  id: number;
  tag_name: string;
  name: string | null;
  html_url: string;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  assets: GitHubReleaseAsset[];
};

const OWNER = "Debanjan110d";
const REPO = "wallpaper-sync-app";

export function getRepoUrl() {
  return `https://github.com/${OWNER}/${REPO}`;
}

export function getReleasePageUrl() {
  return `https://github.com/${OWNER}/${REPO}/releases`;
}

export function getLatestReleaseUrl() {
  return `https://github.com/${OWNER}/${REPO}/releases/latest`;
}

export async function fetchReleases(): Promise<GitHubRelease[]> {
  const url = `https://api.github.com/repos/${OWNER}/${REPO}/releases?per_page=10`;

  const res = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
    },
    next: { revalidate: 60 },
  });

  if (!res.ok) {
    throw new Error(`GitHub releases fetch failed: ${res.status}`);
  }

  const releases = (await res.json()) as GitHubRelease[];
  return releases
    .filter((r) => !r.draft && !r.prerelease)
    .sort((a, b) => {
      const ta = a.published_at ? Date.parse(a.published_at) : 0;
      const tb = b.published_at ? Date.parse(b.published_at) : 0;
      return tb - ta;
    });
}

export function pickPrimaryAsset(assets: GitHubReleaseAsset[]) {
  const installerAssets = assets.filter((a) => {
    const lower = a.name.toLowerCase();
    return (
      lower.endsWith(".exe") ||
      lower.endsWith(".msi") ||
      lower.endsWith(".zip")
    );
  });

  const nsisSetup = installerAssets.find((a) =>
    a.name.toLowerCase().endsWith("-setup.exe") || a.name.toLowerCase().endsWith(".exe")
  );
  const msiAsset = installerAssets.find((a) =>
    a.name.toLowerCase().endsWith(".msi")
  );
  const zipAsset = installerAssets.find((a) =>
    a.name.toLowerCase().endsWith(".zip")
  );

  return nsisSetup || msiAsset || zipAsset || null;
}

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let idx = 0;
  while (size >= 1024 && idx < units.length - 1) {
    size /= 1024;
    idx++;
  }
  return `${size.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function formatDate(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

export function extractHighlights(markdown: string | null, max = 6): string[] {
  if (!markdown) return [];
  const lines = markdown
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const bullets = lines
    .filter((l) => /^[-*]\s+/.test(l))
    .map((l) => l.replace(/^[-*]\s+/, "").replace(/\*\*/g, "").replace(/`/g, ""))
    .filter((l) => l.length > 0);

  if (bullets.length > 0) return bullets.slice(0, max);

  return lines
    .filter((l) => !l.startsWith("#"))
    .map((l) => l.replace(/\*\*/g, "").replace(/`/g, ""))
    .slice(0, max);
}
