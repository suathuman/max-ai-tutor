// UZH-PRÜFERBLICK — sözlü sınav performansının ölçüsü (2026-10-08).
//
// Suat: «MAX seviyemi de ölçsün; her ders için geçme oranımı, ne kadar anladığımı,
// anlatabildiğimi, ne kadar yeterli olduğunu tamamen bir UZH değerlendiricisi gözünden.»
//
// NE RESMÎ, NE DEĞİL:
//   RESMÎ  — 1–6 ölçeği, yalnız tam/yarım not, 4 = genügend (VO 415.311 §18); dersin resmî
//            program maddeleri (exam_official_items, RAP §6 → SMK Richtlinien). Prüfer ne
//            sorabileceğini bu maddelerden bilir; «yeterli» = maddenin çekirdeği doğru.
//   YAKLAŞIM — UZH sözlü için puanlama ölçütü YAYIMLAMIYOR (uzh-prep data/uzh-sinav-yordami.json,
//            2026-09 araştırması). Dört eksen ve kademe tanımları Matura sözlü pratiğinden
//            türetildi; ağırlık yok, bütüncül not + kural (Verständnis tavanı). Ekranda öyle yazar.
//
// Bu modül SAF: veritabanına dokunmaz. Talimatı kurar, modeli çağırır, cevabı normalize eder.
// Böylece sınama düzeneği (scripts/assess-kalibrasyon.mjs) aynı kodu yan etkisiz çağırır.

import { callClaude, claudeEnabled, type ClaudeLedger } from "./claude-text.ts";

export const DIMS = ["verstaendnis", "anwendung", "darstellung", "fachsprache"] as const;
export type Dim = typeof DIMS[number];

export interface Assessment {
  /** Bütüncül not (Prüfung) ya da Lernstand (Lernen) — 1–6 yarım. Lernen'de "assisted". */
  grade: number | null;
  dims: Partial<Record<Dim, number | null>>;
  /** Cevabının yüzde kaçını yardımsız (ipucu, yönlendirme, hazır cümle olmadan) kurdu. */
  selbststaendigkeit: number | null;
  bestehen: "ja" | "knapp" | "nein" | null;
  /** Soru soru bilanço — Selbstständigkeit ve not tavanı buradan (yaklaşım). */
  fragen?: { frage: string; ergebnis: "selbst" | "mit_hilfe" | "falsch" | "nicht_beantwortet" }[];
  /** Resmî madde → gezeigt | fehlerhaft | offen */
  items: { id: string; status: "gezeigt" | "fehlerhaft" | "offen" }[];
  belege: { dim: string; zitat: string; urteil: string }[];
  per_concept: { term: string; grade: number | null; dims?: Partial<Record<Dim, number | null>> }[];
  strengths: string[];
  gaps: string[];
  examiner_note: string;
  followups: string[];
  topic?: string;
  /** Not ile eksenler arasında kural gereği yapılan düzeltme (şeffaflık). */
  regel?: string[];
  /** Birim sonucu: sitzt | unsicher | offen (ele alınmadı). */
  einheiten?: { id: string; status: "sitzt" | "unsicher" | "offen"; quelle: string }[];
  /** 2026-10-24 (uzh-prep max-seviye K4/K7): kendi örneği, bakış açısı değişimi — yalnız dökümde bulunan alıntıyla «ja». */
  eigenes_beispiel?: { ja: boolean; zitat: string };
  perspektivenwechsel?: { ja: boolean; zitat: string };
  /** MAX'ın onun cevapları sırasında verdiği ipucu/düzeltme/yönlendirme sayısı (Aargau: 6 = 0, 5 = ≤2). */
  interventionen?: number | null;
}

export interface AssessInput {
  subjectName: string;
  examLanguage: string;
  kind: string; // pruefung | lernen | vertiefung | werk | lernprobe
  learnerName: string;
  nativeNameDe: string;
  targetGrade: number;
  concepts: string[];
  officialItems: { id: string; text_de: string }[];
  transcript: string;
  /** 2026-10-09: bugünkü birim planı — Punkt n → birim (sırayla). */
  units?: { id: string; titel: string; art: string; nrs?: number[]; langZiel?: number }[];
  /** 2026-10-24: Prüfung-Tag mit Tagespaket-Simulation — Aargau-Raster (Kriterien je Note) aus pruefungssimulation.bewertung. */
  bewertung?: Record<string, string[] | string>;
}

const RUBRIK = `BEWERTUNGSRASTER — so beurteilt ein Prüfer an der Aufnahmeprüfung der Universität Zürich.
Schweizer Noten: 6 ausgezeichnet · 5 gut · 4 genügend (Minimum) · 3 ungenügend · 2 schwach · 1 nichts. Nur ganze und halbe Noten.
Beurteile JEDE Achse einzeln, nur nach dem, was ER gesagt hat (nicht der Prüfer, nicht ein vorgelesener Mustersatz):

VERSTÄNDNIS (Fachwissen: stimmt es, ist es tief genug?)
 6 fehlerfrei und vertieft; nennt Zusammenhänge, Ursachen und Grenzen selbst
 5 korrekt und vollständig; kleine Lücken nur in Details
 4 der KERN stimmt: die zentralen Begriffe sind richtig erklärt; Tiefe erst auf Nachfrage — genügend
 3 der Kern ist lückenhaft ODER ein zentraler Begriff ist falsch
 2 grundlegende Fehler, Begriffe verwechselt
 1 kein verwertbares Wissen

ANWENDUNG (Transfer: kann er das Wissen auf einen neuen Fall, eine Zahl, ein Beispiel anwenden?)
 6 löst neue Fälle selbstständig und begründet jeden Schritt
 5 löst Anwendungen sicher, bei ungewohnten Fällen kurze Unsicherheit
 4 löst die Standardanwendung, braucht dafür höchstens eine Nachfrage
 3 gibt nur Auswendiggelerntes wieder; scheitert am Transfer
 2 kann auch die Standardanwendung nicht
 1 keine Anwendung versucht

DARSTELLUNG (kann er es zusammenhängend vortragen?)
 6 spricht pro Hauptfrage frei 4–5 Minuten am Stück, klar gegliedert (Gliederung ansagen, Definition, Erklärung, Beispiele, Brücke zu Nachbarthemen, Fazit), gute Übergänge
 5 3–4 Minuten am Stück, zusammenhängend und gegliedert, kleine Sprünge
 4 2–3 Minuten; verständlich, aber braucht Nachfragen, um weiterzusprechen
 3 unter 2 Minuten oder Stichworte statt Sätze; der rote Faden fehlt
   (Die UZH-Prüfung belohnt, wer die Zeit selbst füllt: eine richtige, aber kurze Antwort ist bei DARSTELLUNG höchstens 4.)
 2 kaum zusammenhängende Aussagen
 1 keine eigene Darstellung

FACHSPRACHE (Fachbegriffe und Sprache im Prüfungskontext)
 6 Fachbegriffe präzise, akademisches Register, sprachlich sicher
 5 Fachbegriffe korrekt, wenige sprachliche Fehler
 4 Fachbegriffe meist korrekt; Fehler stören das Verständnis nicht
 3 Fachbegriffe fehlen oder werden umschrieben; Fehler stören das Verständnis
 2 Verständnis stark beeinträchtigt
 1 nicht verständlich

ACHSEN UNABHÄNGIG: Bewerte jede Achse für sich. Wer flüssig redet, aber Falsches sagt, hat hohe DARSTELLUNG und tiefes
VERSTÄNDNIS. Gleiche Noten auf allen vier Achsen sind die Ausnahme, nicht die Regel.
HILFE ZÄHLT: Musste der Prüfer für den KERN nachhelfen (Hinweis, Leitfrage, Vorgabe), ist VERSTÄNDNIS höchstens 4.
Konnte er eine Anwendung nur mit Hilfe oder gar nicht lösen, ist ANWENDUNG höchstens 3.5.

REALISTISCH, NICHT GROSSZÜGIG (Suat 2026-10-09: «cömert değil, gerçekçi, tamamen gerçek sınav gibi»):
- Im Zweifel zwischen zwei Noten gibst du die TIEFERE. Ein Prüfer rundet nicht auf.
- Antworten aus ein, zwei Sätzen ohne Begründung und ohne Beispiel: VERSTÄNDNIS höchstens 4, DARSTELLUNG höchstens 3.5.
- «Weiss ich nicht», Raten oder ein Bruchstück ist eine unbeantwortete Frage, kein Teilerfolg.
- Eine 5 verlangt, dass er JEDE Kernfrage selbst, begründet und mit Beispiel beantwortet hat.

GESAMTNOTE: ganzheitlich, KEIN Mittelwert. Regeln:
- Eine 4 gibt es nur, wenn VERSTÄNDNIS mindestens 4 ist (ohne korrekten Kern kein Bestehen).
- Die Gesamtnote liegt höchstens 0.5 über der VERSTÄNDNIS-Note.
- Sei ehrlich streng: eine Leistung, die gerade so besteht, ist eine 4 — nicht mehr. Eine geschenkte 5 hilft ihm nicht.
SELBSTSTÄNDIGKEIT: Prozent dessen, was er OHNE Hinweis, Vorgabe oder vorgesagten Satz selbst gesagt hat.
BESTEHEN: "ja" (sicher ≥4), "knapp" (4 nur mit Glück / 3.5–4), "nein" (unter 4).`;

