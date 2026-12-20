// Supabase Edge Function: transcribe-measure
//
// TURNS-WHISPER.md (2026-08-03) — dünkü PART III'ün (transcribe-turns)
// yerini alan, daha sağlam bir mimari: ayrı bir job_queue (retry/backoff/
// locking ile), segment-bazlı güven + Gemini'nin GERÇEK realtime
// transkriptiyle çapraz doğrulama (maskeleme), söylem belirteci/tereddüt/
// L1 ayrımı, POS-lite duraklama haritası, ve MAX.md §12'nin gerçek
// BANDS/SCORE_WEIGHTS motoruyla `sessions.scores` (artık `llm_impression`'dan
// AYRI, scoring_version=2).
//
// Mimari karar (§1.2): bu iş session-end'in SENKRON zincirine EKLENMEDİ —
// session-end yalnız job_queue'ya bir satır yazıyor, bu fonksiyon cron'la
// (her 2dk) o kuyruğu işliyor. AUFLEGEN hızı hiç etkilenmiyor.
//
// Kendi kendine idempotent: bir seansı işlerken önce o seansın `turns` ve
// `pause_profile` satırlarını SİLİP yeniden yazıyor.
import { getServiceClient } from "../_shared/supabase-client.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { getGroqWhisperUsageToday, incrementGroqWhisperUsage, GROQ_WHISPER_DAILY_CAP } from "../_shared/quota.ts";
import { computeRealMetrics, meetsReliabilityGates, type TurnForMetrics, type Word } from "../_shared/metrics.ts";
import { segmentConfidence, crossValidate, normalizeWord, type WhisperSegment } from "../_shared/confidence.ts";
import { classifyToken } from "../_shared/disfluency.ts";
import { posLite, type PosTag } from "../_shared/pos-lite.ts";
import { computeScores } from "../_shared/scoring.ts";
import { captureServerEvent } from "../_shared/analytics.ts";
import { withErrorReporting } from "../_shared/monitoring.ts";

const CHUNK_MS = 30_000; // apps/web/lib/voice/recorder.ts'teki CHUNK_MS ile aynı
const GROQ_MODEL = "whisper-large-v3-turbo";
const BATCH_LIMIT = 5; // her cron turunda en fazla bu kadar iş (kota + süre koruması)
const TURN_GAP_MS = 1500; // §4.3 — bu kadar sessizlikten sonra yeni kullanıcı turn'ü
const PAUSE_THRESHOLD_MS = 400; // §6.3 — duraklama haritası için eşik (metrik motorunun 250ms'inden farklı, kasıtlı — §6.3 verbatim)
const MIN_DURATION_SEC = 240; // §12.4 / §10 — bundan kısa seans ölçülmez
const MIN_USER_WORDS = 120;

// TURNS-WHISPER.md §3.3 — Whisper'ın prompt alanı (max ~224 token) özel
// isim/terim doğruluğunu artırıyor. Bu liste `_shared/topics.ts`'teki GERÇEK
// TOPIC_POOL içeriğinden elle çıkarılmış (uydurma değil, projenin kendi
// konu havuzundaki gerçek özel isimler/terimler) — otomatik bir NER'e
// gerek yok, bu içerik zaten durağan.
const KNOWN_TERMS =
  "Nadine Lea Timo Wädenswil Zürichsee Verzasca Lehrstelle " +
  "Shopify EFENDY Doucée Customify Gladsheim libs eplus UniSchreiner AKAD UZH";

interface TurnLogEntry {
  speaker: "user" | "max";
  text: string;
  ts: number;
}

interface GroqWord {
  word: string;
  start: number; // saniye, chunk-içi
  end: number;
}
interface GroqSegment {
  start: number;
  end: number;
  avg_logprob: number;
  no_speech_prob: number;
  compression_ratio: number;
}
interface GroqTranscription {
  text?: string;
  words?: GroqWord[];
  segments?: GroqSegment[];
}

