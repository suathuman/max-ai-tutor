// Supabase Edge Function: process-jobs
//
// FUNDAMENT.md §1.2 (2026-08-03) — job_queue'nun genel işleyicisi.
// 'capture_milestone' (§5) ve şimdi (2026-08-03, son madde) 'analyze_session'
// (§1) işliyor. session-end'in eskiden senkron çalışan 7-9 adımlık analiz
// zinciri (projenin en kırılgan yeri, DESIGN-NOTES'ta defalarca belgeli)
// buraya taşındı — bkz. _shared/analyze-session.ts'in başındaki not (gerçek
// mimarinin doc'un varsayımından nasıl saptığı ve neden). transcribe-measure
// (Whisper/metrik) KENDİ ayrı fonksiyonunda kalmaya devam ediyor.
import { getServiceClient } from "../_shared/supabase-client.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { pickClipFromTurns, pickFallbackWindow, pickChunkForWindow, type TurnForClip } from "../_shared/milestone.ts";
import { withErrorReporting, captureServerException } from "../_shared/monitoring.ts";
import { analyzeSession } from "../_shared/analyze-session.ts";
import { captureServerEvent } from "../_shared/analytics.ts";
import { runExamReadinessSnapshot } from "../_shared/exam-readiness-job.ts";

const BATCH_LIMIT = 5;

// deno-lint-ignore no-explicit-any
async function captureMilestone(supabase: any, sessionId: string, milestoneKind: string) {
  const { data: session } = await supabase.from("sessions").select("duration_sec, milestone_clip_url").eq("id", sessionId).single();
  if (!session) return { ok: false, reason: "session_not_found" };
  if (session.milestone_clip_url) return { ok: true, skipped: "already_captured" };

  const { data: files } = await supabase.storage.from("session-audio").list(sessionId, { sortBy: { column: "name", order: "asc" } });
  if (!files || files.length === 0) return { ok: true, skipped: "no_audio" };

  const { data: turnRows } = await supabase.from("turns").select("speaker, start_ms, end_ms").eq("session_id", sessionId).eq("speaker", "user");
  const turns: TurnForClip[] = (turnRows ?? []).map((t: { speaker: "user"; start_ms: number; end_ms: number }) => ({
    speaker: t.speaker,
    startMs: t.start_ms,
    endMs: t.end_ms,
  }));

  const window = turns.length > 0 ? pickClipFromTurns(turns) : pickFallbackWindow(session.duration_sec ?? 0);
  const chunk = pickChunkForWindow(files, window.startMs, window.endMs);
  if (!chunk) return { ok: true, skipped: "no_chunk" };

  const { data: blob } = await supabase.storage.from("session-audio").download(`${sessionId}/${chunk.name}`);
  if (!blob) return { ok: false, reason: "download_failed" };

  // Ayrı bucket ('milestones'), purge-session-audio'nun (7 gün) hiç
  // DOKUNMADIĞI — session-highlights (PART V) ile aynı, kanıtlanmış desen.
  const key = `${sessionId}/${milestoneKind}.webm`;
  const { error: uploadError } = await supabase.storage.from("milestones").upload(key, blob, { contentType: "audio/webm", upsert: true });
  if (uploadError) return { ok: false, reason: "upload_failed" };

  await supabase.from("sessions").update({ milestone_clip_url: key, milestone_kind: milestoneKind }).eq("id", sessionId);
  return { ok: true, key };
}

