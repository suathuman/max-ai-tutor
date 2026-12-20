// FUNDAMENT.md §1 (2026-08-03) — "Analiz güvenilirliği". session-end/index.ts'ten
// TAŞINDI: eskiden session-end'in senkron zincirinde (§1.1'in kaynağı olan
// DESIGN-NOTES şikayeti — "5 çağrının 2'si scores yazmadı") çalışıyordu, artık
// job_queue'dan (process-jobs, job_type='analyze_session') asenkron/retry'lı
// çağrılıyor — AUFLEGEN hızı bundan hiç etkilenmiyor.
//
// ⚠ Doc'un §1.3 varsayımından SAPMA (gerçek koda bakılarak bulundu, önemli):
// FUNDAMENT.md "7 bağımsız LLM çağrısını Promise.allSettled ile paralelleştir"
// diyor — ama gerçek implementasyon (bu dosya) 7 AYRI LLM çağrısı YAPMIYOR,
// TEK bir Gemini çağrısıyla tüm alanları (summary/facts/open_loop/errors/gaps/
// topics/scores/highlights) TEK bir JSON'da alıyor. Asıl paralelleştirilmesi
// gereken (ve asıl kırılganlığın kaynağı) bu JSON'ı 9 AYRI DB YAZI ADIMINA
// dağıtan, öncesinde HİÇ try/catch'siz sıralı `await` zinciriydi — bir adım
// patlarsa (ör. memories.insert ağ hatası) sonraki TÜM adımlar (skorlar dahil)
// hiç çalışmıyordu. Bu yüzden burada paralelleştirilen şey "9 yazı adımı",
// "7 LLM çağrısı" değil — ruh aynı (bağımsız işler artık birbirini
// düşürmüyor), mekanizma gerçek koda göre düzeltildi.
//
// ⚠ İkinci, kritik bir bulgu: 4 adım (hata profili/fosilleşme, konu/parlak-
// nokta, kalıp bankası, dolgu kelimesi) hepsi AYNI `sessions.metrics` jsonb
// kolonuna "oku-birleştir-yaz" yapıyordu. Bunları OLDUĞU GİBİ paralel
// çalıştırmak yeni bir bug yaratırdı: dört eşzamanlı "oku-birleştir-yaz"
// birbirinin yazdığını SESSİZCE EZERDİ (son yazan kazanır, kayıp veri) —
// doc'un "sadece Promise.allSettled'a sar" tavsiyesi bu payı görmüyor çünkü
// bu implementasyon detayını bilmiyordu. Çözüm: bu 4 adım artık sessions'a
// DOĞRUDAN yazmıyor, kendi metrics-yaması (patch) nesnesini DÖNÜYOR; TÜM
// paralel adımlar bittikten SONRA, TEK bir oku-birleştir-yaz ile hepsi
// birleştirilip yazılıyor. Yarış durumu yapısal olarak imkansız hale geldi.
import { buildCoachReport } from "./coach-report.ts";
import { buildExamReport } from "./exam-report.ts";
import { updateFrenchCourse } from "./french-course.ts";
import { callTextModel } from "./text-model.ts";
import { geminiTextKey } from "./gemini-usage.ts";

const PHRASE_STOPWORDS = new Set([
  "ich", "du", "er", "sie", "es", "wir", "ihr", "der", "die", "das",
  "ein", "eine", "einen", "einem", "einer", "zu", "dass", "ob", "wie",
  "und", "aber", "doch", "auch", "mir", "dir", "sich", "mich", "dich",
  "was", "wo", "wenn", "isch", "hesch", "hät", "am", "an", "in", "im",
]);