/* KIRPMA YOK (2026-10-11, uzh-cb denetimi): döküm son 40.000 karakterle sınırlanıyordu — 50 dk'lık Lernen bunu aşıyor,
   ilk birimlerin dökümü ve ekran işaretleri modele hiç gitmiyordu → o birimler offen/unsicher notlanıyordu. Değerlendirme
   modeli (flash) 1M token bağlam alıyor; 50 dk ≈ 80–100k karakter. */
export function assessPrompt(a: AssessInput): string {
  const lernen = a.kind === "lernen";
  // 2026-10-19: Werkbegleitung/Wochenrückblick = birlikte okuma, sınav değil → Lernen çerçevesiyle notlanır.
  const begleitung = a.kind === "werkbegleitung" || a.kind === "werkrueckblick";
  const sprachfach = istSprachPruefung(a.kind, a.examLanguage);
  const kontext = begleitung
    ? `Das war eine WERKBEGLEITUNG, keine Prüfung: ein Lehrer hat mit ihm ein Werk gelesen, das er noch nicht zu Ende gelesen hat —
er hat nacherzählt, eine Stelle gedeutet und am Ende EINE Prüfungsfrage zum bisher Gelesenen beantwortet. Bewerte NUR seine eigenen
Äusserungen, besonders die zusammenhängende Antwort auf die Prüfungsfrage. Was er nur nachgesprochen hat, zählt bei SELBSTSTÄNDIGKEIT
gegen ihn. "grade" ist sein LERNSTAND zu diesem Werk (nur das Gelesene): welche Note bekäme er jetzt ohne Hilfe.`
    : lernen
    ? `Das war eine LERNSITZUNG, keine Prüfung: ein Lehrer hat erklärt und nachgefragt. Bewerte NUR seine eigenen Äusserungen —
was er selbst erklärt, angewendet und formuliert hat, besonders seine zusammenhängenden Antworten (z. B. die Prüfungsprobe am Ende).
Alles, was er nur nachgesprochen oder mit vorgesagter Hilfe gesagt hat, zählt bei SELBSTSTÄNDIGKEIT gegen ihn.
"grade" ist sein LERNSTAND: welche Note bekäme er, wenn er jetzt ohne Hilfe geprüft würde.`
    : `Das war eine simulierte mündliche PRÜFUNG (${a.kind}). Bewerte die Prüfungsleistung.`;
  const items = a.officialItems.length
    ? `\nOFFIZIELLE PROGRAMMPUNKTE zu diesem Thema (danach weiss ein Prüfer, was er fragen darf). Gib für JEDEN den Status:
"gezeigt" (er hat ihn korrekt erklärt), "fehlerhaft" (angesprochen, aber falsch), "offen" (nicht angesprochen):
${a.officialItems.map((i) => `- [${i.id}] ${i.text_de}`).join("\n")}\n`
    : "";
  const einheiten = a.units?.length ? `\n${a.kind === "lernen"
  ? `PUNKTE DIESER SITZUNG. Im Transkript markiert das SYSTEM jeden Punkt mit «[Bildschirm: Punkt n von N — Titel]» (Beginn)
und «[Bildschirm: Punkt n abgeschlossen — …]» (Max' eigenes Urteil, NICHT bindend). Max nennt selbst keine Nummern.
Eine NOCHMAL-Runde («Punkt m von … — Nochmal: Titel», m > N) gehört zum GLEICHEN Punkt wie der Titel: es zählt das
LETZTE Ergebnis — sitzt er in der Nochmal-Runde ohne Hilfe, ist der Punkt «sitzt».
Gib für JEDEN Punkt in "einheiten" den Status — nur nach SEINEN Antworten zwischen den Markierungen:`
  : `FRAGEN DIESER PRÜFUNG (Varianten; Max stellt sie in eigener Reihenfolge und nennt in der Besprechung «Frage X: sitzt/unsicher»
— NICHT bindend). Ordne SEINE Antworten den Fragen nach Inhalt zu und gib für JEDE Frage in "einheiten" (Feld "punkt" = Fragennummer) den Status:`}
"sitzt" = ER hat am Ende eine Prüffrage OHNE Hilfe richtig und vollständig beantwortet (eine blosse Wiederholung direkt nach
Max' Korrektur zählt NICHT); "unsicher" = behandelt, aber nur mit Hilfe, lückenhaft oder falsch; "offen" = nicht behandelt.
Im Zweifel die tiefere Stufe.
${a.units.map((u, i) => (u.nrs ? (u.nrs.length ? `- Punkt ${u.nrs.join(" und ")}: [${u.art}] ${u.titel}` : "") : `- ${a.kind === "lernen" ? "Punkt" : "Frage"} ${i + 1}: [${u.art}] ${u.titel}`) + (u.langZiel && (u.nrs?.length ?? 1) ? ` — LANGANTWORT-ZIEL HEUTE ≈ ${u.langZiel} Wörter am Stück` : "")).filter(Boolean).join("\n")}\n${langZielSatz(a.units)}` : "";
  /* RASTER (2026-10-24, uzh-prep data/sozlu-not-rubrigi.json — 23 Quellen: SBFI/SMP, Passerelle, ETH, Kantone, UZH).
     Notenschlüssel "6","5.5",…,"unter 4" (Arrays); mudahale/gewichte sind Objekte → eigene Zeilen, nie «[object Object]». */
  const bw = a.bewertung ?? {};
  const rang = (k: string) => (k === "unter 4" ? 0 : Number(k) || -1);
  const rasterZeilen = Object.entries(bw).filter(([k, v]) => rang(k) >= 0 && Array.isArray(v) && v.length)
    .sort(([x], [y]) => rang(y) - rang(x)).map(([k, v]) => `- Note ${k}: ${(v as string[]).join(" · ")}`);
  const mud = (bw as { mudahale?: { sayilan?: string; sayilmayan?: string; nachHilfe?: string } }).mudahale;
  const gew = (bw as { gewichte?: { sach?: Record<string, number> } }).gewichte;
  const raster = rasterZeilen.length ? `\nZUSATZ-RASTER (Konsens der Prüfungsinstitutionen — typische Merkmale je Note; hilft beim Einordnen der Gesamtnote, die Regeln oben gelten weiter, im Zweifel die tiefere Note):\n${rasterZeilen.join("\n")}\n${
    mud ? `INTERVENTIONEN — zählen: ${mud.sayilan ?? ""} | zählen NICHT: ${mud.sayilmayan ?? ""} | nach Hilfe: ${mud.nachHilfe ?? ""}\n` : ""}${
    gew?.sach ? `GEWICHTE (Sachfächer): ${Object.entries(gew.sach).map(([k, w]) => `${k} ${Math.round(Number(w) * 100)} %`).join(" · ")}\n` : ""}` : "";
  const begriffe = a.concepts.length ? `\nBEGRIFFE der Sitzung — gib für JEDEN eine eigene Note in "per_concept" (gleiche Schreibweise):\n${a.concepts.map((c) => `- ${c}`).join("\n")}\n` : "";
  return `Fach: ${a.subjectName} · Aufnahmeprüfung Universität Zürich · Kandidat: ${a.learnerName} · sein Ziel: ${a.targetGrade.toFixed(1)}
${kontext}

${RUBRIK}
${raster}${items}${einheiten}${begriffe}
Gib NUR JSON zurück:
{
  "topic": "das Thema, kurz",
  "grade": 1.0-6.0 oder null (wenn kein Fachgespräch zustande kam),
  "dims": {"verstaendnis": 1-6, "anwendung": 1-6 oder null (wenn keine Anwendung vorkam), "darstellung": 1-6, "fachsprache": 1-6},
  "selbststaendigkeit": 0-100,
  "fragen": [{"frage": "die Frage des Prüfers/Lehrers, kurz", "ergebnis": "selbst|mit_hilfe|falsch|nicht_beantwortet"}],
  "bestehen": "ja" | "knapp" | "nein",
  "items": [{"id": "...", "status": "gezeigt|fehlerhaft|offen"}],
  "belege": [{"dim": "verstaendnis|anwendung|darstellung|fachsprache", "zitat": "SEIN wörtlicher Satz (max. 25 Wörter)", "urteil": "ein Satz auf ${a.nativeNameDe}"}],
  "per_concept": [{"term": "...", "grade": 1-6, "dims": {"verstaendnis": 1-6, "darstellung": 1-6}}],
  "einheiten": [{"punkt": 1, "status": "sitzt|unsicher|offen"}],
  "eigenes_beispiel": {"ja": true|false, "zitat": "SEIN wörtlicher Satz mit einem EIGENEN Beispiel (nicht vom Prüfer/Lehrer vorgegeben), sonst \"\""},
  "perspektivenwechsel": {"ja": true|false, "zitat": "SEIN wörtlicher Satz, in dem er eine andere Sichtweise, Gegenposition oder ein anderes Fachgebiet einnimmt, sonst \"\""},
  "interventionen": Anzahl der Eingriffe des Prüfers/Lehrers AUF GRUND VON MÄNGELN in seinen Antworten (Korrektur, Hinweis/Stichwort, Vereinfachung der Frage, vorgesagter Satz, Themenwechsel weil er scheiterte) — neutrale Vertiefungs-, Anwendungs- und Vernetzungsfragen, Organisatorisches und neue Hauptfragen zählen NICHT,${sprachfach ? `
  "sprachfach": {"inhalt": 1-6 (Textverständnis, Einordnung, Vergleich mit anderen Werken, Urteil), "sprache": 1-6 (Grammatik/Wortschatz, Fluss/Aussprache, Interaktion — Ziel ${a.examLanguage === "de" ? "C1" : "B2"}), "werk_gelesen": true|false (false NUR wenn offensichtlich ist, dass er das besprochene Werk nicht gelesen hat)},` : ""}
  "strengths": ["1–3, konkret, auf ${a.nativeNameDe}"],
  "gaps": ["1–3, was in der echten Prüfung Punkte kostet, konkret, auf ${a.nativeNameDe}"],
  "examiner_note": "3–5 Sätze auf ${a.nativeNameDe}, ehrliche Einschätzung eines UZH-Prüfers, direkte Anrede (du)",
  "followups": ["2–3 konkrete nächste Schritte, je ein Satz auf ${a.nativeNameDe}"]
}
"fragen": JEDE inhaltliche Frage des Prüfers (auch Nachfragen) einzeln, in Reihenfolge. "selbst" = er hat sie ohne
Hilfe richtig beantwortet; "mit_hilfe" = erst nach Hinweis/Leitfrage richtig; "falsch" = falsch beantwortet;
"nicht_beantwortet" = gar nicht oder nur «weiss nicht»/ein Bruchstück. Eine Teilfrage, die er erst NACH Hilfe richtig beantwortet, ist für diese Teilfrage höchstens 4.5 wert. Organisatorisches («Sind Sie bereit?») zählt nicht.
SPRACHERKENNUNG: Seine Zeilen sind automatische Spracherkennung, kein Wortprotokoll. Ein KLANGÄHNLICHES Zerrwort eines Fachbegriffs,
der im Gespräch erwartet wird (2026-10-20 gemessen: «Konsultation» = Kondensation, «Photolyse/Hydrolose/hydrologisch/Witze lose» =
Hydrolyse, «Vertrauen … stark» = Verdauen … Stärke, «Gesetze und Verordnungen» = gesättigte und ungesättigte, «Korallen Hydraten» =
Kohlenhydraten, «Faserstoff» = Wasserstoff), gilt als der richtige Begriff und kostet NICHTS — auch nicht in «fachsprache». Nur ein
klar ANDERER, echter Fachbegriff ist ein Fehler. Grammatikfehler bleiben Fehler; ein Satz in fremder Sprache mitten im deutschen
Gespräch ist ein Erkennungsfehler, keine Antwort von ihm in dieser Sprache.
Regeln: 2–4 "belege", jeder mit einem WÖRTLICHEN Zitat aus seinen Äusserungen — keine erfundenen Zitate. Nichts erfinden;
war nichts gut, ist "strengths" leer. Keine Ausrufezeichen, keine Emojis.

Transkript:
${a.transcript}`;
}

const half = (n: unknown): number | null =>
  typeof n === "number" && Number.isFinite(n) ? Math.max(1, Math.min(6, Math.round(n * 2) / 2)) : null;
const pct = (n: unknown): number | null =>
  typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
const strs = (x: unknown, max: number): string[] =>
  Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && s.trim() !== "").slice(0, max) : [];

