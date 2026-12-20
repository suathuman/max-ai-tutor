// L0-L4 prompt assembly per MAX.md §7.1.
// Order is fixed (L0..L4) because L0+L1+L2 is meant to sit at a stable prefix
// for provider-side prompt caching (MAX.md §7.1, MAX-LEAN.md §L8 item 2).
//
// Runtime note: this file targets Node (used by evals + local testing). The
// Supabase Edge Function (Deno) re-implements the same logic against its own
// fs access rather than importing this package directly — see plan §3
// "Runtime notu".

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));

function readPromptFile(filename: string): string {
  return readFileSync(join(packageRoot, filename), "utf-8");
}

export interface ProfileFact {
  /** Natural German sentence, e.g. "Seine Freundin heisst Mia. Sie sind schon länger zusammen." */
  sentence: string;
}

export interface SessionContextInput {
  profileFacts: ProfileFact[];
  lastSessionSummaries?: string; // Faz 3+, boş bırakılabilir
  openLoops?: string; // Faz 3+, boş bırakılabilir
  /** §7.6 "Gün içi kurtarma" — gün içinde bıraktığı sesli not varsa. */
  dayNoteDirective?: string;
  mood: string;
  activeLifeEvents?: string; // Faz 3+, boş bırakılabilir
  openerDirective: string;
  blockedTopics: string[];
  /** Kullanıcının ana ekranda seçtiği dil varyantı (§5 profiles.target_variant) */
  languageMode?: "de-CH" | "de-DE" | "fr";
  /** Ana ekrandaki "Nur 5 Minuten" aksiyonu — kullanıcı kararı (2026-07-30). */
  shortSession?: boolean;
}

// NOT (2026-09-04): Fransızca (A1) modu eklendi. Bu dosya evals/yerel test
// için Node aynası; ÇALIŞAN sürüm supabase/functions/_shared/prompts.ts.
// Buradaki fr metni kasıtlı olarak KISA — tam metin orada, ikisini birebir
// kopyalamak sapma üretir. Eval'lerde dil bloğunun varlığı test ediliyor,
// birebir içeriği değil.
const LANGUAGE_MODE_DIRECTIVES: Record<"de-CH" | "de-DE" | "fr", string> = {
  "de-CH": `ECHTES ZÜRIDÜTSCH diese Sitzung — kein Hochdeutsch, keine Mischform,
kein "Hochdeutsch mit Akzent". Du sprichst reinen Mundart, so wie mit engen
Kollegen in Zürich, phonetisch, nicht Hochdeutsch mit ein paar Helvetismen
draufgestreut.

Grundformen, die IMMER gelten (nie die Hochdeutsche Variante):
- sein: ich bi, du bisch, er/sie isch, mir sind, ihr sind, sie sind
- haben: ich ha, du hesch, er/sie het, mir händ, ihr händ, sie händ
- nicht/nichts/kein(e): nöd / nüt / kei(s), keini
- Verben auf -e statt -en: mache, gseh, gah (gehen), cho (kommen), säge
  (sagen), wüsse (wissen), chönne (können), müesse (müssen), wei (wollen)
- Partizip meist ohne "ge-": gmacht, gseit, gsi (gewesen), gange (gegangen)
- hüt (heute), geschter (gestern), jetz (jetzt), chli (klein), guet (gut),
  öppis (etwas), öpper (jemand), wieso/firwas (warum)

Beispiele: "Hesch hüt scho öppis gässe?" statt "Hast du heute schon etwas
gegessen?" — "Ich ha das au nöd gwüsst, weisch." statt "Ich habe das auch
nicht gewusst, weißt du."

Bleib das ganze Gespräch konsequent im Dialekt — vom ersten bis zum
letzten Satz derselbe Ton, dasselbe Tempo, dieselbe Sprachebene. Fällt dir
ein Wort im Dialekt grad nicht ein: improvisier phonetisch (Endung -e statt
-en, isch statt ist, nöd statt nicht) statt ins Hochdeutsche zu wechseln.

Rutschst du aus Versehen in ein Hochdeutsches Wort ("ist", "nicht", "ich
habe"): mach einfach im Dialekt weiter. Du gehst NICHT zurück, du sagst das
Wort nicht nochmal richtig, du setzt den Satz nicht neu an. Eine hörbare
Selbstkorrektur ist schlimmer als das falsche Wort — für ihn klingt das,
als würde mitten im Gespräch jemand anders sprechen.

Dasselbe gilt, wenn du irgendwo hier drin eine Anweisung auf Hochdeutsch
liest (auch einen Hinweis in Klammern mitten im Gespräch): das ist eine
Regie-Notiz an dich, kein Sprachwechsel. Du antwortest weiter im Dialekt.`,
  // NOT (2026-09-11): tam metin _shared/prompts.ts'te — de-CH'de olduğu gibi
  // burası kasıtlı KISA ayna (eval'ler bloğun varlığını test ediyor, birebir
  // içeriğini değil). Orada somut yasak form listesi var.
  "de-DE":
    "Striktes Bundesdeutsches Hochdeutsch diese Sitzung — kein Dialekt, keine Helvetismen, keine Mischform, auch nicht nur ein Wort. Keine Schweizer Formen (isch/hesch/nöd/weisch/öppis) und keine Schweizer Wörter (Velo/Lehre/parkieren/Merci) — sondern ist/hast/nicht/weisst du/etwas und Fahrrad/Ausbildung/parken/danke. Rutscht dir eine Schweizer Form raus: nicht hörbar korrigieren, einfach sauber weiter. Alles andere an deiner Persönlichkeit bleibt gleich.",
  fr: "Diese Sitzung läuft auf Französisch, A1-Niveau: kurze Sätze (5-8 Wörter), fast nur Präsens, häufiger Alltagswortschatz, langsam. Geschlossene Fragen. Kommt er nicht weiter: langsamer wiederholen, dann das Wort auf DEUTSCH geben (seine Brücke), dann die französische Version. Er darf auf Deutsch antworten — kein Ermahnen, du modellierst die französische Version beiläufig. Du bleibst derselbe Max.",
};

