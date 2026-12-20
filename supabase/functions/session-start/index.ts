// Supabase Edge Function: session-start
//
// Source: MAX.md §3.3 (session-start sequence), §7.3 (context bundle),
// MAX-LEAN.md §L5 (session relay continuation), §L9 (quota preflight — the
// "brain" of the guard lives here server-side; apps/web/lib/quota/guard.ts
// is just the UI reflection of whatever this function decides).
//
// Runtime note: this function does NOT import @max/prompts or @max/voice —
// see supabase/functions/_shared/prompts.ts header for why (Deno edge
// function isolation, workspace packages aren't npm-published).
import { getServiceClient } from "../_shared/supabase-client.ts";
import { preflightSession, recordQuotaEvent } from "../_shared/quota.ts";
import { captureServerEvent } from "../_shared/analytics.ts";
import { withErrorReporting } from "../_shared/monitoring.ts";
import { assembleSystemPrompt, DOCUMENT_MODE_DE, IDENTITY_DE, renderIdentity } from "../_shared/prompts.ts";
import { pickTopic } from "../_shared/topics.ts";
import { assembleBehaviorExtensions, readBehaviorFlags } from "../_shared/behavior-extensions.ts";
import { buildExamDirective, isSessionKind, LERNEN_FORM_DE, PRUEFUNG_FORM_DE, WERKBEGLEITUNG_FORM_DE, type ExamDirective, type GesamtPlan, type SessionKind } from "../_shared/exam-mode.ts";
import { handleCorsPreflight, jsonResponse } from "../_shared/cors.ts";
import { buildFrenchCourseDirective, readCourseState } from "../_shared/french-course.ts";

interface RequestBody {
  userId: string;
  sessionId?: string; // present on relay/continuation calls (§L5)
  continuation?: { carryoverText: string };
  /** Ana ekrandaki dil toggle'ından geliyor. 2026-09-04'ten beri üçüncü
   *  seçenek 'fr' (A1 Fransızca) da var — bkz. prompts.ts. */
  languageMode?: "de-CH" | "de-DE" | "fr" | "en";
  /** Ana ekrandaki "Nur 5 Minuten" aksiyonundan geliyor (/call?duration=5). */
  shortSession?: boolean;
  /** §7.4 — ana ekrandaki "Üben →" satırından geliyor (/call?rehearse={id}). */
  rehearseEventId?: string;
  /** Kullanıcı isteği (2026-09-02) — /exam'den seçilen ders kodu
   *  (/call?exam=biologie). Doluysa bu seans sözlü sınav provası. */
  examSubject?: string;
  /** /exam'den seçilen konu (müfredat alt konu anahtarı) ve seans kipi
   *  (lernprobe|pruefung|blitz|werk|vertiefung). Kullanıcı konuyu ekrandan
   *  seçiyor (karar 2026-09-06). */
  examTopic?: string;
  examKind?: string;
  /** 2026-10-08 — uzh-prep takviminden: hangi kâğıt maddesi (terim adları,
   *  /call?terms=A|B). Aynı alt konudaki başka kâğıdın maddesi seçilmesin. */
  examTerms?: string[];
  /** 2026-10-08 — 2. tur çift sınavın ikinci konusu (/call?topic2=…&terms2=…). */
  examTopic2?: string;
  examTerms2?: string[];
  /** 2026-10-14 — werkkurz/werkprova görevi (uzh-prep almanca-sozlu.js deep link). */
  examWerk?: { id?: string; frage?: string; tip?: string; stelle?: string; seiteBis?: number; auszug?: string; von?: number; bis?: number } | null;
  /** 2026-10-14 — model karşılaştırması (3.1 → 3.8 geçişi, 17 Kasım kapanışı): yalnız izin listesindeki Live modeli. */
  liveModel?: string;
  /** 2026-10-17: "paid" → ücretsiz anahtarı atla (ücretsiz kota bağlantı ortasında doldu, devir). */
  keyTier?: "free" | "free2" | "free3" | "free4" | "paid";
  /** SPRINT-C.md §C0.1 (2026-08-03) — yalnız prompt üretir, HİÇBİR yan etki
   *  yaratmaz (sessions satırı yok, quota/topic/life-event/day-note/document
   *  "kullanıldı" işaretlemesi yok, ephemeral token mint edilmez). scripts/
   *  prompt-snapshot.mjs bunu kullanıyor. Varsayılan false — gerçek seans
   *  akışı hiç değişmiyor. */
  dryRun?: boolean;
}

