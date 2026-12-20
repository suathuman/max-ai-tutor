// Supabase Edge Function: purge-documents
//
// Source: MAX-GELISTIRME.md §7.1 "Belge modu" — "Cron: purge-documents,
// saatlik, expires_at < now() olanları siler." Görüntü zaten hiç
// saklanmıyordu (bkz. apps/web/app/api/documents/route.ts); bu yalnızca
// çıkarılan METNİ 24 saatten uzun tutmamak için.
import { getServiceClient } from "../_shared/supabase-client.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { requireCronSecret } from "../_shared/cron-auth.ts";

Deno.serve(async (req: Request) => {
  const preflightResponse = handleCorsPreflight(req);
  if (preflightResponse) return preflightResponse;

  // NATIVE.md §10.1 (2026-08-04) — bkz. _shared/cron-auth.ts.
  const unauthorized = requireCronSecret(req);
  if (unauthorized) return unauthorized;

  const supabase = getServiceClient();
  const { error, count } = await supabase
    .from("documents")
    .delete({ count: "exact" })
    .lt("expires_at", new Date().toISOString());

  if (error) {
    console.error("purge-documents failed:", error.message);
    return jsonResponse({ ok: false, error: error.message }, { status: 500 });
  }
  return jsonResponse({ ok: true, deleted: count ?? 0 });
});