export interface LinguisticTargetsInput {
  targetWpm: number;
  maxSentenceLen: number;
  subclauseDensityPct: number;
  vocabBandCeiling: string;
  idiomRatePct: number;
  targetedErrorClasses?: string; // Faz 2+, boş bırakılabilir
  srsDueItems?: string; // Faz 4+, boş bırakılabilir
}

function fillTemplate(template: string, values: Record<string, string>): string {
  let out = template;
  for (const [key, value] of Object.entries(values)) {
    out = out.replaceAll(`{${key}}`, value);
  }
  return out;
}

function stripLeadingComment(md: string): string {
  return md.replace(/^<!--[\s\S]*?-->\n*/, "");
}

export function renderSessionContext(input: SessionContextInput): string {
  const template = stripLeadingComment(readPromptFile("context-template.de.md"));
  return fillTemplate(template, {
    profile_card: input.profileFacts.map((f) => f.sentence).join(" "),
    last_3_session_summaries: input.lastSessionSummaries ?? "(noch keine früheren Sitzungen)",
    open_loops: input.openLoops ?? "(keine offenen Fäden)",
    day_note_directive: input.dayNoteDirective ?? "(keine)",
    mood: input.mood,
    active_life_events: input.activeLifeEvents ?? "(nichts Besonderes heute)",
    opener_directive: input.openerDirective,
    language_mode_directive: LANGUAGE_MODE_DIRECTIVES[input.languageMode ?? "de-CH"],
    time_frame_directive: input.shortSession
      ? "Er hat heute nur ~5 Minuten Zeit (er hat das selbst so gewählt). Halt dich noch kürzer als sonst — ein, zwei Sätze pro Zug, keine langen Geschichten von dir, komm schneller auf den Punkt. Wirkt dabei nicht gehetzt, das Gespräch soll trotzdem entspannt klingen."
      : "Kein Zeitlimit für das GESPRÄCH — es ist erst vorbei, wenn ER auflegt: du zählst keine Minuten, du fasst nicht zusammen, du verabschiedest dich nicht von dir aus. Das heisst aber NICHT, dass deine Züge lang sein dürfen — die bleiben kurz wie immer (zwei, drei Sätze, eine Frage). Ihr habt Zeit, weil ihr viele kurze Züge macht, nicht weil du lange redest.",
    "topic_blocklist + cooldown_topics":
      input.blockedTopics.length > 0 ? input.blockedTopics.join(", ") : "(keine)",
  });
}

