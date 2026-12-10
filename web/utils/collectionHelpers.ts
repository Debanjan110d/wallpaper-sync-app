export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

export const CURATED_CATEGORIES = [
  {
    id: "anime",
    name: "Anime",
    slug: "anime",
    keywords: ["anime", "manga", "naruto", "demon slayer", "one piece", "dragon ball", "attack on titan", "solo leveling", "toji", "gojo", "sukuna", "zenitsu", "nezuko", "hashira", "akaza"],
  },
  {
    id: "superheroes",
    name: "Superheroes",
    slug: "superheroes",
    keywords: ["marvel", "spider", "doctor strange", "loki", "venom", "wanda", "joker", "avenger", "iron man", "stranger things", "walter", "dc universe"],
  },
  {
    id: "sports",
    name: "Sports",
    slug: "sports",
    keywords: ["cricket", "football", "kohli", "dhoni", "rohit", "messi", "neymar", "captain cool"],
  },
  {
    id: "automotive",
    name: "Automotive",
    slug: "automotive",
    keywords: ["automotive", "car", "cars", "f1", "formula", "racing", "ferrari", "porsche", "lamborghini", "bmw", "lewis hamilton", "verstappen", "vesttappen", "sainz", "leclerc", "asphalt"],
  },
  {
    id: "space",
    name: "Space",
    slug: "space",
    keywords: ["space", "galaxy", "nebula", "cosmos", "planet", "astronaut", "interstellar", "moon", "stars", "universe"],
  },
  {
    id: "devotional",
    name: "Devotional",
    slug: "devotional",
    keywords: ["krishna", "hanuman", "shiva", "mahadev", "ram", "temple", "devotional"],
  },
  {
    id: "minimal",
    name: "Minimal",
    slug: "minimal",
    keywords: ["minimal", "minimalist", "clean", "calm", "simple", "monochrome", "gradient", "amoled", "oled"],
  },
  {
    id: "elegant",
    name: "Elegant",
    slug: "elegant",
    keywords: ["elegant", "aesthetic", "luxury", "grace", "blooming", "silk", "gold", "artistic", "classic", "nari", "eyes", "beauty", "charm"],
  },
  {
    id: "cyberpunk",
    name: "Cyberpunk",
    slug: "cyberpunk",
    keywords: ["cyberpunk", "neon", "futuristic", "sci-fi", "scifi", "synthwave", "retrowave", "dystopian", "night city"],
  },
  {
    id: "gaming",
    name: "Gaming",
    slug: "gaming",
    keywords: ["gaming", "game", "valorant", "gta", "elden ring", "cyberpunk 2077", "minecraft", "witcher", "god of war", "hitman"],
  },
  {
    id: "abstract",
    name: "Abstract",
    slug: "abstract",
    keywords: ["abstract", "3d", "geometric", "paradox", "fractal", "waves", "surreal", "digital art", "render"],
  },
  {
    id: "nature",
    name: "Nature",
    slug: "nature",
    keywords: ["nature", "forest", "mountain", "ocean", "sea", "sky", "sunset", "landscape", "tree", "water", "rain", "bloom", "floral"],
  },
] as const;

export type CuratedCategoryName = (typeof CURATED_CATEGORIES)[number]["name"];

/**
 * Deterministically infer a primary category from existing collection names, tags, and title.
 * Used as a fallback when no explicit admin override exists.
 */
export function inferPrimaryCategory(input: {
  explicitCategory?: string | null;
  collections?: { name: string }[];
  tags?: { name: string }[];
  title?: string | null;
}): string | null {
  if (input.explicitCategory && input.explicitCategory.trim()) {
    return input.explicitCategory.trim();
  }

  const tokens: string[] = [];
  if (Array.isArray(input.collections)) {
    for (const c of input.collections) {
      if (c?.name) tokens.push(c.name.toLowerCase());
    }
  }
  if (Array.isArray(input.tags)) {
    for (const t of input.tags) {
      if (t?.name) tokens.push(t.name.toLowerCase());
    }
  }
  if (input.title) {
    tokens.push(input.title.toLowerCase());
  }

  const haystack = tokens.join(" ");
  if (!haystack.trim()) return null;

  let bestCat: string | null = null;
  let bestScore = 0;

  for (const cat of CURATED_CATEGORIES) {
    let score = 0;
    for (const kw of cat.keywords) {
      if (haystack.includes(kw)) {
        score += kw.includes(" ") ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat.name;
    }
  }

  return bestCat;
}

/**
 * Compute deterministic 0-100 metadata/quality readiness score for sorting & curation.
 */
export function computeQualityScore(input: {
  quality?: string | null;
  orientation?: string | null;
  title?: string | null;
  collectionsCount?: number;
  tagsCount?: number;
}): number {
  let score = 35; // baseline valid synced asset
  const q = (input.quality || "").toLowerCase();
  if (q.includes("8k") || q.includes("5k")) score += 25;
  else if (q.includes("4k") || q.includes("uhd")) score += 20;
  else if (q.includes("hd") || q.includes("2k")) score += 10;

  if (input.orientation) score += 10;
  if (input.title && input.title.trim().length > 0) score += 10;
  if ((input.collectionsCount || 0) > 0) score += 10;
  if ((input.tagsCount || 0) > 0) score += 10;

  return Math.min(100, score);
}

/**
 * Recounts active collection assignments and removes collections with 0 linked wallpapers.
 */
export async function recountCollectionWallpapers(supabaseAdmin: any) {
  try {
    const { data: counts, error: countErr } = await supabaseAdmin
      .from("wallpaper_collections")
      .select("collection_id");

    if (countErr || !counts) return;

    const activeCollectionIds = new Set(counts.map((row: any) => row.collection_id));
    const { data: collections } = await supabaseAdmin.from("collections").select("id");
    if (!collections) return;

    for (const col of collections) {
      if (!activeCollectionIds.has(col.id)) {
        await supabaseAdmin
          .from("collections")
          .delete()
          .eq("id", col.id);
      }
    }
  } catch (e) {
    console.error("Cleaning empty collections failed:", e);
  }
}
