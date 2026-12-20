// MAX-GELISTIRME.md §5.8 /settings/memory — I7 "Hafıza kullanıcı tarafından
// okunabilir." Tek kullanıcılı Faz 1 kapsamında auth kontrolü yok (bkz.
// session-start'ın SUPABASE_FN_HEADERS notu) — MAX_USER_ID zaten tek gerçek
// kullanıcı.
//
// Kullanıcı kararı (2026-08-01): "hafizayi silme... hicbir zaman yanlislikla
// yapmayalim" — DELETE endpoint'i kasıtlı olarak KALDIRILDI (memory-row.tsx
// artık silme butonu göstermiyor, bu route'un tek çağrı yeriydi). Silme
// yerine "gizle" (userHidden) var — Max'ın o anıyı konuşurken kullanmasını
// engelliyor, kalıcı veri kaybı olmadan.
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";

export async function PATCH(req: Request) {
  const body = (await req.json()) as { id?: string; userPinned?: boolean; userHidden?: boolean };
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const db = getDb();
  const patch: { userPinned?: boolean; userHidden?: boolean } = {};
  if (typeof body.userPinned === "boolean") patch.userPinned = body.userPinned;
  if (typeof body.userHidden === "boolean") patch.userHidden = body.userHidden;
  if (Object.keys(patch).length === 0) return NextResponse.json({ error: "nothing to update" }, { status: 400 });

  await db.update(schema.memories).set(patch).where(eq(schema.memories.id, body.id));
  return NextResponse.json({ ok: true });
}