/** Sınav niteliğindeki türler (Lernen ve okuma eşliği değil) — müdahale tavanı yalnız bunlarda. */
const PRUEF_KINDS = new Set(["pruefung", "vertiefung", "lernprobe", "gesamt", "werkkurz", "werkprova"]);
/** Dil sözlüsü: EN/FR sınav türleri ve Almanca eser sözlüsü (werkkurz/werkprova). */
export function istSprachPruefung(kind: string, examLanguage: string): boolean {
  return PRUEF_KINDS.has(kind) && (examLanguage !== "de" || kind.startsWith("werk"));
}
/** Müdahale tavanı (uzh-prep bewertung.mudahale.tavan, 2026-10-24): 0→6 · 1→5.5 · 2→5 · 3→4.5 · 4–5→4 · ≥6→3.5. */
export function interventionsTavan(n: number): number {
  return n <= 0 ? 6 : n === 1 ? 5.5 : n === 2 ? 5 : n === 3 ? 4.5 : n <= 5 ? 4 : 3.5;
}

/** Modelin cevabını normalize eder ve RUBRİK KURALLARINI KODDA uygular (modele güvenilmez):
 *  Verständnis < 4 → not en çok 3.5; not ≤ Verständnis + 0.5; «bestehen» nottan türetilir. */
