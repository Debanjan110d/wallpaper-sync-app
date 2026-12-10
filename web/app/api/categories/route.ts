import { NextResponse } from "next/server";
import { CURATED_CATEGORIES } from "@/utils/collectionHelpers";

export async function GET() {
  try {
    return NextResponse.json(
      {
        categories: CURATED_CATEGORIES.map((cat) => ({
          id: cat.id,
          name: cat.name,
          slug: cat.slug,
        })),
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
