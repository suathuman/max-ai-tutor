// Kullanıcı isteği (2026-09-02) — sözlü prova SONRASI değerlendirme.
// Bkz. migration 0040_exam_mode.sql ve _shared/exam-mode.ts.
//
// Neden ayrı bir LLM çağrısı: analyze-session'ın ana çağrısı normal bir
// SOHBETİ çözümlemek için yazılmış (yeni olgular, açık döngüler, ruh hali).
// Sözlü sınav bunların hiçbiri değil — orada ölçülen şey konu hakimiyeti,
// akademik dil ve cevabın YAPISI. Aynı prompt'a sıkıştırmak iki tarafı da
// bozardı; ayrıca bu çağrı yalnız mode='assessment' seanslarda çalıştığı
// için normal seansların maliyetine hiç dokunmuyor.

// deno-lint-ignore no-explicit-any
type SupabaseClient = any;
import { assessPrompt, callAssessModel, normalizeAssessment, asrKorrektur, normalizeSprachfehler, punktNummern, sprachfehlerChunked, sprachfehlerPrompt, type AsrKorrektur, type Assessment, type Sprachfehler } from "./exam-assess.ts";
import { REGELN_EDGE, werkzeugMerge, istVertiefungId, type ErgebnisZeile } from "./lern-auswahl.ts";
import { callClaude, claudeEnabled } from "./claude-text.ts";
import { ledgerGemini, geminiTextKeys } from "./gemini-usage.ts";
import { ladeTagespaketSim } from "./exam-mode.ts";

/** Aralıklı tekrar merdiveni — uzh-prep/data/config.json'daki gerçek
 *  değerler (spacedRepetition.intervalsDays). Uydurulmadı. */
const REVIEW_DAYS = [1, 3, 7, 14, 30, 60, 90];

export interface ExamReportResult {
  ok: boolean;
  error?: string;
}

interface ExamVerdict {
  topic?: string;
  /** İsviçre notu 1.0-6.0, yarım kademeli. Kullanıcının gerçekten
   *  baktığı sayı bu; 0-100'lük üç boyut ayrıntı. */
  grade?: number;
  score_content?: number;
  score_language?: number;
  score_structure?: number;
  strengths?: string[];
  gaps?: string[];
  examiner_note?: string;
  followups?: string[];
  per_concept?: { term?: string; grade?: number; note?: string }[];
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  return JSON.parse(fenced ? fenced[1] : trimmed);
}

function clampScore(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}

// İsviçre notu: 1.0-6.0, yarım kademeli (4.5 var, 4.3 yok). Modelin
// döndürdüğü değer en yakın yarıma çekiliyor — aksi halde ekranda "4.7"
// gibi bu sistemde var olmayan notlar çıkardı.
function clampGrade(n: unknown): number | null {
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.max(1, Math.min(6, Math.round(n * 2) / 2));
}

/** Önce Claude (claude-text.ts, 2026-10-14), her hatada Gemini Flash — dönüş biçimi aynı.
 *  Gemini retry gerekçesi coach-report.ts'te açıklandı (gerçekte 503 görüldü). */
async function callGemini(
  apiKey: string | string[],
  prompt: string,
  ledger?: { supabase: SupabaseClient; userId: string; sessionId?: string },
): Promise<{ ok: true; text: string } | { ok: false; status: number | string }> {
  if (claudeEnabled()) {
    const c = await callClaude(prompt, { caller: "exam-lernen", maxTokens: 8000, json: true, ...(ledger ? { ledger: { ...ledger, service: "exam-lernen" } } : {}) });
    if (c.ok) return { ok: true, text: c.text };
  }
  const model = Deno.env.get("GEMINI_FLASH_MODEL_ID") ?? "gemini-flash-latest";
  let res: Response | null = null;
  /* 2026-11-23: anahtar listesi (ücretsiz-1 → ücretsiz-2 → ücretli) döner; 401/402/403 (kredi/erişim) → beklemeden sıradaki. */
  const keys = Array.isArray(apiKey) ? apiKey : [apiKey];
  const attempts = Math.max(3, keys.length * 2);
  for (let attempt = 0; attempt < attempts; attempt++) {
    const key = keys[attempt % keys.length];
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
        }),
      },
    );
    if (res.ok) break;
    if (attempt === attempts - 1) break;
    if (res.status === 401 || res.status === 402 || res.status === 403) continue;
    const retriable = res.status === 429 || res.status >= 500;
    if (!retriable) break;
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  if (!res || !res.ok) {
    console.error("exam-report: gemini failed", res?.status);
    return { ok: false, status: res?.status ?? "no_response" };
  }
  const data = await res.json();
  if (ledger) await ledgerGemini({ ...ledger, service: "exam-lernen", requestedModel: model, data });
  const text = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  return { ok: true, text };
}

