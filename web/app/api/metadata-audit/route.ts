import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  DEFAULT_STARTER_PACK,
  getServiceSupabase,
  MetadataAuditEntry,
  readStorageJson,
  StarterPackManifest,
  WallpaperOverrideRecord,
} from "@/utils/cloudStore";
import { computeQualityScore, CURATED_CATEGORIES, inferPrimaryCategory } from "@/utils/collectionHelpers";

export const dynamic = "force-dynamic";

async function verifyAdmin(request: Request): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const session = cookieStore.get("admin_session");
    if (session && session.value === "true") return true;

    const syncToken = (process.env.SYNC_TOKEN || "").trim();
    const reqToken = (request.headers.get("x-sync-token") || "").trim();
    return syncToken.length > 0 && reqToken === syncToken;
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  try {
    if (!(await verifyAdmin(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getServiceSupabase();

    const [{ data: wallpapers, error: wpErr }, overrides, starterPack, auditLogs] = await Promise.all([
      supabase
        .from("wallpapers")
        .select(`
          id, file_name, storage_path, hash, title, orientation, quality, created_at,
          wallpaper_tags ( tag_id, tags ( id, name ) ),
          wallpaper_collections ( collection_id, collections ( id, name ) )
        `),
      readStorageJson<Record<string, WallpaperOverrideRecord>>(supabase, "metadata_overrides.json", {}),
      readStorageJson<StarterPackManifest>(supabase, "starter_pack.json", DEFAULT_STARTER_PACK),
      readStorageJson<MetadataAuditEntry[]>(supabase, "metadata_audit_log.json", []),
    ]);

    if (wpErr) {
      return NextResponse.json({ error: wpErr.message }, { status: 500 });
    }

    const rows = wallpapers || [];
    const seenHashes = new Map<string, number>();
    const categoryDistribution: Record<string, number> = {};
    for (const c of CURATED_CATEGORIES) categoryDistribution[c.name] = 0;
    categoryDistribution["Uncategorized"] = 0;

    let untaggedCount = 0;
    let uncollectedCount = 0;
    let untitledCount = 0;
    let uncategorizedCount = 0;
    let duplicateHashes = 0;
    let totalQualityScore = 0;

    const needsAttentionIds: string[] = [];

    for (const row of rows as any[]) {
      if (row.hash) {
        const prev = seenHashes.get(row.hash) || 0;
        seenHashes.set(row.hash, prev + 1);
        if (prev >= 1) duplicateHashes++;
      }

      const tags = (row.wallpaper_tags || []).map((wt: any) => wt.tags).filter(Boolean);
      const cols = (row.wallpaper_collections || []).map((wc: any) => wc.collections).filter(Boolean);
      const ov = overrides[String(row.id)];

      if (tags.length === 0) untaggedCount++;
      if (cols.length === 0) uncollectedCount++;
      if (!row.title || !String(row.title).trim()) untitledCount++;

      const category = inferPrimaryCategory({
        explicitCategory: ov?.primary_category,
        collections: cols,
        tags,
        title: row.title,
      });

      if (!category) {
        uncategorizedCount++;
        categoryDistribution["Uncategorized"]++;
        needsAttentionIds.push(row.id);
      } else {
        categoryDistribution[category] = (categoryDistribution[category] || 0) + 1;
      }

      totalQualityScore += computeQualityScore({
        quality: row.quality,
        orientation: row.orientation,
        title: row.title,
        collectionsCount: cols.length,
        tagsCount: tags.length,
      });
    }

    return NextResponse.json({
      audit: {
        totalWallpapers: rows.length,
        untaggedCount,
        uncollectedCount,
        untitledCount,
        uncategorizedCount,
        duplicateHashes,
        averageQualityScore: rows.length > 0 ? Math.round(totalQualityScore / rows.length) : 0,
        categoryDistribution,
        needsAttentionSampleIds: needsAttentionIds.slice(0, 50),
        starterPackSummary: {
          universalCount: starterPack.universalCount,
          preferenceCount: starterPack.preferenceCount,
          maxTotal: starterPack.maxTotal,
          pinnedUniversalTotal: (starterPack.universalHashes || []).length,
        },
        recentAuditLogs: Array.isArray(auditLogs) ? auditLogs.slice(0, 25) : [],
      },
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Audit failed" }, { status: 500 });
  }
}
