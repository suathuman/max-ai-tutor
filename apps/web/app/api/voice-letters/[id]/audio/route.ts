// §7.9 "Haftalık sesli mektup" — Supabase Storage'daki private "voice-letters"
// bucket'ı (bkz. supabase/functions/voice-letter-weekly/index.ts üstündeki
// "Depolama notu" — R2 hiç kurulmamıştı). <audio> tag'i doğrudan bu route'a
// işaret eder, biz signed URL'e 307 redirect ederiz.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const [row] = await db
    .select({ audioUrl: schema.voiceLetters.audioUrl })
    .from(schema.voiceLetters)
    .where(eq(schema.voiceLetters.id, id))
    .limit(1);
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });

  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: "server not configured" }, { status: 500 });

  const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data, error } = await supabase.storage.from("voice-letters").createSignedUrl(row.audioUrl, 300);
  if (error || !data) return NextResponse.json({ error: error?.message ?? "signing failed" }, { status: 500 });

  return NextResponse.redirect(data.signedUrl, 307);
}
