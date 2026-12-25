import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "crypto";
import { imageSize } from "image-size";
import {
  getServiceSupabase,
  MetadataAuditEntry,
  readStorageJson,
  WallpaperOverrideRecord,
  writeStorageJson,
} from "@/utils/cloudStore";
import { recountCollectionWallpapers, slugify } from "@/utils/collectionHelpers";

export const dynamic = "force-dynamic";

const INBOX_MANIFEST_KEY = "staging_inbox.json";
const STAGING_BUCKET = "reviews";
const STAGING_PREFIX = "staging-inbox";
const MAX_BYTES = 25 * 1024 * 1024;

export interface StagedInboxItem {
  id: string;
  originalName: string;
  stagingPath: string;
  mimeType: string;
  fileSize: number;
  width: number;
  height: number;
  needsRotation: boolean;
  isDuplicate?: boolean;
  existingWallpaperId?: string;
  sha256?: string;
  source: "mobile" | "clipboard" | "desktop";
  note?: string;
  createdAt: string;
}

async function isAuthorizedAdmin(request: Request): Promise<boolean> {
  const cookieStore = await cookies();
  const session = cookieStore.get("admin_session");
  if (session && session.value === "true") return true;

  const syncToken = (process.env.SYNC_TOKEN || "").trim();
  const requestToken = (request.headers.get("x-sync-token") || "").trim();
  return syncToken.length > 0 && requestToken === syncToken;
}

function safeExtFromFile(filename: string, mimeType: string): string {
  const lower = (filename || "").toLowerCase();
  for (const ext of [".jpg", ".jpeg", ".png", ".webp"]) {
    if (lower.endsWith(ext)) return ext;
  }
  if (mimeType.includes("png")) return ".png";
  if (mimeType.includes("webp")) return ".webp";
  return ".jpg";
}

