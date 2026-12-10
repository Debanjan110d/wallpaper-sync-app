import Header from "./_components/Header";
import HeroSection from "./_components/HeroSection";
import FeaturesSection from "./_components/FeaturesSection";
import ComparisonTable from "./_components/ComparisonTable";
import DownloadSection from "./_components/DownloadSection";
import FooterSection from "./_components/FooterSection";
import { fetchReleases, pickPrimaryAsset } from "./_lib/githubReleases";

export const revalidate = 60;

export default async function HomePage() {
  let releases: Awaited<ReturnType<typeof fetchReleases>> = [];
  let releasesError: string | null = null;

  try {
    releases = await fetchReleases();
  } catch (e: unknown) {
    releasesError =
      e instanceof Error ? e.message : "Failed to load releases";
  }

  const latestRelease = releases[0] || null;
  const latestReleaseAsset = latestRelease
    ? pickPrimaryAsset(latestRelease.assets || [])
    : null;
  const olderReleases = releases.slice(1, 5);
  const versionTag = latestRelease?.tag_name || "v6.0.0";

  return (
    <>
      <Header versionTag={versionTag} />
      <main>
        <HeroSection
          latestRelease={latestRelease}
          latestReleaseAsset={latestReleaseAsset}
        />
        <hr className="hr" />
        <FeaturesSection />
        <hr className="hr" />
        <ComparisonTable />
        <hr className="hr" />
        <DownloadSection
          latestRelease={latestRelease}
          latestReleaseAsset={latestReleaseAsset}
          olderReleases={olderReleases}
          releasesError={releasesError}
        />
        <hr className="hr" />
        <FooterSection />
      </main>
    </>
  );
}
