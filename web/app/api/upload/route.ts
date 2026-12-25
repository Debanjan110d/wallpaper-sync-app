import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import crypto from "crypto";
import { imageSize } from "image-size";
import { recountCollectionWallpapers, slugify } from "@/utils/collectionHelpers";
import {
  readStorageJson,
  WallpaperOverrideRecord,
  writeStorageJson,
} from "@/utils/cloudStore";

type DbError = {
  message: string;
  code?: string;
};

function getHash(buffer: Buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

const MAX_BYTES = 20 * 1024 * 1024; // 20MB
const MIN_WIDTH = 320;
const MIN_HEIGHT = 200;
const ASPECT_MIN = 0.5; // portrait allowed but not extreme
const ASPECT_MAX = 3.0;

function getSafeExt(filename: string) {
  const idx = filename.lastIndexOf(".");
  if (idx === -1) return "";
  const ext = filename.slice(idx).toLowerCase();
  if (ext === ".jpg" || ext === ".jpeg" || ext === ".png" || ext === ".webp") return ext;
  return "";
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const session = cookieStore.get("admin_session");

    if (!session || session.value !== "true") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;
    const collectionRaw = formData.get("collection") || formData.get("username");
    const collection = typeof collectionRaw === "string" ? collectionRaw.trim() : null;

    const collectionIdRaw = formData.get("collection_id");
    const collectionId = collectionIdRaw ? Number(collectionIdRaw) : null;

    // Support multiple collections via collection_ids JSON array
    const collectionIdsRaw = formData.get("collection_ids");
    let collectionIds: number[] = [];
    if (typeof collectionIdsRaw === "string" && collectionIdsRaw.trim()) {
      try {
        collectionIds = JSON.parse(collectionIdsRaw).map(Number).filter(Number.isFinite);
      } catch {
        collectionIds = [];
      }
    } else if (collectionId) {
      collectionIds = [collectionId];
    }

    const tagsRaw = formData.get("tags");
    let tagIds: number[] = [];
    if (typeof tagsRaw === "string" && tagsRaw.trim()) {
      try {
        tagIds = JSON.parse(tagsRaw);
      } catch {
        tagIds = tagsRaw
          .split(",")
          .map((id) => Number(id.trim()))
          .filter(Number.isFinite);
      }
    }

    const primaryCategoryRaw = formData.get("primary_category");
    const primaryCategory =
      typeof primaryCategoryRaw === "string" ? primaryCategoryRaw.trim() : "";

    const qualityRaw = formData.get("quality");
    const explicitQuality = typeof qualityRaw === "string" ? qualityRaw.trim() : "";

    const tagNamesRaw = formData.get("tag_names");
    let rawTagNames: string[] = [];
    if (typeof tagNamesRaw === "string" && tagNamesRaw.trim()) {
      try {
        const parsed = JSON.parse(tagNamesRaw);
        if (Array.isArray(parsed)) rawTagNames = parsed.map(String);
      } catch {
        rawTagNames = tagNamesRaw
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
      }
    }

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!file.type || !file.type.startsWith("image/")) {
      return NextResponse.json({ error: "Invalid file type" }, { status: 400 });
    }

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return NextResponse.json(
        { error: "SUPABASE_SERVICE_ROLE_KEY is missing in .env" },
        { status: 500 }
      );
    }

    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.byteLength > MAX_BYTES) {
      return NextResponse.json(
        { error: `File too large (max ${Math.round(MAX_BYTES / (1024 * 1024))}MB)` },
        { status: 413 }
      );
    }

    // Validate dimensions/aspect ratio
    const dimensions = imageSize(buffer);
    const width = dimensions.width || 0;
    const height = dimensions.height || 0;

    if (!width || !height) {
      return NextResponse.json({ error: "Could not read image dimensions" }, { status: 400 });
    }

    if (width < MIN_WIDTH || height < MIN_HEIGHT) {
      return NextResponse.json(
        { error: `Image too small (min ${MIN_WIDTH}x${MIN_HEIGHT})` },
        { status: 400 }
      );
    }

    const aspect = width / height;
    if (aspect < ASPECT_MIN || aspect > ASPECT_MAX) {
      return NextResponse.json(
        { error: `Invalid aspect ratio (${aspect.toFixed(2)}). Please upload a wallpaper-style image.` },
        { status: 400 }
      );
    }

    const hash = getHash(buffer);

    // Database-first duplicate prevention
    const { data: existing, error: existingErr } = await supabaseAdmin
      .from("wallpapers")
      .select("id, storage_path, hash")
      .eq("hash", hash)
      .limit(1)
      .maybeSingle();

    if (existingErr) {
      return NextResponse.json({ error: existingErr.message }, { status: 500 });
    }

    if (existing) {
      return NextResponse.json(
        { error: "Duplicate image already exists", existing },
        { status: 409 }
      );
    }

    const ext = getSafeExt(file.name) || ".jpg";
    const storagePath = `${hash}${ext}`;

    const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
      .from("wallpapers")
      .upload(storagePath, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const orientation = height > width ? "portrait" : "landscape";
    const resolvedQuality =
      explicitQuality ||
      (width >= 3600 ? "4K UHD" : width >= 2400 ? "2K QHD" : "HD");

    const { data: row, error: insertError } = await supabaseAdmin
      .from("wallpapers")
      .insert([
        {
          file_name: file.name,
          storage_path: storagePath,
          hash,
          orientation,
          quality: resolvedQuality,
        },
      ])
      .select("id, file_name, storage_path, hash, created_at")
      .single();

    const dbError = insertError as DbError | null;
    if (dbError) {
      // Best-effort cleanup
      try {
        await supabaseAdmin.storage.from("wallpapers").remove([storagePath]);
      } catch {
        // ignore cleanup errors
      }

      if (dbError.code === "23505") {
        return NextResponse.json(
          { error: "Duplicate image already exists" },
          { status: 409 }
        );
      }

      return NextResponse.json({ error: dbError.message }, { status: 500 });
    }

    // Resolve comma-entered tag names cleanly alongside selected tag IDs
    const finalTagIds = new Set<number>(Array.isArray(tagIds) ? tagIds : []);
    if (rawTagNames.length > 0) {
      const { data: allTags } = await supabaseAdmin.from("tags").select("id, name, slug");
      const bySlug = new Map<string, number>();
      for (const t of allTags || []) {
        if (t.slug) bySlug.set(String(t.slug).toLowerCase(), Number(t.id));
        if (t.name) bySlug.set(slugify(String(t.name)), Number(t.id));
      }
      for (const rawName of rawTagNames) {
        const clean = rawName.trim().replace(/^#+/, "");
        const slug = slugify(clean);
        if (!slug) continue;
        const existingId = bySlug.get(slug);
        if (existingId) {
          finalTagIds.add(existingId);
        } else {
          const { data: insertedTag } = await supabaseAdmin
            .from("tags")
            .insert([{ name: clean, slug }])
            .select("id")
            .single();
          if (insertedTag?.id) {
            const idNum = Number(insertedTag.id);
            bySlug.set(slug, idNum);
            finalTagIds.add(idNum);
          }
        }
      }
    }

    if (row && finalTagIds.size > 0) {
      const insertRows = Array.from(finalTagIds).map((tagId) => ({
        wallpaper_id: row.id,
        tag_id: tagId,
      }));

      const { error: tagsErr } = await supabaseAdmin
        .from("wallpaper_tags")
        .insert(insertRows);

      if (tagsErr) {
        console.error("Failed to insert wallpaper tags:", tagsErr.message);
      }
    }

    if (row && collectionIds.length > 0) {
      const colInsertRows = collectionIds.map((colId) => ({
        wallpaper_id: row.id,
        collection_id: colId,
      }));
      const { error: colLinkErr } = await supabaseAdmin
        .from("wallpaper_collections")
        .insert(colInsertRows);
      if (colLinkErr) {
        console.error("Failed to link wallpaper to collection(s) on upload:", colLinkErr.message);
      } else {
        await recountCollectionWallpapers(supabaseAdmin);
      }
    }

    if (row && (primaryCategory || buffer.byteLength > 0)) {
      const overridesMap = await readStorageJson<Record<string, WallpaperOverrideRecord>>(
        supabaseAdmin,
        "metadata_overrides.json",
        {}
      );
      overridesMap[String(row.id)] = {
        ...(overridesMap[String(row.id)] || {}),
        ...(primaryCategory ? { primary_category: primaryCategory } : {}),
        file_size: buffer.byteLength,
        storage_provider: "imagekit_supabase",
        updated_at: new Date().toISOString(),
      };
      await writeStorageJson(supabaseAdmin, "metadata_overrides.json", overridesMap);
    }

    const cdnUrl = process.env.NEXT_PUBLIC_CDN_URL;
    let url: string | null = null;
    if (cdnUrl) {
      const cleanCdn = cdnUrl.replace(/\/+$/, "");
      url = `${cleanCdn}/${storagePath}`;
    } else {
      const { data: urlData } = await supabaseAdmin.storage
        .from("wallpapers")
        .createSignedUrl(storagePath, 60 * 60);
      url = urlData?.signedUrl || null;
    }
    const version = row?.created_at ? new Date(row.created_at).getTime() : 0;
    const urlWithVersion = url ? `${url}?v=${version}` : null;

    return NextResponse.json({
      success: true,
      data: {
        upload: uploadData,
        row: row ? {
          ...row,
          url: urlWithVersion
        } : null
      }
    });

  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}