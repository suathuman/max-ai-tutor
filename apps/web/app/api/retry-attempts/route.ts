// MAX-GELISTIRME.md §7.3 "İkinci deneme". Kayıtlar sessions/turns/
// error_instances'a KESİNLİKLE girmez (metrik geçerliliği uyarısı) — yalnız
// retry_attempts'e yazılır. Hedef kelime kontrolü tarayıcının Web Speech
// API transkriptinde basit bir normalize+substring eşleşmesi — gerçek bir
// kontrol (uydurma skor değil), ASR motoru harici bir servis değil.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\s]/gu, "")
    .trim();
}

function stripArticle(s: string): string {
  return s.replace(/^(der|die|das|ein|eine|einen|einem|einer)\s+/i, "");
}

function targetHit(transcript: string, targetDe: string): boolean {
  const core = normalize(stripArticle(targetDe));
  if (!core) return false;
  return normalize(transcript).includes(core);
}

export async function POST(req: Request) {
  const body = (await req.json()) as { gapId?: number; attemptText?: string };
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });
  if (!body.gapId || !body.attemptText?.trim()) {
    return NextResponse.json({ error: "gapId and attemptText required" }, { status: 400 });
  }

  const db = getDb();
  const [gap] = await db
    .select({ id: schema.lexicalGaps.id, targetDe: schema.lexicalGaps.targetDe, srsItemId: schema.lexicalGaps.srsItemId })
    .from(schema.lexicalGaps)
    .where(eq(schema.lexicalGaps.id, body.gapId))
    .limit(1);
  if (!gap || !gap.targetDe) return NextResponse.json({ error: "gap not found" }, { status: 404 });

  const attemptText = body.attemptText.trim();
  const hit = targetHit(attemptText, gap.targetDe);

  await db.insert(schema.retryAttempts).values({
    userId,
    gapId: gap.id,
    attemptText,
    targetHit: hit,
  });

  if (hit) {
    await db.update(schema.lexicalGaps).set({ resolvedAt: new Date() }).where(eq(schema.lexicalGaps.id, gap.id));
    if (gap.srsItemId) {
      const [srsRow] = await db
        .select({ productions: schema.srsItems.productions, firstProduction: schema.srsItems.firstProduction })
        .from(schema.srsItems)
        .where(eq(schema.srsItems.id, gap.srsItemId))
        .limit(1);
      if (srsRow) {
        await db
          .update(schema.srsItems)
          .set({
            productions: srsRow.productions + 1,
            firstProduction: srsRow.firstProduction ?? new Date(),
          })
          .where(eq(schema.srsItems.id, gap.srsItemId));
      }
    }
  }

  return NextResponse.json({ ok: true, hit });
}
