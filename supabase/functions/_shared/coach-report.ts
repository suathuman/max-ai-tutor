// Kullanıcı isteği (2026-09-02): "hergün 30 dk konuşuyorum ama hep aynı
// konuşmaları yapıyorum" — her sohbetten sonra (1) 15 kelimelik bir öneri
// listesi, (2) detaylı bir gramer raporu. Bkz. migration 0039.
//
// NEDEN AYRI BİR LLM ÇAĞRISI (analyze-session'ın tek JSON'ına eklenmedi):
// analyze-session'ın çağrısı bir ÇIKARIM işi — transkriptte gerçekten olan
// şeyleri (hata, gap, olgu) sadakatle çıkarıyor ve "uydurma" açıkça
// yasaklanmış. Buradaki iş ise tam tersi bir ÜRETİM işi — "bunu da
// diyebilirdin", "şunu şöyle çalış". İkisini tek prompt'a koymak her iki
// tarafı da bozar: çıkarım tarafı üretmeye başlar (hata uydurur), üretim
// tarafı ise "hiçbir şey uydurma" kuralına takılıp 15 kelime yerine 3
// kelime döner. Ayrıca 15 kelime + detaylı rapor tek başına uzun bir
// çıktı; aynı yanıtta özet/olgu/skor da isteyince kalite belirgin düşüyor.
// Maliyet: seans başına ikinci bir Flash çağrısı (bkz. COSTS.md).

import { callTextModel } from "./text-model.ts";
import { geminiTextKey } from "./gemini-usage.ts";
// deno-lint-ignore no-explicit-any
type SupabaseClient = any;

const WORD_COUNT = 15;
// Aynı kelimeyi her gün yeniden önermemek için son N seansın listesi
// prompt'a "bunları verme" olarak geçiyor.
const AVOID_LOOKBACK_SESSIONS = 8;

export interface CoachInput {
  /** analyze-session'ın bulduğu hatalar — gramer raporunun çıkış noktası. */
  errors: { utterance: string; correction: string; class_code: string }[];
  /** analyze-session'ın bulduğu kelime boşlukları (kind='gap' adayları). */
  gaps: { attempted: string; target_de?: string; context_de: string }[];
  topics: string[];
  /** class_code -> Almanca/ana dil etiketi, prompt'ta hatayı adlandırmak için. */
  classInfoByCode: Map<string, { label_de?: string; label_tr?: string; explanation_tr?: string }>;
}

export interface CoachResult {
  ok: boolean;
  error?: string;
}

interface CoachWord {
  kind?: "upgrade" | "gap" | "new";
  target?: string;
  article?: string | null;
  plural?: string | null;
  gloss?: string;
  example_de?: string;
  example_gloss?: string | null;
  replaces?: string | null;
  replaces_context?: string | null;
  cefr?: string | null;
  register?: string | null;
}

interface CoachPayload {
  words?: CoachWord[];
  grammar?: {
    headline?: string;
    body?: string;
    focus?: { class_code?: string; label_de?: string; you_said?: string; correct?: string; rule?: string; drill?: string }[];
    next_session_goal?: string | null;
    /** Yalnız A1/A2 (fr/en): bir üst seviyeye hazır mı — bkz. prompt. */
    level_ready?: boolean;
    level_note?: string | null;
  };
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  return JSON.parse(fenced ? fenced[1] : trimmed);
}

const KIND_ORDER: Record<string, number> = { upgrade: 0, gap: 1, new: 2 };

/**
 * Seans analizinden SONRA çalışır (analyze-session'ın 10. adımı). Kendi
 * try/catch'i içinde — patlarsa diğer adımları düşürmez.
 */
