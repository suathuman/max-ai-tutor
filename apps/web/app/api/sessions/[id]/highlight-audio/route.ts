// PART V "B2 — Eski/yeni kayıt kıyası" (2026-08-02). audio/route.ts'in aynı
// deseni (Supabase Storage createSignedUrl), tek fark: sıralı chunk listesi
// yerine tek bir dosya (transcribe-turns'ün session-highlights bucket'ına
// kopyaladığı chunk, sessions.highlight_audio_key).
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: "server not configured" }, { status: 500 });

  const db = getDb();
  const [session] = await db
    .select({ highlightAudioKey: schema.sessions.highlightAudioKey })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .limit(1);
  if (!session || !session.highlightAudioKey) return NextResponse.json({ url: null });

  const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data } = await supabase.storage.from("session-highlights").createSignedUrl(session.highlightAudioKey, 300);

  return NextResponse.json({ url: data?.signedUrl ?? null });
}
