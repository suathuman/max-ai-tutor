// SPRACHEN.md §5/§7 (2026-08-04) — dil seçim ekranlarının ve ayarların
// yazma ucu. `target_language`/`native_language`/`ui_language`'den
// yalnız gönderilenler güncellenir (kısmi PATCH — onboarding'in ayrı
// adımları farklı alanlar yazıyor).
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

interface Body {
  nativeLanguage?: string;
  targetLanguage?: string;
  uiLanguage?: string;
  interestedIn?: string; // kilitli bir dile tıklanınca (fr/en) — language_interest'e kaydedilir
}

const TARGET_LANGUAGES = new Set(["de", "de-CH", "fr", "en"]);

export async function GET() {
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });
  const db = getDb();
  const [profile] = await db
    .select({
      nativeLanguage: schema.profiles.nativeLanguage,
      uiLanguage: schema.profiles.uiLanguage,
      targetLanguage: schema.profiles.targetLanguage,
    })
    .from(schema.profiles)
    .where(eq(schema.profiles.id, userId))
    .limit(1);
  return NextResponse.json(profile ?? { nativeLanguage: "tr", uiLanguage: "tr", targetLanguage: "de" });
}

export async function POST(req: Request) {
  const body = (await req.json()) as Body;
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });

  const db = getDb();

  if (body.interestedIn) {
    await db
      .insert(schema.languageInterest)
      .values({ userId, language: body.interestedIn })
      .onConflictDoUpdate({
        target: [schema.languageInterest.userId, schema.languageInterest.language],
        set: { clickedAt: new Date() },
      });
    return NextResponse.json({ ok: true });
  }

  const patch: Partial<typeof schema.profiles.$inferInsert> = {};
  if (body.nativeLanguage) patch.nativeLanguage = body.nativeLanguage;
  if (body.uiLanguage) patch.uiLanguage = body.uiLanguage;
  if (body.targetLanguage) {
    if (!TARGET_LANGUAGES.has(body.targetLanguage)) {
      return NextResponse.json({ error: "invalid targetLanguage" }, { status: 400 });
    }
    patch.targetLanguage = body.targetLanguage;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "nothing to update" }, { status: 400 });
  }

  await db.update(schema.profiles).set(patch).where(eq(schema.profiles.id, userId));
  return NextResponse.json({ ok: true, ...patch });
}