export async function buildCoachReport(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string,
  transcript: string,
  input: CoachInput,
): Promise<CoachResult> {
  const apiKey = geminiTextKey();
  if (!apiKey) return { ok: true }; // analyze-session zaten anahtar yoksa buraya gelmiyor

  try {
    const { data: profileRow } = await supabase
      .from("profiles")
      .select("display_name, native_language, target_language, level_measured, level_self_reported, settings")
      .eq("id", userId)
      .single();

    const nativeCode = profileRow?.native_language ?? "tr";
    const learnerName = profileRow?.display_name ?? "der Lernende";

    // Kullanıcı isteği (2026-09-04): "Fransızcadan da günlük 15 kelime
    // versin, İngilizceyi de ekle." Liste artık SEANSIN DİLİNDE üretiliyor
    // (migration 0043 ile dil kalıcı). Seviye de dile göre: Almanca analiz
    // hattından, Fransızca/İngilizce settings.language_levels'tan.
    const { data: sessionRow } = await supabase
      .from("sessions")
      .select("language_mode")
      .eq("id", sessionId)
      .single();
    const languageMode: string = sessionRow?.language_mode ?? "de-CH";
    const langKey = languageMode.startsWith("de") ? "de" : languageMode;
    const isGerman = langKey === "de";
    const LANG_NAME_DE: Record<string, string> = { de: "Deutsch", fr: "Französisch", en: "Englisch" };
    const targetLanguageName = LANG_NAME_DE[langKey] ?? langKey;

    const storedLevels = (profileRow?.settings as { language_levels?: Record<string, string> } | undefined)
      ?.language_levels;
    const level = isGerman
      ? (profileRow?.level_measured ?? profileRow?.level_self_reported ?? "B1")
      : (storedLevels?.[langKey] ?? (langKey === "fr" ? "A1" : "A2"));
    const isBeginner = level === "A1" || level === "A2";

    // Ana dilin ADI Almanca olarak — prompt "gloss'u Türkisch yaz" diyebilsin.
    // SPRACHEN.md: sabit kodlanmış dil adı yok, tablodan okunuyor.
    const { data: langRow } = await supabase
      .from("supported_languages")
      .select("name_de")
      .eq("code", nativeCode)
      .maybeSingle();
    const nativeNameDe = langRow?.name_de ?? nativeCode;

    // Son seansların önerileri — tekrar önermemek için.
    const { data: recentSessions } = await supabase
      .from("word_suggestions")
      .select("target")
      .eq("user_id", userId)
      .eq("language", langKey) // diller karışmasın (migration 0044)
      .order("created_at", { ascending: false })
      .limit(WORD_COUNT * AVOID_LOOKBACK_SESSIONS);
    const avoidList = [...new Set((recentSessions ?? []).map((r: { target: string }) => r.target))];

    // Kullanıcının kalıcı hata profili — raporun "detaylı" olmasını sağlayan
    // asıl bilgi: bu seansın hataları + haftalardır tekrar eden desenler.
    // error_profile ALMANCA taksonomi — başka dilde anlamsız.
    const { data: profileErrors } = isGerman
      ? await supabase
      .from("error_profile")
      .select("class_code, total_count, last_14d_count, fossilization_flagged_at")
      .eq("user_id", userId)
      .gt("total_count", 0)
      .order("total_count", { ascending: false })
      .limit(6)
      : { data: null };

    const label = (code: string) => input.classInfoByCode.get(code)?.label_de ?? code;
    const sessionErrorLines = input.errors
      .slice(0, 20)
      .map((e) => `- [${e.class_code} / ${label(e.class_code)}] er sagte: "${e.utterance}" → korrekt: "${e.correction}"`)
      .join("\n");
    const profileErrorLines = (profileErrors ?? [])
      .map(
        (p: { class_code: string; total_count: number; last_14d_count: number; fossilization_flagged_at: string | null }) =>
          `- ${p.class_code} (${label(p.class_code)}): insgesamt ${p.total_count}×, letzte 14 Tage ${p.last_14d_count}×${
            p.fossilization_flagged_at ? " — FOSSILISIERT, hartnäckig" : ""
          }`,
      )
      .join("\n");
    const gapLines = input.gaps
      .slice(0, 10)
      .map((g) => `- er umschrieb/suchte: "${g.attempted}"${g.target_de ? ` (gemeint: ${g.target_de})` : ""} — Kontext: "${g.context_de}"`)
      .join("\n");

    const prompt = `Du bist ein erfahrener ${targetLanguageName}-Lehrer. Du wertest EIN Übungsgespräch zwischen "Max" (KI-Gesprächspartner) und "${learnerName}" (Niveau ${level} in ${targetLanguageName}, Muttersprache ${nativeNameDe}) aus.

Das Gespräch war auf ${targetLanguageName}. ALLE Wörter, die du vorschlägst, sind ${targetLanguageName}e Wörter.

${
      isBeginner
        ? `Er ist auf ${level} — ein Anfänger in dieser Sprache. Deine Aufgabe: ihm die Wörter geben, die er heute GEBRAUCHT hätte und die er als Nächstes wirklich benutzen kann. Nicht "eleganter formulieren", sondern "überhaupt sagen können".`
        : `${learnerName} spricht jeden Tag ~30 Minuten, aber immer über dieselben Dinge mit denselben einfachen Wörtern. Deine Aufgabe ist genau dagegen: ihm zeigen, WAS er heute hätte besser sagen können, und WIE er seine Grammatik gezielt verbessert.`
    }

Gib NUR JSON zurück, exakt in diesem Format:

{
  "words": [
    {
      "kind": "upgrade|gap|new",
      "target": "das zu lernende Wort/die Wendung, in Grundform",
      "article": "der|die|das (NUR bei Nomen, sonst null)",
      "plural": "Pluralform mit Artikel (NUR bei Nomen, sonst null)",
      "gloss": "die Bedeutung auf ${nativeNameDe}, kurz und präzise",
      "example_de": "EIN Beispielsatz, der zu SEINEM heutigen Gespräch passt",
      "example_gloss": "derselbe Satz auf ${nativeNameDe}",
      "replaces": "das einfache Wort, das er stattdessen benutzt hat (NUR bei kind=upgrade, sonst null)",
      "replaces_context": "sein echter Satz aus dem Transkript, in dem das einfache Wort vorkam (NUR bei kind=upgrade, sonst null)",
      "cefr": "A2|B1|B2",
      "register": "Alltag|formell|umgangssprachlich"
    }
  ],
  "grammar": {
    "headline": "EIN Satz auf ${nativeNameDe}: was ist HEUTE das eigentliche Grammatikproblem",
    "body": "Ausführlicher Bericht auf ${nativeNameDe}, 150-250 Wörter, in Absätzen (\\n\\n getrennt). Kein Markdown-Titel, keine Aufzählungszeichen. Sprich ihn direkt mit du an.",
    "focus": [
      {
        "class_code": "der Fehlercode aus der Liste unten, oder null",
        "label_de": "der deutsche Name des Phänomens, z.B. Wechselpräposition",
        "you_said": "WÖRTLICH sein falscher Satz aus dem Transkript",
        "correct": "derselbe Satz korrekt",
        "rule": "die Regel auf ${nativeNameDe}, 1-2 Sätze, konkret — keine Schulbuchdefinition",
        "drill": "eine konkrete Übung auf ${nativeNameDe}, die er heute allein in 5 Minuten machen kann"
      }
    ],
    "next_session_goal": "EINE Sache auf ${nativeNameDe}, auf die er im nächsten Gespräch bewusst achtet"${
      isBeginner
        ? `,
    "level_ready": true oder false — ist er bereit für die nächste Stufe über ${level}?,
    "level_note": "ein Satz auf ${nativeNameDe}: woran man das sieht, bzw. was ihm zur nächsten Stufe noch fehlt"`
        : ""
    }
  }
}${
      isBeginner
        ? `

ZUR STUFENFRAGE ("level_ready"): sag true NUR, wenn er in diesem Gespräch mehrfach längere, selbst gebaute Sätze produziert hat, den Stoff seiner Stufe mühelos benutzt und nicht mehr ins Deutsche ausweichen musste. Ein einzelnes gutes Gespräch reicht nicht. Im Zweifel false — eine zu frühe Stufe bremst ihn mehr, als sie hilft.`
        : ""
    }

REGELN FÜR "words" — das ist der wichtigste Teil:
- GENAU ${WORD_COUNT} Einträge. Nicht weniger, nicht mehr.
- Reihenfolge: erst alle "upgrade", dann "gap", dann "new".
${
      isBeginner
        ? `- Auf ${level} ist "upgrade" SELTEN — er hat noch kaum Wörter, die man aufwerten könnte. Erzwing die Kategorie nicht. Nimm vor allem "gap" (er wollte etwas sagen und konnte nicht, oder ist auf Deutsch/Türkisch ausgewichen) und "new" (Wörter, die zu genau diesem Gespräch gehören und die er als Nächstes braucht).
- Wähl die HÄUFIGSTEN Wörter zuerst. Auf ${level} bringt ein Grundwort, das er jeden Tag benutzt, mehr als ein präzises Wort für einen Sonderfall.
- Beispielsätze sehr kurz halten: höchstens sieben Wörter, Präsens, ein Gedanke.`
        : `- "upgrade" = er hat ein blasses Allerweltswort benutzt (machen, gut, schön, Sache, Ding, sagen, viel, toll, Problem …) und es gibt ein präziseres, das Muttersprachler hier wirklich sagen würden. Das ist die WERTVOLLSTE Kategorie — nimm so viele wie das Transkript hergibt, mindestens 5 wenn möglich. "replaces" und "replaces_context" MÜSSEN dann gefüllt sein, und "replaces" muss ein Wort sein, das er WIRKLICH gesagt hat.`
    }
- "gap" = ein Wort, das er gesucht, umschrieben oder auf ${nativeNameDe} eingeschoben hat.
- "new" = ein Wort, das zu genau SEINEN heutigen Themen gehört, das er aber nie benutzt hat. Fülle damit auf ${WORD_COUNT} auf.
- ALLTAGSTAUGLICH. Wörter, die er diese Woche im Gespräch, im Laden, bei der Arbeit wirklich einsetzen kann. KEINE literarischen, seltenen, veralteten oder fachsprachlichen Wörter. Kein Wort, das ein Muttersprachler nur im Zeitungsartikel schreibt.
- Niveau: ${level} bis eine Stufe darüber. Nichts, was er auf diesem Niveau sicher schon aktiv beherrscht.
${isBeginner ? "- Einzelwörter und ganz kurze Wendungen. Keine mehrteiligen Konstruktionen." : "- Auch Wendungen und Verben mit Präposition sind erlaubt und erwünscht (sich kümmern um, es kommt darauf an, in Frage kommen)."}
- "example_de" muss zu SEINEM Leben und SEINEN Themen aus diesem Transkript passen, kein erfundener Lehrbuchsatz.
- Diese Wörter wurden ihm in den letzten Gesprächen SCHON gegeben — gib KEINES davon noch einmal: ${avoidList.length > 0 ? avoidList.join(", ") : "(noch keine)"}

REGELN FÜR "grammar":
${isGerman ? "" : `- Für ${targetLanguageName} gibt es unten KEINE vorgefundene Fehlerliste (die Fehlerklassen sind eine deutsche Taxonomie). Lies die Fehler selbst aus dem Transkript heraus.\n`}- 2 bis 4 "focus"-Einträge. Nimm die Fehler, die WIRKLICH im Transkript stehen — erfinde keine.
- Priorisiere Muster, die auch im Dauerprofil auftauchen (besonders FOSSILISIERT) — das sind die, die ihn seit Wochen aufhalten.
- "you_said" MUSS wörtlich aus dem Transkript stammen.
- "drill" muss konkret und heute machbar sein ("schreib 10 Sätze mit …, jeweils mit wo/wohin"), nicht "achte mehr darauf".
- Wenn es im Transkript wirklich keinen klaren Fehler gibt: focus als leeres Array, und schreib das im body ehrlich.
- Kein Lob ohne Inhalt, keine Ausrufezeichen, keine Emojis.

Fehler, die in DIESEM Gespräch gefunden wurden:
${sessionErrorLines || "(keine)"}

Sein Dauerprofil (frühere Gespräche):
${profileErrorLines || "(noch keins)"}

Wörter, die er in diesem Gespräch gesucht/umschrieben hat:
${gapLines || "(keine)"}

Themen: ${input.topics.join(", ") || "(keine)"}

Transkript:
${transcript}`; // KIRPMA YOK (2026-10-11): uzun seansın başı kayboluyordu; flash 1M bağlam alır.

    // 2026-10-20: CLAUDE ÖNDE, Gemini yedek (text-model.ts). Gemini yedeğinde ayrı retry korunuyor: bu adım
    // analyze-session'ın 10. adımı ve process-jobs 'partial' sonucu BİLEREK yeniden denemiyor (diğer adımlar
    // idempotent değil) — tek bir geçici 503 «o gün kelime listesi hiç gelmedi» demekti.
    const reply = await callTextModel(prompt, {
      service: "coach-report", maxTokens: 16000, json: true, geminiTemperature: 0.7, supabase, userId, sessionId,
    });
    if (!reply.ok) return { ok: false, error: `coach_report model: ${reply.status}` };
    const model = reply.model;
    const text = reply.text;
    let payload: CoachPayload;
    try {
      payload = extractJson(text) as CoachPayload;
    } catch (err) {
      console.error("coach-report: JSON parse failed", err, text.slice(0, 500));
      return { ok: false, error: "coach_report json_parse_failed" };
    }

    // Kelime listesi ve gramer raporu BİRBİRİNDEN BAĞIMSIZ yazılıyor —
    // biri boş/bozuk gelirse diğeri yine de kaydediliyor.
    const [wordsResult, grammarResult] = await Promise.allSettled([
      writeWords(supabase, userId, sessionId, payload, level, langKey, isGerman),
      writeGrammar(supabase, userId, sessionId, payload, model, langKey),
    ]);

    const problems: string[] = [];
    for (const r of [wordsResult, grammarResult]) {
      if (r.status === "rejected") problems.push(String(r.reason));
      else if (r.value) problems.push(r.value);
    }
    return problems.length > 0 ? { ok: false, error: problems.join("; ") } : { ok: true };
  } catch (err) {
    return { ok: false, error: `coach_report threw: ${err}` };
  }
}

