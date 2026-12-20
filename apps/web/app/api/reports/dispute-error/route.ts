// MAX-GELISTIRME.md §5.5 — "Bu hata değildi" quiet buton. İtiraz edilen
// hata error_profile sayaçlarından da düşer ki hedefleme (forced-production,
// §6.4) yanlış bir sınıfı büyütmesin.
import { NextResponse } from "next/server";
import { eq, and, sql } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function POST(req: Request) {
  const body = (await req.json()) as { errorId?: number };
  if (!body.errorId) {
    return NextResponse.json({ error: "errorId required" }, { status: 400 });
  }

  const db = getDb();
  const [row] = await db
    .select({ userId: schema.errorInstances.userId, classCode: schema.errorInstances.classCode, disputed: schema.errorInstances.disputed })
    .from(schema.errorInstances)
    .where(eq(schema.errorInstances.id, body.errorId))
    .limit(1);
  if (!row) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (row.disputed) {
    return NextResponse.json({ ok: true }); // zaten itiraz edilmiş
  }

  await db.update(schema.errorInstances).set({ disputed: true }).where(eq(schema.errorInstances.id, body.errorId));
  await db
    .update(schema.errorProfile)
    .set({ totalCount: sql`greatest(0, ${schema.errorProfile.totalCount} - 1)` })
    .where(and(eq(schema.errorProfile.userId, row.userId), eq(schema.errorProfile.classCode, row.classCode)));

  return NextResponse.json({ ok: true });
}
