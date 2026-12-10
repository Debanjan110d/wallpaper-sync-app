import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  DEFAULT_STARTER_PACK,
  getServiceSupabase,
  readStorageJson,
  StarterPackManifest,
  writeStorageJson,
} from "@/utils/cloudStore";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, x-sync-token",
};

export async function OPTIONS() {
  return NextResponse.json({}, { headers: corsHeaders });
}

async function verifyAdminOrSync(request: Request, requireAdminOnly = false): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const session = cookieStore.get("admin_session");
    if (session && session.value === "true") return true;
    if (requireAdminOnly) return false;

    const syncToken = (process.env.SYNC_TOKEN || "").trim();
    const reqToken = (request.headers.get("x-sync-token") || "").trim();
    if (!syncToken || reqToken === syncToken) return true;
    return false;
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  try {
    const allowed = await verifyAdminOrSync(request, false);
    if (!allowed) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
    }

    const supabase = getServiceSupabase();
    const manifest = await readStorageJson<StarterPackManifest>(
      supabase,
      "starter_pack.json",
      DEFAULT_STARTER_PACK
    );

    const normalized: StarterPackManifest = {
      ...DEFAULT_STARTER_PACK,
      ...manifest,
      universalCount: Math.max(5, Math.min(100, Number(manifest.universalCount || 20))),
      preferenceCount: Math.max(0, Math.min(100, Number(manifest.preferenceCount || 40))),
      maxTotal: Math.max(10, Math.min(100, Number(manifest.maxTotal || 75))),
      universalHashes: Array.isArray(manifest.universalHashes) ? manifest.universalHashes : [],
      perCategoryHashes: manifest.perCategoryHashes && typeof manifest.perCategoryHashes === "object"
        ? manifest.perCategoryHashes
        : {},
    };

    return NextResponse.json(
      { starterPack: normalized },
      {
        headers: {
          ...corsHeaders,
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=600",
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load starter pack", starterPack: DEFAULT_STARTER_PACK },
      { status: 500, headers: corsHeaders }
    );
  }
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const session = cookieStore.get("admin_session");
    const syncToken = (process.env.SYNC_TOKEN || "").trim();
    const reqToken = (request.headers.get("x-sync-token") || "").trim();
    const isAdmin = (!!session && session.value === "true") || (syncToken.length > 0 && reqToken === syncToken);

    if (!isAdmin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: corsHeaders });
    }

    const body = await request.json();
    const supabase = getServiceSupabase();
    const current = await readStorageJson<StarterPackManifest>(
      supabase,
      "starter_pack.json",
      DEFAULT_STARTER_PACK
    );

    const next: StarterPackManifest = {
      ...DEFAULT_STARTER_PACK,
      ...current,
      universalCount: body.universalCount !== undefined
        ? Math.max(5, Math.min(100, Number(body.universalCount) || 20))
        : current.universalCount,
      preferenceCount: body.preferenceCount !== undefined
        ? Math.max(0, Math.min(100, Number(body.preferenceCount) || 40))
        : current.preferenceCount,
      maxTotal: body.maxTotal !== undefined
        ? Math.max(10, Math.min(100, Number(body.maxTotal) || 75))
        : current.maxTotal,
      universalHashes: Array.isArray(body.universalHashes)
        ? body.universalHashes.map(String)
        : current.universalHashes,
      perCategoryHashes: body.perCategoryHashes && typeof body.perCategoryHashes === "object"
        ? body.perCategoryHashes
        : current.perCategoryHashes,
      updatedAt: new Date().toISOString(),
    };

    const ok = await writeStorageJson(supabase, "starter_pack.json", next);
    if (!ok) {
      return NextResponse.json({ error: "Failed to persist starter pack manifest" }, { status: 500, headers: corsHeaders });
    }

    return NextResponse.json({ success: true, starterPack: next }, { headers: corsHeaders });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Invalid request" }, { status: 500, headers: corsHeaders });
  }
}
