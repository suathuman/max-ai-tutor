// Supabase Edge Function: purge-session-audio
//
// "Ses kaydı" retention. Gecelik cron, purge-documents-hourly ile aynı
// desen. Retention süresinden eski, henüz audio_deleted_at set edilmemiş
// seansların session-audio bucket'ındaki chunk'larını siler.
//
// SPRINT-A-B.md §A3 (2026-08-03): 7 günden 30 güne çıkarıldı — bir haftada
// raporu açıp dinleyemeyecek kadar kısaydı. `profiles.settings.
// audio_retention_days` (seed-profile.ts'te zaten 30 olarak seed'lenmişti
// ama HİÇBİR kod bunu okumuyordu — l1_weight ile aynı türden bir "dormant
// field" bulgusu) artık GERÇEKTEN okunuyor, kullanıcı bazlı override olarak;
// yoksa/geçersizse DEFAULT_RETENTION_DAYS'e düşülür.
//
// Not (F5, 2026-08-03): kilometre taşı seansları (milestone_kind dolu)
// BİLEREK burada muaf tutulmuyor — o seansların GERÇEKTEN kalıcı kopyası
// ayrı bir bucket'ta (`milestones`, purge-jobs/capture_milestone) duruyor,
// bu yüzden asıl session-audio kaydının burada normal retention'a tabi
// olması zararsız (oynatılabilir kopya zaten hayatta kalıyor).
import { getServiceClient } from "../_shared/supabase-client.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";

const DEFAULT_RETENTION_DAYS = 30;
// En cömert olası ayarla bile eskimiş olanları önceden filtrelemek için dış
// sınır — gerçekte kullanıcı bazlı retentionDays her adayda ayrıca kontrol
// ediliyor, bu yalnız sorgu boyutunu küçültüyor.
const MAX_POSSIBLE_RETENTION_DAYS = 90;

Deno.serve(async (req: Request) => {
  const preflightResponse = handleCorsPreflight(req);
  if (preflightResponse) return preflightResponse;

  const supabase = getServiceClient();
  const outerCutoff = new Date(Date.now() - MAX_POSSIBLE_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { data: staleSessions, error: fetchError } = await supabase
    .from("sessions")
    .select("id, user_id, started_at")
    .lt("started_at", outerCutoff)
    .is("audio_deleted_at", null)
    .limit(50);
  if (fetchError) {
    return jsonResponse({ ok: false, error: fetchError.message }, { status: 500 });
  }
  if (!staleSessions || staleSessions.length === 0) {
    return jsonResponse({ ok: true, purged: 0 });
  }

  const userIds = [...new Set(staleSessions.map((s) => s.user_id))];
  const { data: profileRows } = await supabase.from("profiles").select("id, settings").in("id", userIds);
  const retentionByUser = new Map(
    (profileRows ?? []).map((p) => {
      const raw = (p.settings as { audio_retention_days?: number } | null)?.audio_retention_days;
      const days = typeof raw === "number" && raw > 0 ? raw : DEFAULT_RETENTION_DAYS;
      return [p.id, days];
    }),
  );

  let purged = 0;
  for (const session of staleSessions) {
    const retentionDays = retentionByUser.get(session.user_id) ?? DEFAULT_RETENTION_DAYS;
    const userCutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    if (new Date(session.started_at).getTime() >= userCutoff) continue; // bu kullanıcı için henüz eski sayılmıyor

    const { data: files } = await supabase.storage.from("session-audio").list(session.id);
    if (files && files.length > 0) {
      const paths = files.map((f) => `${session.id}/${f.name}`);
      await supabase.storage.from("session-audio").remove(paths);
    }
    await supabase.from("sessions").update({ audio_deleted_at: new Date().toISOString() }).eq("id", session.id);
    purged += 1;
  }

  return jsonResponse({ ok: true, purged });
});
