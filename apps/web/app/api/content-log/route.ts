// "Girdi diyeti" — kullanıcının uygulama dışında tükettiği içerik. CRUD,
// /api/events'in birebir aynı deseni.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function POST(req: Request) {
  const body = (await req.json()) as { kind?: string; title?: string; url?: string };
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });
  if (!body.title || !body.kind) {
    return NextResponse.json({ error: "kind, title required" }, { status: 400 });
  }

  const db = getDb();
  await db.insert(schema.contentLog).values({
    userId,
    kind: body.kind,
    title: body.title,
    url: body.url || null,
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const db = getDb();
  await db.delete(schema.contentLog).where(eq(schema.contentLog.id, id));
  return NextResponse.json({ ok: true });
}
