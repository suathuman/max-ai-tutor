// MAX-GELISTIRME.md §5.8 — "Hesabı sil", destructive, çift onay UI'da
// (/settings/delete). Bu route SADECE tam eşleşen bir onay metni gelirse
// çalışır — kaza sonucu bir fetch/replay bu satırı asla tetiklemesin.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const CONFIRM_PHRASE = "HESABIMI SİL";

export async function POST(req: Request) {
  const body = (await req.json()) as { confirm?: string };
  if (body.confirm !== CONFIRM_PHRASE) {
    return NextResponse.json({ error: "confirmation phrase did not match" }, { status: 400 });
  }

  const userId = process.env.MAX_USER_ID;
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!userId || !url || !serviceKey) {
    return NextResponse.json({ error: "server not configured" }, { status: 500 });
  }

  const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  // profiles satırını silmek çoğu tabloyu cascade ile temizler (bkz. şema
  // FK'leri, onDelete: 'cascade'). Auth kullanıcısı ayrı bir sistem —
  // admin API ile ayrıca silinmesi gerekiyor.
  const { error: profileError } = await supabase.from("profiles").delete().eq("id", userId);
  if (profileError) {
    return NextResponse.json({ error: "profile_delete_failed", detail: profileError.message }, { status: 500 });
  }

  const { error: authError } = await supabase.auth.admin.deleteUser(userId);
  if (authError) {
    return NextResponse.json({ error: "auth_delete_failed", detail: authError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