export function normalizeAssessment(raw: unknown, transcript: string, units: { id: string }[] = [], kind = "lernen", examLanguage = "de"): Assessment {
  // deno-lint-ignore no-explicit-any
  const v = (raw ?? {}) as any;
  const dims: Partial<Record<Dim, number | null>> = {};
  for (const d of DIMS) dims[d] = half(v?.dims?.[d]);
  let grade = half(v.grade);
  const regel: string[] = [];
  /* DİL SÖZLÜSÜ (2026-10-24, Konsens-Raster): Note = Inhalt/Sprache gewichtet — EN/FR 50/50, Deutsch (Erstsprache) 60/40;
     offensichtlich nicht gelesenes Werk → höchstens 3. Modellnote wird durch die gewichtete ersetzt (Code, nicht Modell). */
  const sf = istSprachPruefung(kind, examLanguage) ? v?.sprachfach : null;
  const sfI = half(sf?.inhalt), sfS = half(sf?.sprache);
  if (grade !== null && sfI !== null && sfS !== null) {
    const wI = examLanguage === "de" ? 0.6 : 0.5;
    const g = Math.round((wI * sfI + (1 - wI) * sfS) * 2) / 2;
    if (g !== grade) regel.push(`Inhalt ${sfI} × ${wI * 100} % + Sprache ${sfS} × ${(1 - wI) * 100} % = ${g} (Modell ${grade})`);
    grade = g;
  }
  if (grade !== null && sf?.werk_gelesen === false && grade > 3) { regel.push(`Werk offensichtlich nicht gelesen → höchstens 3 (vorher ${grade})`); grade = 3; }
  const ver = dims.verstaendnis;
  if (grade !== null && ver != null) {
    if (ver < 4 && grade >= 4) { regel.push(`Verständnis ${ver} < 4 → Note höchstens 3.5 (vorher ${grade})`); grade = 3.5; }
    if (grade > ver + 0.5) { regel.push(`Note höchstens Verständnis + 0.5 = ${ver + 0.5} (vorher ${grade})`); grade = ver + 0.5; }
  }
  // FRAGENBILANZ (2026-10-08, Kalibrierung): das Modell überging die Regel «Anwendung nicht gelöst → höchstens 3.5»
  // und gab einem Kandidaten mit zwei unbeantworteten Fragen 4.5. Die Bilanz wird jetzt Frage für Frage erhoben
  // und die Obergrenze IM CODE gesetzt. YAKLAŞIM, nicht UZH-Regel: falsch/offen = 1, mit Hilfe = 0.5; Summe >0 → ≤5.5, ≥1 → ≤4.5, ≥2 → ≤4, ≥3 → ≤3.5.
  const fragen = (Array.isArray(v.fragen) ? v.fragen : [])
    // deno-lint-ignore no-explicit-any
    .filter((f: any) => f && ["selbst", "mit_hilfe", "falsch", "nicht_beantwortet"].includes(f.ergebnis))
    // deno-lint-ignore no-explicit-any
    .map((f: any) => ({ frage: String(f.frage ?? "").slice(0, 160), ergebnis: f.ergebnis as "selbst" | "mit_hilfe" | "falsch" | "nicht_beantwortet" }));
  // «mit_hilfe» zählt halb: in der echten Prüfung gibt es keine Hilfe (2026-10-09, realistisch statt großzügig).
  const offen = fragen.filter((f: { ergebnis: string }) => f.ergebnis === "falsch" || f.ergebnis === "nicht_beantwortet").length
    + 0.5 * fragen.filter((f: { ergebnis: string }) => f.ergebnis === "mit_hilfe").length;
  if (grade !== null && fragen.length) {
    const cap = offen >= 3 ? 3.5 : offen >= 2 ? 4 : offen >= 1 ? 4.5 : offen > 0 ? 5.5 : 6;
    if (grade > cap) { regel.push(`${offen} Frage(n) falsch/unbeantwortet → höchstens ${cap} (vorher ${grade})`); grade = cap; }
  }
  // Selbstständigkeit aus der Bilanz (objektiv), sonst Modellschätzung. < 70 % → höchstens 4.
  const selbst = fragen.length ? Math.round(100 * fragen.filter((f: { ergebnis: string }) => f.ergebnis === "selbst").length / fragen.length) : pct(v.selbststaendigkeit);
  if (grade !== null && selbst !== null && selbst < 70 && grade > 4) { regel.push(`Selbstständigkeit ${selbst} % < 70 % → höchstens 4 (vorher ${grade})`); grade = 4; }
  // MÜDAHALE TAVANI (2026-10-24, Konsens-Raster) — yalnız sınav türlerinde; Lernen'de müdahale öğretimin parçası.
  const iv = typeof v.interventionen === "number" && Number.isFinite(v.interventionen) ? Math.max(0, Math.round(v.interventionen)) : null;
  if (grade !== null && iv !== null && PRUEF_KINDS.has(kind)) {
    const cap = interventionsTavan(iv);
    if (grade > cap) { regel.push(`${iv} Intervention(en) wegen Mängeln → höchstens ${cap} (vorher ${grade})`); grade = cap; }
  }
  const bestehen = grade === null ? null : grade >= 4.5 ? "ja" : grade >= 4 ? "knapp" : "nein";
  // Zitat nur behalten, wenn es (ungefähr) im Transkript steht — erfundene Belege fliegen raus.
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const tn = norm(transcript);
  const belege = (Array.isArray(v.belege) ? v.belege : [])
    // deno-lint-ignore no-explicit-any
    .filter((b: any) => b && typeof b.zitat === "string" && b.zitat.trim().length > 3)
    // deno-lint-ignore no-explicit-any
    .map((b: any) => ({ dim: String(b.dim ?? ""), zitat: String(b.zitat).trim(), urteil: String(b.urteil ?? "").trim() }))
    .filter((b: { zitat: string }) => {
      const z = norm(b.zitat).split(" ").filter((w) => w.length > 2);
      if (z.length === 0) return false;
      const hit = z.filter((w) => tn.includes(w)).length / z.length;
      return hit >= 0.7;
    })
    .slice(0, 4);
  const imText = (z: string) => { const w = norm(z).split(" ").filter((x) => x.length > 2); return w.length > 0 && w.filter((x) => tn.includes(x)).length / w.length >= 0.7; };
  // deno-lint-ignore no-explicit-any
  const beleg = (x: any) => { const z = typeof x?.zitat === "string" ? x.zitat.trim() : ""; const ja = x?.ja === true && z.length > 3 && imText(z); return { ja, zitat: ja ? z : "" }; };
  return {
    eigenes_beispiel: beleg(v.eigenes_beispiel),
    perspektivenwechsel: beleg(v.perspektivenwechsel),
    interventionen: iv,
    topic: typeof v.topic === "string" ? v.topic : undefined,
    grade,
    dims,
    selbststaendigkeit: selbst,
    fragen,
    bestehen,
    items: (Array.isArray(v.items) ? v.items : [])
      // deno-lint-ignore no-explicit-any
      .filter((i: any) => i && typeof i.id === "string" && ["gezeigt", "fehlerhaft", "offen"].includes(i.status))
      // deno-lint-ignore no-explicit-any
      .map((i: any) => ({ id: i.id, status: i.status })),
    belege,
    per_concept: (Array.isArray(v.per_concept) ? v.per_concept : [])
      // deno-lint-ignore no-explicit-any
      .filter((p: any) => p && typeof p.term === "string")
      // deno-lint-ignore no-explicit-any
      .map((p: any) => ({ term: p.term, grade: half(p.grade), dims: { verstaendnis: half(p?.dims?.verstaendnis), darstellung: half(p?.dims?.darstellung) } })),
    strengths: strs(v.strengths, 3),
    gaps: strs(v.gaps, 3),
    examiner_note: typeof v.examiner_note === "string" ? v.examiner_note : "",
    followups: strs(v.followups, 3),
    regel,
    einheiten: einheitenStatus(v.einheiten, transcript, units, kind),
  };
}