async function transcribeChunk(apiKey: string, bytes: Uint8Array, filename: string, prompt: string): Promise<GroqTranscription | null> {
  const form = new FormData();
  // TS 6 lib'inde Uint8Array'in tampon tipi ArrayBufferLike (SharedArrayBuffer
  // dahil) ve BlobPart bunu kabul etmiyor. Görünümün kendi tamponunu ArrayBuffer
  // olarak daraltıyoruz — çalışma zamanı davranışı değişmiyor.
  const blobPart = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  form.append("file", new Blob([blobPart], { type: "audio/webm" }), filename);
  form.append("model", GROQ_MODEL);
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment"); // ⚠ ikisi de gerekli, yoksa bazı istemcilerde segments boş dönüyor
  form.append("language", "de"); // Hochdeutsch/Schweizerdeutsch — ipucu, doğruluğu artırıyor
  form.append("temperature", "0");
  // `prompt` KASITLI OLARAK gönderilmiyor — bkz. buildWhisperPrompt üstündeki
  // not (gerçek testte bulunan, ciddi bir yan etki: sessizlik içeren
  // chunk'larda halüsinasyonu ARTIRIYOR).
  void prompt;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (!res.ok) {
      console.error("groq transcription failed", res.status, await res.text());
      return null;
    }
    return (await res.json()) as GroqTranscription;
  } catch (err) {
    console.error("groq transcription request failed", err);
    return null;
  }
}

interface AbsWord {
  w: string;
  start: number; // saniye, seans-içi mutlak
  end: number;
  masked: boolean;
}

// TURNS-WHISPER.md §3.3 (2026-08-03) — İSTENEN ama gerçek testte KAPATILAN
// özellik. Gerçek bir test seansında A/B doğrulandı: aynı ses chunk'ı
// prompt'suz temiz transkribe oldu (avg_logprob -0.124, gerçek metin),
// AYNI chunk prompt'LA gönderilince chunk'ın baştaki sessiz kısmı
// halüsinasyona döndü (avg_logprob -0.819, uydurma bir cümle eklendi) —
// bu da o segment'in güvenini düşürüp İÇİNDEKİ GERÇEK, doğru kelimeleri de
// (aynı segment'e düştükleri için) maskeliyordu. Whisper'ın `prompt`
// parametresinin bilinen bir yan etkisi: modelin "bağlamı sürdürme"
// eğilimini artırıyor, sessizlikte de bir şeyler "sürdürmeye" çalışıp
// uyduruyor. Gerçek chunk'lar HER ZAMAN biraz sessizlik içerir (kullanıcı
// duraklamaları), bu yüzden pratikte prompt kazançtan çok zarar verdi —
// fonksiyon hâlâ burada duruyor (isim/terim doğruluğu fikri gerçek ve
// gelecekte, örneğin bir VAD/sessizlik-kırpma adımıyla birlikte tekrar
// değerlendirilebilir) ama ŞU AN kullanılmıyor (bkz. transcribeChunk'taki
// `void prompt`).
// deno-lint-ignore no-explicit-any
async function buildWhisperPrompt(supabase: any, userId: string): Promise<string> {
  const [{ data: profile }, { data: topics }] = await Promise.all([
    supabase.from("profiles").select("display_name").eq("id", userId).single(),
    supabase.from("topic_profile").select("topic").eq("user_id", userId).order("depth_score", { ascending: false }).limit(5),
  ]);
  const topicWords = (topics ?? []).map((t: { topic: string }) => t.topic).join(" ");
  return `Gespräch auf Deutsch mit Schweizer Ausdrücken. Namen und Begriffe: ${profile?.display_name ?? ""} ${KNOWN_TERMS} ${topicWords}`;
}

