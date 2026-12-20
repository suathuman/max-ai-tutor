// FUNDAMENT.md §5.7 (2026-08-03) — "Kilometre taşı kesiti" oynatma.
// highlight-audio/route.ts'in aynı deseni, "milestones" bucket'ı için.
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
    .select({ milestoneClipUrl: schema.sessions.milestoneClipUrl })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .limit(1);
  if (!session || !session.milestoneClipUrl) return NextResponse.json({ url: null });

  const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data } = await supabase.storage.from("milestones").createSignedUrl(session.milestoneClipUrl, 300);

  return NextResponse.json({ url: data?.signedUrl ?? null });
}