/** Birim durumu — İKİ kanıt: notlayıcının kararı + MAX'ın dökümdeki duyurusu («Punkt 3 sitzt» /
 *  «Punkt 3 ist noch unsicher»). Çelişkide ALTTAKİ durum (gerçekçi, cömert değil). Notlayıcı «sitzt»
 *  dediği halde dökümde o punkt hiç anılmadıysa «unsicher» (ele alındığına kanıt yok). */
/** DALGA 1b (graduated Langantwort): for the STATUS of a Prüfungsantwort Punkt the grader uses today's target (the web's langMin,
 *  written on the closing row as lang_ziel), not 550; the DARSTELLUNG grade keeps the exam scale. Empty when no unit has a target. */
export function langZielSatz(units: { langZiel?: number }[]): string {
  return units.some((u) => u.langZiel && u.langZiel < 550)
    ? "Für Punkte mit «LANGANTWORT-ZIEL HEUTE» (er lernt stufenweise: 250 → 400 → 550 Wörter) misst du die LÄNGE am Tagesziel: erreicht er es am Stück, ohne Hilfe und inhaltlich richtig, ist der Punkt «sitzt» — nicht «unsicher» nur, weil es unter 550 Wörtern blieb. Die Note DARSTELLUNG misst weiter am Examen (6 = 4–5 Minuten frei); das Ziel im Examen bleibt ≈550 Wörter.\n"
    : "";
}
export function einheitenStatus(raw: unknown, transcript: string, units: { id: string; nrs?: number[] }[], kind = "lernen") {
  const rang = { offen: 0, unsicher: 1, sitzt: 2 } as const;
  type S = keyof typeof rang;
  const modell = new Map<number, S>();
  // deno-lint-ignore no-explicit-any
  for (const e of Array.isArray(raw) ? raw : []) { const n = Number((e as any)?.punkt); const st = (e as any)?.status; if (n >= 1 && st in rang) modell.set(n, st as S); }
  const t = transcript.replace(/\s+/g, " ");
  /* D11 (DALGA 1, 2026-12-01; FAZ-A K10): a unit's screen Punkt numbers come from `nrs` (punktNummern) when given — the index of
     exam_units is not the screen order once a Prüfungsblock is inserted mid-plan (df4b66ea: never-shown c695a1b1:vor took Punkt 4's
     «unsicher»). No number → «offen» (never guessed). Several numbers (the kern unit's Punkt and its Prüfungsblock) → the LOWER of
     the statuses that are not «offen» («im Zweifel die tiefere Stufe»). Without `nrs`: the index, exactly as before. */
  return units.map((u, i) => {
    if (!u.nrs) return einheitBei(u.id, i + 1);
    if (!u.nrs.length) return { id: u.id, status: "offen" as S, quelle: "kein Punkt auf dem Bildschirm" };
    const je = u.nrs.map((n) => einheitBei(u.id, n));
    const gesehen = je.filter((x) => x.status !== "offen");
    if (!gesehen.length) return je[je.length - 1];
    return gesehen.reduce((a, b) => (rang[b.status] < rang[a.status] ? b : a));
  });
  function einheitBei(id: string, n: number): { id: string; status: S; quelle: string } {
    // Lernen: «Punkt n» (ekran işareti); Prüfung: «Frage n» (Besprechung'da «Frage X: sitzt») — 2026-10-09 öncesi
    // yalnız «Punkt» aranıyordu: Prüfung soru birimleri hiç «sitzt» olamıyordu («nicht angekündigt» → unsicher).
    // Önce EKRAN işareti («[Bildschirm: Punkt n abgeschlossen — X]»), yoksa SON duyuru (ilk değil: «Punkt 3 sitzt noch
    // nicht» sonradan düzelebilir). Sözcük sınırı: «besitzt», «Messunsicherheit» sayılmaz (inceleme 2026-10-10).
    // 2026-10-11: Prüfung'da «[Bildschirm: Frage n abgeschlossen — X · grund]» (frage_bewerten aracı); Lernen işaretinde
    // «· Langantwort ≈ …» eki olabiliyor — önceki desen «]»'i hemen bekliyordu, ekli işaretler hiç okunmuyordu.
    // D1 (DALGA 1): «abgeschlossen — offen · später · Zeit» = the screen's clock closed an Einstieg — the LAST marker wins, so an
    // Einstieg that comes back at the end of the plan and closes there is read from that later marker.
    const marker = [...t.matchAll(new RegExp(`\\[Bildschirm: (?:Punkt|Frage) ${n} abgeschlossen — (sitzt|unsicher|offen)\\b`, "g"))].pop();
    const ann = marker ?? [...t.matchAll(new RegExp(`(?:Punkt|Frage) ${n}\\b[^.\\[]{0,40}?\\b(sitzt|unsicher)\\b`, "gi"))].pop() ?? null;
    const erwaehnt = new RegExp(`(?:Punkt|Frage) ${n}\\b`, "i").test(t);
    const m = modell.get(n) ?? (erwaehnt ? "unsicher" : "offen");
    let st: S = m;
    let quelle = "modell";
    if (ann) {
      const a: S = /offen/i.test(ann[1]) ? "offen" : /unsicher/i.test(ann[1]) ? "unsicher" : "sitzt";
      if (rang[a] < rang[st]) { st = a; quelle = a === "offen" ? "bildschirm: zeit" : "max-ansage (tiefer)"; } else quelle = a === st ? "modell+ansage" : "modell (tiefer)";
    } else if (st === "sitzt" && !erwaehnt && kind === "lernen") { st = "unsicher"; quelle = "nicht angekündigt"; } // Lernen: ekran işareti her birimde var; Prüfung'da sorular numarasız sorulur
    return { id, status: st, quelle };
  }
}