// deno-lint-ignore no-explicit-any
async function processSession(supabase: any, sessionId: string, groqApiKey: string) {
  // Kendi kendine idempotent: retry güvenliği için önce sil.
  await supabase.from("turns").delete().eq("session_id", sessionId);
  await supabase.from("pause_profile").delete().eq("session_id", sessionId);

  const { data: session } = await supabase
    .from("sessions")
    .select("id, user_id, mode, duration_sec, analysis_transcript, recording_started_at")
    .eq("id", sessionId)
    .single();
  if (!session) return { ok: false, reason: "session_not_found" };

  const analysisTranscript = session.analysis_transcript as { turnLog?: TurnLogEntry[] } | null;
  const turnLog = analysisTranscript?.turnLog ?? [];
  const recordingStartedAtMs = session.recording_started_at ? new Date(session.recording_started_at).getTime() : null;
  const durationSec: number = session.duration_sec ?? 0;

  if (turnLog.length === 0 || !recordingStartedAtMs) {
    await supabase.from("sessions").update({ measurement_status: "failed", measurement_error: "no_turn_log" }).eq("id", sessionId);
    return { ok: false, reason: "no_turn_log" };
  }
  const recStart: number = recordingStartedAtMs; // yukarıdaki guard'dan sonra artık kesin number

  // §10/§12.4 — çok kısa seans hiç ölçülmez, Groq'a hiç sorulmaz (kota tasarrufu).
  if (durationSec < MIN_DURATION_SEC) {
    await supabase.from("sessions").update({ measurement_status: "skipped" }).eq("id", sessionId);
    return { ok: true, skipped: "too_short" };
  }

  const { data: files } = await supabase.storage
    .from("session-audio")
    .list(sessionId, { sortBy: { column: "name", order: "asc" } });
  const chunkCount = files?.length ?? 0;
  if (chunkCount === 0) {
    await supabase.from("sessions").update({ measurement_status: "skipped" }).eq("id", sessionId);
    return { ok: true, skipped: "no_audio" };
  }

  const usageToday = await getGroqWhisperUsageToday(supabase);
  if (usageToday + chunkCount > GROQ_WHISPER_DAILY_CAP) {
    // Kota dolacak — 'pending' bırak (measurement_status DEĞİŞMEZ), job
    // 'failed' + kısa backoff'la retry'a düşer (üst seviyede ele alınıyor).
    return { ok: false, reason: "quota" };
  }

  const prompt = await buildWhisperPrompt(supabase, session.user_id);

  // Kullanıcının turnLog'daki GERÇEK (canlı ASR) metni — çapraz doğrulama
  // için (§3.2, MAX.md §11.3'ün istediği "iki bağımsız ASR").
  const realtimeUserText = turnLog
    .filter((e: TurnLogEntry) => e.speaker === "user")
    .map((e: TurnLogEntry) => e.text)
    .join(" ");

  // Her chunk'ı indir + Groq'a gönder, mutlak (seans-içi, saniye) zamana çevir.
  const allWords: AbsWord[] = [];
  let requestsUsed = 0;
  for (const file of files ?? []) {
    const path = `${sessionId}/${file.name}`;
    const { data: blob } = await supabase.storage.from("session-audio").download(path);
    if (!blob) continue;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const result = await transcribeChunk(groqApiKey, bytes, file.name, prompt);
    requestsUsed++;
    if (!result?.words?.length) continue;
    const chunkIndex = parseInt(file.name.replace(/\D/g, ""), 10) || 0;
    const chunkOffsetSec = (chunkIndex * CHUNK_MS) / 1000;
    const segments: WhisperSegment[] = (result.segments ?? []) as WhisperSegment[];

    const withAgreement = crossValidate(result.words, realtimeUserText);
    for (const w of withAgreement) {
      const word = w.word?.trim();
      if (!word) continue;
      const seg = segments.find((s) => w.start >= s.start && w.start < s.end);
      const segConf = seg ? segmentConfidence(seg) : 0; // segment bulunamadıysa güvenilmez kabul edilir
      const masked = segConf < 0.55 || !w.agreed;
      allWords.push({ w: word, start: chunkOffsetSec + w.start, end: chunkOffsetSec + w.end, masked });
    }
  }
  if (requestsUsed > 0) await incrementGroqWhisperUsage(supabase, requestsUsed);

  // Gerçek bir test seansında bulunan ciddi bir bulgu (2026-08-03): Whisper
  // uzun sessiz chunk'larda (kullanıcının Max'ı dinlediği ~60sn'lik
  // aralıklar) HALÜSİNASYON yapabiliyor — tamamen uydurma ama gerçekçi
  // görünen kelimeler üretiyor. §4.3'ün SADECE kelime-arası boşluğa
  // (TURN_GAP_MS) bakan segmentasyonu bunları GERÇEK birer "kullanıcı
  // turn'ü" sanıyordu (dünkü PART III'ün pencere-tabanlı algoritması bu
  // sorunu yaşamıyordu çünkü pencere DIŞINDAKİ kelimeleri zaten atıyordu).
  // Düzeltme: önce turnLog'dan GERÇEK "kullanıcının konuşması beklenen"
  // pencereleri çıkarılıyor (her user girdisi için [önceki girdi, bu
  // girdi) — tıpkı eski algoritmadaki gibi), ve yalnız bu pencerelere
  // düşen kelimeler işleniyor. Pencere DIŞINDAKİ kelimeler (ör. sessizlik
  // sırasında halüsine edilenler) TAMAMEN ATILIYOR — en yakın turn'e
  // ZORLA eklenmiyor (§8.8).
  const sortedLogForWindows = [...turnLog].sort((a, b) => a.ts - b.ts);
  interface ExpectedWindow {
    startSec: number;
    endSec: number;
  }
  const expectedUserWindows: ExpectedWindow[] = [];
  {
    let prevTsMs = recStart;
    for (const entry of sortedLogForWindows) {
      if (entry.speaker === "user") {
        expectedUserWindows.push({ startSec: (prevTsMs - recStart) / 1000, endSec: (entry.ts - recStart) / 1000 });
      }
      prevTsMs = entry.ts;
    }
  }
  const wordsInExpectedWindows = allWords.filter((w) => expectedUserWindows.some((win) => w.start >= win.startSec && w.start < win.endSec));

  // maskedWordRatio ve MIN_USER_WORDS kapısı artık YALNIZ pencere-içi
  // (gerçek) kelimelerden — hallüsine edilip zaten ATILAN kelimeler bu
  // hesaba hiç girmiyor (aksi halde oran/eşik yanlış ölçülürdü).
  const maskedInWindow = wordsInExpectedWindows.filter((w) => w.masked).length;
  const maskedWordRatio = wordsInExpectedWindows.length > 0 ? maskedInWindow / wordsInExpectedWindows.length : 0;

  // Gerçek kelime sayısı çok azsa (Whisper hiç kelime döndürmediyse ya da
  // seans aslında kısa konuşmaydıysa) — skip, failed DEĞİL (§10).
  if (wordsInExpectedWindows.length < MIN_USER_WORDS) {
    await supabase.from("sessions").update({ measurement_status: "skipped" }).eq("id", sessionId);
    return { ok: true, skipped: "too_few_words", words: wordsInExpectedWindows.length };
  }

  // §4.3 — turn segmentasyonu (yalnız yukarıdaki gerçek pencerelere düşen
  // kelimelerle): kelime aralarında TURN_GAP_MS+ sessizlik VEYA bu
  // boşlukta Max'ın gerçekten konuşmuş olması (turnLog'daki 'max'
  // olaylarından) yeni bir kullanıcı turn'ü başlatır.
  const maxEntries = turnLog.filter((e: TurnLogEntry) => e.speaker === "max").sort((a, b) => a.ts - b.ts);
  function maxSpokeInGap(startSec: number, endSec: number): boolean {
    const startMs = recStart + startSec * 1000;
    const endMs = recStart + endSec * 1000;
    return maxEntries.some((e: TurnLogEntry) => e.ts > startMs && e.ts < endMs);
  }

  const sortedWords = [...wordsInExpectedWindows].sort((a, b) => a.start - b.start);
  interface UserTurnGroup {
    words: AbsWord[];
  }
  const userGroups: UserTurnGroup[] = [];
  let current: AbsWord[] = [];
  for (let i = 0; i < sortedWords.length; i++) {
    current.push(sortedWords[i]);
    const next = sortedWords[i + 1];
    const gapSec = next ? next.start - sortedWords[i].end : Infinity;
    const gapMs = gapSec * 1000;
    const brokeByMax = next ? maxSpokeInGap(sortedWords[i].end, next.start) : false;
    if (gapMs >= TURN_GAP_MS || brokeByMax || !next) {
      userGroups.push({ words: current });
      current = [];
    }
  }

  // Max turn'leri: turnLog'daki ardışık 'max' girdileri TEK bir turn'e
  // birleştiriliyor (dünkü PART III'te bulunan gerçek bir sorun: her
  // transkript-parça olayı ayrı satır olunca 700+ anlamsız "max turn"
  // oluşuyordu — bkz. DESIGN-NOTES.md 2026-08-02/03 notu).
  const sortedLog = [...turnLog].sort((a, b) => a.ts - b.ts);
  interface MaxTurnGroup {
    startMs: number;
    endMs: number;
    text: string;
  }
  const maxGroups: MaxTurnGroup[] = [];
  let prevBoundaryMs = 0;
  let i = 0;
  while (i < sortedLog.length) {
    if (sortedLog[i].speaker !== "max") {
      prevBoundaryMs = Math.max(0, sortedLog[i].ts - recStart);
      i++;
      continue;
    }
    const texts: string[] = [];
    const groupStartMs = prevBoundaryMs;
    let groupEndMs = groupStartMs;
    while (i < sortedLog.length && sortedLog[i].speaker === "max") {
      texts.push(sortedLog[i].text);
      groupEndMs = Math.max(0, sortedLog[i].ts - recStart);
      i++;
    }
    maxGroups.push({ startMs: groupStartMs, endMs: groupEndMs, text: texts.join("") });
    prevBoundaryMs = groupEndMs;
  }

  interface TurnRow {
    idx: number;
    speaker: "user" | "max";
    startMs: number;
    endMs: number;
    text: string;
    words: AbsWord[];
  }
  const allTurns: TurnRow[] = [
    ...userGroups.map((g) => ({
      speaker: "user" as const,
      startMs: Math.round(g.words[0].start * 1000),
      endMs: Math.round(g.words[g.words.length - 1].end * 1000),
      text: g.words.map((w) => w.w).join(" "),
      words: g.words,
    })),
    ...maxGroups.map((g) => ({ speaker: "max" as const, startMs: g.startMs, endMs: g.endMs, text: g.text, words: [] })),
  ]
    .sort((a, b) => a.startMs - b.startMs)
    .map((t, idx) => ({ ...t, idx }));

  // Söylem belirteci/tereddüt/L1 sınıflandırması + POS-lite duraklama haritası
  // — yalnız kullanıcı turn'leri için, gerçek kelime-arası boşluklardan.
  const pauseBuckets = new Map<PosTag, number[]>();
  const turnsToInsert = allTurns.map((t: TurnRow) => {
    const isUser = t.speaker === "user";
    let pauseCount: number | null = null;
    let discourseMarkerCount: number | null = null;
    let hesitationCount: number | null = null;
    let l1FillerCount: number | null = null;
    let segConfMean: number | null = null;

    if (isUser && t.words.length > 0) {
      pauseCount = 0;
      discourseMarkerCount = 0;
      hesitationCount = 0;
      l1FillerCount = 0;
      for (let k = 0; k < t.words.length; k++) {
        const prevGapMs = k > 0 ? (t.words[k].start - t.words[k - 1].end) * 1000 : Infinity;
        if (prevGapMs >= 250) pauseCount++;
        const cls = classifyToken(t.words[k].w, prevGapMs, k === 0);
        if (cls === "discourse") discourseMarkerCount++;
        else if (cls === "hesitation") hesitationCount++;
        else if (cls === "l1") l1FillerCount++;

        // §6.3 — duraklama haritası: PAUSE_THRESHOLD_MS+ (400ms), maskeli
        // kelime atlanır (§6.3 verbatim kural).
        if (k > 0 && prevGapMs >= PAUSE_THRESHOLD_MS && !t.words[k].masked) {
          const tag = posLite(t.words[k].w, false);
          if (!pauseBuckets.has(tag)) pauseBuckets.set(tag, []);
          pauseBuckets.get(tag)!.push(prevGapMs);
        }
      }
      // Açık number[]: aksi halde TS diziyi (1|0)[] çıkarıyor ve reduce'un
      // toplamı (number) eleman tipine uymuyor.
      const confs: number[] = t.words.map((w) => (w.masked ? 0 : 1));
      segConfMean = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null;
    }

    return {
      session_id: sessionId,
      idx: t.idx,
      speaker: t.speaker,
      source: isUser ? "whisper" : "realtime",
      start_ms: t.startMs,
      end_ms: t.endMs,
      text: t.text,
      word_count: isUser ? t.words.length : t.text.split(/\s+/).filter(Boolean).length,
      words: isUser && t.words.length > 0 ? t.words.map((w) => ({ w: w.w, start_ms: Math.round(w.start * 1000), end_ms: Math.round(w.end * 1000), m: w.masked })) : null,
      mean_conf: segConfMean !== null ? Math.round(segConfMean * 1000) / 1000 : null,
      segment_conf: segConfMean !== null ? Math.round(segConfMean * 1000) / 1000 : null,
      pause_count: pauseCount,
      // Geriye uyum (§5.4): fillerCount = hesitation + l1 (discourse HARİÇ).
      filler_count: isUser ? (hesitationCount ?? 0) + (l1FillerCount ?? 0) : null,
      discourse_marker_count: discourseMarkerCount ?? 0,
      hesitation_count: hesitationCount ?? 0,
      l1_filler_count: l1FillerCount ?? 0,
      selfrepair_count: null, // güvenilir bir sinyal yok — uydurulmuyor
      // number|null: aşağıdaki döngü bunu dolduruyor. Açık yazılmazsa TS
      // alanı `null` literali sanıyor ve atama reddediliyor.
      latency_ms: null as number | null, // aşağıda ayrıca hesaplanıp güncelleniyor
    };
  });

  // latency_ms: bu user turn'ünden hemen önceki max turn'ünün bitişiyle farkı.
  for (let k = 0; k < turnsToInsert.length; k++) {
    if (turnsToInsert[k].speaker !== "user") continue;
    for (let j = k - 1; j >= 0; j--) {
      if (turnsToInsert[j].speaker === "max") {
        const gap = turnsToInsert[k].start_ms - turnsToInsert[j].end_ms;
        if (gap >= 0) turnsToInsert[k].latency_ms = gap;
        break;
      }
    }
  }

  if (turnsToInsert.length > 0) {
    const { error: insertError } = await supabase.from("turns").insert(turnsToInsert);
    if (insertError) {
      console.error("turns insert failed", JSON.stringify(insertError));
      await supabase.from("sessions").update({ measurement_status: "failed", measurement_error: "turns_insert_failed" }).eq("id", sessionId);
      return { ok: false, reason: "insert_failed" };
    }
  }

  // pause_profile — POS bazlı aggregation.
  if (pauseBuckets.size > 0) {
    const rows = [...pauseBuckets].map(([tag, gaps]) => ({
      user_id: session.user_id,
      session_id: sessionId,
      before_pos: tag,
      pause_count: gaps.length,
      mean_pause_ms: Math.round((gaps.reduce((a, b) => a + b, 0) / gaps.length) * 100) / 100,
      max_pause_ms: Math.round(Math.max(...gaps)),
    }));
    await supabase.from("pause_profile").upsert(rows, { onConflict: "user_id,session_id,before_pos" });
  }

  // §8 — error_instances/lexical_gaps'in turn_id'si session-end tarafından
  // hiç yazılmıyordu (o an turns boştu). Best-effort metin-örtüşme eşlemesi
  // — yanlış eşleşme riskinden kaçınmak için eşik altında NULL bırakılıyor.
  try {
    const userTurnsWithText = turnsToInsert.filter((t) => t.speaker === "user" && t.text.trim().length > 0);
    if (userTurnsWithText.length > 0) {
      const norm = (s: string) =>
        s
          .toLowerCase()
          .replace(/[^a-zäöüß0-9\s]/g, " ")
          .split(/\s+/)
          .filter(Boolean);
      const overlapScore = (a: string, b: string): number => {
        const wa = new Set(norm(a));
        const wb = new Set(norm(b));
        if (wa.size === 0 || wb.size === 0) return 0;
        let common = 0;
        for (const w of wa) if (wb.has(w)) common++;
        return common / Math.min(wa.size, wb.size);
      };
      const bestTurn = (text: string): { idx: number; startMs: number; endMs: number } | null => {
        let bestScore = 0;
        let best: { idx: number; startMs: number; endMs: number } | null = null;
        for (const t of userTurnsWithText) {
          const score = overlapScore(text, t.text);
          if (score > bestScore) {
            bestScore = score;
            best = { idx: t.idx, startMs: t.start_ms, endMs: t.end_ms };
          }
        }
        return bestScore >= 0.5 ? best : null;
      };

      const { data: insertedTurns } = await supabase.from("turns").select("id, idx").eq("session_id", sessionId);
      const idxToTurnId = new Map((insertedTurns ?? []).map((t: { id: number; idx: number }) => [t.idx, t.id]));

      const [{ data: errorRows }, { data: gapRows }] = await Promise.all([
        supabase.from("error_instances").select("id, utterance").eq("session_id", sessionId).is("turn_id", null),
        supabase.from("lexical_gaps").select("id, context_de").eq("session_id", sessionId).is("turn_id", null),
      ]);
      for (const row of errorRows ?? []) {
        const match = bestTurn(row.utterance);
        const turnId = match ? idxToTurnId.get(match.idx) : undefined;
        if (turnId) await supabase.from("error_instances").update({ turn_id: turnId }).eq("id", row.id);
      }
      for (const row of gapRows ?? []) {
        const match = bestTurn(row.context_de);
        const turnId = match ? idxToTurnId.get(match.idx) : undefined;
        if (turnId && match) {
          // §8 — audio_start_ms/audio_end_ms: turn'ün 1.5sn öncesi / 0.5sn
          // sonrası. audio_start_ms yoksa (eşleşme yok) oynat butonu HİÇ
          // gösterilmez — sahte zaman damgası asla (§8.8).
          await supabase
            .from("lexical_gaps")
            .update({ turn_id: turnId, audio_start_ms: Math.max(0, match.startMs - 1500), audio_end_ms: match.endMs + 500 })
            .eq("id", row.id);
        }
      }
    }
  } catch (err) {
    console.error("turn_id backfill failed (non-fatal)", err);
  }

  // §7 — gerçek metrik motoru + BANDS tabanlı skorlama.
  const metricsInput: TurnForMetrics[] = turnsToInsert.map((t) => ({
    speaker: t.speaker,
    startMs: t.start_ms,
    endMs: t.end_ms,
    words:
      t.speaker === "user" && t.words
        ? (t.words as { w: string; start_ms: number; end_ms: number }[]).map((w) => ({ w: w.w, start: w.start_ms / 1000, end: w.end_ms / 1000 }) as Word)
        : null,
    discourseMarkerCount: t.discourse_marker_count,
    hesitationCount: t.hesitation_count,
    l1FillerCount: t.l1_filler_count,
  }));
  const rawMetrics = computeRealMetrics(metricsInput, durationSec);

  const { data: profileRow } = await supabase.from("profiles").select("level_self_reported").eq("id", session.user_id).single();
  const { count: errorCount } = await supabase
    .from("error_instances")
    .select("id", { count: "exact", head: true })
    .eq("session_id", sessionId)
    .eq("disputed", false);
  const errorsPer100Words = rawMetrics && rawMetrics.userWords > 0 ? ((errorCount ?? 0) / rawMetrics.userWords) * 100 : null;

  const gatesPass = rawMetrics ? meetsReliabilityGates(durationSec, rawMetrics.userWords, maskedWordRatio) && session.mode !== "assessment" : false;

  const { data: existingSession } = await supabase.from("sessions").select("metrics").eq("id", sessionId).single();
  const mergedMetrics = { ...(existingSession?.metrics ?? {}), raw: rawMetrics, errorsPer100Words };

  const updatePayload: Record<string, unknown> = {
    metrics: mergedMetrics,
    asr_masked_ratio: Math.round(maskedWordRatio * 1000) / 1000,
    measurement_status: "complete",
  };

  if (gatesPass && rawMetrics) {
    const scores = computeScores({ ...rawMetrics, errorsPer100Words }, profileRow?.level_self_reported);
    if (Object.keys(scores).length > 0) {
      updatePayload.scores = scores;
      updatePayload.scoring_version = 2;
    }
  }
  // maskedWordRatio > 0.15 ise (§3.2): metrikler yazılır (yukarıda zaten
  // yazıldı) ama hata defteri buradan GÜNCELLENMEZ — zaten error_instances
  // Whisper'dan değil, session-end'in ayrı LLM geçişinden geliyor, bu
  // kural yapısal olarak zaten sağlanmış oluyor (bu fonksiyon hiç error
  // yazmıyor). Rapor tarafı asr_masked_ratio > 0.15 için Notice gösterir (TW6).

  await supabase.from("sessions").update(updatePayload).eq("id", sessionId);
  captureServerEvent(session.user_id, "measurement_completed", {
    masked_ratio: Math.round(maskedWordRatio * 1000) / 1000,
    scoring_version: (updatePayload.scoring_version as number | undefined) ?? 0,
  });

  // PART V "B2 — Eski/yeni kayıt kıyası" — tek bir chunk'ı (ortadaki) ayrı,
  // 7 günlük purge'ün DOKUNMADIĞI session-highlights bucket'ına kopyalar.
  // Best-effort: başarısız olursa sessizce atlanır.
  if (files && files.length > 0) {
    try {
      const middleFile = files[Math.floor(files.length / 2)];
      const { data: middleBlob } = await supabase.storage.from("session-audio").download(`${sessionId}/${middleFile.name}`);
      if (middleBlob) {
        const highlightKey = `${sessionId}/highlight.webm`;
        const { error: uploadError } = await supabase.storage
          .from("session-highlights")
          .upload(highlightKey, middleBlob, { contentType: "audio/webm", upsert: true });
        if (!uploadError) await supabase.from("sessions").update({ highlight_audio_key: highlightKey }).eq("id", sessionId);
      }
    } catch (err) {
      console.error("highlight copy failed (non-fatal)", err);
    }
  }

  return {
    ok: true,
    turns: turnsToInsert.length,
    words: wordsInExpectedWindows.length,
    wordsRaw: allWords.length, // filtreleme öncesi (hallüsine edilenler dahil) — teşhis amaçlı
    maskedWordRatio: Math.round(maskedWordRatio * 1000) / 1000,
    requestsUsed,
    scored: gatesPass,
  };
}

