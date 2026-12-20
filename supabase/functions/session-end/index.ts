// Supabase Edge Function: session-end
//
// Source: MAX.md §22 repo/function map, MAX-LEAN.md §L7 function map.
// Kısa tarihçe: Faz 1'de analiz zinciri hiç yoktu → 2026-07-30'da senkron
// bir analiz geçişi eklendi (transcript'ten özet + yeni profil bilgisi +
// açık döngü + hata örnekleri çıkarıp memories/open_loops/error_instances/
// error_profile'a yazan) → 2026-07-31'de EdgeRuntime.waitUntil'dan (arka
// plan, %100 güvenilir değildi) gerçek senkrona çevrildi → 2026-08-03
// (FUNDAMENT.md §1) analiz zincirinin KENDİSİ `_shared/analyze-session.ts`'e
// taşındı, bu dosya artık işi job_queue'ya yazıp AUFLEGEN'i hiç bekletmiyor
// (bkz. dosyanın sonundaki job_queue.insert). session-start bu sonuçları
// bir sonraki seansta gerçekten okuyor.
import { getServiceClient } from "../_shared/supabase-client.ts";
import { incrementLiveMinutes } from "../_shared/quota.ts";
import { computeLiveCost, type LiveUsageTotals } from "../_shared/live-pricing.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { MILESTONE_SESSIONS } from "../_shared/milestone.ts";
import { countGuardViolations } from "../_shared/guard-scan.ts";
import { captureServerEvent } from "../_shared/analytics.ts";
import { withErrorReporting } from "../_shared/monitoring.ts";

// FUNDAMENT.md §1 (2026-08-03) — analiz zincirinin tamamı (çekirdek yazı adımları +
// yardımcı fonksiyonlar) _shared/analyze-session.ts'e TAŞINDI — artık
// process-jobs (job_type='analyze_session') tarafından asenkron çağrılıyor,
// bu dosya sadece işi kuyruğa yazıyor (bkz. aşağıdaki job_queue.insert).

interface RequestBody {
  sessionId: string;
  liveSeconds?: number; // client-tracked actual Gemini Live duration (§L12: measure even on free tier)
  /** 2026-10-11 — Live usageMetadata toplamı (apps/web/lib/voice/live-usage.ts). */
  liveUsage?: LiveUsageTotals;
  endReason?: string; // 'user_hangup' | 'timeout' | 'network' | 'error'
  audioUrl?: string;
  audioUrlMax?: string;
  /** "Suat: ...\nMax: ...\n..." — call/page.tsx handleEvent'te birikiyor. */
  realtimeTranscript?: string;
  /** Ana ekranın ghost/stack İz'i için gerçek RMS örnekleri (§8.8 — sahte
   *  veri yok). Kullanıcı kararı (2026-07-30). metrics jsonb'sine yazılır;
   *  Faz 2'nin gerçek metrics motoruyla çakışmaz, o henüz yazmıyor. */
  traceSamples?: { you: number[]; max: number[] };
  /** "Gerçek metrik motoru" (2026-08-02) — gerçek Date.now() zaman
   *  damgalarıyla her tur sınırı. transcribe-turns (ayrı, cron-tetiklemeli
   *  fonksiyon) bunu Groq'un kelime zaman damgalarıyla hizalıyor.
   *  analysis_transcript jsonb'sine yazılır — o kolon zaten "Deepgram,
   *  kelime bazlı (§11.1)" için ayrılmıştı, hiç kullanılmıyordu. */
  turnLog?: { speaker: "user" | "max"; text: string; ts: number }[];
  /** startSessionRecording() TAM çağrıldığı andaki client saati — chunk
   *  ofsetlerinin (chunkIndex*30000ms) doğru mutlak zamana çevrilmesi için
   *  gereken referans (session.started_at YANLIŞ referans olurdu, Plan
   *  ajanının bulduğu kritik düzeltme). */
  recordingStartedAtMs?: number;
  /** 2026-10-09 — ARA KAYIT: oturum BİTMEZ, yalnız döküm + süre saklanır (arama ekranı dakikada bir).
   *  Kök neden: döküm yalnız AUFLEGEN'de gönderiliyordu; sekme kapanınca oturum «live» kalıyor,
   *  döküm, not ve prova sayısı kayboluyordu (2026-10-09 Biyoloji oturumu: 0 karakter). */
  checkpoint?: boolean;
  /** 2026-10-09 — ekran yönetimli Lernen: punkt_abschliessen sonuçları (ekranda doğrulanmış). */
  unitResults?: { unitId: string; nr: number; status: string; grund?: string; at: number; stufe?: string; frage_id?: string[]; art?: string }[];
  /** DALGA 1 · D7 (2026-12-01): quelle_ref of every real block question SHOWN today (web L.gezeigtRefs) → metrics.exam_gezeigt_refs. */
  shownRefs?: string[];
  /** Yarım kalmış oturumu kapatırken gerçek bitiş anı (son ara kayıt) — yoksa «şimdi». */
  endedAtIso?: string;
  /** FUNDAMENT.md §7.4 "Konuşma payı" göstergesi — gerçek RMS örneklerinden. */
  talkRatioPct?: number;
  /** FUNDAMENT.md §7.4 "Relay başarı oranı" göstergesi. */
  relayStats?: { attempted: number; succeeded: number };
  /** 2026-10-22 — cevap gecikmesi zaman çizelgesi (apps/web/lib/voice/latency-log.ts). Ara kayıtta da yazılır. */
  latencyLog?: { t: number; e: string; c: number; d?: string | number; t2?: number; n?: number }[];
}