/** URL'den gelen werk görevi — yalnız bilinen alanlar, makul uzunlukta (talimata girer). */
function cleanWerk(x: unknown): { id?: string; frage?: string; tip?: string; stelle?: string; seiteBis?: number; auszug?: string; von?: number; bis?: number } | null {
  if (!x || typeof x !== "object") return null;
  const w = x as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
  const seite = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.round(Number(v)) : undefined);
  const out = { id: str(w.id, 80)?.toLowerCase().replace(/[^a-z0-9-]/g, ""), frage: str(w.frage, 600), tip: str(w.tip, 80), stelle: str(w.stelle, 200),
    seiteBis: seite(w.seiteBis), auszug: str(w.auszug, 6000), von: seite(w.von), bis: seite(w.bis) };
  return Object.values(out).some((v) => v !== undefined) ? out : null;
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
  if (!body.userId) {
    return jsonResponse({ error: "userId required" }, { status: 400 });
  }

  const supabase = getServiceClient();

  // YARIM KALAN OTURUMLAR (2026-10-09). Sekme kapanınca oturum «live» kalıyordu: döküm, not ve
  // prova sayısı kayboluyordu. Yeni (devir olmayan, kuru olmayan) oturum açılınca bu kullanıcının
  // 60 dakikadan eski «live» oturumları son ara kayıt anıyla session-end üzerinden kapatılır →
  // analiz ve sınav raporu kuyruğa girer. Hata yeni oturumu engellemez.
  if (!body.sessionId && !body.dryRun && body.userId) {
    try {
      const { data: stale } = await supabase
        .from("sessions")
        .select("id, started_at, metrics")
        .eq("user_id", body.userId)
        .eq("status", "live")
        .lt("started_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
        .limit(5);
      for (const st of (stale ?? []) as { id: string; started_at: string; metrics: Record<string, unknown> | null }[]) {
        const m = st.metrics ?? {};
        await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/session-end`, {
          method: "POST",
          headers: { "content-type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({
            sessionId: st.id,
            endReason: "stale_recovered",
            endedAtIso: (m.checkpointAt as string | undefined) ?? st.started_at,
            liveSeconds: (m.checkpointLiveSeconds as number | undefined) ?? 0,
          }),
        });
      }
    } catch (err) {
      console.error("session-start: stale session recovery failed (non-fatal):", err);
    }
  }

  // 1. Kota preflight (§L9). Kural: kota sorunu asla seansı engellemez.
  const preflight = await preflightSession(supabase);

  // 2. Context bundle (§7.3). Pinned profile memories + gerçek episodic
  //    hafıza/açık döngü/hata odaklama (kullanıcı kararı 2026-07-30 — bunlar
  //    artık session-end'in analiz geçişiyle gerçekten doluyor, bkz. o dosya).
  const [{ data: profile }, { data: factRows }, { data: maxState }] = await Promise.all([
    supabase.from("profiles").select("adaptation, settings, persona_id, persona_name").eq("id", body.userId).single(),
    // Kök neden (2026-10-08, kullanıcı bildirdi — "hafızası yanlış dönüyor,
    // bazı şeyleri unutmuş"): burada YALNIZ sabitlenmiş (user_pinned) anılar
    // okunuyordu. Sabitlenmişlerin 12'si de 2026-07-30 tohumundan; analizin
    // o günden beri öğrendiği 69 olgunun HİÇBİRİ prompt'a girmiyordu. Max
    // Temmuz'daki Suat'la konuşuyordu: eski, artık doğru olmayan
    // olgularla. Artık sabitlenmiş + en yeni olgular, tarihli,
    // süresi geçmemiş (analiz eskiyeni expires_at ile kapatıyor) hâlde giriyor.
    supabase
      .from("memories")
      .select("content, first_seen, user_pinned")
      .eq("user_id", body.userId)
      .eq("layer", "profile")
      .eq("user_hidden", false)
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      // Sabitlenmişler önce — limit onları asla dışarıda bırakmasın.
      .order("user_pinned", { ascending: false })
      .order("first_seen", { ascending: false })
      .limit(120),
    supabase.from("max_state").select("mood").eq("user_id", body.userId).maybeSingle(),
  ]);

  const adaptation = profile?.adaptation ?? {
    target_wpm: 130,
    max_sentence_len: 18,
    subclause_density: 0.35,
    vocab_band_ceiling: "B2",
    idiom_rate: 0.05,
  };
  // Örtük karar (DECISIONS.md): topic_blocklist §2'de ayrı bir alan ama §5
  // şemasında ayrı bir tablo/kolon yok — profiles.settings jsonb'sine
  // "topic_blocklist" anahtarı olarak eklendi (bkz. seed-profile.ts).
  const settings = (profile?.settings ?? {}) as {
    topic_blocklist?: string[];
    recent_topics?: number[];
    topic_usage_count?: Record<number, number>;
    weekly_focus?: { class_code: string; week_start: string };
  };
  const blockedTopics: string[] = settings.topic_blocklist ?? [];

  // "Nicht ansprechen" listesi prompt'ta yalnız bir RİCA olarak duruyordu —
  // aynı prompt'ta o konunun hafıza cümleleri de durunca model konuyu yine
  // açıyordu ("bir daha konuşmayalım" dendikten sonra da soruldu).
  // Engellenen konunun geçtiği her hafıza cümlesi prompt'a HİÇ girmiyor.
  // Hafızadan silinmiyor — yalnız Max'ın önüne konmuyor.
  // Eşleşme TAM KELİME + en fazla 3 harflik ek: "Mia", "Mias", "Annas"
  // yakalanıyor; "Grana" (biyoloji terimi) ve "Ana" → "Analyse" yakalanmıyor.
  const blockedTerms = blockedTopics.map((t) => t.toLowerCase().trim()).filter((t) => t.length >= 3);
  const blockedRe = blockedTerms.length > 0
    ? new RegExp(`(^|[^\\p{L}\\p{N}])(${blockedTerms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\p{L}{0,3}(?![\\p{L}\\p{N}])`, "iu")
    : null;
  const mentionsBlocked = (text: string) => Boolean(blockedRe && blockedRe.test(text));
  const stripBlocked = (text: string | undefined): string | undefined => {
    if (!text || blockedTerms.length === 0) return text;
    const kept = text
      .split(/(?<=[.!?])\s+/)
      .filter((sentence) => !mentionsBlocked(sentence))
      .join(" ")
      .trim();
    return kept.length > 0 ? kept : undefined;
  };

  // Olgular: sabitlenmişlerin hepsi + en yeni olgular, toplam MAX_FACTS.
  // Aynı cümlenin kopyaları tek sayılıyor. Prompt'a ESKİDEN YENİYE tarihli
  // giriyor — iki olgu çelişirse model hangisinin daha yeni olduğunu görsün
  // (bkz. prompts.ts "Neuere Einträge gelten").
  const MAX_FACTS = 45;
  type FactRow = { content: string; first_seen: string; user_pinned: boolean };
  const seenFacts = new Set<string>();
  const usableFacts = ((factRows ?? []) as FactRow[]).filter((m) => {
    const key = m.content.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (seenFacts.has(key) || mentionsBlocked(m.content)) return false;
    seenFacts.add(key);
    return true;
  });
  const pinnedFacts = usableFacts.filter((m) => m.user_pinned);
  const chosenFacts = [
    ...pinnedFacts,
    ...usableFacts.filter((m) => !m.user_pinned).slice(0, Math.max(0, MAX_FACTS - pinnedFacts.length)),
  ].sort((a, b) => (a.first_seen < b.first_seen ? -1 : 1));
  const profileFacts = chosenFacts.map((m) => `(${m.first_seen.slice(0, 10)}) ${m.content}`);
  /** Zorunlu geri dönüşün son çaresi: EN YENİ olgu, tarihsiz. */
  const newestFact = usableFacts[0]?.content;

  // FUNDAMENT.md §2.4/§2.8 (2026-08-03) — persona katmanı. Unconditional
  // (continuation dahil): ses seçimi relay devirlerinde de gerekiyor.
  // Kendi try/catch'i — persona sorgusu başarısız olursa (satır yok, şema
  // henüz migrate edilmemiş, vb.) IDENTITY_DE + eski sabit ses adına
  // düşülür, seans hiç bozulmaz (dosyanın kendi "dürüst fallback" deseni).
  let identity: string = IDENTITY_DE;
  let personaVoiceId: string | undefined;
  try {
    const personaId = profile?.persona_id ?? "young_male";
    const { data: personaRow } = await supabase
      .from("persona_templates")
      .select("bio_de, personality_de, opinions_de, speech_de, voice_id")
      .eq("id", personaId)
      .eq("active", true)
      .maybeSingle();
    if (personaRow) {
      identity = renderIdentity(profile?.persona_name ?? "Max", {
        bioDe: personaRow.bio_de,
        personalityDe: personaRow.personality_de,
        opinionsDe: personaRow.opinions_de as string[],
        speechDe: personaRow.speech_de,
      });
      personaVoiceId = personaRow.voice_id;
    }
  } catch (err) {
    console.error("persona lookup failed (non-fatal, falling back to IDENTITY_DE):", err);
  }

  const STATIC_OPENER =
    "Erzähl als Erstes, dass du heute fast den Zug verpasst hättest, weil die Migros-Kasse ewig gedauert hat. Frag danach, was bei ihm los war.";


  // Zenginleştirme sorguları — ayrı try/catch: burada bir şey ters giderse
  // (örn. şema henüz migrate edilmemiş) çekirdek session-start akışı
  // bozulmasın, sadece dürüst bir fallback'e düşsün (kullanıcı kararı).
  let openerDirective = STATIC_OPENER;
  let lastSessionSummaries: string | undefined;
  let openLoops: string | undefined;
  let targetedErrorClasses: string | undefined;
  let dayNoteDirective: string | undefined;
  let pendingDayNoteId: string | undefined;
  let rehearsedEventId: string | undefined;
  let debriefedEventId: string | undefined;
  let documentDirective: string | undefined;
  let pendingDocumentId: string | undefined;
  let contentLogDirective: string | undefined;
  let pendingContentLogId: string | undefined;
  let lifeEventId: string | undefined;
  let targetPhrases: string | undefined;
  let mandatoryCallback: string | undefined;
  /** Bu seansta prompt'a giren açık döngü — seans satırı yazıldıktan sonra
   *  asked_count/last_asked güncellenmesi için tutuluyor. */
  let askedLoopId: string | undefined;

  // Kullanıcı isteği (2026-09-02) — sözlü sınav provası. Bilinçli olarak
  // opener zincirinin EN BAŞINDA: kullanıcı /exam'den açıkça "beni sına"
  // dediyse o seans belge modu / randevu provası / life-event açılışı
  // ÇALIŞMAMALI. Bunların yan etkileri (belgeyi "kullanıldı" işaretleme,
  // notu teslim edilmiş sayma) de bilerek atlanıyor — bekleyen belge/not
  // bir sonraki NORMAL sohbete kalıyor, kaybolmuyor.
  let examDirective: ExamDirective | null = null;
  /* KONUSUZ TERİM (2026-10-20, 316329d4: topic'siz link → rastgele alt konu, terimler orada eşleşmedi → yanlış konu, sessizce).
     Konu yoksa terim dersin kavramlarında aranır; bulunursa o konu, bulunmazsa oturum AÇILMAZ — «Thema nicht gefunden». */
  if (body.examSubject && !body.continuation && !body.examTopic && Array.isArray(body.examTerms) && body.examTerms.length) {
    const terms = body.examTerms.filter((t) => typeof t === "string").slice(0, 8);
    const { data: hit } = await supabase.from("exam_syllabus_topics").select("subtopic_id, exam_concepts!inner(term_de)")
      .eq("subject_code", body.examSubject).in("exam_concepts.term_de", terms).limit(1);
    const st = ((hit ?? []) as { subtopic_id: string }[])[0]?.subtopic_id;
    if (st) body.examTopic = st;
    else return jsonResponse({ error: "thema_nicht_gefunden", message: `Thema nicht gefunden: «${terms.join("», «")}» (${body.examSubject}) — der Link braucht ein topic.` }, { status: 422 });
  }
  if (body.examSubject && !body.continuation) {
    try {
      examDirective = await buildExamDirective(supabase, body.userId, body.examSubject, {
        subtopicId: body.examTopic ?? null,
        kind: isSessionKind(body.examKind) ? body.examKind : undefined,
        terms: Array.isArray(body.examTerms) ? body.examTerms.filter((t) => typeof t === "string").slice(0, 8) : undefined,
        extra: body.examTopic2 && Array.isArray(body.examTerms2)
          ? { subtopicId: body.examTopic2, terms: body.examTerms2.filter((t) => typeof t === "string").slice(0, 8) }
          : null,
        werk: cleanWerk(body.examWerk),
      });
      if (!examDirective) console.error("session-start: bilinmeyen exam_subject", body.examSubject);
    } catch (err) {
      // Sınav bloğu kurulamazsa seans NORMAL sohbet olarak devam eder —
      // kullanıcı "arama açılmadı" ile karşılaşmaz.
      console.error("session-start: buildExamDirective failed (non-fatal):", err);
    }
  } else if (body.continuation && body.sessionId) {
    // Bug (2026-09-30): relay ~8. dakikada yeni bağlantı açıyor ve bu çağrı
    // examSubject taşımıyor — sınav bloğu HİÇ kurulmuyordu. 20 dakikalık
    // Prüfung ve 30 dakikalık Lernen seansı yarıda talimatsız, düz sohbete
    // dönüyordu. Seansın kendi satırından aynı ders/konu/kip/kavramlarla
    // yeniden kuruluyor; açılış aşağıda carryover'dan geliyor.
    try {
      const { data: prior } = await supabase
        .from("sessions")
        .select("mode, metrics")
        .eq("id", body.sessionId)
        .maybeSingle();
      const meta = prior?.metrics as
        | { exam_subject?: string; exam_subtopic?: string | null; exam_kind?: string | null; exam_concepts?: string[]; exam_werk?: unknown; exam_gesamt?: GesamtPlan }
        | null;
      if (prior?.mode === "assessment" && meta?.exam_subject) {
        examDirective = await buildExamDirective(supabase, body.userId, meta.exam_subject, {
          subtopicId: meta.exam_subtopic ?? null,
          kind: isSessionKind(meta.exam_kind ?? undefined) ? (meta.exam_kind as SessionKind) : undefined,
          conceptIds: meta.exam_concepts,
          relay: true,
          werk: cleanWerk(meta.exam_werk),
          gesamtPlan: meta.exam_gesamt ?? null,
        });
      }
    } catch (err) {
      console.error("session-start: exam directive rebuild on relay failed (non-fatal):", err);
    }
  }

  // Kullanıcı bildirdi (2026-09-04): Fransızca oturumda Max ilk cümlede
  // Almanca sohbetlerden bir konu açtı ("Meta a répondu à ta lettre ?").
  // A1'de bu konuşulamaz. Sınav dalı gibi, Fransızca da opener zincirinin
  // BAŞINDA duruyor: belge modu / randevu provası / life-event açılışı
  // çalışmıyor — hepsi Almanca bağlamlı. Bekleyen belge/not bir sonraki
  // ALMANCA sohbete kalıyor, kaybolmuyor.
  const beginnerFrench = body.languageMode === "fr" && !body.continuation;
  // Almanca adaptasyon değerleri (130 wpm, 18 kelime, B2) yalnız Almanca
  // için ölçüldü — Fransızca A1 ve İngilizce A2 seansına taşınırsa dil
  // bloğuyla çelişir (2026-09-04'te Fransızcada tam bu oldu).
  const learnerLanguage = body.languageMode === "fr" || body.languageMode === "en";
  // Kullanıcı isteği (2026-09-16): Fransızca = sıfırdan kurs. Ders bloğu
  // devir (relay) bağlantılarında da gidiyor — yoksa ~8. dakikada ders
  // planı kaybolur. Açılış yalnız ilk bağlantıda.
  const frenchCourse =
    body.languageMode === "fr" && !examDirective
      ? buildFrenchCourseDirective(readCourseState(profile?.settings), undefined, body.shortSession ?? false)
      : null;

  if (examDirective && !body.continuation) {
    openerDirective = examDirective.openerDirective;
  } else if (beginnerFrench && frenchCourse) {
    openerDirective = frenchCourse.openerDirective;
  } else if (beginnerFrench) {
    openerDirective =
      "Fang einfach und persönlich an, auf Französisch, A1: eine kurze Begrüssung und EINE leichte Frage aus dem Kennenlern-Bereich (wie es ihm geht, was er heute gemacht hat, was er isst). Kein Thema aus seinem deutschen Leben, keine Rückkehr zu einem früheren Gespräch, keine Frage mit mehr als sechs, sieben Wörtern.";
  } else if (body.continuation) {
    // Bug (2026-07-31, kullanıcı bildirdi): carryoverText request body'de
    // geliyordu ama hiçbir yerde prompt'a girmiyordu — relay her ~8dk'da
    // bir sessizce yeni bağlantı açtığında Max'ın o ana kadarki sohbetten
    // GERÇEKTEN hiç haberi yoktu, "nahtlos weiter" derken bile sıfırdan bir
    // açılış sorusu sormaya düşüyordu. Şimdi gerçek içerik enjekte ediliyor.
    const carryover = body.continuation.carryoverText?.trim();
    openerDirective = carryover
      // 2026-10-21 (620c7cb2): «GENAU da weiter» + Dialogzeilen → das Modell spielte den Verlauf Satz für Satz NOCH EINMAL ab.
      ? `Führe das Gespräch nahtlos weiter. Erwähne KEINEN Unterbruch. Unten der BISHERIGE Verlauf — nur zur Orientierung, KEIN Drehbuch: Alles mit «MAX HAT SCHON GESAGT» hast du bereits gesagt; wiederhole davon NICHTS (keinen Satz, keine Frage, kein Beispiel). Reagiere auf seine LETZTE Äusserung und mach mit dem NÄCHSTEN Schritt weiter.\nBISHERIGER VERLAUF:\n${carryover}`
      : "Führe das Gespräch nahtlos weiter. Erwähne KEINEN Unterbruch."; // §L5
  } else {
    try {
      const [
        { count: sessionCount },
        { data: episodic },
        { data: dueLoops },
        { data: errorRows },
        { data: dayNotes },
        { data: pendingDocs },
        { data: pendingContent },
      ] = await Promise.all([
        supabase.from("sessions").select("id", { count: "exact", head: true }).eq("user_id", body.userId),
        supabase
          .from("memories")
          .select("content")
          .eq("user_id", body.userId)
          .eq("layer", "episodic")
          .eq("user_hidden", false)
          // Özetler 30 günlük expires_at ile yazılıyor ama burada hiç
          // bakılmıyordu; süresi kapatılmış bir özet (ör. 2026-09-30'un
          // "iş sorma" demo talimatı) hâlâ "Was zuletzt passiert ist"e giriyordu.
          .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
          .order("first_seen", { ascending: false })
          .limit(2),
        // PART V (2026-08-02) — bulunan küçük kusur: bu sorgu expires_at'i
        // hiç kontrol etmiyordu (day_notes/documents sorguları hemen
        // altta/üstte zaten .gt("expires_at", now) kullanıyor, buradaki
        // atlanmıştı) — 14 gün sonra süresi dolmuş bir döngü hâlâ "açık"
        // sayılıp tekrar sorulabiliyordu.
        // Kök neden (2026-09-06, kullanıcı bildirdi — "hafızasında problem
        // var, her sohbette hep aynı şeyleri soruyor"):
        //   1) Bu sorgu `opened_session desc, limit 1` ile HER SEANSTA AYNI
        //      döngüyü seçiyordu.
        //   2) Seçilen döngünün sorulduğu HİÇBİR YERE yazılmıyordu —
        //      asked_count 22 satırın hepsinde 0, last_asked hepsinde null.
        //   3) Ve bu döngü mandatoryCallback'e besleniyor, yani Max'ın
        //      İLK CÜMLESİ oluyor ("bu bir öneri değil, ilk cümle bu").
        // Sonuç: aynı soru, her gün, kelimesi kelimesine.
        // Artık en az/en eski sorulan önce geliyor ve üç kez sorulmuş bir
        // döngü emekliye ayrılıyor (cevap gelmediyse dördüncüsü de gelmez).
        supabase
          .from("open_loops")
          .select("id, question_de, asked_count")
          .eq("user_id", body.userId)
          .eq("status", "open")
          .gt("expires_at", new Date().toISOString())
          .lt("asked_count", 3)
          .order("last_asked", { ascending: true, nullsFirst: true })
          .order("asked_count", { ascending: true })
          .limit(10),
        supabase
          .from("error_profile")
          .select("total_count, class_code, error_classes(label_de)")
          .eq("user_id", body.userId)
          .order("total_count", { ascending: false })
          .limit(2),
        // §7.6 "Gün içi kurtarma" — 48 saat içinde bırakılmış, henüz kullanılmamış not.
        supabase
          .from("day_notes")
          .select("id, transcript, target_de")
          .eq("user_id", body.userId)
          .is("used_in_session", null)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
          .limit(1),
        // §7.1 "Belge modu" — az önce çekilmiş, henüz bir seansa bağlanmamış belge.
        supabase
          .from("documents")
          .select("id, kind, summary_de, extracted_text")
          .eq("user_id", body.userId)
          .is("session_id", null)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
          .limit(1),
        // "Girdi diyeti" — henüz konuşulmamış, en son işaretlenen içerik.
        supabase
          .from("content_log")
          .select("id, kind, title")
          .eq("user_id", body.userId)
          .is("discussed_in", null)
          .order("created_at", { ascending: false })
          .limit(1),
      ]);

      if (episodic && episodic.length > 0) {
        lastSessionSummaries = stripBlocked(episodic.map((m) => m.content).join(" "));
      }
      // Engellenen konuya değen döngü atlanıyor (ilk uygun olan seçiliyor).
      const loop = ((dueLoops ?? []) as { id?: string; question_de?: string }[])
        .find((l) => l.question_de && !mentionsBlocked(l.question_de));
      if (loop?.question_de) {
        openLoops = loop.question_de;
        // "Soruldu" işaretini BURADA koyuyoruz: döngü prompt'a girdiği anda.
        // Kullanıcının gerçekten cevaplayıp cevaplamadığını burada bilemeyiz
        // (o analiz sonrası belli olur), ama tekrar tekrar sorulmasını
        // engellemek için prompt'a girmiş olması yeterli sinyal.
        askedLoopId = loop.id;
      }

      // FUNDAMENT.md §4.3 (2026-08-03) — "hatırladı" zorunlu geri dönüş.
      // Seans 2-6: her zaman zorunlu. Seans 7+: yalnızca vadesi gelmiş bir
      // açık döngü varsa. Öncelik zinciri (§4.4), gerçekten var olan
      // sinyallerle: açık döngü (yukarıda) > son seansın özeti > sabitlenmiş
      // bir profil anısı. "Zaman-duyarlı yakın zamanlı bahis" (§4.4'ün ikinci
      // basamağı) için ayrı bir çıkarım/LLM adımı YOK — bu proje bunu
      // uydurmak yerine atlıyor (openLoops zaten bunun gerçek karşılığı:
      // session-end'in kendi LLM analizinden çıkan, süresi dolmamış bir
      // takip maddesi).
      const sc = sessionCount ?? 0;
      const mandatoryCallbackEligible = sc >= 2 && sc <= 6 ? true : sc > 6 ? Boolean(openLoops) : false;
      if (mandatoryCallbackEligible) {
        mandatoryCallback = openLoops || lastSessionSummaries || newestFact || undefined;
        if (mandatoryCallback) {
          captureServerEvent(body.userId, "callback_delivered", { seq: sc });
        }
      }

      const errorLabels = (errorRows ?? [])
        .filter((r) => (r.total_count ?? 0) > 0)
        .map((r) => (r as unknown as { error_classes?: { label_de?: string } }).error_classes?.label_de)
        .filter((x): x is string => Boolean(x));
      if (errorLabels.length > 0) {
        targetedErrorClasses = `Er kämpft öfter mit: ${errorLabels.join(", ")}. Bau beiläufig ein paar korrekte Beispiele mit diesen Formen ein — nicht erklären, nur vorleben.`;
      }

      // "Kalıp bankası" — henüz 'mastered' olmamış, en fazla 6 kalıp.
      // dueAt gerçek bir FSRS zamanlaması değil (o mantık hiç yok) — bu
      // yüzden pratikte "henüz aktifleşmemiş tüm kalıplar" demek.
      const { data: duePhrases } = await supabase
        .from("srs_items")
        .select("target")
        .eq("user_id", body.userId)
        .in("item_type", ["phrase", "collocation", "structure"])
        .neq("state", "mastered")
        .lte("due_at", new Date().toISOString())
        .order("due_at", { ascending: true })
        .limit(6);
      // Engellenen konuya değen hiçbir girdi Max'in önüne konmuyor: kalıplar,
      // gün içi not, içerik, geçmiş randevu, konu havuzu. (Belge ve provası
      // kullanıcının o an kendi başlattığı şeyler — onlar filtrelenmiyor.)
      const phrases = (duePhrases ?? []).filter((p) => !mentionsBlocked(p.target));
      if (phrases.length > 0) {
        targetPhrases = phrases.map((p) => `"${p.target}"`).join(", ");
      }
      const pendingDayNote = dayNotes?.find((n) => !mentionsBlocked(`${n.transcript ?? ""} ${n.target_de ?? ""}`));
      if (pendingDayNote) {
        dayNoteDirective = `Er hat tagsüber eine kurze Sprachnotiz hinterlassen (wahrscheinlich etwas, das er nicht auf Deutsch sagen konnte): "${pendingDayNote.transcript}"${pendingDayNote.target_de ? ` — vermutlich meinte er: "${pendingDayNote.target_de}".` : "."} Bring das Thema von dir aus ins Gespräch, beiläufig, und benutz das Wort/die Wendung selber. Sag NIE, dass er eine Notiz hinterlassen hat.`;
        pendingDayNoteId = pendingDayNote.id;
      }

      // "Girdi diyeti" — ambient, opener'ı EZMİYOR. Sadece fırsat bulursan
      // doğal şekilde sor ("duydun mu?" tarzı), ödev/görev çerçevesi yok.
      const pendingContentItem = pendingContent?.find((c) => !mentionsBlocked(c.title ?? ""));
      if (pendingContentItem) {
        contentLogDirective = `Er hat kürzlich ${pendingContentItem.kind === "podcast" ? "einen Podcast gehört" : pendingContentItem.kind === "video" ? "ein Video geschaut" : "einen Artikel gelesen"}: "${pendingContentItem.title}". Wenn es sich im Gespräch natürlich ergibt, frag ihn beiläufig danach ("Häsch du das ghört mit...?" o.ä.) — was er davon hielt. Kein Verhör, keine Pflicht, nur wenn es passt.`;
        pendingContentLogId = pendingContentItem.id;
      }

      // §7.1 "Belge modu" — az önce çekilmiş bir belge varsa bu seansın TEK
      // odağı bu olur (kullanıcı fotoğrafı çekti, hemen konuşmayı bekliyor).
      // Provası/debriefing/konu havuzu bu durumda atlanır.
      const pendingDocument = pendingDocs?.[0];
      if (pendingDocument) {
        documentDirective = `${DOCUMENT_MODE_DE}\n\n## Das Dokument (gerade fotografiert)\nArt: ${pendingDocument.kind}\nZusammenfassung: ${pendingDocument.summary_de ?? "(keine automatische Zusammenfassung — lies den vollen Text)"}\n\nVoller Text:\n${pendingDocument.extracted_text}`;
        openerDirective =
          "Fass das Dokument, das er dir grad gezeigt hat, in 2-3 eigenen Sätzen zusammen — nicht vorlesen, keine Liste. Dann frag ihn, was er davon versteht.";
        pendingDocumentId = pendingDocument.id;
      }

      // §7.4 — provası (Rollenspiel) veya debriefing. Aynı seansta ikisi
      // birden olmaz: provası ana ekrandan tetiklendiyse (rehearseEventId)
      // önceliklidir; değilse, geçmiş bir randevunun debriefing'i sorulur.
      if (pendingDocument) {
        // atlandı — belge önceliği yukarıda uygulandı.
      } else if (body.rehearseEventId) {
        const { data: ev } = await supabase
          .from("upcoming_events")
          .select("title, org_name, notes")
          .eq("id", body.rehearseEventId)
          .eq("user_id", body.userId)
          .single();
        if (ev) {
          openerDirective = `PROVASI (Rollenspiel): Du spielst die Person, die er bei "${ev.title}"${ev.org_name ? ` (${ev.org_name})` : ""} treffen wird. Realistisch, nicht nett — stell die Fragen, die wirklich kommen, hak nach wenn er unsicher antwortet.${ev.notes ? ` Kontext: ${ev.notes}` : ""} Nach ein paar Minuten fall aus der Rolle und sag ihm EINE Sache, die gut war (nicht drei).`;
          rehearsedEventId = body.rehearseEventId;
        }
      } else {
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        const { data: dueEvents } = await supabase
          .from("upcoming_events")
          .select("id, title")
          .eq("user_id", body.userId)
          .is("debriefed_at", null)
          .lt("occurs_at", new Date().toISOString())
          .gt("occurs_at", sevenDaysAgo)
          .limit(1);
        const dueEvent = dueEvents?.find((e) => !mentionsBlocked(e.title ?? ""));
        if (dueEvent) {
          openerDirective = `Frag ihn, wie es bei "${dueEvent.title}" gelaufen ist — nicht "wie war's", das ist zu einfach. Frag konkret: wer war da, was haben sie gefragt, was hat er gesagt. Am Ende: was würde er nächstes Mal anders machen.`;
          debriefedEventId = dueEvent.id;
        } else {
          // "Life Engine" — belge/provası/debriefing yoksa, Max'ın kendi
          // hayatından kullanılabilir bir olay varsa açılışı o yapar (I4:
          // "Max her seansa anlatacak bir şeyle gelir"). Konu havuzundan
          // önce, çünkü daha zengin bir açılış — ama gerçek randevulardan
          // sonra, onlar zaman-kritik.
          const { data: lifeEvents } = await supabase
            .from("max_life_events")
            .select("id, headline_de, detail_de")
            .eq("user_id", body.userId)
            .is("used_in_session", null)
            .lte("usable_from", new Date().toISOString())
            .gt("expires_at", new Date().toISOString())
            .order("usable_from", { ascending: true })
            .limit(1);
          const lifeEvent = lifeEvents?.[0];
          if (lifeEvent) {
            openerDirective = `Erzähl als Erstes von dir aus, was dir passiert ist: "${lifeEvent.headline_de}" — ${lifeEvent.detail_de} Erzähl es mit eigenen Worten, wie du es einem Kollegen erzählen würdest, nicht wortwörtlich vorlesen. Frag danach, was bei ihm los war.`;
            lifeEventId = lifeEvent.id;
          }
        }
      }

      // İlk gerçek seans: sabit sıcak açılış. Sonrasında: konu havuzundan,
      // son kullanılanları atlayarak (§THEMENVORRAT, kullanıcı 2026-07-30).
      // Belge/provası/debriefing/life-event varsa konu havuzu ATLANIR — o seansın tek odağı bu.
      // Bkz. altta: iki bağımsız blok (konu seçimi, haftalık odak) aynı
      // `settings` satırına yazabilir — ikisi de aynı `settings` REST
      // isteğinden ayrı ayrı update atarsa, ikincisi birincinin değişikliğini
      // sessizce ezerdi (her ikisi de closure'daki eski `settings`'i
      // temel alırdı). Bu yüzden tek bir birikmiş patch, TEK bir update'te.
      const settingsPatch: Record<string, unknown> = {};

      if ((sessionCount ?? 0) > 0 && !pendingDocument && !rehearsedEventId && !debriefedEventId && !lifeEventId) {
        const recentTopics = settings.recent_topics ?? [];
        // PART V "E2" — bkz. topics.ts üstündeki not: gerçek ömür-boyu
        // kullanım sayacıyla ağırlıklandırılmış seçim, az kullanılan
        // konulara yumuşak bir öncelik veriyor.
        const usageCounts = settings.topic_usage_count ?? {};
        let { index, text } = pickTopic(recentTopics, usageCounts);
        for (let tries = 0; tries < 5 && mentionsBlocked(text); tries++) {
          ({ index, text } = pickTopic([...recentTopics, index], usageCounts));
        }
        // FUNDAMENT.md §8.4 (2026-08-03, gerçek verle bulundu): eski metin
        // "als etwas, das dir selbst passiert ist, ODER als Frage an ihn"
        // dedikten sonra modele nakit bir soru seçeneği bırakıyordu — gerçek
        // son 12 seansın açılışı okunduğunda, tam bu yoldan geçenlerin
        // birçoğu ("hesch du au scho mal...", "ich hab mal ne Frage...")
        // hiç anlatmadan direkt soruyla açmıştı. §24.2'nin "Max ASLA soru ile
        // açmaz" kuralına aykırıydı. Artık ikisi de zorunlu anlatım İÇERİYOR
        // — soru sadece anlatımdan SONRA gelebilir, hiçbir dalda çıplak bir
        // soruyla açılmıyor.
        openerDirective = `Bring dieses Thema natürlich ins Gespräch ein (nicht wortwörtlich vorlesen, mach's zu deinem eigenen Einstieg, auf Schweizerdeutsch/Hochdeutsch je nach Sitzung): "${text}" — erzähl zuerst kurz, was dir dazu eingefallen ist oder was dir dazu passiert ist (auch wenn's nur ein Gedanke war, den du gerade hattest), und frag ERST DANACH ihn dazu. Dein allererster Satz ist NIE eine nackte Frage ohne Kontext.`;
        settingsPatch.recent_topics = [...recentTopics, index].slice(-20);
        settingsPatch.topic_usage_count = { ...usageCounts, [index]: (usageCounts[index] ?? 0) + 1 };
      }

      // PART V "E1 — Haftalık tek odak" (2026-08-02): haftanın ilk
      // session-start çağrısında (Pazartesi 00:00 Europe/Zurich'e göre
      // hesaplanan hafta başlangıcı, settings.weekly_focus'takinden farklıysa)
      // errorRows'tan (yukarıda zaten sorgulanmış, en yüksek total_count'a
      // göre sıralı) en yüksek sınıf seçilip sabitlenir. Yeni bir sorgu/tablo
      // YOK — mevcut error_profile verisi yeniden kullanılıyor.
      if (errorRows && errorRows.length > 0 && (errorRows[0].total_count ?? 0) > 0) {
        const zurichNow = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Zurich" }));
        const dayOfWeek = zurichNow.getDay(); // 0=Pazar
        const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        const weekStart = new Date(zurichNow);
        weekStart.setDate(zurichNow.getDate() - mondayOffset);
        const weekStartStr = weekStart.toISOString().slice(0, 10);
        if (settings.weekly_focus?.week_start !== weekStartStr) {
          const topClassCode = errorRows[0].class_code as string | undefined;
          if (topClassCode) {
            settingsPatch.weekly_focus = { class_code: topClassCode, week_start: weekStartStr };
          }
        }
      }

      if (Object.keys(settingsPatch).length > 0 && !body.dryRun) {
        // settings seansın başında okundu; aradaki saniyelerde analiz hattı
        // topic_blocklist'e bir konu eklemiş olabilir. Eski kopyayı geri
        // yazmak onu silerdi — yazmadan hemen önce taze oku.
        const { data: fresh } = await supabase.from("profiles").select("settings").eq("id", body.userId).single();
        await supabase
          .from("profiles")
          .update({ settings: { ...(fresh?.settings ?? settings), ...settingsPatch } })
          .eq("id", body.userId);
      }
    } catch (err) {
      console.error("session-start enrichment failed (non-fatal, falling back):", err);
    }
  }

  // L1c — MAX-GELISTIRME.md §6/§11/§19.1. Varsayılan hepsi kapalı; env
  // bayraklarıyla teker teker açılır (Supabase secrets: FEATURE_ADVICE vb).
  const behaviorFlags = readBehaviorFlags();

  // "Kapanış düzeltmesi" — çoklu-seans frekans kısıtı model tarafından
  // görülemez, o yüzden BİR KERE zar atılıp seansa sabitleniyor. Relay
  // reconnect'lerinde (continuation) aynı seansın önceki kararı okunuyor,
  // TEKRAR ATILMIYOR — aksi halde prompt seans ortasında değişirdi.
  let closingNoteEligible = false;
  if (behaviorFlags.closingNote) {
    try {
      if (body.continuation && body.sessionId) {
        const { data: existing } = await supabase
          .from("sessions")
          .select("closing_note_eligible")
          .eq("id", body.sessionId)
          .single();
        closingNoteEligible = existing?.closing_note_eligible ?? false;
      } else {
        closingNoteEligible = Math.random() < 1 / 3; // "~1 seansta 3'te 1"
      }
    } catch (err) {
      console.error("closing-note eligibility check failed (non-fatal):", err);
    }
  }
  const behaviorExtensions = assembleBehaviorExtensions(behaviorFlags, closingNoteEligible);

  const prompt = assembleSystemPrompt({
    // Fransızca da artık hayatı hakkında bir SOHBET (kullanıcı isteği
    // 2026-10-08) — olgular orada da gidiyor; neyin o seviyede
    // konuşulabileceğine kurs bloğu karar veriyor (french-course.ts).
    userModelFacts: profileFacts,
    identity,
    behaviorExtensions: behaviorExtensions || undefined,
    // 2026-10-23 — sınavda sohbet katmanı dışarıda (prompts.ts assembleExamPrompt). Dil sınavında (EN/FR) olgular yalnız
    // soru malzemesi olarak, en yeni 8'i; Almanca anlatılan derste hiç.
    exam: examDirective
      ? { name: profile?.persona_name ?? "Max",
          materialFacts: examDirective.subject.exam_language === "de" ? undefined : profileFacts.slice(-8) }
      : undefined,
    sessionContext: {
      profileFacts,
      mood: maxState?.mood ?? "neutral",
      openerDirective,
      lastSessionSummaries,
      openLoops,
      blockedTopics,
      languageMode: body.languageMode ?? "de-CH",
      shortSession: body.shortSession ?? false,
      // Bunların hepsi Almanca içerik taşıyor (gün içi sesli not, okunan
      // içerik, fotoğraflanan belge) — A1 Fransızcada hiçbiri konuşulamaz.
      // (2026-09-06: bu alanlar yukarıda BİR KEZ DAHA yazılıydı — Fransızca
      // eklenirken koşullu sürüm eklenip koşulsuz olanlar silinmemişti.
      // Çalışma zamanında sonuncu kazandığı için davranış doğruydu, ama
      // Edge Function'lar `pnpm typecheck`e dahil olmadığı için TS1117
      // uyarısı fark edilmemişti.)
      dayNoteDirective: beginnerFrench ? undefined : dayNoteDirective,
      contentLogDirective: beginnerFrench ? undefined : contentLogDirective,
      documentDirective: beginnerFrench ? undefined : documentDirective,
      mandatoryCallback: beginnerFrench ? undefined : mandatoryCallback,
      examDirective: examDirective?.directive,
      courseDirective: frenchCourse?.directive,
    },
    linguisticTargets: {
      examMode: Boolean(examDirective),
      courseActive: Boolean(frenchCourse),
      // Fransızca oturumda seviye A1 (kullanıcı bildirdi, 2026-09-04) —
      // Almanca B1 hedefleri buraya taşınırsa Max A1'e göre konuşmasını
      // isteyen dil bloğuyla çelişen bir talimat almış olur.
      // Kullanıcı isteği (2026-09-04): "ben kendimi geliştirdikçe o da
      // sohbet seviyesini geliştirsin." Fransızca seviyesi Almancadan
      // BAĞIMSIZ tutuluyor (profiles.settings.language_levels.fr);
      // yükseltmek için: pnpm lang:level fr A2
      level: (() => {
        const stored = (profile?.settings as { language_levels?: Record<string, string> } | undefined)?.language_levels;
        // Fransızca seviyesi haftalık merdivenden geliyor (french-course.ts FR_LADDER).
        if (body.languageMode === "fr") return frenchCourse?.level.cefr ?? stored?.fr ?? "A1";
        if (body.languageMode === "en") return stored?.en ?? "A2";
        // Almanca da artık kayıtlı seviyeyi okuyor (kullanıcı isteği
        // 2026-10-08: "Max B2-C1 konuşsun"). Eskiden undefined dönüyordu ve
        // prompt sabit "B1"e düşüyordu — analiz hattı seviye yazmıyor.
        // Değiştirmek için: pnpm lang:level de C1
        return stored?.de;
      })(),
      // Fransızca A1'de Almanca adaptasyon değerleri geçersiz: onlar
      // aylarca ölçülmüş ALMANCA B1 hedefleri (130 wpm, 18 kelime, B2
      // kelime). Fransızca oturuma taşınırsa dil bloğuyla çelişiyor ve
      // kullanıcı hiçbir şey anlamıyor (2026-09-04'te tam bu oldu).
      // targetPhrases/targetedErrorClasses de Almanca içerik — Fransızca
      // seansta hiç gönderilmiyor.
      targetPhrases: learnerLanguage ? undefined : targetPhrases,
      targetWpm: body.languageMode === "fr" ? (frenchCourse?.level.wpm ?? 60) : body.languageMode === "en" ? 110 : (adaptation.target_wpm ?? 130),
      maxSentenceLen: body.languageMode === "fr" ? (frenchCourse?.level.maxWords ?? 5) : body.languageMode === "en" ? 10 : (adaptation.max_sentence_len ?? 18),
      subclauseDensityPct: body.languageMode === "fr" ? (frenchCourse?.level.cefr === "A2" ? 10 : 0) : body.languageMode === "en" ? 15 : Math.round((adaptation.subclause_density ?? 0.35) * 100),
      vocabBandCeiling: body.languageMode === "fr" ? (frenchCourse?.level.cefr ?? "A1") : body.languageMode === "en" ? "A2" : (adaptation.vocab_band_ceiling ?? "B2"),
      idiomRatePct: learnerLanguage ? 0 : Math.round((adaptation.idiom_rate ?? 0.05) * 100),
      targetedErrorClasses: learnerLanguage ? undefined : targetedErrorClasses,
    },
  });
  // 2026-10-08 — Lernen'de cevap biçimi talimatın iki ucunda (A/B ölçümü exam-mode.ts
  // LERNEN_FORM_DE notunda). Klasik sohbet, blitz ve lernprobe değişmiyor (werk de sınav simülasyonu — 2026-10-08 ölçüldü: şablonsuz övüyor/açıklıyordu).
  // Prüfung/Vertiefung (gerçek sınav simülasyonu) için de aynı yöntem — PRUEFUNG_FORM_DE notu.
  const form = examDirective?.kind === "lernen" ? LERNEN_FORM_DE
    : examDirective?.kind === "werkbegleitung" || examDirective?.kind === "werkrueckblick" ? WERKBEGLEITUNG_FORM_DE
    : examDirective?.kind === "pruefung" || examDirective?.kind === "vertiefung" || examDirective?.kind === "werk" || examDirective?.kind === "gesamt"
      || examDirective?.kind === "werkkurz" || examDirective?.kind === "werkprova" ? PRUEFUNG_FORM_DE : "";
  if (form) {
    prompt.cached = `${form}\n\n${prompt.cached}`;
    prompt.dynamic = `${prompt.dynamic}\n\n${form}`;
  }

  // SPRINT-C.md §C0.1 — dryRun burada, sessions satırından/quota-token
  // mint'inden ÖNCE çıkıyor. HİÇBİR gerçek seans/DB yan etkisi yok.
  if (body.dryRun) {
    // 2026-10-09: test düzeneği (tools/max-davranis) gerçek planı görsün — yan etkisiz alanlar
    return jsonResponse({ provider: preflight.provider, systemPrompt: prompt,
      ...(examDirective?.lernplan?.length ? { lernplan: examDirective.lernplan } : {}),
      ...(examDirective?.fruehereFragen?.length ? { fruehereFragen: examDirective.fruehereFragen } : {}),
      ...(examDirective?.pruefungssimulation ? { pruefungssimulation: examDirective.pruefungssimulation } : {}),
      ...(examDirective?.visuals?.length ? { visuals: examDirective.visuals } : {}),
      // 2026-11-15 (Suat: gerçek süre + ekranda saat; ekranda pasaj/materyal) — yalnız sınav kiplerinde dolu
      ...(examDirective?.pruefungsZeit ? { pruefungsZeit: examDirective.pruefungsZeit } : {}),
      ...(examDirective?.pruefungsMaterial ? { pruefungsMaterial: examDirective.pruefungsMaterial } : {}),
      ...(examDirective?.captionTerms?.length ? { captionTerms: examDirective.captionTerms } : {}) });
  }

  // CANLI MODEL (2026-10-14): varsayılan env; seans başına izin listesinden seçilebilir (?model=, yalnız sunucuda denetlenir).
  // Devirde (continuation) seansın kendi modeli korunur — yoksa karşılaştırma aynı oturumda iki modeli karıştırırdı.
  const LIVE_MODELS = ["gemini-3.1-flash-live-preview", "gemini-3.8-live"];
  let liveModelSecimi: string | null = body.liveModel && LIVE_MODELS.includes(body.liveModel) ? body.liveModel : null;
  if (body.continuation && body.sessionId && !liveModelSecimi) {
    const { data: prev } = await supabase.from("sessions").select("metrics").eq("id", body.sessionId).maybeSingle();
    const pm = (prev?.metrics as { live_model?: string } | null)?.live_model;
    if (pm && LIVE_MODELS.includes(pm)) liveModelSecimi = pm;
  }
  // 3. sessions satırı. Relay çağrısında (continuation) yeni satır AÇILMAZ —
  //    aynı mantıksal seans sürer, sadece alttaki bağlantı değişir (§L5).
  let sessionId: string;
  if (body.continuation && body.sessionId) {
    sessionId = body.sessionId;
  } else {
    const { data: inserted, error } = await supabase
      .from("sessions")
      .insert({
        user_id: body.userId,
        status: "live",
        // Sözlü prova seansı normal sohbetten AYRI sayılmalı: ölçüm
        // kapıları 'assessment' modunu zaten dışlıyor (transcribe-measure),
        // ve analiz sonrası bu seanstan gramer/kelime değil SINAV raporu
        // çıkıyor.
        mode: examDirective ? "assessment" : "free",
        // Seansın dili artık kalıcı (migration 0043) — analiz hattı buna
        // bakarak dile özgü davranıyor. Sınav provasında sınavın kendi
        // dili geçerli (Französisch sözlüsü Fransızca yapılıyor).
        language_mode: examDirective
          ? (examDirective.subject.exam_language === "de" ? "de-DE" : examDirective.subject.exam_language)
          : (body.languageMode ?? "de-CH"),
        metrics: examDirective
          ? {
              exam_subject: examDirective.subject.code,
              // Konu ve materyal seansın BAŞINDA seçiliyor (bkz.
              // exam-mode.ts chooseTopic) — analiz aşamasında modelin
              // transkriptten konuyu "tahmin etmesine" bırakılmıyor,
              // yoksa exam_topic_coverage her seferinde biraz farklı
              // yazılmış bir konu adıyla şişerdi.
              exam_topic: examDirective.topic || null,
              exam_material_id: examDirective.materialId,
              // Analiz aşaması bunları kullanıyor: hangi kipte, hangi alt
              // konuda, hangi kavramlar soruldu.
              exam_subtopic: examDirective.subtopicId,
              exam_kind: examDirective.kind,
              exam_concepts: examDirective.conceptIds,
              // 2026-10-09: bugünkü birim planı — rapor birim birim işaretler
              exam_units: examDirective.unitIds ?? [],
              // D11 (DALGA 1): unitId per screen Punkt — the report maps «Punkt n» through this, not the exam_units index
              ...(examDirective.punkte?.length ? { exam_punkte: examDirective.punkte } : {}),
              ...(examDirective.fragenIds?.length ? { exam_fragen: examDirective.fragenIds } : {}),
              ...(examDirective.tagespaketKeys?.length ? { exam_tagespaket: examDirective.tagespaketKeys } : {}),
              ...(examDirective.gesamt ? { exam_gesamt: examDirective.gesamt } : {}),
              // 2026-10-14: werkkurz/werkprova görevi — relay aynı görevle yeniden kurulsun, uzh-prep dökümü eşlesin
              ...(cleanWerk(body.examWerk) ? { exam_werk: cleanWerk(body.examWerk) } : {}),
              live_model: liveModelSecimi ?? Deno.env.get("GEMINI_LIVE_MODEL_ID") ?? "gemini-3.1-flash-live-preview",
            }
          : null,
        provider: preflight.provider,
        opener_event_id: lifeEventId ?? null,
        closing_note_eligible: closingNoteEligible,
        // FUNDAMENT.md §7.3 "callback_delivered" göstergesi.
        mandatory_callback_issued: Boolean(mandatoryCallback),
      })
      .select("id")
      .single();
    if (error || !inserted) {
      return jsonResponse({ error: "session_insert_failed", detail: error?.message }, { status: 500 });
    }
    sessionId = inserted.id;
  }

  // §7.6 — not bu seansa "teslim edildi" sayılır (prompt'a girdi), tekrar
  // gösterilmesin. Best-effort — başarısız olsa bile seansı engellemez.
  if (pendingDayNoteId) {
    await supabase.from("day_notes").update({ used_in_session: sessionId }).eq("id", pendingDayNoteId);
  }
  // §7.4 — provası/debriefing bu seansa "teslim edildi" sayılır, tekrar sorulmaz.
  if (rehearsedEventId) {
    await supabase.from("upcoming_events").update({ rehearsed_at: new Date().toISOString() }).eq("id", rehearsedEventId);
  }
  if (debriefedEventId) {
    await supabase.from("upcoming_events").update({ debriefed_at: new Date().toISOString() }).eq("id", debriefedEventId);
  }
  // Kök neden (2026-09-06) — açık döngü prompt'a girdi, işaretlenmezse
  // yarın da aynısı girer. Bu satır olmadığı için 22 döngünün hepsi
  // asked_count=0'da kalmıştı ve Max her sohbete aynı soruyla başlıyordu.
  if (askedLoopId) {
    try {
      const { data: cur } = await supabase.from("open_loops").select("asked_count").eq("id", askedLoopId).single();
      await supabase
        .from("open_loops")
        .update({ asked_count: (cur?.asked_count ?? 0) + 1, last_asked: new Date().toISOString() })
        .eq("id", askedLoopId);
    } catch (err) {
      // İşaretleyemezsek seans yine de kurulmalı — en kötü ihtimalle aynı
      // döngü bir kez daha sorulur.
      console.error("open_loops asked_count update failed (non-fatal):", err);
    }
  }
  // §7.1 — belge bu seansa bağlandı, tekrar enjekte edilmesin.
  if (pendingDocumentId) {
    await supabase.from("documents").update({ session_id: sessionId }).eq("id", pendingDocumentId);
  }
  // "Girdi diyeti" — bu seansta gündeme getirilme fırsatı verildi, tekrar enjekte edilmesin.
  if (pendingContentLogId) {
    await supabase.from("content_log").update({ discussed_in: sessionId }).eq("id", pendingContentLogId);
  }
  // "Life Engine" — bu olay bu seansta kullanıldı, tekrar açılış olarak gelmesin.
  if (lifeEventId) {
    await supabase
      .from("max_life_events")
      .update({ used_in_session: sessionId, used_at: new Date().toISOString() })
      .eq("id", lifeEventId);
  }

  // 4. Provider kararına göre dön.
  if (preflight.provider === "browser-chained") {
    return jsonResponse({
      sessionId,
      provider: "browser-chained",
      notice: preflight.notice ?? "Max bugün ekonomik modda — sesi biraz garip.",
      systemPrompt: prompt, // client bunu /api/voice/chained-llm'e her turn'de iletir
    });
  }

  // Gemini Live ephemeral token mint.
  // Doğrulandı (2026-07-29) — ai.google.dev/gemini-api/docs/live-api/ephemeral-tokens
  // (MAX-LEAN §L1). Model id env'den okunuyor, asla hardcode değil (§L6 T4);
  // 404 alınırsa apps/web/app/api/health/models güncel listeyi loglar.
  const modelId = liveModelSecimi ?? Deno.env.get("GEMINI_LIVE_MODEL_ID") ?? "gemini-3.1-flash-live-preview";
  const geminiApiKey = Deno.env.get("GEMINI_API_KEY");

  if (!geminiApiKey) {
    await recordQuotaEvent(supabase, "gemini-live", "GEMINI_API_KEY missing");
    captureServerEvent(body.userId, "quota_fallback_triggered", { provider: "gemini-live" });
    return jsonResponse({
      sessionId,
      provider: "browser-chained",
      notice: "Max şu an ulaşılamıyor, ekonomik modda devam ediyoruz.",
      systemPrompt: prompt,
    });
  }

  /* ÜCRETSİZ ANAHTAR ÖNCE, ÜCRETLİ YEDEK (2026-10-17, Suat: «verilerimize erişilebilir, problem yok» — MAX-LEAN T2 kabul).
     [2026-11-20 çözüldü: buradaki eski cümle «tek ücretsiz proje; birden çok anahtar döndürülmez, şartlar yasaklıyor» aynı gün
     aşağıdaki Suat kararıyla GEÇERSİZ — iki ücretsiz anahtar kullanılır. Şart (MAX-LEAN T1): her ücretsiz anahtarın projesinde
     billing KAPALI; ücretli GEMINI_API_KEY ayrı projede. DECISIONS.md 2026-11-20.] MAX_FREE_KEY yoksa ya da istemci
     keyTier:"paid" isterse (ücretsiz kota bağlantı ortasında 1011/429 ile kapandı → devir) doğrudan ücretli anahtar.
     Anahtar asla loglanmaz; yanıtta yalnız keyTier gider, istemci her turu bu katmanla kaydeder (fiyat: ücretsiz tur 0). */
  /* 2026-10-17 (Suat, doğrudan bu terminalde: «google müşteri hizmetleri 2. anahtara izin verdi … iki anahtarı da kullanabilirsin»):
     sıra ücretsiz-1 → ücretsiz-2 → ücretli. İstemci keyTier ile başlangıç yuvasını söyler (kota bağlantı ortasında dolunca bir sonraki). */
  const freeKey = Deno.env.get("MAX_FREE_KEY"), freeKey2 = Deno.env.get("MAX_FREE_KEY_2");
  /* 2026-12-02 (Suat: iki yeni ücretsiz proje anahtarı, «ücretsizlerden dönsün, en son ücretliye atlasın»): yuva 3 ve 4. */
  const freeKey3 = Deno.env.get("MAX_FREE_KEY_3"), freeKey4 = Deno.env.get("MAX_FREE_KEY_4");
  // MAX_RECHERCHE_TOOL=1: Lernen'de arama Live DIŞINDA (recherche aracı, apps/web /api/exam/recherche) → Lernen de ücretsiz anahtarı dener.
  const rechercheTool = Deno.env.get("MAX_RECHERCHE_TOOL") === "1";
  /* 2026-10-17 ölçüldü: ücretsiz katmanda Live + googleSearch kotası 0 — kurulumda 1011 «quota exceeded» (araç/sıkıştırma sorunsuz).
     Lernen'de Websuche açıksa (recherche aracı kapalı) Lernen doğrudan ücretli; özellik eksilmez. */
  const aramaVar = examDirective?.kind === "lernen" && !rechercheTool;
  const yuvalar: ("free" | "free2" | "free3" | "free4" | "paid")[] = [...(freeKey ? ["free" as const] : []), ...(freeKey2 ? ["free2" as const] : []),
    ...(freeKey3 ? ["free3" as const] : []), ...(freeKey4 ? ["free4" as const] : []), "paid"];
  const SIRA = ["free", "free2", "free3", "free4", "paid"] as const; // istenen yuva yoksa (ör. free2 sırrı yok) GERİYE değil, sıradaki var olana
  const istenen = aramaVar ? SIRA.indexOf("paid") : Math.max(0, SIRA.indexOf(body.keyTier ?? "free"));
  const tierSirasi = yuvalar.filter((y) => SIRA.indexOf(y) >= istenen);
  try {
    const now = Date.now();
    let tokenRes: Response | null = null;
    let keyTier: "free" | "free2" | "free3" | "free4" | "paid" = "paid";
    for (const tier of tierSirasi) {
      keyTier = tier;
      tokenRes = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
      method: "POST",
      headers: {
        "x-goog-api-key": tier === "free" ? freeKey! : tier === "free2" ? freeKey2! : tier === "free3" ? freeKey3! : tier === "free4" ? freeKey4! : geminiApiKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        uses: 1,
        newSessionExpireTime: new Date(now + 2 * 60 * 1000).toISOString(), // 2 dk icinde baglan
        expireTime: new Date(now + 30 * 60 * 1000).toISOString(), // baglandiktan sonra 30 dk mesaj penceresi
        // Not (2026-07-30): ilk denemede "liveConnectConstraints" diye bir alan
        // yazılmıştı, gerçek şemada yok (400 döndü: "Unknown name
        // liveConnectConstraints"). Doğru alan `bidiGenerateContentSetup` ama
        // model zaten client'ın WebSocket setup mesajında (webrtc-client.ts)
        // belirtiliyor — token'ı modele kilitlemeye gerek yok, alanı kaldırdık.
      }),
    });
      if (tokenRes.ok) break;
      if (tier !== "paid") console.warn(`${tier} key mint failed: ${tokenRes.status} — next slot`);
    }
    if (!tokenRes || !tokenRes.ok) {
      throw new Error(`ephemeral token mint failed: ${tokenRes?.status} ${await tokenRes?.text()}`);
    }
    const tokenBody = await tokenRes.json();
    // POST v1beta/auth_tokens bir AuthToken kaynağı döner; dokümantasyon
    // örnekleri alan adında tutarsız (`token.name` vs kaynağın kendi `name`
    // alanı) — ikisini de dene, ilk gerçek çağrıda kesinleşecek.
    const tokenValue = tokenBody.name ?? tokenBody.token?.name ?? tokenBody.token;
    if (!tokenValue) {
      throw new Error(`ephemeral token response missing token/name: ${JSON.stringify(tokenBody)}`);
    }

    return jsonResponse({
      sessionId,
      provider: "gemini-live",
      modelId,
      keyTier,
      token: tokenValue,
      expiresAt: tokenBody.expireTime ?? null,
      systemPrompt: prompt,
      voiceId: personaVoiceId,
      // Sınav oturumunda (devir dahil — examDirective relay'de yeniden
      // kuruluyor) Live modeline Google Search açılıyor. Gerçek API'de
      // sınandı 2026-10-08: gemini-3.1-flash-live-preview kabul ediyor,
      // groundingMetadata ile cevap veriyor. Klasik sohbette alan yok.
      // 2026-10-08 (ölçüm sonrası): yalnız LERNEN. Sınav simülasyonunda jüri araştırmaz; ayrıca
      // canlı ölçümde aramalı turların ~%2,5'inde model arama komutunu SESLİ okudu
      // («google:search{queries:…}») — sınavın ortasında bu olmamalı.
      ...(examDirective?.kind === "lernen" ? (rechercheTool ? { recherche: true } : { googleSearch: true }) : {}),
      // 2026-10-09: altyazıda vurgulanacak terimler (yalnız sınav oturumu)
      ...(examDirective?.captionTerms?.length ? { captionTerms: examDirective.captionTerms } : {}),
      ...(examDirective?.visuals?.length ? { visuals: examDirective.visuals } : {}),
      ...(examDirective?.lernplan?.length ? { lernplan: examDirective.lernplan } : {}),
      ...(examDirective?.fruehereFragen?.length ? { fruehereFragen: examDirective.fruehereFragen } : {}),
      // 2026-11-15 (Suat: gerçek süre + ekranda saat; ekranda pasaj/materyal) — yalnız sınav kiplerinde dolu
      ...(examDirective?.pruefungsZeit ? { pruefungsZeit: examDirective.pruefungsZeit } : {}),
      ...(examDirective?.pruefungsMaterial ? { pruefungsMaterial: examDirective.pruefungsMaterial } : {}),
      ...(examDirective?.pruefungssimulation ? { pruefungssimulation: examDirective.pruefungssimulation } : {}),
      ...(examDirective
        ? { speechLanguageCode: ({ de: "de-DE", fr: "fr-FR", en: "en-US" } as Record<string, string>)[examDirective.subject.exam_language] ?? "de-DE" }
        : {}),
    });
  } catch (err) {
    await recordQuotaEvent(supabase, "gemini-live", String(err));
    captureServerEvent(body.userId, "quota_fallback_triggered", { provider: "gemini-live" });
    return jsonResponse({
      sessionId,
      provider: "browser-chained",
      notice: "Max şu an ulaşılamıyor, ekonomik modda devam ediyoruz.",
      systemPrompt: prompt,
    });
  }
}, "session-start"));
