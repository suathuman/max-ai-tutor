// "Raporda dinleme" — bir seansın kaydedilmiş kullanıcı-kanalı chunk'larını
// sıralı, imzalı URL'ler olarak döner. voice-letters/[id]/audio route'unun
// aynı deseni (Supabase Storage createSignedUrl) — tek fark, orada tek
// dosya var, burada sıralı bir dizi.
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
    .select({ audioDeletedAt: schema.sessions.audioDeletedAt })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .limit(1);
  if (!session) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (session.audioDeletedAt) return NextResponse.json({ urls: [], deleted: true });

  const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: files, error } = await supabase.storage.from("session-audio").list(id, {
    sortBy: { column: "name", order: "asc" },
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });
  if (!files || files.length === 0) return NextResponse.json({ urls: [], deleted: false });

  const urls = await Promise.all(
    files.map(async (f) => {
      const { data } = await supabase.storage.from("session-audio").createSignedUrl(`${id}/${f.name}`, 300);
      return data?.signedUrl ?? null;
    }),
  );

  return NextResponse.json({ urls: urls.filter((u): u is string => Boolean(u)), deleted: false });
}