/** DALGA 1 · D7: shown refs from the web — strings only, ≤ 40, each ≤ 200 chars; null when there are none. */
function gezeigtRefs(x: unknown): string[] | null {
  const a = Array.isArray(x) ? x.filter((r): r is string => typeof r === "string" && r.length > 0 && r.length <= 200).slice(0, 40) : [];
  return a.length ? a : null;
}

Deno.serve(withErrorReporting(async (req: Request) => {
  const preflightResponse = handleCorsPreflight(req);
  if (preflightResponse) return preflightResponse;

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  let body: RequestBody;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "invalid_json" }, { status: 400 });
  }
  if (!body.sessionId) {
    return jsonResponse({ error: "sessionId required" }, { status: 400 });
  }

  const supabase = getServiceClient();

  const { data: session, error: fetchError } = await supabase
    .from("sessions")
    .select("id, user_id, started_at, status, duration_sec, metrics, realtime_transcript")
    .eq("id", body.sessionId)
    .single();
  if (fetchError || !session) {
    return jsonResponse({ error: "session_not_found" }, { status: 404 });
  }

  // Idempotency guard (2026-07-31, kullanıcı bildirdi): AUFLEGEN'e birden
  // fazla tıklanınca (ör. arayüz yavaş göründüğü için) bu endpoint aynı
  // sessionId ile birden fazla kez çağrılıyordu — her çağrı hafızayı/hata
  // defterini/usage_ledger'ı TEKRAR yazıyordu, aynı konuşma 5-6 kez neredeyse
  // birebir kopyalanmış halde hafızaya giriyordu. Bir seans zaten "ended"
  // ise ikinci çağrı hiçbir şey yazmadan aynı sonucu döner.
  if (session.status === "ended") {
    return jsonResponse({ ok: true, durationSec: session.duration_sec ?? 0, alreadyProcessed: true });
  }

  if (body.checkpoint) {
    const { error: cpErr } = await supabase
      .from("sessions")
      .update({
        // Döküm yoksa (büyük/boş) kayıtlı olan KORUNUR — null ile ezilmez.
        ...(body.realtimeTranscript ? { realtime_transcript: body.realtimeTranscript } : {}),
        metrics: { ...((session.metrics as Record<string, unknown> | null) ?? {}), checkpointAt: new Date().toISOString(), checkpointLiveSeconds: body.liveSeconds ?? null, ...(body.liveUsage ? { checkpointLiveUsage: body.liveUsage } : {}),
          ...(body.unitResults?.length ? { exam_unit_results: body.unitResults } : {}),
          ...(gezeigtRefs(body.shownRefs) ? { exam_gezeigt_refs: gezeigtRefs(body.shownRefs) } : {}),
          ...(body.latencyLog?.length ? { latencyLog: body.latencyLog } : {}) },
      })
      .eq("id", body.sessionId)
      .neq("status", "ended");
    return jsonResponse({ ok: !cpErr, checkpoint: true });
  }

  // 2026-10-11 — gerçek maliyet. Kapanış gövdesinde yoksa (keepalive düştü) son ara kayıttaki toplam kullanılır.
  const liveUsage = body.liveUsage ?? ((session.metrics as { checkpointLiveUsage?: LiveUsageTotals } | null)?.checkpointLiveUsage);
  const liveCost = liveUsage ? computeLiveCost(liveUsage) : null;

  const endedAt = body.endedAtIso ? new Date(body.endedAtIso) : new Date();
  const durationSec = Math.round((endedAt.getTime() - new Date(session.started_at).getTime()) / 1000);

  // .neq("status", "ended") burada da tekrarlanıyor — iki AUFLEGEN çağrısı
  // neredeyse aynı anda gelirse (üstteki SELECT ikisi için de "live"
  // görebilir), yalnızca biri bu UPDATE'i gerçekten eşleştirir (atomic
  // compare-and-swap). Kaybeden .length===0 görür ve erken döner.
  const { data: updatedRows, error: updateError } = await supabase
    .from("sessions")
    .update({
      status: "ended",
      ended_at: endedAt.toISOString(),
      duration_sec: durationSec,
      end_reason: body.endReason ?? "user_hangup",
      audio_url: body.audioUrl ?? null,
      audio_url_max: body.audioUrlMax ?? null,
      // Kapanışta döküm yoksa ara kayıttaki döküm KORUNUR (yarım kalan oturumu kapatma yolu).
      realtime_transcript: body.realtimeTranscript ?? (session.realtime_transcript as string | null) ?? null,
      // FUNDAMENT.md §7.3 "guard_violation" göstergesi.
      guard_violation_count: (() => {
        const n = countGuardViolations(body.realtimeTranscript);
        captureServerEvent(session.user_id, "guard_violation", { pattern_count: n });
        return n;
      })(),
      // TURNS-WHISPER.md (2026-08-03) — bu iş artık transcribe-measure'ın
      // job_queue'dan çekmesiyle işleniyor (bkz. aşağıdaki job_queue insert).
      // analysis_transcript kolonu (turnLog + recordingStartedAtMs) hâlâ
      // burada — transcribe-measure'ın Max-turn zamanlaması ve turn
      // segmentasyonu için gerçek zamanlı olay verisine ihtiyacı var.
      analysis_transcript:
        body.turnLog && body.turnLog.length > 0
          ? { turnLog: body.turnLog, recordingStartedAtMs: body.recordingStartedAtMs ?? null }
          : null,
      // recording_started_at artık kendi gerçek kolonu (§2.3) — Whisper'in
      // kayıt-göreli zaman damgalarını epoch'a hizalamak için KRİTİK.
      recording_started_at: body.recordingStartedAtMs ? new Date(body.recordingStartedAtMs).toISOString() : null,
      measurement_status: body.turnLog && body.turnLog.length > 0 ? "pending" : "skipped",
      // 2026-10-08: ÜSTÜNE YAZMA DEĞİL, BİRLEŞTİR. Sınav oturumu metrics'e
      // seans başında exam_subject/exam_subtopic/exam_kind/exam_concepts
      // yazıyor; burada bütün nesne değiştirildiği için hepsi siliniyordu →
      // analyze-session sınav raporunu hiç kuramıyordu: exam_runs 0 satır,
      // prova sayacı hiç artmadı. Klasik sohbette başlangıç metrics'i null,
      // sonuç eskisiyle birebir aynı.
      // 2026-10-22: latencyLog (cevap gecikmesi zaman çizelgesi) kapanışta da birleştirilir.
      metrics: ((m: Record<string, unknown> | null) => {
        const mc = liveCost ? { ...(m ?? {}), liveCost } : m;
        return body.latencyLog?.length ? { ...(mc ?? {}), latencyLog: body.latencyLog } : mc;
      })(
        body.traceSamples || body.relayStats
          ? {
              ...((session.metrics as Record<string, unknown> | null) ?? {}),
              ...(body.traceSamples ? { traceSamples: body.traceSamples } : {}),
              ...(body.relayStats ? { relayStats: body.relayStats } : {}),
              ...(body.unitResults?.length ? { exam_unit_results: body.unitResults } : {}),
              ...(gezeigtRefs(body.shownRefs) ? { exam_gezeigt_refs: gezeigtRefs(body.shownRefs) } : {}),
            }
          : body.unitResults?.length || gezeigtRefs(body.shownRefs)
            ? { ...((session.metrics as Record<string, unknown> | null) ?? {}), ...(body.unitResults?.length ? { exam_unit_results: body.unitResults } : {}),
                ...(gezeigtRefs(body.shownRefs) ? { exam_gezeigt_refs: gezeigtRefs(body.shownRefs) } : {}) }
            : ((session.metrics as Record<string, unknown> | null) ?? null)),
      talk_ratio_pct: typeof body.talkRatioPct === "number" ? Math.round(body.talkRatioPct * 100) / 100 : null,
    })
    .eq("id", body.sessionId)
    .neq("status", "ended")
    .select("id");
  if (updateError) {
    return jsonResponse({ error: "update_failed", detail: updateError.message }, { status: 500 });
  }
  if (!updatedRows || updatedRows.length === 0) {
    return jsonResponse({ ok: true, durationSec, alreadyProcessed: true });
  }

  // TURNS-WHISPER.md §1.2 (2026-08-03) — Whisper/metrik işi burada
  // (senkron zincirde) YAPILMIYOR, sadece kuyruğa BİR satır ekleniyor.
  // AUFLEGEN hızı değişmiyor. Best-effort: kuyruğa yazma başarısız olsa
  // bile seans + LLM raporu duruyor (aşağıdaki analiz zinciri etkilenmez).
  if (body.turnLog && body.turnLog.length > 0) {
    try {
      // next_run_at +2dk: son ses chunk'ının yüklenmesi (recorder.ts'te
      // fire-and-forget) için tampon — transcribe-turns'ün eski
      // PENDING_DELAY_MS'iyle aynı gerekçe, artık job_queue'nun kendi
      // zamanlamasında.
      await supabase.from("job_queue").insert({
        job_type: "transcribe_measure",
        payload: { sessionId: body.sessionId, userId: session.user_id },
        next_run_at: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
      });
    } catch (err) {
      console.error("job_queue insert failed (non-fatal)", err);
    }
  }

  // FUNDAMENT.md §5 (2026-08-03) — "Kilometre taşı kesiti". Bu, kullanıcının
  // Nth (1./7./30./90./180.) TAMAMLANMIŞ seansıysa, bir kesit almak için
  // job_queue'ya iş yazılır (best-effort, AUFLEGEN hızını etkilemez).
  try {
    const { count: endedCount } = await supabase
      .from("sessions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", session.user_id)
      .eq("status", "ended");
    const milestoneKind = MILESTONE_SESSIONS[endedCount ?? 0];
    if (milestoneKind) {
      await supabase.from("job_queue").insert({
        job_type: "capture_milestone",
        payload: { sessionId: body.sessionId, milestoneKind },
        next_run_at: new Date(Date.now() + 2 * 60 * 1000).toISOString(),
      });
    }
  } catch (err) {
    console.error("milestone job_queue insert failed (non-fatal)", err);
  }

  // usage_ledger — free tier'da bile ölç (MAX-LEAN §L12). Gemini Live sesi
  // backend'e uğramadığı için (§3.1) dakika sayımı client'ta tutulup burada
  // raporlanıyor.
  const liveMinutes = (body.liveSeconds ?? 0) / 60;
  if (liveMinutes > 0) {
    await supabase.from("usage_ledger").insert({
      user_id: session.user_id,
      session_id: session.id,
      service: "realtime",
      provider: "gemini-live",
      units: liveMinutes,
      unit_type: "minute",
      // 2026-10-11 — proje ön ödemeli Tier 1'de; gerçek tutar usageMetadata'dan (live-pricing.ts).
      cost_usd: liveCost?.usd ?? 0,
    });
    await incrementLiveMinutes(supabase, liveMinutes);
  }

  // FUNDAMENT.md §1 (2026-08-03) — analiz zinciri artık job_queue'dan
  // (process-jobs, job_type='analyze_session') ASENKRON çalışıyor, tıpkı
  // transcribe_measure gibi. ÖNCEKİ karar (2026-07-31, "hafızaya her
  // görüşmemizi kaydetmesi çok önemli" — senkrona geçiş) hâlâ GEÇERLİ ilke
  // (hafıza/skor kaybı kabul edilemez) ama artık FARKLI bir mekanizmayla
  // sağlanıyor: senkron `await` yerine, `_shared/analyze-session.ts`'in 9
  // yazı adımını `Promise.allSettled` ile bağımsız/paralel çalıştırması +
  // `analysis_status` (pending/running/complete/partial/failed) ile gerçek
  // durum takibi + 3 denemeye kadar retry (bkz. process-jobs). AUFLEGEN
  // artık bu adımı hiç beklemiyor — DESIGN-NOTES.md'nin "5 çağrının 2'si
  // scores yazmadı" şikayetinin kök sebebi (senkron zincirde bir adımın
  // erken patlaması sonraki TÜM adımları düşürüyordu) yapısal olarak
  // ortadan kalktı: artık HİÇBİR adım diğerini düşüremiyor.
  // Kurtarılan/yarıda kalan oturum: gövdede döküm yok ama ara kayıtta var — analiz yine sıraya girer
  // (önceden girmiyordu: kurtarılan oturumun notu ve birim ilerlemesi hiç yazılmıyordu).
  if (body.realtimeTranscript || session.realtime_transcript) {
    try {
      await supabase.from("job_queue").insert({
        job_type: "analyze_session",
        payload: { sessionId: body.sessionId, userId: session.user_id },
      });
    } catch (err) {
      console.error("analyze_session job_queue insert failed (non-fatal)", err);
    }
  }

  return jsonResponse({ ok: true, durationSec });
}, "session-end"));
