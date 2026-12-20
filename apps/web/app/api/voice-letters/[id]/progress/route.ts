// §7.9 "Haftalık sesli mektup" — "mektubu %80+ dinlemek geçerli gün
// sayılır." listen_pct her zaman en yüksek görülen değeri tutar (geri sarıp
// tekrar dinlemek düşürmesin), listened_at yalnız eşik geçildiğinde ve
// yalnız bir kez set edilir.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

const STREAK_THRESHOLD = 0.8;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = (await req.json()) as { pct?: number };
  const pct = Math.max(0, Math.min(1, body.pct ?? 0));

  const db = getDb();
  const [row] = await db
    .select({ listenPct: schema.voiceLetters.listenPct, listenedAt: schema.voiceLetters.listenedAt })
    .from(schema.voiceLetters)
    .where(eq(schema.voiceLetters.id, id))
    .limit(1);
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });

  const prevPct = row.listenPct ? Number(row.listenPct) : 0;
  const nextPct = Math.max(prevPct, pct);
  const crossedThreshold = nextPct >= STREAK_THRESHOLD && !row.listenedAt;

  await db
    .update(schema.voiceLetters)
    .set({
      listenPct: nextPct.toFixed(3),
      listenedAt: crossedThreshold ? new Date() : row.listenedAt,
    })
    .where(eq(schema.voiceLetters.id, id));

  return NextResponse.json({ ok: true, listenPct: nextPct, credited: crossedThreshold });
}
