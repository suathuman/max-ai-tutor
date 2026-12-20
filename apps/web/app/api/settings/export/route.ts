// MAX-GELISTIRME.md §5.8 "Verilerimi indir" — JSON, kullanıcının gerçek
// verisi. "+ ses ZIP" planın istediği ama R2 henüz kurulmadı (audio_url hep
// null) — ses dahil edilmiyor, uydurmuyoruz.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function GET() {
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });

  const db = getDb();
  const [profile, sessions, memories, openLoops, errorInstances, lexicalGaps] = await Promise.all([
    db.select().from(schema.profiles).where(eq(schema.profiles.id, userId)),
    db.select().from(schema.sessions).where(eq(schema.sessions.userId, userId)),
    db.select().from(schema.memories).where(eq(schema.memories.userId, userId)),
    db.select().from(schema.openLoops).where(eq(schema.openLoops.userId, userId)),
    db.select().from(schema.errorInstances).where(eq(schema.errorInstances.userId, userId)),
    db.select().from(schema.lexicalGaps).where(eq(schema.lexicalGaps.userId, userId)),
  ]);

  const payload = {
    exported_at: new Date().toISOString(),
    note: "Ses kaydı dahil değil — henüz saklanmıyor.",
    profile,
    sessions,
    memories,
    open_loops: openLoops,
    error_instances: errorInstances,
    lexical_gaps: lexicalGaps,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="max-verilerim-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
}
