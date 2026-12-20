// TURNS-WHISPER.md §9.3 (2026-08-03) — eski, ses kaydı hâlâ duran ama hiç
// ölçülmemiş seansları job_queue'ya kuyruklar. Çalıştır: pnpm tsx
// scripts/backfill-measurements.ts
//
// Gerçek durum (2026-08-03, canlı DB'de doğrulandı): şu an geriye dönük
// işlenecek GERÇEK bir aday YOK — bu özellikten önceki tüm seanslarda
// hiç turnLog yakalanmamış (measurement_status='skipped', recording_
// started_at=null — backfill bunlar için hiçbir şey yapamaz, turnLog
// olmadan transcribe-measure zaten 'no_turn_log' ile başarısız olur).
// Tek gerçek turnLog'lu seans (fbc0d712-...) da recorder.ts'in o zamanki
// (düzeltilmiş) hatası yüzünden ses kaydı geri getirilemez durumda —
// gerçek bir bulgu, bkz. DESIGN-NOTES.md 2026-08-02/03. Bu script yine de
// GERÇEK bir altyapı — ileride bir iş kalıcı olarak 'failed' düşerse ya da
// yeni bir gerçek görüşme measurement_status='pending' takılı kalırsa
// (ör. transcribe-measure'ın kendisi geçici olarak bozulursa) elle
// yeniden kuyruklamak için kullanılabilir.
import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const MAX_BACKFILL_PER_RUN = 50; // §9.3 — kota tavanına dikkat

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY .env.local'de olmalı");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

async function main() {
  // Adaylar: gerçek turnLog + recording_started_at'ı olan (yani bu özellik
  // kurulduktan sonra gerçekleşmiş), ama hâlâ 'pending' takılı kalmış
  // seanslar. 'skipped'/'failed'/'complete' olanlara DOKUNULMUYOR —
  // bilinçli kararlar (çok kısa, kalıcı hata, ya da zaten ölçülmüş).
  const { data: candidates, error } = await supabase
    .from("sessions")
    .select("id, user_id, started_at, duration_sec")
    .eq("measurement_status", "pending")
    .not("recording_started_at", "is", null)
    .order("started_at", { ascending: true })
    .limit(MAX_BACKFILL_PER_RUN);

  if (error) {
    console.error("sorgu başarısız:", error.message);
    process.exit(1);
  }
  if (!candidates || candidates.length === 0) {
    console.log("Kuyruklanacak aday seans yok. (Beklenen — bkz. dosya üstü not.)");
    return;
  }

  let queued = 0;
  let skippedAlreadyQueued = 0;
  for (const session of candidates) {
    // job_queue'nun kendi unique-pending index'i zaten aynı seans için
    // ikinci bir iş oluşmasını engelliyor — burada da nazikçe kontrol
    // edip gereksiz bir insert-hata döngüsünden kaçınıyoruz.
    const { data: existing } = await supabase
      .from("job_queue")
      .select("id")
      .eq("job_type", "transcribe_measure")
      .in("status", ["pending", "running"])
      .filter("payload->>sessionId", "eq", session.id)
      .maybeSingle();
    if (existing) {
      skippedAlreadyQueued++;
      continue;
    }
    const { error: insertError } = await supabase
      .from("job_queue")
      .insert({ job_type: "transcribe_measure", payload: { sessionId: session.id, userId: session.user_id } });
    if (insertError) {
      console.error(`  ${session.id}: kuyruklama başarısız — ${insertError.message}`);
      continue;
    }
    queued++;
    console.log(`  ${session.id} (${session.started_at}, ${session.duration_sec}sn) kuyruklandı.`);
  }

  console.log(`\nSonuç: ${candidates.length} aday, ${queued} kuyruklandı, ${skippedAlreadyQueued} zaten kuyruktaydı.`);
}

main();