/** D11 (DALGA 1, 2026-12-01; FAZ-A K10): screen Punkt numbers per unit of a Lernen session, for einheitenStatus / assessPrompt.
 *  - `punkte` (metrics.exam_punkte, written by session-start since DALGA 1: the lernplan's unitId per screen Punkt) → exact.
 *  - older session: if every screen row (unitResults nr) and every «[Bildschirm: Punkt n von N — Titel]» marker agrees with the
 *    exam_units index → null (the index, as before). Otherwise each unit gets the numbers of its own rows plus the markers whose
 *    title belongs to it alone; a unit without either → [] («offen», never guessed).
 *  Prüfung (kind ≠ lernen) → null: there «Frage n» is the list order by design. */
export function punktNummern(units: { id: string; titel?: string }[], opt: { kind?: string | null; punkte?: string[] | null; results?: { unitId: string; nr?: number }[]; transcript?: string }): number[][] | null {
  if ((opt.kind ?? "lernen") !== "lernen" || !units.length) return null;
  if (opt.punkte?.length) return units.map((u) => opt.punkte!.flatMap((id, i) => (id === u.id ? [i + 1] : [])));
  const N = units.length;
  const titel = (x: string) => x.replace(/^Nochmal: /, "").trim();
  // a Prüfungsblock Punkt carries the kern unit's id but its own title («Prüfungsblock: …») — only its rows can place it
  const marken = [...String(opt.transcript ?? "").matchAll(/\[Bildschirm: Punkt (\d+) von \d+ — ([^\]\n]+)\]/g)].map((m) => ({ n: Number(m[1]), t: titel(m[2]) }))
    .filter((m) => !m.t.startsWith("Prüfungsblock"));
  const rows = (opt.results ?? []).filter((r) => typeof r.nr === "number" && r.nr! >= 1);
  const passt = rows.every((r) => r.nr! > N || units[r.nr! - 1]?.id === r.unitId)
    && marken.every((m) => m.n > N || !units[m.n - 1]?.titel || titel(units[m.n - 1].titel!) === m.t);
  if (passt) return null;
  const titelAnzahl = new Map<string, number>(); for (const u of units) if (u.titel) titelAnzahl.set(titel(u.titel), (titelAnzahl.get(titel(u.titel)) ?? 0) + 1);
  return units.map((u) => {
    const s = new Set<number>(rows.filter((r) => r.unitId === u.id).map((r) => r.nr!));
    if (u.titel && titelAnzahl.get(titel(u.titel)) === 1) for (const m of marken) if (m.t === titel(u.titel)) s.add(m.n);
    return [...s].sort((a, b) => a - b);
  });
}

/** Gemini çağrısı — not tutarlılığı için düşük sıcaklık (0.2). */
const parseAssessJson = (text: string): { ok: true; json: unknown } | { ok: false; status: string } => {
  try {
    const t = text.trim(); const f = t.match(/```(?:json)?\s*([\s\S]*?)```/);
    return { ok: true, json: JSON.parse(f ? f[1] : t) };
  } catch { return { ok: false, status: "json_parse" }; }
};

/** Notlama: önce Claude (claude-text.ts), HER hatada eski Gemini çağrısı — dönüş biçimi aynı.
 *  `model` açıkça bir Gemini modeliyse (kalibrasyon) Claude atlanır; «claude-…» ise yalnız o Claude modeli. */
export async function callAssessModel(apiKey: string | string[], prompt: string, model?: string, usage?: { claude?: ClaudeLedger; onGemini?: (requestedModel: string, data: unknown) => Promise<void> }): Promise<{ ok: true; json: unknown } | { ok: false; status: number | string }> {
  if ((!model || model.startsWith("claude")) && claudeEnabled()) {
    const c = await callClaude(prompt, { caller: "exam-assess", maxTokens: 32000, json: true, model, ledger: usage?.claude });
    if (c.ok) {
      const p = parseAssessJson(c.text);
      if (p.ok) return p;
      console.error("exam-assess: claude json_parse, Gemini yedeğe düşülüyor", c.text.slice(0, 200));
    }
    if (model?.startsWith("claude")) return { ok: false, status: c.ok ? "json_parse" : c.status };
  }
  const m = model ?? (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env.get("GEMINI_FLASH_MODEL_ID") ?? "gemini-flash-latest";
  let res: Response | null = null;
  /* 2026-11-23: anahtar listesi (ücretsiz-1 → ücretsiz-2 → ücretli) döner; 401/402/403 (kredi/erişim) → beklemeden sıradaki. */
  const keys = Array.isArray(apiKey) ? apiKey : [apiKey];
  const attempts = Math.max(3, keys.length * 2);
  for (let attempt = 0; attempt < attempts; attempt++) {
    const key = keys[attempt % keys.length];
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } }),
    });
    if (res.ok) break;
    if (attempt === attempts - 1) break;
    if (res.status === 401 || res.status === 402 || res.status === 403) continue;
    if (!(res.status === 429 || res.status >= 500)) break;
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
  if (!res || !res.ok) return { ok: false, status: res?.status ?? "no_response" };
  const data = await res.json();
  if (usage?.onGemini) await usage.onGemini(m, data); // usage_ledger (exam-report → gemini-usage.ts); bu dosya SAF kalır
  const text = data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  return parseAssessJson(text);
}

/* SPRACHFEHLER (2026-10-20, Suat: «gramer, yapı, kelimelerim çok yanlış — konuşmamı kusursuz düzeltmeli, zamanla»). EN/FR
   oturumunda Suat'ın hedef dildeki HER hatalı cümlesi: düzeltme + tür + Türkçe kural. exam_runs.feedback.sprachfehler'e yazılır;
   uzh-prep hata-tekrari («sozlu-en»/«sozlu-fr», Leitner) buradan okur → tekrarlayan hata sonraki oturumlarda geri gelir. SAF. */
