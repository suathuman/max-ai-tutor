// "Ses kaydı" — 30sn'lik chunk'ları alıp Supabase Storage'daki private
// "session-audio" bucket'ına yazar. Presigned direct-upload DEĞİL —
// chunk byte'ları bu sunucudan geçiyor (bilinçli basitlik/bant genişliği
// takası, bkz. DESIGN-NOTES.md). Kayıt/upload akışı asıl konuşma
// döngüsünü ASLA çökertmemeli — recorder.ts zaten hatayı yutuyor, bu
// route de hiçbir zaman 500 dışında bir şeyle çağıranı bloklamıyor.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export async function POST(req: Request) {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return NextResponse.json({ error: "server not configured" }, { status: 500 });

  const form = await req.formData();
  const sessionId = form.get("sessionId");
  const index = form.get("index");
  const chunk = form.get("chunk");
  if (typeof sessionId !== "string" || typeof index !== "string" || !(chunk instanceof File)) {
    return NextResponse.json({ error: "sessionId, index, chunk required" }, { status: 400 });
  }

  const bytes = new Uint8Array(await chunk.arrayBuffer());
  const key = `${sessionId}/${String(index).padStart(4, "0")}.webm`;

  const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { error } = await supabase.storage.from("session-audio").upload(key, bytes, {
    contentType: "audio/webm",
    upsert: true, // aynı index tekrar gelirse (nadiren) üzerine yazsın, hata vermesin
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });

  return NextResponse.json({ ok: true });
}