// FUNDAMENT.md §1 (2026-08-03) — analyze_session job işleyicisi.
// deno-lint-ignore no-explicit-any
async function runAnalyzeSessionJob(supabase: any, sessionId: string, userId: string) {
  await supabase.from("sessions").update({ analysis_status: "running" }).eq("id", sessionId);

  // Dıştaki try/catch — analyzeSession() kendi içinde her adımı zaten
  // yakalıyor, ama bu fonksiyonun KENDİSİ (ör. ilk transcript sorgusu) beklenmedik
  // şekilde patlarsa bile analysis_status 'running'de SIKIŞIP KALMASIN diye
  // (tam da §1.1'in şikayet ettiği "sessizce yarım kalma" durumunun bir başka
  // türü) — güvenlik ağı.
  try {
    const { data: session } = await supabase.from("sessions").select("realtime_transcript").eq("id", sessionId).single();
    const transcript = session?.realtime_transcript ?? "";

    const result = await analyzeSession(supabase, sessionId, userId, transcript);

    // §1.4 kritik karar: 'partial' bir job_queue BAŞARISIZLIĞI değil. Adımlar
    // idempotent değil (tekrar çalıştırmak memories/error_instances gibi
    // satırları YİNELER) — bu yüzden kısmi başarı bile job_queue'nun kendi
    // retry/backoff mekanizmasını TETİKLEMEMELİ, aksi halde başarılı olmuş
    // adımlar ikinci kez yazılırdı. Yalnız Gemini çağrısının kendisi (henüz
    // hiçbir DB yazımı olmadan) başarısız olursa gerçek bir retry güvenli.
    const analysisStatus = result.status === "skipped" ? "complete" : result.status;
    await supabase
      .from("sessions")
      .update({
        analysis_status: analysisStatus,
        analysis_error: result.stepErrors.length > 0 ? result.stepErrors.join("; ").slice(0, 2000) : result.skippedReason ?? null,
        analysis_completed_at: new Date().toISOString(),
      })
      .eq("id", sessionId);

    // §7.3 "analysis_completed" — artık gerçek adım-bazlı granülerlikle
    // (steps_failed = kaç yazı adımı reddedildi, önceki session-end'deki
    // kaba 0/1 tahmininin YERİNE).
    captureServerEvent(userId, "analysis_completed", {
      status: analysisStatus === "complete" ? "complete" : analysisStatus === "partial" ? "partial" : "failed",
      duration_ms: result.durationMs,
      steps_failed: result.stepErrors.length,
    });

    if (result.status === "failed" && result.stepErrors.length === 0) {
      // Gemini çağrısının kendisi (fetch/JSON parse) başarısız oldu, hiçbir
      // yazım denenmedi bile — job_queue'nun kendi retry'ına güvenli düşülür.
      return { ok: false, reason: result.skippedReason ?? "gemini_call_failed" };
    }
    return { ok: true, reason: result.status };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await supabase
      .from("sessions")
      .update({ analysis_status: "failed", analysis_error: message.slice(0, 2000), analysis_completed_at: new Date().toISOString() })
      .eq("id", sessionId);
    return { ok: false, reason: `unexpected_throw: ${message}` };
  }
}

Deno.serve(withErrorReporting(async (req: Request) => {
  const preflightResponse = handleCorsPreflight(req);
  if (preflightResponse) return preflightResponse;

  const supabase = getServiceClient();

  const { data: pendingJobs, error } = await supabase
    .from("job_queue")
    .select("id, job_type, payload, attempts, max_attempts")
    .in("job_type", ["capture_milestone", "analyze_session", "exam_readiness"])
    .eq("status", "pending")
    .lte("next_run_at", new Date().toISOString())
    .limit(BATCH_LIMIT);

  if (error) return jsonResponse({ ok: false, error: error.message }, { status: 500 });
  if (!pendingJobs || pendingJobs.length === 0) return jsonResponse({ ok: true, processed: 0 });

  const results = [];
  for (const job of pendingJobs) {
    const { data: claimed } = await supabase
      .from("job_queue")
      .update({ status: "running", locked_at: new Date().toISOString() })
      .eq("id", job.id)
      .eq("status", "pending")
      .select("id");
    if (!claimed || claimed.length === 0) continue;

    const payload = job.payload as { sessionId?: string; milestoneKind?: string; userId?: string };
    try {
      const result =
        job.job_type === "exam_readiness" && payload.userId
          ? await runExamReadinessSnapshot(supabase, payload.userId)
          : job.job_type === "analyze_session" && payload.sessionId && payload.userId
          ? await runAnalyzeSessionJob(supabase, payload.sessionId, payload.userId)
          : job.job_type === "capture_milestone" && payload.sessionId && payload.milestoneKind
            ? await captureMilestone(supabase, payload.sessionId, payload.milestoneKind)
            : { ok: false, reason: "bad_payload" };
      results.push({ jobId: job.id, ...result });
      if (result.ok) {
        await supabase.from("job_queue").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", job.id);
      } else {
        const attempts = (job.attempts ?? 0) + 1;
        if (attempts >= (job.max_attempts ?? 3)) {
          await supabase.from("job_queue").update({ status: "failed", attempts, last_error: result.reason ?? "unknown" }).eq("id", job.id);
          // §7.3 "job_queue failed işleri" — son deneme de tükendiyse raporla.
          captureServerException(new Error(`job_queue ${job.job_type} failed: ${result.reason ?? "unknown"}`), {
            tags: { source: `process-jobs:${job.job_type}`, job_type: job.job_type },
          });
        } else {
          const nextRun = new Date(Date.now() + Math.pow(2, attempts) * 60_000);
          await supabase.from("job_queue").update({ status: "pending", attempts, next_run_at: nextRun.toISOString(), last_error: result.reason ?? "unknown", locked_at: null }).eq("id", job.id);
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`${job.job_type} threw`, payload.sessionId, message);
      await supabase.from("job_queue").update({ status: "failed", last_error: message }).eq("id", job.id);
      captureServerException(err, { tags: { source: `process-jobs:${job.job_type}_throw` } });
      results.push({ jobId: job.id, ok: false, error: message });
    }
  }

  return jsonResponse({ ok: true, processed: results.length, results });
}, "process-jobs"));