export interface Sprachfehler { satz: string; korrektur: string; typ: "grammatik" | "struktur" | "wort" | "aussprache"; regel_tr: string }
export function sprachfehlerPrompt(a: { examLanguage: string; learnerName: string; transcript: string; max?: number }): string {
  const de = a.examLanguage === "de";
  const sp = a.examLanguage === "fr" ? "Französisch" : a.examLanguage === "en" ? "Englisch" : de ? "Deutsch" : a.examLanguage;
  // 2026-10-20 akşam (uzh-cb, bio febe2bef): Almanca derslerde de — Fachsprache sözlüde puanlanıyor («entstehen aus» → «bestehen aus»).
  return `Du bist Sprachlehrer (${sp}). Unten das Transkript einer mündlichen Übungssitzung (Spracherkennung). Der Lernende heisst ${a.learnerName}
(Muttersprache Türkisch, Niveau ${de ? "B1, Deutsch ist seine Prüfungssprache — Fachsprache zählt" : "A1–B1"}). Liste JEDEN seiner Sätze auf ${sp}, der einen Fehler enthält — Grammatik, Satzbau,
Wortwahl${de ? " (auch falscher Fachausdruck, falscher Artikel, falscher Kasus nach Präposition)" : ""} — mit der korrigierten Fassung. Nur SEINE Sätze (nicht die des Lehrers), nur Sätze auf ${sp} (${de ? "türkische" : "deutsche oder türkische"}
Sätze ignorieren).${de ? " NUR SPRACHLICHE Fehler — inhaltlich falsche Aussagen gehören NICHT hierher (die korrigierte Fassung ändert den Inhalt nicht)." : ""} Spracherkennung macht Hörfehler: zähle nur, was eindeutig ein Fehler von ihm ist — ein klangähnliches Zerrwort eines Fachbegriffs
(«Konsultation» statt «Kondensation», «Photolyse» statt «Hydrolyse») ist ein Erkennungsfehler, KEIN Eintrag; einzelne verstümmelte Wörter
ohne erkennbaren Sinn ignorieren. "aussprache" nur, wenn das Transkript klar ein falsch gesprochenes Wort zeigt (z. B. «a» statt
«un») oder der Lehrer die Aussprache korrigiert hat. Ein Satz mit mehreren Fehlern: EIN Eintrag, korrektur = ganzer korrigierter
Satz, typ = der wichtigste Fehler. Gleicher Fehler mehrmals: jeder Satz ein eigener Eintrag (die Häufigkeit zählt).
regel_tr: die Regel in EINEM kurzen türkischen Satz (z. B. «Geçmiş zamanda zaman ifadesi cümle sonuna gelir.»).

TRANSKRIPT:
${a.transcript}

${a.max ? `HÖCHSTENS ${a.max} Einträge — bei mehr die prüfungsrelevantesten (Fachausdruck, Artikel/Genus, Kasus nach Präposition, Verbstellung); regel_tr kurz.
` : ""}Antworte NUR als JSON: {"sprachfehler":[{"satz":"…","korrektur":"…","typ":"grammatik|struktur|wort|aussprache","regel_tr":"…"}]}`;
}
export function normalizeSprachfehler(raw: unknown): Sprachfehler[] {
  const arr = (raw as { sprachfehler?: unknown } | null)?.sprachfehler;
  if (!Array.isArray(arr)) return [];
  const TYP = new Set(["grammatik", "struktur", "wort", "aussprache"]);
  return arr.flatMap((x) => {
    const o = x as Record<string, unknown>;
    const satz = String(o?.satz ?? "").trim(), korrektur = String(o?.korrektur ?? "").trim();
    if (!satz || !korrektur || satz === korrektur) return [];
    const typ = TYP.has(String(o.typ)) ? String(o.typ) as Sprachfehler["typ"] : "grammatik";
    return [{ satz: satz.slice(0, 500), korrektur: korrektur.slice(0, 500), typ, regel_tr: String(o.regel_tr ?? "").trim().slice(0, 300) }];
  }).slice(0, 200);
}

/* PARÇALI ÇIKARIM (2026-10-20 gece, uzh-cb önerisi): Almanca derste tek Sonnet çağrısı 61 dk'da ≈0,23 USD (97 hata); Haiku 5.5
   tek parçada 32k token'da kesildi. Döküm ~8 000 karakterlik (~10 dk) satır sınırlı parçalara bölünür; her parça Haiku 5.5,
   en çok `perChunk` giriş, düşük max_tokens (kopuk/kesik parça = o parça yok, diğerleri kalır). Birleştirmede (normalize
   cümle, tür) tekrarı atılır. Gemini yedeği YOK — ucuz yol başarısızsa alan yazılmaz (ölçülemedi). */
export async function sprachfehlerChunked(a: { examLanguage: string; learnerName: string; transcript: string; chunkChars?: number; perChunk?: number; model?: string; ledger?: ClaudeLedger }): Promise<{ ok: boolean; items: Sprachfehler[]; chunks: number; failed: number }> {
  const size = a.chunkChars ?? 8000, per = a.perChunk ?? 15;
  const parts: string[] = []; let cur = "";
  for (const line of a.transcript.split("\n")) { if (cur.length + line.length > size && cur) { parts.push(cur); cur = ""; } cur += (cur ? "\n" : "") + line; }
  if (cur.trim()) parts.push(cur);
  const res = await Promise.all(parts.map(async (t) => {
    const c = await callClaude(sprachfehlerPrompt({ examLanguage: a.examLanguage, learnerName: a.learnerName, transcript: t, max: per }), { caller: "sprachfehler-chunk", maxTokens: 6000, json: true, model: a.model ?? "claude-haiku-5-5", ledger: a.ledger });
    if (!c.ok) return null;
    const p = parseAssessJson(c.text);
    return p.ok ? normalizeSprachfehler(p.json).slice(0, per) : null;
  }));
  const seen = new Set<string>(); const items: Sprachfehler[] = [];
  for (const r of res) for (const x of r ?? []) { const k = `${x.satz.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}|${x.typ}`; if (!seen.has(k)) { seen.add(k); items.push(x); } }
  const failed = res.filter((r) => r === null).length;
  return { ok: failed < parts.length, items, chunks: parts.length, failed };
}

/* ASR DÜZELTME GEÇİDİ (2026-10-20 gece, uzh-cb + Suat: «doğru söylüyorum, yanlış anlıyor»). febe2bef: «Konsultation»,
   «Photolyse», «Witze lose» (= Hydrolyse), «Gesetze und Verordnungen» (= gesättigte und ungesättigte) — Prüfer ve notlama bunları
   Fachsprache hatası saydı. Görüşme SONRASI, yalnız «Suat:» satırları, oturumun Begriff listesine karşı: KLANG benzeri zerrwort →
   listedeki Begriff. Gramer, içerik, listede olmayan kelime DEĞİŞMEZ. Orijinal döküm (sessions) değişmez; düzeltilmiş metin yalnız
   notlama/sprachfehler girdisi, eşleme feedback.asr_korrekturen'de. Haiku 5.5, ~120 satırlık parçalar. Başarısızsa ham metin. */
