// MAX-GELISTIRME.md §7.4 "Gerçek olay provası ve sonrası" — CRUD.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function POST(req: Request) {
  const body = (await req.json()) as {
    kind?: string;
    title?: string;
    orgName?: string;
    occursAt?: string;
    notes?: string;
  };
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });
  if (!body.title || !body.occursAt || !body.kind) {
    return NextResponse.json({ error: "kind, title, occursAt required" }, { status: 400 });
  }

  const db = getDb();
  await db.insert(schema.upcomingEvents).values({
    userId,
    kind: body.kind,
    title: body.title,
    orgName: body.orgName ?? null,
    occursAt: new Date(body.occursAt),
    notes: body.notes ?? null,
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const db = getDb();
  await db.delete(schema.upcomingEvents).where(eq(schema.upcomingEvents.id, id));
  return NextResponse.json({ ok: true });
}
