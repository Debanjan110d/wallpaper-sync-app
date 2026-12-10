import { createClient } from "@supabase/supabase-js";

export interface StarterPackManifest {
  version: string;
  updatedAt: string;
  universalCount: number;
  preferenceCount: number;
  maxTotal: number;
  universalHashes: string[];
  perCategoryHashes: Record<string, string[]>;
}

export interface WallpaperOverrideRecord {
  primary_category?: string | null;
  storage_provider?: "supabase" | "imagekit_supabase" | "r2";
  file_size?: number | null;
  updated_at?: string;
}

export interface MetadataAuditEntry {
  id: string;
  timestamp: string;
  action: string;
  affectedCount: number;
  summary: string;
}

export const DEFAULT_STARTER_PACK: StarterPackManifest = {
  version: "1.0.0",
  updatedAt: new Date(0).toISOString(),
  universalCount: 20,
  preferenceCount: 40,
  maxTotal: 75,
  universalHashes: [],
  perCategoryHashes: {},
};

export function getServiceSupabase() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase service credentials are missing");
  }
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

export async function readStorageJson<T>(
  supabase: any,
  objectName: string,
  fallback: T
): Promise<T> {
  try {
    const { data, error } = await supabase.storage
      .from("reviews")
      .download(objectName);

    if (error || !data) return fallback;
    const text = await data.text();
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object") {
      return parsed as T;
    }
  } catch (err) {
    console.warn(`[cloudStore] Failed reading ${objectName}:`, err);
  }
  return fallback;
}

export async function writeStorageJson<T>(
  supabase: any,
  objectName: string,
  payload: T
): Promise<boolean> {
  try {
    const { error } = await supabase.storage
      .from("reviews")
      .upload(objectName, JSON.stringify(payload, null, 2), {
        contentType: "application/json",
        upsert: true,
      });
    return !error;
  } catch (err) {
    console.error(`[cloudStore] Failed writing ${objectName}:`, err);
    return false;
  }
}