export interface AsrKorrektur { zeile: number; original: string; korrigiert: string; begriff: string }
/** Kölner Phonetik (sadeleştirilmiş) — Almanca ses kodu; «Witze lose»≈«Hydrolyse», «Konsultation»≈«Kondensation». */
export function koelnerPhonetik(w: string): string {
  const s = w.toLowerCase().replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "s").replace(/[^a-z]/g, "");
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i], p = s[i - 1] ?? "", n = s[i + 1] ?? "";
    let d = "";
    if ("aeijouy".includes(c)) d = "0"; else if (c === "h") d = "";
    else if (c === "b") d = "1"; else if (c === "p") d = n === "h" ? "3" : "1";
    else if (c === "d" || c === "t") d = "csz".includes(n) ? "8" : "2";
    else if ("fvw".includes(c)) d = "3"; else if ("gkq".includes(c)) d = "4";
    else if (c === "c") d = i === 0 ? ("ahkloqrux".includes(n) ? "4" : "8") : ("sz".includes(p) ? "8" : "ahkoqux".includes(n) ? "4" : "8");
    else if (c === "x") d = "ckq".includes(p) ? "8" : "48"; else if (c === "l") d = "5"; else if ("mn".includes(c)) d = "6";
    else if (c === "r") d = "7"; else if ("sz".includes(c)) d = "8";
    out += d;
  }
  return out.replace(/(.)\1+/g, "$1").replace(/0/g, ""); // Vokale ganz weg (auch am Anfang): «Hydrolyse» ≈ «Witze lose»
}
const lev = (a: string, b: string) => { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; };
export function klangNah(a: string, b: string): number {
  const x = koelnerPhonetik(a), y = koelnerPhonetik(b);
  if (!x || !y) return 0;
  // Kölner kodu kaba («Donnerschert» ≈ «Monosaccharid» 0,57) → ek koşul: aynı son iki harf ya da aynı ilk harf.
  const p = (t: string) => t.toLowerCase().replace(/[^a-zäöüß]/g, "");
  const A = p(a), B = p(b);
  if (A.slice(-2) !== B.slice(-2) && A[0] !== B[0]) return 0;
  return 1 - lev(x, y) / Math.max(x.length, y.length);
}
export async function asrKorrektur(a: { transcript: string; begriffe: string[]; sprache?: string; ledger?: ClaudeLedger }): Promise<{ transcript: string; korrekturen: AsrKorrektur[] }> {
  const lines = a.transcript.split("\n");
  const idx = lines.map((l, i) => (l.startsWith("Suat: ") ? i : -1)).filter((i) => i >= 0);
  const begriffe = [...new Set(a.begriffe.map((b) => b.replace(/^(der|die|das)\s+/i, "").trim()).filter((b) => b.length >= 4))].slice(0, 200);
  if (!idx.length || !begriffe.length) return { transcript: a.transcript, korrekturen: [] };
  const chunks: number[][] = []; for (let i = 0; i < idx.length; i += 120) chunks.push(idx.slice(i, i + 120));
  const res = await Promise.all(chunks.map(async (ch) => {
    const prompt = `Unten Zeilen eines Lernenden (Muttersprache Türkisch, spricht ${a.sprache ?? "Deutsch"} mit Akzent) aus AUTOMATISCHER SPRACHERKENNUNG.
Die Erkennung verzerrt Fachwörter oft zu klangähnlichen anderen Wörtern (z. B. «Konsultation» statt «Kondensation», «Witze lose» statt
«Hydrolyse», «Gesetze und Verordnungen» statt «gesättigte und ungesättigte»). Finde NUR solche Stellen: EIN Wort oder höchstens drei
Wörter, die KLANGLICH einem Begriff aus der LISTE sehr nahe sind und im Satzzusammenhang offensichtlich diesen Begriff meinen.
"original" = NUR das verzerrte Wort/die Wortgruppe (nicht der ganze Satz), "korrigiert" = NUR der Listenbegriff (gleiche Form/Endung).
NICHT ändern: Grammatik, Wortstellung, Artikel, Endungen (auch falsche — die sind seine Fehler), inhaltlich falsche Aussagen,
Wörter ohne klangliche Nähe zu einem Listenbegriff, einen richtig erkannten anderen Fachbegriff. Im Zweifel NICHT ändern.
LISTE: ${begriffe.join(" · ")}
ZEILEN:
${ch.map((i) => `${i}: ${lines[i].slice(6)}`).join("\n")}
Antworte NUR als JSON: {"korrekturen":[{"zeile":<Nummer>,"original":"<genau so wie in der Zeile>","korrigiert":"<Ersatz>","begriff":"<Listenbegriff>"}]}`;
    const c = await callClaude(prompt, { caller: "asr-korrektur", maxTokens: 4000, json: true, model: "claude-haiku-5-5", ledger: a.ledger });
    if (!c.ok) return [];
    const p = parseAssessJson(c.text);
    const arr = p.ok ? (p.json as { korrekturen?: unknown }).korrekturen : null;
    return Array.isArray(arr) ? arr as AsrKorrektur[] : [];
  }));
  const ok = new Set(idx); const lower = begriffe.map((b) => b.toLowerCase());
  const korrekturen: AsrKorrektur[] = [];
  for (const k of res.flat()) {
    const z = Number(k?.zeile), o = String(k?.original ?? ""), n = String(k?.korrigiert ?? "");
    // Ersatz muss einen Listenbegriff (Stamm) enthalten, Original muss wörtlich in SEINER Zeile stehen.
    if (!ok.has(z) || !o || !n || o === n || !lines[z].includes(o)) continue;
    const stamm = lower.map((b) => b.slice(0, Math.max(5, b.length - 3))).find((st) => n.toLowerCase().includes(st));
    if (!stamm || o.toLowerCase().includes(stamm)) continue; // Ersatz = Listenbegriff; Original enthält ihn nicht schon (sonst Grammatik-/Inhaltsänderung)
    if (o.split(/\s+/).length > 3 || n.split(/\s+/).length > 3) continue; // nur Wort/kurze Gruppe, nie Satz umschreiben
    // Kölner Phonetik: muss KLINGEN wie der Begriff (2026-10-20: Haiku schrieb sonst Inhalte um). Gleiche Wortzahl → JEDES
    // geänderte Wort einzeln (sonst «Direktion heisst Konsultation» → «Kondensation heisst Kondensation»); sonst die ganze Gruppe.
    const ow = o.split(/\s+/), nw = n.split(/\s+/);
    const paare = ow.length === nw.length ? ow.map((w, i) => [w, nw[i]] as const).filter(([x, y]) => x.toLowerCase() !== y.toLowerCase()) : [[o, n] as const];
    if (!paare.length || paare.some(([x, y]) => klangNah(x, y) < 0.5)) continue;
    lines[z] = lines[z].replace(o, n);
    korrekturen.push({ zeile: z, original: o.slice(0, 120), korrigiert: n.slice(0, 120), begriff: String(k.begriff ?? "").slice(0, 80) });
  }
  return { transcript: lines.join("\n"), korrekturen: korrekturen.slice(0, 100) };
}