/**
 * Lernen seansı (kullanıcı isteği 2026-09-30) bir SINAV DEĞİL: Max anlattı,
 * birlikte kurdular. Buradan not çıkarmak sahte yüksek notlar üretir ve
 * plan/hazırlık hesabını bozar — o yüzden exam_runs ve exam_topic_coverage
 * YAZILMIYOR. Tek iş: gerçekten işlenen kavramları tekrar sırasına sokmak.
 * Yarın vadesi geliyor (REVIEW_DAYS[0]), yani bir sonraki Lernprobe'un
 * Kurzfragen'i ve Blitz onları soruyor; times_examined 0 kaldığı için bir
 * sonraki Prüfung onları "hiç sorulmamış" diye önceliklendiriyor. Bir
 * sonraki Lernen ise coverage satırı olan kavramları atlayıp konunun
 * kalanına geçiyor (exam-mode.ts chooseConcepts).
 *
 * Hangi kavramın İŞLENDİĞİ transkriptten okunuyor — seans 2. dakikada
 * kapandıysa 8 kavramın hepsi "öğrenildi" sayılmasın.
 */
async function markLernenConcepts(
  supabase: SupabaseClient,
  apiKey: string | string[],
  userId: string,
  transcript: string,
  conceptIds: string[],
  sessionId?: string,
): Promise<ExamReportResult> {
  if (conceptIds.length === 0) return { ok: true };
  const { data: conceptRows } = await supabase.from("exam_concepts").select("id, term_de").in("id", conceptIds);
  const concepts = (conceptRows ?? []) as { id: string; term_de: string }[];
  if (concepts.length === 0) return { ok: true };

  const prompt = `Das ist das Transkript einer Lernsitzung: ein Lehrer hat einem Kandidaten für die mündliche Aufnahmeprüfung der Universität Zürich Begriffe erklärt.

Welche der folgenden Begriffe wurden WIRKLICH durchgearbeitet — also erklärt UND der Kandidat hat selbst etwas Inhaltliches dazu gesagt? Ein Begriff, der nur erwähnt oder angekündigt wurde, zählt NICHT.

Begriffe (gleiche Schreibweise übernehmen):
${concepts.map((c) => `- ${c.term_de}`).join("\n")}

Gib NUR JSON zurück: {"covered": ["Begriff", ...]}

Transkript:
${transcript}`; // KIRPMA YOK (2026-10-11): uzun seansın başı kayboluyordu; flash 1M bağlam alır.

  const reply = await callGemini(apiKey, prompt, { supabase, userId, sessionId });
  if (!reply.ok) return { ok: false, error: `exam_lernen gemini: ${reply.status}` };
  let covered: string[];
  try {
    const parsed = extractJson(reply.text) as { covered?: unknown };
    covered = Array.isArray(parsed.covered) ? parsed.covered.filter((x): x is string => typeof x === "string") : [];
  } catch (err) {
    console.error("exam-lernen: JSON parse failed", err, reply.text.slice(0, 400));
    return { ok: false, error: "exam_lernen json_parse_failed" };
  }
  // Model terimi bazen kısaltıyor ya da tirelerden sonrasını atıyor
  // ("Enzyme I" ← "Enzyme I — Wirkungsweise und Spezifität"). Önce birebir,
  // sonra baş kısmı (tireden önce) ile eşleştiriliyor.
  const norm = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
  const head = (t: string) => norm(t.split(/\s[—–-]\s/)[0]);
  const resolve = (term: string): string | undefined => {
    const n = norm(term);
    const exact = concepts.find((c) => norm(c.term_de) === n);
    if (exact) return exact.id;
    const byHead = concepts.filter((c) => head(c.term_de) === head(term));
    return byHead.length === 1 ? byHead[0].id : undefined;
  };
  let ids = [...new Set(covered.map(resolve).filter((x): x is string => Boolean(x)))];
  if (ids.length === 0) return { ok: true };

  // Zaten SINANMIŞ kavramın (times_examined > 0) kendi tekrar takvimi var —
  // Lernen onu yarına çekmesin. Yalnız hiç sınanmamışlar işaretleniyor.
  const { data: prior } = await supabase
    .from("exam_concept_coverage")
    .select("concept_id, times_examined")
    .eq("user_id", userId)
    .in("concept_id", ids);
  const examined = new Set(((prior ?? []) as { concept_id: string; times_examined: number }[])
    .filter((r) => r.times_examined > 0).map((r) => r.concept_id));
  ids = ids.filter((id) => !examined.has(id));
  if (ids.length === 0) return { ok: true };

  // Yalnız due_at yazılıyor: yeni satırda times_examined/review_level
  // varsayılan 0, var olan satırda notlar ve kademe olduğu gibi kalıyor.
  const dueAt = new Date(Date.now() + REVIEW_DAYS[0] * 86400000).toISOString();
  const { error } = await supabase
    .from("exam_concept_coverage")
    .upsert(ids.map((id) => ({ user_id: userId, concept_id: id, due_at: dueAt })), { onConflict: "user_id,concept_id" });
  if (error) return { ok: false, error: `exam_concept_coverage (lernen): ${error.message}` };
  return { ok: true };
}

