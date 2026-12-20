// "Max'ın açmayacağı konular" — profiles.settings.topic_blocklist (jsonb
// içinde tutulan alan, bkz. seed-profile.ts + session-start'ın örtük kararı).
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function POST(req: Request) {
  const body = (await req.json()) as { topic?: string; remove?: string };
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });

  const db = getDb();
  const [profile] = await db.select({ settings: schema.profiles.settings }).from(schema.profiles).where(eq(schema.profiles.id, userId)).limit(1);
  const settings = (profile?.settings ?? {}) as { topic_blocklist?: string[]; [k: string]: unknown };
  let list = settings.topic_blocklist ?? [];

  if (body.topic) {
    const t = body.topic.trim();
    if (t && !list.includes(t)) list = [...list, t];
  }
  if (body.remove) {
    list = list.filter((t) => t !== body.remove);
  }

  await db.update(schema.profiles).set({ settings: { ...settings, topic_blocklist: list } }).where(eq(schema.profiles.id, userId));
  return NextResponse.json({ ok: true, topic_blocklist: list });
}
