// Werkliste okuma notları (migration 0047).
//
// MAX'ta eserlerin metni yok — `werk` seansı ancak kullanıcının kendi
// notundan somut bir yer seçebiliyor. Not yoksa hiçbir şey uydurmuyor,
// "aklında kalan bir yeri anlat" diye açıyor (bkz. _shared/exam-mode.ts).
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function POST(req: Request) {
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });

  const body = (await req.json()) as {
    subjectCode?: string;
    workIndex?: number;
    autor?: string;
    titel?: string;
    note?: string;
  };
  if (!body.subjectCode || typeof body.workIndex !== "number" || !body.note?.trim()) {
    return NextResponse.json({ error: "subjectCode, workIndex, note required" }, { status: 400 });
  }

  const db = getDb();
  // Eser başına TEK not: aynı esere ikinci kez yazmak eskisini güncelliyor.
  // İki not, prompt'ta iki farklı "metin" gibi görünür ve Max'ı çelişkiye sokar.
  const [existing] = await db
    .select({ id: schema.examWorkNotes.id })
    .from(schema.examWorkNotes)
    .where(
      and(
        eq(schema.examWorkNotes.userId, userId),
        eq(schema.examWorkNotes.subjectCode, body.subjectCode),
        eq(schema.examWorkNotes.workIndex, body.workIndex),
      ),
    )
    .limit(1);

  if (existing) {
    await db
      .update(schema.examWorkNotes)
      .set({ note: body.note.trim(), autor: body.autor ?? null, titel: body.titel ?? null, updatedAt: new Date() })
      .where(eq(schema.examWorkNotes.id, existing.id));
    return NextResponse.json({ ok: true, id: existing.id, updated: true });
  }

  const [row] = await db
    .insert(schema.examWorkNotes)
    .values({
      userId,
      subjectCode: body.subjectCode,
      workIndex: body.workIndex,
      autor: body.autor ?? null,
      titel: body.titel ?? null,
      note: body.note.trim(),
    })
    .returning({ id: schema.examWorkNotes.id });

  return NextResponse.json({ ok: true, id: row.id, updated: false });
}