/**
 * mode='assessment' seanslarda çalışır. Seans normal bir sohbetse hiç
 * çağrılmıyor (bkz. analyze-session'daki koşul).
 */
export async function buildExamReport(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string,
  subjectCode: string,
  transcript: string,
  /** session-start'ta SEÇİLEN konu. Boşsa modelin transkriptten
   *  adlandırması kullanılır (materyalsiz ders durumu). */
  plannedTopic: string | null,
  materialId: string | null,
  /** Seansın kipi ve prompt'a giren kavramlar (session-start yazıyor). */
  meta: { subtopicId?: string | null; kind?: string | null; conceptIds?: string[]; unitIds?: string[]; unitResults?: { unitId: string; status: string; nr?: number }[];
    /** D11 (DALGA 1): metrics.exam_punkte — unitId per screen Punkt (session-start). Absent on older sessions. */
    punkte?: string[] | null;
    /** 2026-10-20 Gesamtprüfung: plan (konular, okunmamışlar) — exam_runs.subtopic_id null, konu kapsaması yazılmaz. */
    gesamt?: { start: string; topics: string[]; unread: string[]; fragen: string[] } | null } = {},
): Promise<ExamReportResult> {
  const apiKey = geminiTextKeys(); // 2026-11-23: bütün anahtarlar sırayla (ücretsiz-1 → ücretsiz-2 → ücretli)
  if (!apiKey.length) return { ok: true };
  // usage_ledger: Claude çağrısı (claude-text.ts) ve Gemini yedeğine düşülürse ücretli Gemini çağrısı (gemini-usage.ts).
  const usage = (service: string) => ({
    claude: { supabase, userId, sessionId, service },
    onGemini: (requestedModel: string, data: unknown) =>
      ledgerGemini({ supabase, userId, sessionId, service, requestedModel, data: data as Parameters<typeof ledgerGemini>[0]["data"] }),
  });

  // 2026-10-08: Lernen artık ÖLÇÜLÜYOR da (UZH-Prüferblick, «yardımlı» Lernstand) — aşağıda, ders/profil
  // okunduktan sonra. Kavram işaretleme (markLernenConcepts) eskisi gibi.

  try {
    const { data: subject } = await supabase
      .from("exam_subjects")
      .select("code, name_de, exam_language, target_grade")
      .eq("code", subjectCode)
      .maybeSingle();
    if (!subject) return { ok: false, error: `exam_report: bilinmeyen ders ${subjectCode}` };

    const { data: profileRow } = await supabase
      .from("profiles")
      .select("native_language, display_name")
      .eq("id", userId)
      .single();
    const nativeCode = profileRow?.native_language ?? "tr";
    const learnerName = profileRow?.display_name ?? "der Kandidat";
    const { data: langRow } = await supabase
      .from("supported_languages")
      .select("name_de")
      .eq("code", nativeCode)
      .maybeSingle();
    const nativeNameDe = langRow?.name_de ?? nativeCode;
    const targetGrade = Number(subject.target_grade ?? 5);

    // Prompt'a giren kavramlar — her biri ayrı notlanıyor ki aralıklı
    // tekrar kavram bazında çalışsın.
    const conceptIds = meta.conceptIds ?? [];
    const { data: conceptRows } = conceptIds.length
      ? await supabase.from("exam_concepts").select("id, term_de").in("id", conceptIds)
      : { data: [] };
    const concepts = (conceptRows ?? []) as { id: string; term_de: string }[];
    const conceptList = concepts.map((c) => `- ${c.term_de}`).join("\n");

    // ── UZH-PRÜFERBLICK (2026-10-08, exam-assess.ts) ─────────────────────────
    // Dört eksen + soru bilançosu + resmî madde durumu; kurallar kodda (realistisch, nicht großzügig).
    // Kalibrasyon: scripts/assess-kalibrasyon/kalibre.ts (stark 6 · mittel 4 · schwach 2 · flüssig-falsch 2).
    const { data: itemRows } = meta.subtopicId
      ? await supabase.from("exam_official_items").select("id, text_de").contains("covers", [meta.subtopicId])
      : { data: [] };
    // Birim planı (2026-10-09): sırası «Punkt n» ile aynı.
    const unitIds = meta.unitIds ?? [];
    const { data: unitRows } = unitIds.length ? await supabase.from("exam_units").select("id, titel, art").in("id", unitIds) : { data: [] };
    const uBy = new Map(((unitRows ?? []) as { id: string; titel: string; art: string }[]).map((u) => [u.id, u]));
    // Sıra «Punkt n» ile hizalı kalır: arada silinmiş birim (exam-sync) varsa yer tutucu — yoksa sonraki
    // bütün birimler bir kayar ve başkasının durumunu alır. Yer tutucuya ilerleme yazılmaz (aşağıda).
    const planUnits0 = unitIds.map((id) => uBy.get(id) ?? { id, titel: "(entfernt)", art: "entfernt" });
    /* D11 (DALGA 1, 2026-12-01): screen Punkt numbers per unit — exam_punkte (session-start) or, for older sessions whose order does
       not match the screen (blocks inserted mid-plan), the unit's own screen rows + unique title markers. null = index as before. */
    const nrs = REGELN_EDGE.grundlageBeleg ? punktNummern(planUnits0, { kind: meta.kind, punkte: meta.punkte, results: meta.unitResults, transcript }) : null;
    // DALGA 1b: today's Langantwort target of a unit (web closing row lang_ziel) goes to the grader
    const langZielVon = new Map<string, number>();
    if (REGELN_EDGE.langStufen) for (const r of (meta.unitResults ?? []) as ErgebnisZeile[]) if (r.lang_ziel) langZielVon.set(r.unitId, r.lang_ziel);
    const planUnits = planUnits0.map((u, i) => ({ ...u, ...(nrs ? { nrs: nrs[i] } : {}), ...(langZielVon.has(u.id) ? { langZiel: langZielVon.get(u.id) } : {}) }));
    // ASR DÜZELTME (2026-10-20 gece, exam-assess.ts asrKorrektur): Almanca derslerde klang benzeri Fachbegriff zerrwortları
    // notlamadan ÖNCE listedeki Begriff'e çevrilir; ham döküm (sessions) değişmez, eşleme feedback.asr_korrekturen'de.
    let tx = transcript; let asrKorrekturen: AsrKorrektur[] = [];
    if (subject.exam_language === "de" && concepts.length) {
      try {
        const { data: gl } = await supabase.from("exam_concepts").select("glossary").in("id", conceptIds);
        const begriffe = [...concepts.map((c) => c.term_de), ...planUnits.map((u) => u.titel),
          ...((gl ?? []) as { glossary?: { terim?: string }[] | null }[]).flatMap((r) => (r.glossary ?? []).map((g) => g?.terim ?? ""))]
          .flatMap((t) => String(t).split(/\s+[—–-]\s+|[,:;/()]/)).map((t) => t.trim()).filter((t) => t.length >= 4 && t.length <= 40);
        const ak = await asrKorrektur({ transcript, begriffe, ledger: { supabase, userId, sessionId, service: "asr-korrektur" } });
        tx = ak.transcript; asrKorrekturen = ak.korrekturen;
      } catch (e) { console.error("exam_report asr-korrektur:", String(e).slice(0, 200)); }
    }
    // 2026-10-24: Prüfung-Tag mit Tagespaket-Simulation → Aargau-Raster in den Bericht (exam-mode ladeTagespaketSim).
    const bewertung = (meta.kind ?? "pruefung") === "pruefung" && meta.subtopicId
      ? (await ladeTagespaketSim(supabase, meta.subtopicId).catch(() => null))?.sim.bewertung : undefined;
    const assessIn = {
      subjectName: subject.name_de, examLanguage: subject.exam_language, kind: meta.kind ?? "pruefung",
      // 2026-10-24 (uzh-prep denetimi §1): değerlendiricinin gözünde hedef 6 (exam_subjects.target_grade yalnız tekrar takvimi eşiği).
      learnerName, nativeNameDe, targetGrade: 6, concepts: concepts.map((c) => c.term_de),
      officialItems: (itemRows ?? []) as { id: string; text_de: string }[], transcript: tx, units: planUnits,
      ...(bewertung ? { bewertung } : {}),
    };
    const reply = await callAssessModel(apiKey, assessPrompt(assessIn), undefined, usage("exam-assess"));
    if (!reply.ok) return { ok: false, error: `exam_report gemini: ${reply.status}` };
    const A: Assessment = normalizeAssessment(reply.json, tx, planUnits, meta.kind ?? "pruefung", subject.exam_language ?? "de");
    // ÜÇÜNCÜ KANIT (2026-10-09): ekranın doğruladığı punkt_abschliessen sonucu. Her birimde SON araç olayı
    // geçer: «abgelehnt» ile biten birim (ret sonrası kapatılmadı) en çok «unsicher». Birleştirme ALTTAKİ:
    // notlayıcı «offen» dediyse (dökümde göremedi) araç «sitzt» olsa da «unsicher» — araç bayrakları modelin
    // kendi beyanı, tek başına «sitzt» kanıtı değil (gözden geçirme 2026-10-09).
    if (A.einheiten?.length && meta.unitResults?.length) A.einheiten = werkzeugMerge(A.einheiten, meta.unitResults as ErgebnisZeile[], meta.kind ?? "pruefung", REGELN_EDGE);
    if (A.einheiten?.length) A.einheiten = A.einheiten.filter((e) => uBy.has(e.id));
    // Birim ilerlemesi (exam_unit_progress). offen = ele alınmadı → dokunulmaz.
    // Tekrar denemede (process-jobs ≤3) iki kez yazılmaz: yazıldığı oturum kaydına işaretlenir — yoksa
    // her deneme «versuche»yi bir artırıyor ve sitzt→gefestigt sayımını bozuyordu (gözden geçirme 2026-10-09).
    const { data: sessRow } = await supabase.from("sessions").select("metrics").eq("id", sessionId).maybeSingle();
    const sessMetrics = ((sessRow as { metrics?: Record<string, unknown> } | null)?.metrics ?? {}) as Record<string, unknown>;
    if (A.einheiten?.length && !sessMetrics.exam_units_geschrieben) {
      const { data: prev } = await supabase.from("exam_unit_progress").select("unit_id, status, sitzt_am, versuche").eq("user_id", userId).in("unit_id", A.einheiten.map((e) => e.id));
      const P = new Map(((prev ?? []) as { unit_id: string; status: string; sitzt_am: string | null; versuche: number }[]).map((p) => [p.unit_id, p]));
      const nowIso = new Date().toISOString();
      // DALGA 6: a Vertiefung unit that did not sit leaves NO row — «unsicher» there would be a debt (it is not planned again, so it could never be paid off)
      const rows = A.einheiten.filter((e) => e.status !== "offen" && !(istVertiefungId(e.id) && e.status !== "sitzt")).map((e) => {
        const p = P.get(e.id);
        const alt = p?.sitzt_am ? Date.now() - Date.parse(p.sitzt_am) >= 3 * 864e5 : false;
        const status = e.status === "sitzt" ? ((p?.status === "sitzt" || p?.status === "gefestigt") && alt ? "gefestigt" : p?.status === "gefestigt" ? "gefestigt" : "sitzt") : "unsicher";
        return { user_id: userId, unit_id: e.id, status, versuche: (p?.versuche ?? 0) + 1, zuletzt: nowIso,
          sitzt_am: status === "sitzt" ? (p?.status === "sitzt" ? p.sitzt_am : nowIso) : status === "gefestigt" ? p?.sitzt_am ?? nowIso : null,
          gefestigt_am: status === "gefestigt" ? nowIso : null, notiz: e.quelle };
      });
      if (rows.length) {
        const { error: upErr } = await supabase.from("exam_unit_progress").upsert(rows, { onConflict: "user_id,unit_id" });
        if (upErr) console.error("exam_unit_progress:", upErr.message);
        else await supabase.from("sessions").update({ metrics: { ...sessMetrics, exam_units_geschrieben: new Date().toISOString() } }).eq("id", sessionId);
      }
    }
    const dimScore = (n: number | null | undefined) => (n == null ? null : Math.round(((n - 1) / 5) * 100));
    const verdict: ExamVerdict = {
      topic: A.topic, grade: A.grade ?? undefined,
      score_content: dimScore(A.dims.verstaendnis) ?? undefined,
      score_language: dimScore(A.dims.fachsprache) ?? undefined,
      score_structure: dimScore(A.dims.darstellung) ?? undefined,
      strengths: A.strengths, gaps: A.gaps, examiner_note: A.examiner_note, followups: A.followups,
      per_concept: A.per_concept.map((p) => ({ term: p.term, grade: p.grade ?? undefined })),
    };
    // SPRACHFEHLER (2026-10-20): EN/FR oturumlarında her hatalı cümle → feedback.sprachfehler (uzh-prep hata-tekrari okur).
    // Ayrı çağrı; başarısız olursa rapor yine yazılır (alan yok = ölçülemedi, [] = hata yok).
    let sprachfehler: Sprachfehler[] | undefined;
    // de (2026-10-20, uzh-cb): Almanca derslerde de — parçalı Haiku 5.5 ile ≈0,013 USD/60 dk (tek Sonnet 0,23 idi).
    // Yalnız SPRACHFEHLER_DE=1 secret'ıyla açık (Suat'ın kararı, gerçek rakamla).
    const sfDe = subject.exam_language === "de" && Deno.env.get("SPRACHFEHLER_DE") === "1";
    if (subject.exam_language === "en" || subject.exam_language === "fr" || sfDe) {
      try {
        if (sfDe) {
          // Almanca: parçalı Haiku 5.5 (febe2bef ölçüldü: 7 parça, 91 hata, 0,0126 USD — tek Sonnet çağrısı 0,23 USD).
          const sc = await sprachfehlerChunked({ examLanguage: "de", learnerName, transcript: tx, ledger: { supabase, userId, sessionId, service: "sprachfehler" } });
          if (sc.ok) sprachfehler = sc.items;
          else console.error("exam_report sprachfehler-de: alle Teile fehlgeschlagen", sc.chunks);
        } else {
          const sf = await callAssessModel(apiKey, sprachfehlerPrompt({ examLanguage: subject.exam_language, learnerName, transcript }), undefined, usage("sprachfehler"));
          if (sf.ok) sprachfehler = normalizeSprachfehler(sf.json);
          else console.error("exam_report sprachfehler:", sf.status);
        }
      } catch (e) { console.error("exam_report sprachfehler:", String(e).slice(0, 200)); }
    }
    const prueferblick = {
      version: "prueferblick-1", dims: A.dims, selbststaendigkeit: A.selbststaendigkeit, bestehen: A.bestehen,
      fragen: A.fragen ?? [], items: A.items, belege: A.belege, regel: A.regel ?? [],
      eigenes_beispiel: A.eigenes_beispiel, perspektivenwechsel: A.perspektivenwechsel, interventionen: A.interventionen ?? null,
      ...(sprachfehler ? { sprachfehler, sprachfehler_version: "sf-1" } : {}),
      ...(asrKorrekturen.length ? { asr_korrekturen: asrKorrekturen } : {}),
    };

    // LERNEN: Lernstand kaydı (yardımlı ölçüm) — exam_topic_coverage'a ve aralıklı tekrar notlarına GİRMEZ.
    if (meta.kind === "lernen") {
      const mark = await markLernenConcepts(supabase, apiKey, userId, tx, conceptIds, sessionId);
      await supabase.from("exam_runs").delete().eq("session_id", sessionId);
      const { error: lErr } = await supabase.from("exam_runs").insert({
        user_id: userId, session_id: sessionId, subject_code: subjectCode,
        topic: plannedTopic?.trim() || A.topic || "Lernen", kind: "lernstand", session_kind: "lernen",
        subtopic_id: meta.subtopicId ?? null, grade: A.grade, material_id: materialId,
        score_content: verdict.score_content ?? null, score_language: verdict.score_language ?? null, score_structure: verdict.score_structure ?? null,
        feedback: { strengths: A.strengths, gaps: A.gaps, examiner_note: A.examiner_note, followups: A.followups, ...prueferblick, assisted: true },
      });
      if (lErr) return { ok: false, error: `exam_runs (lernen): ${lErr.message}` };
      return mark.ok ? { ok: true } : mark;
    }

    // session-start'ta seçilen konu KAZANIR — modelin transkriptten
    // türettiği adlandırma her seferinde biraz kayar ve coverage tablosu
    // aynı konu için birden çok satırla şişerdi.
    const topic = plannedTopic?.trim() || verdict.topic?.trim();
    if (!topic) return { ok: false, error: "exam_report: konu belirlenemedi" };

    const grade = clampGrade(verdict.grade);
    const scoreContent = clampScore(verdict.score_content);
    const scoreLanguage = clampScore(verdict.score_language);
    const scoreStructure = clampScore(verdict.score_structure);

    // Job retry'da ikinci bir satır yazılmasın: bu seansın eski satırını sil.
    await supabase.from("exam_runs").delete().eq("session_id", sessionId);
    const { error: runError } = await supabase.from("exam_runs").insert({
      user_id: userId,
      session_id: sessionId,
      subject_code: subjectCode,
      topic,
      kind: "full",
      session_kind: meta.kind ?? "pruefung",
      // Gesamtprüfung bütün dersin ölçüsü — tek konuya yazılmaz (prognose ders düzeyinde Prüfung gibi tartar).
      subtopic_id: meta.kind === "gesamt" ? null : meta.subtopicId ?? null,
      grade,
      material_id: materialId,
      score_content: scoreContent,
      score_language: scoreLanguage,
      score_structure: scoreStructure,
      feedback: {
        strengths: verdict.strengths ?? [],
        gaps: verdict.gaps ?? [],
        examiner_note: verdict.examiner_note ?? null,
        followups: verdict.followups ?? [],
        ...prueferblick,
        ...(meta.kind === "gesamt" && meta.gesamt ? { gesamt: { topics: meta.gesamt.topics, unread: meta.gesamt.unread } } : {}),
      },
    });
    if (runError) return { ok: false, error: `exam_runs: ${runError.message}` };

    // Konu kapsaması — bir sonraki provada "hangi konu" kararının kaynağı.
    // Prova gerçekten gerçekleşmediyse (üç skor da null) sayaç artmıyor:
    // yoksa yarıda kesilen bir seans o konuyu "yoklandı" sayardı ve konu
    // rotasyonundan haksız yere düşerdi.
    const scores = [scoreContent, scoreLanguage, scoreStructure].filter((n): n is number => n !== null);
    if ((grade !== null || scores.length > 0) && meta.kind !== "gesamt") {
      const overall = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
      const { data: existing } = await supabase
        .from("exam_topic_coverage")
        .select("times_examined, best_score, best_grade")
        .eq("user_id", userId)
        .eq("subject_code", subjectCode)
        .eq("topic", topic)
        .maybeSingle();
      const { error: covError } = await supabase.from("exam_topic_coverage").upsert(
        {
          user_id: userId,
          subject_code: subjectCode,
          topic,
          subtopic_id: meta.subtopicId ?? null,
          times_examined: (existing?.times_examined ?? 0) + 1,
          last_score: overall,
          best_score: overall !== null ? Math.max(existing?.best_score ?? 0, overall) : (existing?.best_score ?? null),
          last_grade: grade,
          best_grade: grade !== null ? Math.max(Number(existing?.best_grade ?? 0), grade) : (existing?.best_grade ?? null),
          last_examined_at: new Date().toISOString(),
        },
        { onConflict: "user_id,subject_code,topic" },
      );
      if (covError) return { ok: false, error: `exam_topic_coverage: ${covError.message}` };
    }

    // ── Kavram bazında aralıklı tekrar ──────────────────────────────
    // Kullanıcı isteği: "biten konu bir daha sorulmamazlık etmesin."
    // Aralıklar uzh-prep/data/config.json'daki GERÇEK değerler.
    if (concepts.length > 0) {
      const byTerm = new Map(concepts.map((c) => [c.term_de.toLowerCase().trim(), c.id]));
      const scored = (verdict.per_concept ?? [])
        .map((p) => ({ id: byTerm.get((p.term ?? "").toLowerCase().trim()), grade: clampGrade(p.grade) }))
        .filter((x): x is { id: string; grade: number | null } => Boolean(x.id));
      // Model bazı kavramları atlamış olabilir — atlananlar seansın genel
      // notunu alır, yoksa hiç tekrar sırasına girmezler.
      const seen = new Set(scored.map((x) => x.id));
      for (const c of concepts) if (!seen.has(c.id)) scored.push({ id: c.id, grade });

      const { data: prior } = await supabase
        .from("exam_concept_coverage")
        .select("concept_id, times_examined, best_grade, review_level")
        .eq("user_id", userId)
        .in("concept_id", concepts.map((c) => c.id));
      const priorBy = new Map(((prior ?? []) as { concept_id: string; times_examined: number; best_grade: string | null; review_level: number }[])
        .map((r) => [r.concept_id, r]));

      const now = Date.now();
      const rows = scored.map(({ id, grade: g }) => {
        const p = priorBy.get(id);
        // Hedefin altındaysa kademe geri (daha sık dön), üstündeyse ilerle.
        const lvl = p?.review_level ?? 0;
        const next = g === null ? lvl : g >= targetGrade ? Math.min(lvl + 1, REVIEW_DAYS.length - 1) : Math.max(lvl - 1, 0);
        return {
          user_id: userId,
          concept_id: id,
          times_examined: (p?.times_examined ?? 0) + 1,
          last_grade: g,
          best_grade: g !== null ? Math.max(Number(p?.best_grade ?? 0), g) : (p?.best_grade ?? null),
          review_level: next,
          last_examined_at: new Date(now).toISOString(),
          due_at: new Date(now + REVIEW_DAYS[next] * 86400000).toISOString(),
        };
      });
      const { error: ccError } = await supabase
        .from("exam_concept_coverage")
        .upsert(rows, { onConflict: "user_id,concept_id" });
      if (ccError) return { ok: false, error: `exam_concept_coverage: ${ccError.message}` };
    }

    return { ok: true };
  } catch (err) {
    return { ok: false, error: `exam_report threw: ${err}` };
  }
}