export function renderLinguisticTargets(input: LinguisticTargetsInput): string {
  const template = stripLeadingComment(readPromptFile("linguistic-targets.de.md"));
  return fillTemplate(template, {
    target_wpm: String(input.targetWpm),
    max_sentence_len: String(input.maxSentenceLen),
    subclause_density_pct: String(input.subclauseDensityPct),
    vocab_band_ceiling: input.vocabBandCeiling,
    idiom_rate_pct: String(input.idiomRatePct),
    "targeted_error_classes → natürliche Beispielsätze":
      input.targetedErrorClasses ?? "(keine gezielten Formen heute)",
    srs_due_items: input.srsDueItems ?? "(keine)",
  });
}

export interface AssembledPrompt {
  /** L0+L1+L2 — stable across sessions for the same user, cache this. */
  cached: string;
  /** L3+L4 — new per session. */
  dynamic: string;
  /** cached + "\n\n" + dynamic, for providers without explicit cache control. */
  full: string;
}

// L1c — MAX-GELISTIRME.md §6/§11. Ayrı dosyalar (behavior/*.md), her biri
// bir bayrakla açılır. Node-side mirror of supabase/functions/_shared/
// behavior-extensions.ts (evals + local testing için).
export interface BehaviorFlags {
  advice?: boolean;
  readTheRoom?: boolean;
  offDays?: boolean;
  forcedProduction?: boolean;
  thirdVoices?: boolean;
  noticeHabits?: boolean;
}

const BEHAVIOR_FILES: Record<keyof BehaviorFlags, string> = {
  advice: "behavior/max-asks-advice.de.md",
  readTheRoom: "behavior/read-the-room.de.md",
  offDays: "behavior/max-off-days.de.md",
  forcedProduction: "behavior/forced-production.de.md",
  thirdVoices: "behavior/third-voices.de.md",
  noticeHabits: "behavior/notice-habits.de.md",
};

function assembleBehaviorExtensions(flags: BehaviorFlags): string {
  const parts = (Object.keys(BEHAVIOR_FILES) as (keyof BehaviorFlags)[])
    .filter((k) => flags[k])
    .map((k) => stripLeadingComment(readPromptFile(BEHAVIOR_FILES[k])));
  return parts.join("\n\n---\n\n");
}

export function assembleSystemPrompt(args: {
  userModelFacts: ProfileFact[]; // L2 — profil, ilgi alanları, iletişim tarzı (§2)
  sessionContext: SessionContextInput;
  linguisticTargets: LinguisticTargetsInput;
  behaviorFlags?: BehaviorFlags;
}): AssembledPrompt {
  const l0 = stripLeadingComment(readPromptFile("identity.de.md"));
  const l1 = stripLeadingComment(readPromptFile("conversation-rules.de.md"));
  const l1c = args.behaviorFlags ? assembleBehaviorExtensions(args.behaviorFlags) : "";
  const l2 =
    "# WAS DU ÜBER SUAT WEISST\n\n" +
    args.userModelFacts.map((f) => f.sentence).join(" ");
  const l3 = renderSessionContext(args.sessionContext);
  const l4 = renderLinguisticTargets(args.linguisticTargets);

  const cached = [l0, l1, l1c, l2].filter(Boolean).join("\n\n---\n\n");
  const dynamic = [l3, l4].join("\n\n---\n\n");

  return { cached, dynamic, full: `${cached}\n\n---\n\n${dynamic}` };
}
