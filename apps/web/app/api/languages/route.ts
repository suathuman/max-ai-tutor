// SPRACHEN.md §7 — dil seçim ekranlarının veri kaynağı. Kodda gömülü
// liste YOK, tablodan okunuyor (§4'ün kendi gerekçesi).
import { NextResponse } from "next/server";
import { asc } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function GET() {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.supportedLanguages)
    .orderBy(asc(schema.supportedLanguages.sortOrder));
  return NextResponse.json({ languages: rows });
}