Deno.serve(withErrorReporting(async (req: Request) => {
  const preflightResponse = handleCorsPreflight(req);
  if (preflightResponse) return preflightResponse;

  const groqApiKey = Deno.env.get("GROQ_API_KEY");
  if (!groqApiKey) return jsonResponse({ ok: true, skipped: "no_api_key" });

  const supabase = getServiceClient();

  // job_queue'dan bekleyen işleri çek — 10dk'dan eski bir "running" kilidi
  // sahipsiz sayılır (çift işlemeyi engellemek için, §9.2).
  const { data: pendingJobs, error } = await supabase
    .from("job_queue")
    .select("id, payload, attempts, max_attempts")
    .eq("job_type", "transcribe_measure")
    .eq("status", "pending")
    .lte("next_run_at", new Date().toISOString())
    .limit(BATCH_LIMIT);

  if (error) return jsonResponse({ ok: false, error: error.message }, { status: 500 });
  if (!pendingJobs || pendingJobs.length === 0) return jsonResponse({ ok: true, processed: 0 });

  const results = [];
  for (const job of pendingJobs) {
    // Atomik claim: yalnız hâlâ 'pending' ise bu satırı 'running'e çeker.
    const { data: claimed } = await supabase
      .from("job_queue")
      .update({ status: "running", locked_at: new Date().toISOString() })
      .eq("id", job.id)
      .eq("status", "pending")
      .select("id");
    if (!claimed || claimed.length === 0) continue; // başka bir çalıştırma zaten aldı

    const sessionId = (job.payload as { sessionId?: string })?.sessionId;
    if (!sessionId) {
      await supabase.from("job_queue").update({ status: "failed", last_error: "no_sessionId" }).eq("id", job.id);
      continue;
    }

    try {
      const result = await processSession(supabase, sessionId, groqApiKey);
      results.push({ jobId: job.id, sessionId, ...result });
      if (result.ok) {
        await supabase.from("job_queue").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", job.id);
      } else if (result.reason === "quota") {
        // Kota dolmuş — ertesi güne ertelenir, kaybolmaz (§3.4). 'pending'e
        // geri döner (bu turda kilitlenmişti).
        const tomorrow = new Date();
        tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
        tomorrow.setUTCHours(0, 5, 0, 0);
        await supabase.from("job_queue").update({ status: "pending", next_run_at: tomorrow.toISOString(), locked_at: null }).eq("id", job.id);
      } else {
        // Exponential backoff (§9.2).
        const attempts = (job.attempts ?? 0) + 1;
        if (attempts >= (job.max_attempts ?? 3)) {
          await supabase.from("job_queue").update({ status: "failed", attempts, last_error: result.reason ?? "unknown" }).eq("id", job.id);
        } else {
          const nextRun = new Date(Date.now() + Math.pow(2, attempts) * 60_000);
          await supabase
            .from("job_queue")
            .update({ status: "pending", attempts, next_run_at: nextRun.toISOString(), last_error: result.reason ?? "unknown", locked_at: null })
            .eq("id", job.id);
        }
      }
    } catch (err) {
      const attempts = (job.attempts ?? 0) + 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error("processSession threw", sessionId, message);
      if (attempts >= (job.max_attempts ?? 3)) {
        await supabase.from("job_queue").update({ status: "failed", attempts, last_error: message }).eq("id", job.id);
        await supabase.from("sessions").update({ measurement_status: "failed", measurement_error: message }).eq("id", sessionId);
      } else {
        const nextRun = new Date(Date.now() + Math.pow(2, attempts) * 60_000);
        await supabase.from("job_queue").update({ status: "pending", attempts, next_run_at: nextRun.toISOString(), last_error: message, locked_at: null }).eq("id", job.id);
      }
      results.push({ jobId: job.id, sessionId, ok: false, error: message });
    }
  }

  return jsonResponse({ ok: true, processed: results.length, results });
}, "transcribe-measure"));
