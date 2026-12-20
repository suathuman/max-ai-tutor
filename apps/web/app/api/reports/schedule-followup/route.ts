// PART V "D4 — Bunu yarın konuşalım" (2026-08-02). Kullanıcı bu seansın
// episodic özetini bir sonraki seansta tekrar gündeme getirmek istiyor.
// Mevcut open_loops tablosu YENİDEN KULLANILIYOR (yeni tablo yok) — aynı
// şema, aynı 14 günlük süre, session-end'in kendi otomatik açtığı döngülerle
// (§ dosya üstü not, session-end/index.ts) birebir aynı desen. question_de
// ŞABLONLU üretiliyor (LLM çağrısı YOK) — bu seansın GERÇEK episodic
// özetinden (memories.content, Almanca) alıntı yapıp genel bir devam
// sorusu ekliyor.
import { NextResponse } from "next/server";
import { eq, and } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function POST(req: Request) {
  const body = (await req.json()) as { sessionId?: string };
  if (!body.sessionId) {
    return NextResponse.json({ error: "sessionId required" }, { status: 400 });
  }

  const db = getDb();

  const [existing] = await db
    .select({ id: schema.openLoops.id, questionDe: schema.openLoops.questionDe })
    .from(schema.openLoops)
    .where(eq(schema.openLoops.openedSession, body.sessionId))
    .limit(1);
  if (existing) {
    // Zaten bir döngü var (session-end otomatik ya da daha önceki bir tık) —
    // yinelenen döngü YOK, olanı döndür (idempotent).
    return NextResponse.json({ ok: true, questionDe: existing.questionDe });
  }

  const [session] = await db
    .select({ userId: schema.sessions.userId })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, body.sessionId))
    .limit(1);
  if (!session) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const [memory] = await db
    .select({ content: schema.memories.content, contentTr: schema.memories.contentTr })
    .from(schema.memories)
    .where(and(eq(schema.memories.sourceSession, body.sessionId), eq(schema.memories.layer, "episodic")))
    .limit(1);
  if (!memory?.content) {
    // Bu seans için gerçek bir özet yok — uydurma bir soru YAZILMAZ (§8.8).
    return NextResponse.json({ error: "no_summary" }, { status: 422 });
  }

  const questionDe = `Du hast letztes Mal erzählt: „${memory.content}" — wie ist es weitergegangen?`;

  await db.insert(schema.openLoops).values({
    userId: session.userId,
    description: memory.contentTr ?? "Kullanıcının işaretlediği devam konusu.",
    questionDe,
    openedSession: body.sessionId,
    expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
  });

  return NextResponse.json({ ok: true, questionDe });
}