/** Dönen değer: hata mesajı, veya başarıda null. */
async function writeWords(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string,
  payload: CoachPayload,
  level: string,
  language: string,
  /** SRS (kalıp bankası) yalnız Almanca için — bkz. aşağıdaki not. */
  writeToSrs: boolean,
): Promise<string | null> {
  const valid = (payload.words ?? [])
    .filter((w): w is CoachWord & { target: string; gloss: string; example_de: string } =>
      Boolean(w.target?.trim() && w.gloss?.trim() && w.example_de?.trim()),
    )
    // Aynı yanıt içinde tekrar eden hedefleri at (unique(session_id, rank)
    // bunu yakalamaz — rank farklı olurdu, kelime aynı).
    .filter((w, i, all) => all.findIndex((o) => o.target.toLowerCase() === w.target.toLowerCase()) === i)
    .sort((a, b) => (KIND_ORDER[a.kind ?? "new"] ?? 2) - (KIND_ORDER[b.kind ?? "new"] ?? 2))
    .slice(0, WORD_COUNT);
  if (valid.length === 0) return null;

  // "upgrade" ancak gerçekten bir karşılığı varsa upgrade'dir; model
  // replaces'ı boş bırakmışsa kategori yalan söylemesin diye 'new'e düşer.
  //
  // Artikel tekrarı (ilk gerçek çalıştırmada görüldü): model isimlerde
  // artikeli HEM `article` alanına HEM `target`'ın başına koyuyor
  // ("article":"das", "target":"das Bankkonto") — ekranda "das das
  // Bankkonto" çıkıyordu. Tek doğru kaynak `article`, `target` her zaman
  // artikelsiz saklanıyor. Model artikeli sadece target'a koymuşsa da
  // (article boş) oradan çıkarılıyor, böylece iki yön de düzeliyor.
  const normalized = valid.map((w) => {
    const kind = w.kind === "upgrade" && !w.replaces?.trim() ? "new" : (w.kind ?? "new");
    let target = w.target.trim();
    let article = w.article?.trim() || null;
    const leading = target.match(/^(der|die|das)\s+(.+)$/i);
    if (leading) {
      // "die Schulter" → article='die', target='Schulter'. Zaten bir article
      // varsa ona dokunulmuyor (model ikisini farklı yazdıysa `article`
      // kazanır — ekranda gösterilen alan o).
      article = article ?? leading[1].toLowerCase();
      target = leading[2];
    }
    return { ...w, kind, target, article };
  });

  // Job retry idempotent olsun: bu seansın eski satırlarını sil, yeniden yaz.
  await supabase.from("word_suggestions").delete().eq("session_id", sessionId);

  // SRS'e de girsinler — kullanıcı ezberlerken Max de sonraki sohbetlerde
  // bu kelimeleri dolaşıma sokabilsin (srs_items.origin serbest metin).
  //
  // AMA YALNIZ ALMANCA (2026-09-04): srs_items dilsiz bir tablo ve
  // session-start oradan "bugün geçmesi gereken kalıplar" listesini
  // çekiyor. Fransızca kelimeler oraya yazılsaydı Max ALMANCA sohbette
  // Fransızca kelime kullanmaya çalışırdı.
  let srsIdByTarget = new Map<string, string>();
  if (writeToSrs) {
    const { data: srsRows } = await supabase
      .from("srs_items")
      .insert(
        normalized.map((w) => ({
          user_id: userId,
          item_type: w.target.includes(" ") ? "collocation" : "lexeme",
          target: w.target,
          gloss_tr: w.gloss,
          example_de: w.example_de,
          cefr_band: w.cefr ?? level,
          origin: "coach_suggestion",
          origin_session: sessionId,
        })),
      )
      .select("id, target");
    srsIdByTarget = new Map((srsRows ?? []).map((r: { id: string; target: string }) => [r.target, r.id]));
  }

  const { error } = await supabase.from("word_suggestions").insert(
    normalized.map((w, i) => ({
      user_id: userId,
      session_id: sessionId,
      rank: i + 1,
      kind: w.kind,
      target: w.target,
      article: w.article,
      plural: w.plural?.trim() || null,
      gloss: w.gloss.trim(),
      example_de: w.example_de.trim(),
      example_gloss: w.example_gloss?.trim() || null,
      replaces: w.replaces?.trim() || null,
      replaces_context: w.replaces_context?.trim() || null,
      cefr_band: w.cefr?.trim() || level,
      language,
      register: w.register?.trim() || null,
      srs_item_id: srsIdByTarget.get(w.target) ?? null,
    })),
  );
  return error ? `word_suggestions: ${error.message}` : null;
}

async function writeGrammar(
  supabase: SupabaseClient,
  userId: string,
  sessionId: string,
  payload: CoachPayload,
  model: string,
  language: string,
): Promise<string | null> {
  const g = payload.grammar;
  if (!g?.headline?.trim() || !g?.body?.trim()) return null;

  const focus = (g.focus ?? [])
    .filter((f) => f.you_said?.trim() && f.correct?.trim())
    .slice(0, 4)
    .map((f) => ({
      class_code: f.class_code ?? null,
      label_de: f.label_de ?? null,
      you_said: f.you_said!.trim(),
      correct: f.correct!.trim(),
      rule: f.rule?.trim() ?? null,
      drill: f.drill?.trim() ?? null,
    }));

  const { error } = await supabase.from("grammar_reports").upsert(
    {
      user_id: userId,
      session_id: sessionId,
      headline: g.headline.trim(),
      body: g.body.trim(),
      focus,
      next_session_goal: g.next_session_goal?.trim() || null,
      level_ready: typeof g.level_ready === "boolean" ? g.level_ready : null,
      level_note: g.level_note?.trim() || null,
      language,
      model,
    },
    { onConflict: "session_id" },
  );
  return error ? `grammar_reports: ${error.message}` : null;
}