function sha256Hex(buffer: Buffer): string {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function resolveOrCreateTags(
  supabase: any,
  existingTagIds: number[],
  rawTagNames: string[]
): Promise<number[]> {
  const finalIds = new Set<number>(existingTagIds.filter(Number.isFinite));
  const cleanNames = Array.from(
    new Set(
      rawTagNames
        .map((n) => n.trim().replace(/^#+/, ""))
        .filter((n) => n.length > 0)
    )
  );

  if (cleanNames.length === 0) {
    return Array.from(finalIds);
  }

  const { data: allTags } = await supabase.from("tags").select("id, name, slug");
  const bySlug = new Map<string, number>();
  for (const t of allTags || []) {
    if (t.slug) bySlug.set(String(t.slug).toLowerCase(), Number(t.id));
    if (t.name) bySlug.set(slugify(String(t.name)), Number(t.id));
  }

  for (const name of cleanNames) {
    const slug = slugify(name);
    if (!slug) continue;
    const hit = bySlug.get(slug);
    if (hit) {
      finalIds.add(hit);
      continue;
    }
    const { data: inserted } = await supabase
      .from("tags")
      .insert([{ name, slug }])
      .select("id")
      .single();
    if (inserted?.id) {
      const idNum = Number(inserted.id);
      bySlug.set(slug, idNum);
      finalIds.add(idNum);
    }
  }

  return Array.from(finalIds);
}

/**
 * GET /api/inbox
 * - Default: returns list of pending staged items
 * - ?file=<stagingPath>: streams image binary cleanly for in-browser preview/canvas rotation
 */
export async function GET(request: Request) {
  try {
    if (!(await isAuthorizedAdmin(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const supabase = getServiceSupabase();
    const url = new URL(request.url);
    const fileParam = url.searchParams.get("file");

    if (fileParam) {
      if (!fileParam.startsWith(`${STAGING_PREFIX}/`) || fileParam.includes("..")) {
        return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
      }
      const { data, error } = await supabase.storage
        .from(STAGING_BUCKET)
        .download(fileParam);

      if (error || !data) {
        return NextResponse.json({ error: error?.message || "Not found" }, { status: 404 });
      }

      const buf = Buffer.from(await data.arrayBuffer());
      const contentType = fileParam.endsWith(".png")
        ? "image/png"
        : fileParam.endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";

      return new NextResponse(buf, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "private, max-age=120",
        },
      });
    }

    const items = await readStorageJson<StagedInboxItem[]>(supabase, INBOX_MANIFEST_KEY, []);
    const list = Array.isArray(items) ? items : [];
    const sorted = [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return NextResponse.json({
      items: sorted,
      count: sorted.length,
      sidewaysCount: sorted.filter((i) => i.needsRotation).length,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * POST /api/inbox
 * Queues raw unrotated images from Mobile Quick-Drop, Clipboard Paste, or Desktop Drag-Drop.
 */
export async function POST(request: Request) {
  try {
    if (!(await isAuthorizedAdmin(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const sourceRaw = String(formData.get("source") || "desktop").toLowerCase();
    const source: StagedInboxItem["source"] =
      sourceRaw === "mobile" || sourceRaw === "clipboard" ? sourceRaw : "desktop";
    const note = typeof formData.get("note") === "string" ? String(formData.get("note")).trim() : "";

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (!file.type || !file.type.startsWith("image/")) {
      return NextResponse.json({ error: "Invalid image file type" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) {
      return NextResponse.json({ error: "File empty or exceeds 25MB limit" }, { status: 413 });
    }

    const dims = imageSize(buffer);
    const width = dims.width || 0;
    const height = dims.height || 0;
    if (!width || !height) {
      return NextResponse.json({ error: "Could not inspect image dimensions" }, { status: 400 });
    }

    const id = `inb_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
    const ext = safeExtFromFile(file.name, file.type);
    const stagingPath = `${STAGING_PREFIX}/${id}${ext}`;
    const hash = sha256Hex(buffer);

    const supabase = getServiceSupabase();

    // Instant duplicate detection against live library before staging
    const { data: dupRow } = await supabase
      .from("wallpapers")
      .select("id")
      .eq("hash", hash)
      .limit(1)
      .maybeSingle();

    const { error: upErr } = await supabase.storage
      .from(STAGING_BUCKET)
      .upload(stagingPath, buffer, {
        contentType: file.type || "image/jpeg",
        upsert: false,
      });

    if (upErr) {
      return NextResponse.json({ error: upErr.message }, { status: 500 });
    }

    const cleanOriginalName = (file.name || `capture${ext}`)
      .replace(/[^\w.\-\s()]/g, "_")
      .slice(0, 120);

    const newItem: StagedInboxItem = {
      id,
      originalName: cleanOriginalName,
      stagingPath,
      mimeType: file.type || "image/jpeg",
      fileSize: buffer.byteLength,
      width,
      height,
      needsRotation: height > width,
      isDuplicate: !!dupRow,
      ...(dupRow?.id ? { existingWallpaperId: String(dupRow.id) } : {}),
      sha256: hash,
      source,
      ...(note ? { note: note.slice(0, 120) } : {}),
      createdAt: new Date().toISOString(),
    };

    const existing = await readStorageJson<StagedInboxItem[]>(supabase, INBOX_MANIFEST_KEY, []);
    const list = Array.isArray(existing) ? existing : [];
    list.unshift(newItem);

    const saved = await writeStorageJson(supabase, INBOX_MANIFEST_KEY, list);
    if (!saved) {
      await supabase.storage.from(STAGING_BUCKET).remove([stagingPath]);
      return NextResponse.json({ error: "Failed saving inbox manifest" }, { status: 500 });
    }

    return NextResponse.json({ success: true, item: newItem, count: list.length });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * PATCH /api/inbox
 * Publishes one or more staged items (accepting optional client-rotated File blob)
 * into live `wallpapers`, links categories/collections/tags, and cleans up staging files.
 */
export async function PATCH(request: Request) {
  try {
    if (!(await isAuthorizedAdmin(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contentType = request.headers.get("content-type") || "";
    const supabase = getServiceSupabase();
    const inboxList = await readStorageJson<StagedInboxItem[]>(supabase, INBOX_MANIFEST_KEY, []);
    const items = Array.isArray(inboxList) ? inboxList : [];

    let publishIds: string[] = [];
    const uploadedBlobs = new Map<string, { buffer: Buffer; mimeType: string; fileName: string }>();
    let collectionIds: number[] = [];
    let tagIds: number[] = [];
    let newTagNames: string[] = [];
    let primaryCategory = "";
    let quality = "";
    let customTitle = "";

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      const id = String(fd.get("id") || "").trim();
      const file = fd.get("file") as File | null;
      if (id) publishIds = [id];
      if (id && file) {
        uploadedBlobs.set(id, {
          buffer: Buffer.from(await file.arrayBuffer()),
          mimeType: file.type || "image/jpeg",
          fileName: file.name || `${id}.jpg`,
        });
      }
      try {
        collectionIds = JSON.parse(String(fd.get("collection_ids") || "[]"))
          .map(Number)
          .filter(Number.isFinite);
      } catch {}
      try {
        tagIds = JSON.parse(String(fd.get("tag_ids") || "[]"))
          .map(Number)
          .filter(Number.isFinite);
      } catch {}
      try {
        newTagNames = JSON.parse(String(fd.get("tag_names") || "[]"));
      } catch {}
      primaryCategory = String(fd.get("primary_category") || "").trim();
      quality = String(fd.get("quality") || "").trim();
      customTitle = String(fd.get("title") || "").trim();
    } else {
      const body = await request.json();
      if (Array.isArray(body.ids)) {
        publishIds = body.ids.map(String);
      }
      if (Array.isArray(body.collection_ids)) {
        collectionIds = body.collection_ids.map(Number).filter(Number.isFinite);
      }
      if (Array.isArray(body.tag_ids)) {
        tagIds = body.tag_ids.map(Number).filter(Number.isFinite);
      }
      if (Array.isArray(body.tag_names)) {
        newTagNames = body.tag_names.map(String);
      }
      primaryCategory = String(body.primary_category || "").trim();
      quality = String(body.quality || "").trim();
      customTitle = String(body.title || "").trim();
    }

    if (publishIds.length === 0) {
      return NextResponse.json({ error: "No inbox item IDs provided" }, { status: 400 });
    }

    const resolvedTagIds = await resolveOrCreateTags(supabase, tagIds, newTagNames);
    const overridesMap = await readStorageJson<Record<string, WallpaperOverrideRecord>>(
      supabase,
      "metadata_overrides.json",
      {}
    );
    let overridesChanged = false;

    const publishedIds: string[] = [];
    const stagingPathsToDelete: string[] = [];
    const results: any[] = [];

    for (const id of publishIds) {
      const staged = items.find((item) => item.id === id);
      if (!staged) {
        results.push({ id, status: "failed", error: "Inbox item not found" });
        continue;
      }

      try {
        let finalBuffer: Buffer;
        let mimeType = staged.mimeType;
        let origName = staged.originalName;

        const overrideBlob = uploadedBlobs.get(id);
        if (overrideBlob && overrideBlob.buffer.byteLength > 0) {
          finalBuffer = overrideBlob.buffer;
          mimeType = overrideBlob.mimeType;
          origName = overrideBlob.fileName || staged.originalName;
        } else {
          const { data: dlData, error: dlErr } = await supabase.storage
            .from(STAGING_BUCKET)
            .download(staged.stagingPath);
          if (dlErr || !dlData) {
            throw new Error(dlErr?.message || "Failed reading staged file");
          }
          finalBuffer = Buffer.from(await dlData.arrayBuffer());
        }

        const hash = sha256Hex(finalBuffer);
        const { data: existingWp } = await supabase
          .from("wallpapers")
          .select("id")
          .eq("hash", hash)
          .limit(1)
          .maybeSingle();

        if (existingWp) {
          // Duplicate of existing library wallpaper — clean staged copy instead of re-inserting
          publishedIds.push(id);
          stagingPathsToDelete.push(staged.stagingPath);
          results.push({
            id,
            status: "duplicate_cleaned",
            wallpaperId: existingWp.id,
          });
          continue;
        }

        const ext = safeExtFromFile(origName, mimeType);
        const storagePath = `${hash}${ext}`;

        const { error: uploadErr } = await supabase.storage
          .from("wallpapers")
          .upload(storagePath, finalBuffer, {
            contentType: mimeType,
            upsert: false,
          });

        if (uploadErr && !String(uploadErr.message).toLowerCase().includes("already exists")) {
          throw new Error(uploadErr.message);
        }

        const dims = imageSize(finalBuffer);
        const finalWidth = dims.width || staged.width;
        const finalHeight = dims.height || staged.height;
        const orientation = finalHeight > finalWidth ? "portrait" : "landscape";
        const autoQuality =
          quality ||
          (finalWidth >= 3600 ? "4K UHD" : finalWidth >= 2400 ? "2K QHD" : "HD");

        const { data: row, error: insErr } = await supabase
          .from("wallpapers")
          .insert([
            {
              file_name: origName,
              storage_path: storagePath,
              hash,
              orientation,
              quality: autoQuality,
            },
          ])
          .select("id, hash, storage_path")
          .single();

        if (insErr || !row) {
          throw new Error(insErr?.message || "Database insert failed");
        }

        if (collectionIds.length > 0) {
          await supabase.from("wallpaper_collections").insert(
            collectionIds.map((colId) => ({
              wallpaper_id: row.id,
              collection_id: colId,
            }))
          );
        }

        if (resolvedTagIds.length > 0) {
          await supabase.from("wallpaper_tags").insert(
            resolvedTagIds.map((tagId) => ({
              wallpaper_id: row.id,
              tag_id: tagId,
            }))
          );
        }

        const resolvedTitle = customTitle || staged.note || "";
        overridesMap[String(row.id)] = {
          ...(overridesMap[String(row.id)] || {}),
          ...(primaryCategory ? { primary_category: primaryCategory } : {}),
          ...(resolvedTitle ? { title: resolvedTitle.slice(0, 120) } : {}),
          file_size: finalBuffer.byteLength,
          storage_provider: "imagekit_supabase",
          updated_at: new Date().toISOString(),
        };
        overridesChanged = true;

        publishedIds.push(id);
        stagingPathsToDelete.push(staged.stagingPath);
        results.push({ id, status: "published", wallpaperId: row.id, hash });
      } catch (itemErr: any) {
        results.push({ id, status: "failed", error: itemErr.message });
      }
    }

    if (stagingPathsToDelete.length > 0) {
      await supabase.storage.from(STAGING_BUCKET).remove(stagingPathsToDelete);
    }

    const remaining = items.filter((item) => !publishedIds.includes(item.id));
    await writeStorageJson(supabase, INBOX_MANIFEST_KEY, remaining);

    if (overridesChanged) {
      await writeStorageJson(supabase, "metadata_overrides.json", overridesMap);
    }

    if (publishedIds.length > 0) {
      await recountCollectionWallpapers(supabase);
      const auditLogs = await readStorageJson<MetadataAuditEntry[]>(
        supabase,
        "metadata_audit_log.json",
        []
      );
      const list = Array.isArray(auditLogs) ? auditLogs : [];
      list.unshift({
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        action: "inbox_publish",
        affectedCount: publishedIds.length,
        summary: `Published ${publishedIds.length} staged wallpaper(s) from Inbox`,
      });
      await writeStorageJson(supabase, "metadata_audit_log.json", list.slice(0, 200));
    }

    const duplicateCount = results.filter((r) => r.status === "duplicate_cleaned").length;
    const failedCount = results.filter((r) => r.status === "failed").length;
    const newPublishedCount = results.filter((r) => r.status === "published").length;

    return NextResponse.json({
      success: true,
      publishedCount: newPublishedCount,
      duplicateCount,
      failedCount,
      remainingCount: remaining.length,
      results,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * DELETE /api/inbox
 * Discards one or more staged items and removes their temporary files from storage.
 */
export async function DELETE(request: Request) {
  try {
    if (!(await isAuthorizedAdmin(request))) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const ids: string[] = Array.isArray(body.ids)
      ? body.ids.map(String)
      : body.id
        ? [String(body.id)]
        : [];

    if (ids.length === 0) {
      return NextResponse.json({ error: "No inbox IDs provided" }, { status: 400 });
    }

    const supabase = getServiceSupabase();
    const inboxList = await readStorageJson<StagedInboxItem[]>(supabase, INBOX_MANIFEST_KEY, []);
    const items = Array.isArray(inboxList) ? inboxList : [];

    const toDelete = items.filter((i) => ids.includes(i.id));
    const paths = toDelete.map((i) => i.stagingPath).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from(STAGING_BUCKET).remove(paths);
    }

    const remaining = items.filter((i) => !ids.includes(i.id));
    await writeStorageJson(supabase, INBOX_MANIFEST_KEY, remaining);

    return NextResponse.json({
      success: true,
      deletedCount: toDelete.length,
      remainingCount: remaining.length,
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