function phraseMatchesTranscript(target: string, userTextLower: string): boolean {
  const words = target
    .toLowerCase()
    .replace(/[.,!?;:„"…]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !PHRASE_STOPWORDS.has(w));
  if (words.length === 0) return false;
  const hits = words.filter((w) => userTextLower.includes(w)).length;
  return hits / words.length >= 0.6;
}

const DISCOURSE_MARKERS = [
  "also", "halt", "eigentlich", "weisch", "naja", "sozusagen", "quasi",
  "irgendwie", "schon", "eben", "gäll", "oder",
];
const TRUE_FILLERS = ["ähm", "ähh", "äh", "ehm", "öhm", "mhm"];
const L1_FILLERS_TR = ["yani", "işte", "şey", "falan", "hani"];

interface AnalysisResult {
  summary_de?: string;
  summary_tr?: string;
  new_facts?: { content_de: string; content_tr?: string; tags?: string[] }[];
  open_loop?: { description: string; question_de: string } | null;
  errors?: { utterance: string; correction: string; class_code: string }[];
  gaps?: {
    kind: "circumlocution" | "l1_insertion" | "long_search" | "abandoned" | "explicit_ask";
    attempted: string;
    target_de?: string;
    target_tr?: string;
    context_de: string;
    confidence: number;
  }[];
  topics?: string[];
  scores?: { fluency: number; grammar: number; vocabulary: number; comprehension: number };
  highlights?: { wins?: string[]; difficulty_note?: string | null };
  /** Hafıza bakımı (2026-10-08) — kısa kimlikler (F3, L2), bkz. memoryIndex. */
  outdated_facts?: string[];
  resolved_loops?: string[];
  blocked_topics?: { keywords?: string[]; reason?: string }[];
}

/** Analize gösterilen mevcut hafıza: kısa kimlik → gerçek satır id'si. */
interface MemoryIndex {
  facts: Map<string, string>;
  loops: Map<string, string>;
  prompt: string;
}

/**
 * Kök neden (2026-10-08, kullanıcı bildirdi — "hafızası yanlış dönüyor;
 * bir konuyu bir daha konuşmayalım demiştim, gene soruyor"):
 * analiz her seanstan yeni olgu EKLİYORDU ama mevcut hafızayı hiç
 * görmüyordu. Sonuç: "X ist so" ile "X ist nicht mehr so"
 * yan yana yaşadı, aynı olgu üç kez yazıldı, "reist nächste Woche
 * nach Athen" iki ay sonra hâlâ doğruydu, ve "bunu konuşmayalım" hiçbir
 * yere kaydedilmedi. Artık analiz mevcut olguları ve açık döngüleri kısa
 * kimliklerle görüyor ve neyin eskidiğini/kapandığını/engellendiğini
 * söylüyor (stepMemoryHygiene uyguluyor).
 */
async function loadMemoryIndex(supabase: SupabaseClient, userId: string): Promise<MemoryIndex> {
  const nowIso = new Date().toISOString();
  const [{ data: factRows }, { data: loopRows }] = await Promise.all([
    supabase
      .from("memories")
      .select("id, content, first_seen")
      .eq("user_id", userId)
      .eq("layer", "profile")
      .eq("user_hidden", false)
      .or(`expires_at.is.null,expires_at.gt.${nowIso}`)
      // EN YENİ 200 (eskiye göre sıralayıp limit koymak, hafıza büyüdükçe
      // tam da önemli olan yenileri analizin gözünden kaçırırdı).
      .order("first_seen", { ascending: false })
      .limit(200),
    supabase
      .from("open_loops")
      .select("id, question_de")
      .eq("user_id", userId)
      .eq("status", "open")
      .gt("expires_at", nowIso)
      .limit(60),
  ]);
  const facts = new Map<string, string>();
  const loops = new Map<string, string>();
  const factLines = ((factRows ?? []) as { id: string; content: string; first_seen: string }[]).reverse().map((f, i) => {
    facts.set(`F${i + 1}`, f.id);
    return `F${i + 1} (${f.first_seen.slice(0, 10)}): ${f.content}`;
  });
  const loopLines = ((loopRows ?? []) as { id: string; question_de: string }[]).map((l, i) => {
    loops.set(`L${i + 1}`, l.id);
    return `L${i + 1}: ${l.question_de}`;
  });
  const prompt = `BEKANNTE FAKTEN (Max' Gedächtnis, Datum = wann es erfahren wurde):
${factLines.join("\n") || "(keine)"}

OFFENE FRAGEN, die Max noch stellen will:
${loopLines.join("\n") || "(keine)"}`;
  return { facts, loops, prompt };
}

/**
 * Analizin hafıza kararlarını uygular. Olgular SİLİNMİYOR: expires_at=şimdi
 * ile kapanıyor (session-start ve /settings/memory süresi geçeni okumuyor),
 * yanlış bir karar DB'den geri alınabilsin. Döngüler 'closed'.
 * Engellenen konu profiles.settings.topic_blocklist'e ekleniyor — session-
 * start o anahtar kelimelerin geçtiği her hafıza cümlesini prompt'tan
 * ayıklıyor. Bu adım diğer adımlardan SONRA, sırayla çalışıyor: settings
 * jsonb'sine yazan başka adımlarla (stepTopicProfile) yarışmasın.
 */
async function stepMemoryHygiene(
  supabase: SupabaseClient,
  userId: string,
  parsed: AnalysisResult,
  index: MemoryIndex,
): Promise<StepResult> {
  try {
    const nowIso = new Date().toISOString();
    const factIds = [...new Set((parsed.outdated_facts ?? []).map((k) => index.facts.get(String(k).trim())).filter((x): x is string => Boolean(x)))];
    if (factIds.length > 0) {
      const { error } = await supabase.from("memories").update({ expires_at: nowIso }).in("id", factIds);
      if (error) return { ok: false, error: `memory_hygiene facts: ${error.message}` };
    }
    const loopIds = new Set((parsed.resolved_loops ?? []).map((k) => index.loops.get(String(k).trim())).filter((x): x is string => Boolean(x)));

    const keywords = [...new Set(
      (parsed.blocked_topics ?? [])
        .flatMap((b) => b.keywords ?? [])
        .map((k) => String(k).trim())
        .filter((k) => k.length >= 3 && k.length <= 40),
    )];
    if (keywords.length > 0) {
      const { data: prof } = await supabase.from("profiles").select("settings").eq("id", userId).single();
      const settings = (prof?.settings ?? {}) as { topic_blocklist?: string[]; [k: string]: unknown };
      const current = settings.topic_blocklist ?? [];
      const lowerCurrent = new Set(current.map((t) => t.toLowerCase()));
      const added = keywords.filter((k) => !lowerCurrent.has(k.toLowerCase()));
      if (added.length > 0) {
        const { error } = await supabase
          .from("profiles")
          .update({ settings: { ...settings, topic_blocklist: [...current, ...added] } })
          .eq("id", userId);
        if (error) return { ok: false, error: `memory_hygiene blocklist: ${error.message}` };
      }
      // O konuya değen açık döngüler de kapanıyor.
      const { data: openLoops } = await supabase
        .from("open_loops")
        .select("id, question_de, description")
        .eq("user_id", userId)
        .eq("status", "open");
      // Kelime başında eşleşme — session-start'taki blockedRe ile aynı kural.
      const kwRe = new RegExp(
        `(^|[^\\p{L}\\p{N}])(${keywords.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\p{L}{0,3}(?![\\p{L}\\p{N}])`,
        "iu",
      );
      for (const l of (openLoops ?? []) as { id: string; question_de: string; description: string }[]) {
        if (kwRe.test(`${l.question_de} ${l.description}`)) loopIds.add(l.id);
      }
    }
    if (loopIds.size > 0) {
      const { error } = await supabase
        .from("open_loops")
        .update({ status: "closed", resolution: "analysis: beantwortet, überholt oder blockiert" })
        .in("id", [...loopIds]);
      if (error) return { ok: false, error: `memory_hygiene loops: ${error.message}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `memory_hygiene threw: ${err}` };
  }
}

const MIN_TRANSCRIPT_LEN = 60; // bundan kısa transkriptler analiz için anlamsız (§8.8 — boşa veri üretme)
// Kök neden bulundu (2026-07-30, kullanıcı bildirdi — /progress'te 4 sıfır
// skor): MIN_TRANSCRIPT_LEN yalnız TOPLAM karakter sayısına bakıyordu —
// gerçek bir vakada (13sn'lik seans, kullanıcı hiç konuşmadan AUFLEGEN'e
// bastı) Max'ın açılış repliği tek başına bu eşiği geçti (292 > 60), analiz
// çalıştı, LLM dürüstçe "değerlendirilecek kullanıcı konuşması yok" anlamına
// gelen boş bir sonuç döndü — bu yüzden GERÇEK kullanıcı konuşması da ayrıca
// kontrol ediliyor (MIN_USER_WORDS).
const MIN_USER_WORDS = 5;

function countUserWords(transcript: string): number {
  return transcript
    .split("\n")
    .filter((l) => l.startsWith("Suat:"))
    .join(" ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const jsonText = fenced ? fenced[1] : trimmed;
  return JSON.parse(jsonText);
}

/** Paralel adımların ortak dönüş şekli — hepsi kendi try/catch'i içinde
 *  çalışır, birbirini asla düşürmez (§1.3 "allSettled: biri patlarsa
 *  diğerleri yazılır"). `metricsPatch` doluysa, TÜM adımlar bittikten
 *  sonra TEK bir sessions.metrics yazımına (yarış durumu olmadan) girer. */
interface StepResult {
  ok: boolean;
  error?: string;
  metricsPatch?: Record<string, unknown>;
}

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;

async function stepSummaryMemory(supabase: SupabaseClient, userId: string, sessionId: string, parsed: AnalysisResult): Promise<StepResult> {
  if (!parsed.summary_de) return { ok: true };
  try {
    const { error } = await supabase.from("memories").insert({
      user_id: userId,
      layer: "episodic",
      content: parsed.summary_de,
      content_tr: parsed.summary_tr ?? null,
      source_session: sessionId,
      importance: 3,
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    });
    if (error) return { ok: false, error: `summary_memory: ${error.message}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `summary_memory threw: ${err}` };
  }
}

async function stepNewFactsMemory(supabase: SupabaseClient, userId: string, sessionId: string, parsed: AnalysisResult): Promise<StepResult> {
  if (!parsed.new_facts?.length) return { ok: true };
  try {
    const { error } = await supabase.from("memories").insert(
      parsed.new_facts.slice(0, 5).map((f) => ({
        user_id: userId,
        layer: "profile",
        content: f.content_de,
        content_tr: f.content_tr ?? null,
        source_session: sessionId,
        importance: 3,
        tags: f.tags ?? [],
      })),
    );
    if (error) return { ok: false, error: `new_facts: ${error.message}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `new_facts threw: ${err}` };
  }
}

// Kök neden (2026-09-06, kullanıcı bildirdi — "her sohbette hep aynı
// şeyleri soruyor"): asıl tekrar hatası session-start'taki seçimdeydi
// (düzeltildi), ama ikinci bir kaynak burasıydı. Aynı çözülmemiş konu
// (Meta mektubu) her seansta YENİ bir açık döngü doğuruyordu — altı
// döngüden üçü aynı şeyi soruyordu. Rotasyon bile bunu kurtaramaz:
// üç farklı satır, tek bir konu.
//
// Gömme (embedding) tabanlı benzerlik yok bu projede; basit ve dürüst bir
// yaklaşım kullanılıyor: anlam taşıyan kelimelerin örtüşmesi. Eşiğin
// üstündeyse yeni döngü açılmıyor — eski döngü zaten sorulacak.
const LOOP_STOPWORDS = new Set([
  "hast", "hat", "du", "dein", "deine", "deinem", "deiner", "eigentlich",
  "schon", "denn", "noch", "mal", "was", "wie", "wann", "warum", "gibt",
  "der", "die", "das", "den", "dem", "ein", "eine", "einen", "und", "oder",
  "mit", "von", "für", "auf", "aus", "bei", "nach", "zum", "zur", "ist",
  "sich", "es", "sie", "er", "ich", "wir", "neuigkeiten", "inzwischen",
]);

function loopKeywords(q: string): Set<string> {
  return new Set(
    q
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 3 && !LOOP_STOPWORDS.has(w)),
  );
}

function loopsOverlap(a: string, b: string): boolean {
  const ka = loopKeywords(a);
  const kb = loopKeywords(b);
  if (ka.size === 0 || kb.size === 0) return false;
  let hits = 0;
  for (const w of ka) if (kb.has(w)) hits++;
  // Küçük olanın yarısından fazlası ortaksa aynı konu sayılıyor.
  return hits / Math.min(ka.size, kb.size) >= 0.5;
}

async function stepOpenLoop(supabase: SupabaseClient, userId: string, sessionId: string, parsed: AnalysisResult): Promise<StepResult> {
  if (!parsed.open_loop?.question_de) return { ok: true };
  try {
    const { data: existing } = await supabase
      .from("open_loops")
      .select("question_de")
      .eq("user_id", userId)
      .eq("status", "open")
      .gt("expires_at", new Date().toISOString());
    const duplicate = (existing ?? []).some((r: { question_de: string }) =>
      loopsOverlap(r.question_de, parsed.open_loop!.question_de),
    );
    if (duplicate) return { ok: true }; // aynı konu zaten açık, ikincisini açma

    const { error } = await supabase.from("open_loops").insert({
      user_id: userId,
      description: parsed.open_loop.description ?? parsed.open_loop.question_de,
      question_de: parsed.open_loop.question_de,
      opened_session: sessionId,
      expires_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
    });
    if (error) return { ok: false, error: `open_loop: ${error.message}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `open_loop threw: ${err}` };
  }
}

async function stepErrorsAndProfile(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string,
  parsed: AnalysisResult,
  validCodes: Set<string>,
  classInfoByCode: Map<string, { label_tr: string; explanation_tr: string }>,
  getL1Weight: (code: string) => number,
): Promise<StepResult> {
  const validErrors = (parsed.errors ?? []).filter((e) => validCodes.has(e.class_code)).slice(0, 8);
  if (validErrors.length === 0) return { ok: true };
  try {
    const { error: insertError } = await supabase.from("error_instances").insert(
      validErrors.map((e) => ({
        user_id: userId,
        session_id: sessionId,
        class_code: e.class_code,
        utterance: e.utterance,
        correction: e.correction,
        asr_confidence: 0.9,
        severity: 2,
        was_recast: true,
      })),
    );
    if (insertError) return { ok: false, error: `error_instances: ${insertError.message}` };

    const counts = new Map<string, number>();
    for (const e of validErrors) counts.set(e.class_code, (counts.get(e.class_code) ?? 0) + 1);
    const codes = [...counts.keys()];
    const { data: existing } = await supabase
      .from("error_profile")
      .select("class_code, total_count, first_seen, status, fossilization_flagged_at, explicit_teaching_count")
      .eq("user_id", userId)
      .in("class_code", codes);
    // `new Map(rows.map(r => [k, r]))` deseninde TS demeti dizi olarak
    // çıkarıyor ve değer tipi `{}` oluyor — sonra r.total_count vb.
    // erişimleri patlıyor. Jenerik açık yazılınca çözülüyor.
    type ErrorProfileRow = {
      class_code: string;
      total_count: number;
      first_seen: string;
      status: string | null;
      fossilization_flagged_at: string | null;
      explicit_teaching_count: number;
    };
    const existingMap: Map<string, ErrorProfileRow> = new Map(
      ((existing ?? []) as ErrorProfileRow[]).map((r) => [r.class_code, r]),
    );

    const now = new Date();
    const d14 = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString();
    const d28 = new Date(now.getTime() - 28 * 24 * 60 * 60 * 1000).toISOString();
    const ninetyDaysAgo = now.getTime() - 90 * 24 * 60 * 60 * 1000;

    let fossilizationPayload: {
      classCode: string;
      labelTr: string;
      explanationTr: string;
      example: { utterance: string; correction: string };
    } | null = null;

    const upsertRows = [];
    for (const code of codes) {
      const prior = existingMap.get(code);
      const totalCount = (prior?.total_count ?? 0) + (counts.get(code) ?? 0);
      const firstSeen = prior?.first_seen ?? now.toISOString();

      const [{ count: last14dCount }, { count: prev14dCount }] = await Promise.all([
        supabase
          .from("error_instances")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("class_code", code)
          .gte("created_at", d14),
        supabase
          .from("error_instances")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("class_code", code)
          .gte("created_at", d28)
          .lt("created_at", d14),
      ]);

      let status = "new";
      if (totalCount >= 3) {
        if ((last14dCount ?? 0) === 0) status = "resolved";
        else if ((last14dCount ?? 0) < (prev14dCount ?? 0)) status = "improving";
        else status = "recurring";
      }

      const explicitTeachingCount = prior?.explicit_teaching_count ?? 0;
      const meetsFossilization =
        status === "recurring" &&
        new Date(firstSeen).getTime() < ninetyDaysAgo &&
        (last14dCount ?? 0) >= 3 &&
        (prev14dCount ?? 0) >= 3 &&
        totalCount >= 15;

      const fossilizationFlaggedAt = meetsFossilization ? (prior?.fossilization_flagged_at ?? now.toISOString()) : null;

      if (!fossilizationPayload && fossilizationFlaggedAt && explicitTeachingCount < 3) {
        const info = classInfoByCode.get(code);
        const example = validErrors.find((e) => e.class_code === code);
        if (info && example) {
          fossilizationPayload = {
            classCode: code,
            labelTr: info.label_tr,
            explanationTr: info.explanation_tr,
            example: { utterance: example.utterance, correction: example.correction },
          };
        }
      }

      upsertRows.push({
        user_id: userId,
        class_code: code,
        total_count: totalCount,
        last_14d_count: last14dCount ?? 0,
        prev_14d_count: prev14dCount ?? 0,
        first_seen: firstSeen,
        last_seen: now.toISOString(),
        status,
        fossilization_flagged_at: fossilizationFlaggedAt,
        explicit_teaching_count: fossilizationPayload?.classCode === code ? explicitTeachingCount + 1 : explicitTeachingCount,
        targeting_priority: status === "recurring" ? Math.min(5, ((last14dCount ?? 0) / 2) * getL1Weight(code)) : 0,
      });
    }

    const { error: upsertError } = await supabase.from("error_profile").upsert(upsertRows, { onConflict: "user_id,class_code" });
    if (upsertError) return { ok: false, error: `error_profile: ${JSON.stringify(upsertError)}` };

    return { ok: true, metricsPatch: fossilizationPayload ? { fossilization: fossilizationPayload } : undefined };
  } catch (err) {
    return { ok: false, error: `errors_and_profile threw: ${err}` };
  }
}

async function stepGapsAndSrs(supabase: SupabaseClient, userId: string, sessionId: string, parsed: AnalysisResult): Promise<StepResult> {
  const validGaps = (parsed.gaps ?? []).filter((g) => g.attempted && g.context_de).slice(0, 6);
  if (validGaps.length === 0) return { ok: true };
  try {
    const srsInserts = validGaps
      .filter((g) => g.confidence >= 0.7 && g.target_de)
      .map((g) => ({
        user_id: userId,
        item_type: "lexeme",
        target: g.target_de!,
        gloss_tr: g.target_tr ?? g.attempted,
        example_de: g.context_de,
        cefr_band: "B1",
        origin: "user_gap",
        origin_session: sessionId,
      }));
    let srsIdByTerm = new Map<string, string>();
    if (srsInserts.length > 0) {
      const { data: srsRows, error: srsError } = await supabase.from("srs_items").insert(srsInserts).select("id, target");
      if (srsError) return { ok: false, error: `srs_items: ${srsError.message}` };
      srsIdByTerm = new Map((srsRows ?? []).map((r: { id: string; target: string }) => [r.target, r.id]));
    }
    const { error: gapsError } = await supabase.from("lexical_gaps").insert(
      validGaps.map((g) => ({
        user_id: userId,
        session_id: sessionId,
        kind: g.kind,
        attempted: g.attempted,
        target_de: g.target_de ?? null,
        target_tr: g.target_tr ?? null,
        context_de: g.context_de,
        confidence: g.confidence,
        srs_item_id: g.target_de ? (srsIdByTerm.get(g.target_de) ?? null) : null,
      })),
    );
    if (gapsError) return { ok: false, error: `lexical_gaps: ${gapsError.message}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `gaps_and_srs threw: ${err}` };
  }
}

async function stepScoresAndTopicsHighlights(supabase: SupabaseClient, sessionId: string, parsed: AnalysisResult): Promise<StepResult> {
  try {
    if (parsed.scores) {
      // llm_impression kendi ayrı kolonu — sessions.metrics'e dokunmuyor,
      // bu yüzden diğer paralel adımlarla YARIŞMIYOR, doğrudan yazılabilir.
      const { error } = await supabase
        .from("sessions")
        .update({ llm_impression: { scores: parsed.scores, source: "gemini-flash-holistic" } })
        .eq("id", sessionId);
      if (error) return { ok: false, error: `llm_impression: ${JSON.stringify(error)}` };
    }
    const metricsPatch =
      parsed.topics?.length || parsed.highlights
        ? { topics: parsed.topics ?? [], highlights: parsed.highlights ?? null }
        : undefined;
    return { ok: true, metricsPatch };
  } catch (err) {
    return { ok: false, error: `scores_and_topics threw: ${err}` };
  }
}

async function stepTopicProfile(supabase: SupabaseClient, userId: string, parsed: AnalysisResult): Promise<StepResult> {
  if (!parsed.topics?.length || !parsed.scores) return { ok: true };
  try {
    const sessionScore = Object.values(parsed.scores).reduce((a, b) => a + b, 0) / Object.values(parsed.scores).length;
    const topics = [...new Set(parsed.topics.map((t) => t.toLowerCase().trim()).filter(Boolean))].slice(0, 5);
    const { data: existingTopics } = await supabase
      .from("topic_profile")
      .select("topic, session_count, depth_score")
      .eq("user_id", userId)
      .in("topic", topics);
    type TopicRow = { topic: string; session_count: number; depth_score: number | null };
    const existingTopicMap: Map<string, TopicRow> = new Map(
      ((existingTopics ?? []) as TopicRow[]).map((r) => [r.topic, r]),
    );
    const { error } = await supabase.from("topic_profile").upsert(
      topics.map((topic) => {
        const prior = existingTopicMap.get(topic);
        const priorCount = prior?.session_count ?? 0;
        const priorScore = prior?.depth_score ?? sessionScore;
        return {
          user_id: userId,
          topic,
          session_count: priorCount + 1,
          depth_score: (priorScore * priorCount + sessionScore) / (priorCount + 1),
          last_seen: new Date().toISOString(),
        };
      }),
      { onConflict: "user_id,topic" },
    );
    if (error) return { ok: false, error: `topic_profile: ${error.message}` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: `topic_profile threw: ${err}` };
  }
}

async function stepPhraseBank(supabase: SupabaseClient, userId: string, sessionId: string, transcript: string, parsed: AnalysisResult): Promise<StepResult> {
  try {
    const { data: sessionRow } = await supabase.from("sessions").select("started_at").eq("id", sessionId).single();
    const cutoff = sessionRow?.started_at ?? new Date().toISOString();
    const { data: candidatePhrases } = await supabase
      .from("srs_items")
      .select("id, target, distinct_contexts, productions, first_production")
      .eq("user_id", userId)
      .in("item_type", ["phrase", "collocation", "structure"])
      .neq("state", "mastered")
      .lte("due_at", cutoff)
      .order("due_at", { ascending: true })
      .limit(6);

    const userTextLower = transcript
      .split("\n")
      .filter((l) => l.startsWith("Suat:"))
      .join(" ")
      .toLowerCase();
    const sessionTopics = (parsed.topics ?? []).map((t) => t.toLowerCase().trim()).filter(Boolean);
    const newlyActive: string[] = [];

    for (const item of candidatePhrases ?? []) {
      if (!phraseMatchesTranscript(item.target, userTextLower)) continue;
      const existingContexts: string[] = Array.isArray(item.distinct_contexts) ? item.distinct_contexts : [];
      const mergedContexts = Array.from(new Set([...existingContexts, ...sessionTopics]));
      const crossedThreshold = mergedContexts.length >= 3 && existingContexts.length < 3;
      await supabase
        .from("srs_items")
        .update({
          distinct_contexts: mergedContexts,
          productions: (item.productions ?? 0) + 1,
          first_production: item.first_production ?? new Date().toISOString(),
          ...(mergedContexts.length >= 3 ? { state: "active" } : {}),
        })
        .eq("id", item.id);
      if (crossedThreshold) newlyActive.push(item.target);
    }

    return { ok: true, metricsPatch: newlyActive.length > 0 ? { newlyActivePhrases: newlyActive } : undefined };
  } catch (err) {
    return { ok: false, error: `phrase_bank threw: ${err}` };
  }
}

// Kullanıcı isteği (2026-09-02) — her sohbetten sonra 15 kelimelik öneri
// listesi + detaylı gramer raporu. Kendi (ikinci) Gemini çağrısını yapıyor,
// gerekçesi coach-report.ts'in başında. Diğer 9 adım gibi kendi try/catch'i
// içinde: bu adım patlarsa skorlar/hatalar yine de yazılır.
async function stepCoachReport(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string,
  transcript: string,
  parsed: AnalysisResult,
  classInfoByCode: Map<string, { label_de?: string; label_tr?: string; explanation_tr?: string }>,
): Promise<StepResult> {
  try {
    // Almanca OLMAYAN sözlü provalarda (Englisch/Französisch) atlanıyor:
    // koç prompt'u Almanca kelime yükseltmesi ve Almanca gramer raporu
    // üretmek üzere yazılmış — Fransızca bir transkriptten "daha iyi
    // Almanca karşılık" çıkarmaya çalışmak çöp üretirdi. Almanca sınav
    // seansları DAHİL, orada rapor gayet anlamlı (akademik kayıt).
    const { data: session } = await supabase
      .from("sessions")
      .select("mode, metrics")
      .eq("id", sessionId)
      .single();
    if (session?.mode === "assessment") {
      const subjectCode = (session?.metrics as { exam_subject?: string } | null)?.exam_subject;
      if (subjectCode) {
        const { data: subject } = await supabase
          .from("exam_subjects")
          .select("exam_language")
          .eq("code", subjectCode)
          .maybeSingle();
        if (subject && subject.exam_language !== "de") return { ok: true };
      }
    }
    const result = await buildCoachReport(supabase, userId, sessionId, transcript, {
      errors: parsed.errors ?? [],
      gaps: (parsed.gaps ?? []).map((g) => ({ attempted: g.attempted, target_de: g.target_de, context_de: g.context_de })),
      topics: parsed.topics ?? [],
      classInfoByCode,
    });
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  } catch (err) {
    return { ok: false, error: `coach_report threw: ${err}` };
  }
}

// Kullanıcı isteği (2026-09-02) — sözlü prova değerlendirmesi. YALNIZ
// mode='assessment' seanslarda çalışır (ders kodu session-start tarafından
// sessions.metrics.exam_subject'e yazılıyor); normal sohbetlerde hemen
// çıkar, ekstra maliyet yok.
async function stepExamReport(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string,
  transcript: string,
): Promise<StepResult> {
  try {
    const { data: session } = await supabase
      .from("sessions")
      .select("mode, metrics")
      .eq("id", sessionId)
      .single();
    if (session?.mode !== "assessment") return { ok: true };
    const meta = session?.metrics as
      | {
          exam_subject?: string;
          exam_topic?: string | null;
          exam_material_id?: string | null;
          exam_subtopic?: string | null;
          exam_kind?: string | null;
          exam_concepts?: string[];
          exam_units?: string[];
          exam_unit_results?: { unitId: string; status: string; nr?: number }[];
          exam_punkte?: string[];
          exam_gesamt?: { start: string; topics: string[]; unread: string[]; fragen: string[] };
        }
      | null;
    const subjectCode = meta?.exam_subject;
    if (!subjectCode) return { ok: false, error: "exam_report: seansta exam_subject yok" };
    const result = await buildExamReport(
      supabase,
      userId,
      sessionId,
      subjectCode,
      transcript,
      meta?.exam_topic ?? null,
      meta?.exam_material_id ?? null,
      {
        subtopicId: meta?.exam_subtopic ?? null,
        kind: meta?.exam_kind ?? null,
        conceptIds: meta?.exam_concepts ?? [],
        unitIds: meta?.exam_units ?? [],
        unitResults: meta?.exam_unit_results ?? [],
        punkte: meta?.exam_punkte ?? null,
        gesamt: meta?.exam_gesamt ?? null,
      },
    );
    return result.ok ? { ok: true } : { ok: false, error: result.error };
  } catch (err) {
    return { ok: false, error: `exam_report threw: ${err}` };
  }
}

function stepFillerMetrics(transcript: string): StepResult {
  try {
    const userWords = transcript
      .split("\n")
      .filter((l) => l.startsWith("Suat:"))
      .join(" ")
      .toLowerCase()
      .replace(/[.,!?;:„"…]/g, "")
      .split(/\s+/)
      .filter(Boolean);
    if (userWords.length < 20) return { ok: true };
    const countMatches = (list: string[]) => userWords.filter((w) => list.includes(w)).length;
    const fillerMetrics = {
      discourseMarkerPer100: Math.round((countMatches(DISCOURSE_MARKERS) / userWords.length) * 100),
      hesitationPer100: Math.round((countMatches(TRUE_FILLERS) / userWords.length) * 100),
      l1FillerPer100: Math.round((countMatches(L1_FILLERS_TR) / userWords.length) * 100),
    };
    return { ok: true, metricsPatch: { fillerMetrics } };
  } catch (err) {
    return { ok: false, error: `filler_metrics threw: ${err}` };
  }
}

export interface AnalyzeSessionResult {
  status: "complete" | "partial" | "failed" | "skipped";
  skippedReason?: string;
  stepErrors: string[];
  durationMs: number;
}

export async function analyzeSession(
  supabase: SupabaseClient,
  sessionId: string,
  userId: string,
  transcript: string,
): Promise<AnalyzeSessionResult> {
  const startedAt = Date.now();
  const apiKey = geminiTextKey();
  if (!apiKey) return { status: "skipped", skippedReason: "no_api_key", stepErrors: [], durationMs: Date.now() - startedAt };
  if (transcript.trim().length < MIN_TRANSCRIPT_LEN) {
    return { status: "skipped", skippedReason: "transcript_too_short", stepErrors: [], durationMs: Date.now() - startedAt };
  }
  if (countUserWords(transcript) < MIN_USER_WORDS) {
    return { status: "skipped", skippedReason: "no_user_speech", stepErrors: [], durationMs: Date.now() - startedAt };
  }

  // Kullanıcı isteği (2026-09-04) — Fransızca/İngilizce modları geldi.
  // KRİTİK: aşağıdaki adımların çoğu ALMANCAYA ÖZGÜ. error_classes Almanca
  // dilbilgisi taksonomisi; sessions.scores /progress'teki Almanca seviye
  // merdivenini besliyor; phrase bank ve dolgu kelimesi listeleri Almanca.
  // Fransızca bir seansı bunlara yazmak kullanıcının aylardır biriken
  // GERÇEK Almanca profilini bozardı (haftalık odak yanlış sınıfı seçer,
  // fosilleşme alarmı yanlış çalar, skor grafiği anlamsızlaşır).
  // Almanca olmayan seanslarda yalnız dilden bağımsız adımlar (özet,
  // olgular, açık döngü) ve dile duyarlı koç raporu çalışıyor.
  const { data: sessionRow } = await supabase
    .from("sessions")
    .select("language_mode")
    .eq("id", sessionId)
    .single();
  const languageMode: string = sessionRow?.language_mode ?? "de-CH";
  const isGerman = languageMode.startsWith("de");

  const { data: errorClassRows } = await supabase
    .from("error_classes")
    .select("code, label_de, label_tr, explanation_tr, l1_weight")
    .neq("category", "PRONUNCIATION");
  const validCodes: Set<string> = new Set(((errorClassRows ?? []) as { code: string }[]).map((r) => r.code));
  const codeList = (errorClassRows ?? []).map((r: { code: string; label_de: string }) => `${r.code} (${r.label_de})`).join(", ");
  type ClassInfoRow = { code: string; label_de: string; label_tr: string; explanation_tr: string };
  const classInfoByCode: Map<string, ClassInfoRow> = new Map(
    ((errorClassRows ?? []) as ClassInfoRow[]).map((r) => [r.code, r]),
  );
  const fallbackWeightByCode: Map<string, number> = new Map(
    ((errorClassRows ?? []) as { code: string; l1_weight: string }[]).map((r) => [r.code, Number(r.l1_weight)]),
  );
  const { data: profileRow } = await supabase.from("profiles").select("native_language, target_language").eq("id", userId).single();
  const nativeLanguage = profileRow?.native_language ?? "tr";
  // SPRACHEN.md §9.4: de-CH'nin ayrı bir hata taksonomisi yok ve olmayacak
  // (standart yazım yok, ASR güvenilmez). error_classes/error_class_weights
  // satırları hep 'de' (temel Almanca dilbilgisi taksonomisi, Mundart'ta da
  // aynı kategoriler geçerli — sadece ölçüm güvenilirliği düşük, bkz.
  // dialect_measurement ayarı). Bu yüzden ağırlık okumada 'de-CH' → 'de'ye
  // normalize ediliyor; mevcut de-CH kullanıcısının targeting_priority'sini
  // aniden 1.0'a düşürmemek için (SPRACHEN.md §9.3'ün 3 parametreli
  // getL1Weight'i BİREBİR uygulanırsa bu regresyon olurdu — bkz. DESIGN-NOTES).
  const taxonomyLanguage = (profileRow?.target_language ?? "de").split("-")[0];
  const { data: weightRows } = await supabase
    .from("error_class_weights")
    .select("class_code, l1_weight")
    .eq("native_language", nativeLanguage)
    .eq("target_language", taxonomyLanguage);
  const specificWeightByCode: Map<string, number> = new Map(
    ((weightRows ?? []) as { class_code: string; l1_weight: string }[]).map((r) => [r.class_code, Number(r.l1_weight)]),
  );
  function getL1Weight(code: string): number {
    return specificWeightByCode.get(code) ?? fallbackWeightByCode.get(code) ?? 1.0;
  }

  const memoryIndex = await loadMemoryIndex(supabase, userId);

  const LANG_LABEL: Record<string, string> = { fr: "Französisch", en: "Englisch" };
  const sessionLanguageName = LANG_LABEL[languageMode] ?? "Deutsch";
  const analysisPrompt = `Du analysierst das Transkript eines ${sessionLanguageName}-Übungsgesprächs zwischen "Max" (KI-Gesprächspartner) und "Suat" (Muttersprache Türkisch). Extrahiere strukturierte Daten als JSON, exakt in diesem Format:

{
  "summary_de": "1-2 Sätze auf Deutsch: worüber wurde gesprochen (für Max' Gedächtnis, nicht für Suat sichtbar)",
  "summary_tr": "aynı özet ama TÜRKÇE, 2-3 cümle — bu kullanıcıya raporda gösterilecek, sohbetin kendisi hakkında (dil hakkında değil)",
  "new_facts": [{"content_de": "neue Tatsache über Suat, 1 Satz, Deutsch", "content_tr": "gleiche Tatsache auf Türkisch", "tags": ["kategorie"]}],
  "open_loop": {"description": "kurz, wofür", "question_de": "konkrete Frage, die Max nächstes Mal stellen kann"} oder null wenn nichts offen ist,
  "errors": [{"utterance": "was Suat genau gesagt hat (der fehlerhafte Teil)", "correction": "die korrekte Form", "class_code": "EIN CODE AUS DER LISTE"}],
  "gaps": [{"kind": "circumlocution|l1_insertion|long_search|abandoned|explicit_ask", "attempted": "was er umschrieben/auf Türkisch eingeschoben/abgebrochen hat", "target_de": "das Wort, das er eigentlich meinte", "target_tr": "türkische Entsprechung", "context_de": "der Satz drumherum", "confidence": 0.0-1.0}],
  "topics": ["kurze Themen-Stichworte, z.B. business, angeln, lehrstelle — max 5"],
  "scores": {"fluency": 0-100, "grammar": 0-100, "vocabulary": 0-100, "comprehension": 0-100},
  "highlights": {"wins": ["ein bis zwei konkrete gute Formulierungen, WÖRTLICH aus Suats eigenen Sätzen"], "difficulty_note": "ein Satz warum es heute schwerer/leichter war, oder null"},
  "outdated_facts": ["F3"],
  "resolved_loops": ["L2"],
  "blocked_topics": [{"keywords": ["Name oder Stichwort"], "reason": "kurz, was er gesagt hat"}]
}

Regeln:
- new_facts: NUR Fakten, die SUAT SELBST über sich/sein Leben gesagt hat — NIEMALS etwas, das nur Max angenommen, vermutet oder gesagt hat, auch wenn Suat nicht widersprochen hat. Bei Unsicherheit (z.B. wer eine Person ist — Freundin, Tochter, Schwester?) lieber WEGLASSEN als raten. Nicht wirklich neue Dinge (schon offensichtlicher Small Talk) auch weglassen. NICHTS, was unter BEKANNTE FAKTEN schon steht — auch nicht umformuliert. Ändert sich ein bekannter Fakt, schreib den NEUEN Stand als new_fact und setz den alten in outdated_facts. Leeres Array wenn nichts Neues und Sicheres.
- outdated_facts: Kennungen (F…) aus BEKANNTE FAKTEN, die laut diesem Gespräch NICHT MEHR stimmen (Suat hat Neues gesagt, das ihnen widerspricht) oder rein zeitgebunden und jetzt vorbei sind ("reist nächste Woche…", "hat heute nichts gegessen"). Nur wenn das Gespräch es klar zeigt bzw. das Ereignis klar vorbei ist. Leeres Array ist der Normalfall.
- resolved_loops: Kennungen (L…) aus OFFENE FRAGEN, die in diesem Gespräch beantwortet wurden oder offensichtlich überholt sind. Leeres Array wenn keine.
- open_loop: NICHT eine Frage, die unter OFFENE FRAGEN schon (sinngemäss) steht, und nie etwas zu einem Thema aus blocked_topics oder "Nicht ansprechen".
- blocked_topics: NUR wenn Suat AUSDRÜCKLICH sagt, dass er über etwas nicht (mehr) reden will ("lass uns nicht mehr über X reden", "frag mich nicht mehr nach X", "darüber will ich nicht sprechen") — auch wenn er es auf Türkisch sagt. keywords: 1–3 kurze, eindeutige Stichwörter, an denen man das Thema in einem Text erkennt (z.B. ein Name). Keine allgemeinen Wörter wie "Arbeit", "Freundin", "Schule". Sonst leeres Array.
- errors: NUR eindeutige grammatikalische Fehler in Suats eigenen Sätzen (nicht Max' Sätze). class_code MUSS exakt einer aus dieser Liste sein: ${codeList}. Wenn kein Fehler passt, lass das Array leer.
- gaps: Momente, in denen Suat ein Wort NICHT fand (umschrieben, Türkisch eingeschoben, Satz abgebrochen, oder explizit gefragt "wie sagt man..."). Das ist KEIN Fehler — er hat nichts falsch gesagt, ihm fehlte ein Wort. Leeres Array wenn keine.
- scores: ehrliche holistische Einschätzung für EXAKT DIESES Gespräch, B1-Massstab. Nicht immer 70-80 vergeben — variiere nach tatsächlicher Qualität.
- highlights.wins: nur wenn wirklich etwas Gutes da war. Leeres Array ist ok, nichts erfinden.
- summary_de/summary_tr: fasse das GESAMTE Gespräch zusammen, nicht nur das Ende.
${isGerman ? "" : `\n⚠ Dieses Gespräch war NICHT auf Deutsch, sondern auf ${sessionLanguageName}. Die Fehlerklassen-Liste oben ist eine DEUTSCHE Grammatiktaxonomie und passt hier nicht: gib "errors" als LEERES Array zurück. "scores" ebenfalls weglassen. summary_de/summary_tr, new_facts und open_loop füllst du normal.\n`}
- Gib NUR das JSON zurück, keinen anderen Text.

${memoryIndex.prompt}

Transkript:
${transcript}`; // KIRPMA YOK (2026-10-11): uzun seansın başı kayboluyordu; flash 1M bağlam alır.

  // Kök neden (2026-09-03): sessions.analysis_error'da GÜNLERDİR
  // "gemini_flash_failed:503" duruyordu — 02.09'un 26 dakikalık seansı
  // dahil hiçbir sohbet analiz edilmemişti. Gemini Flash aralıklı 503
  // ("high demand") / 429 dönüyor; ölçüldü, aynı istek 6 denemede karışık
  // 200/503/429 veriyor. Burada HİÇ retry yoktu ve bu çağrı başarısız
  // olunca TÜM analiz düşüyordu (skorlar, hatalar, kelime listesi, gramer
  // raporu — hepsi). job_queue'nun kendi retry'ı var ama o dakikalar
  // sonra ve yalnız bu dalda; anlık bir yük dalgasını burada yutmak çok
  // daha ucuz. Bekleme burada uzun tutulabilir — arka plan işi, kimse
  // beklemiyor.
  // 2026-10-20: CLAUDE ÖNDE, Gemini yedek (text-model.ts) — Suat: «Anthropic kredisini tasarruf ettiren her yerde kullan».
  // Gemini yedeğinde eski 4 deneme / 3 sn bekleme korunuyor (yukarıdaki 503 notu).
  const reply = await callTextModel(analysisPrompt, {
    service: "analysis", maxTokens: 32000, json: true, geminiAttempts: 4, geminiBackoffMs: 3000, supabase, userId, sessionId,
  });
  if (!reply.ok) {
    console.error("analyze-session: model failed", reply.status);
    return { status: "failed", skippedReason: `text_model_failed:${reply.status}`, stepErrors: [], durationMs: Date.now() - startedAt };
  }
  const text = reply.text;
  let parsed: AnalysisResult;
  try {
    parsed = extractJson(text) as AnalysisResult;
  } catch (err) {
    console.error("analyze-session: JSON parse failed", err, text.slice(0, 500));
    return { status: "failed", skippedReason: "json_parse_failed", stepErrors: [], durationMs: Date.now() - startedAt };
  }

  // §1.3 — 9 yazı adımı artık BAĞIMSIZ ve PARALEL (Promise.allSettled): biri
  // patlarsa diğerleri yine de yazılır. sessions.metrics'e dokunan 4 adım
  // (errors/scores-topics/phrase-bank/filler) DOĞRUDAN yazmıyor, kendi
  // patch'ini döndürüyor — yarış durumu olmadan TEK bir birleştirilmiş
  // yazıyla en sonda uygulanıyor (bkz. dosya başındaki not).
  // Dilden BAĞIMSIZ adımlar — her seansta çalışır.
  const commonSteps: Promise<StepResult>[] = [
    stepSummaryMemory(supabase, userId, sessionId, parsed),
    stepNewFactsMemory(supabase, userId, sessionId, parsed),
    stepOpenLoop(supabase, userId, sessionId, parsed),
    stepCoachReport(supabase, userId, sessionId, transcript, parsed, classInfoByCode as Map<string, { label_de?: string; label_tr?: string; explanation_tr?: string }>),
    stepExamReport(supabase, userId, sessionId, transcript),
  ];
  // ALMANCAYA ÖZGÜ adımlar — bkz. yukarıdaki not.
  const germanOnlySteps: Promise<StepResult>[] = isGerman
    ? [
        stepErrorsAndProfile(supabase, userId, sessionId, parsed, validCodes, classInfoByCode as Map<string, { label_tr: string; explanation_tr: string }>, getL1Weight),
        stepGapsAndSrs(supabase, userId, sessionId, parsed),
        stepScoresAndTopicsHighlights(supabase, sessionId, parsed),
        stepTopicProfile(supabase, userId, parsed),
        stepPhraseBank(supabase, userId, sessionId, transcript, parsed),
        Promise.resolve(stepFillerMetrics(transcript)),
      ]
    : [];
  // Fransızca kurs (2026-09-16): kalıp notları + ünite ilerlemesi.
  const frenchSteps: Promise<StepResult>[] =
    languageMode === "fr"
      ? [
          updateFrenchCourse(supabase, userId, sessionId, transcript).then((r) => ({
            ok: r.ok,
            error: r.error,
          })),
        ]
      : [];
  const results = await Promise.allSettled([...commonSteps, ...germanOnlySteps, ...frenchSteps]);
  // Sırayla, en sonda — bkz. stepMemoryHygiene notu.
  results.push(...(await Promise.allSettled([stepMemoryHygiene(supabase, userId, parsed, memoryIndex)])));

  const stepErrors: string[] = [];
  let metricsPatch: Record<string, unknown> = {};
  let succeeded = 0;
  for (const r of results) {
    if (r.status === "rejected") {
      stepErrors.push(String(r.reason));
      continue;
    }
    if (!r.value.ok && r.value.error) stepErrors.push(r.value.error);
    if (r.value.ok) succeeded++;
    if (r.value.metricsPatch) metricsPatch = { ...metricsPatch, ...r.value.metricsPatch };
  }

  if (Object.keys(metricsPatch).length > 0) {
    try {
      const { data: existingSession } = await supabase.from("sessions").select("metrics").eq("id", sessionId).single();
      await supabase
        .from("sessions")
        .update({ metrics: { ...(existingSession?.metrics ?? {}), ...metricsPatch } })
        .eq("id", sessionId);
    } catch (err) {
      stepErrors.push(`final_metrics_merge threw: ${err}`);
    }
  }

  const status: AnalyzeSessionResult["status"] = succeeded === results.length ? "complete" : succeeded > 0 ? "partial" : "failed";
  return { status, stepErrors, durationMs: Date.now() - startedAt };
}
