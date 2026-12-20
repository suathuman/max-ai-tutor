// ANTWORT-CHECK (DALGA 7, 2026-12-15 — session e014a94d). Measured there: ≈1,360 words of his, ONE German correction in 37 minutes; wrong
// statements confirmed («die Dichte ist eigentlich grösser» → «Du hast richtig erkannt …»; «Lob nach schwacher Antwort» fired 5× and the
// praise went on). Regie notes about the TONE do not hold (dalga2-r6, dalga5) — so every content answer is checked by the server (Claude
// Haiku, the Prüfer's model) while MAX speaks, and the SCREEN shows the correction itself. MAX gets one concrete fact, not a tone rule.
// In the Prüfungsblock nothing is shown before the block is over (no help during the exam part); the findings are collected.
// Pure and import-free: prompt, parser and decisions; the route and the page only call it.
export type CheckUrteil = "richtig" | "lückenhaft" | "falsch" | "unverständlich";
export interface AntwortBefund { urteil: CheckUrteil; gesagt: string; richtig: string; deutschFalsch: string; deutschBesser: string }
export interface CheckEingabe { frage: string; antwort: string; titel: string; stoff: string }
export const CHECK_MIN_WOERTER = 6;
export const BEFUNDE_MAX = 12;

/** `system` (rules + material) is the same for every answer of a Punkt → prompt cache; `user` = question and answer. */
export function checkPrompt(a: CheckEingabe): { system: string; user: string } {
  const system = `Du hörst bei einer mündlichen Übung für die Aufnahmeprüfung der Universität Zürich zu. Der Kandidat hat Deutsch B1 (Muttersprache Türkisch). Prüfe NUR seine Antwort.

THEMA: ${a.titel}
STOFF (Massstab, dazu gesichertes Fachwissen):
${a.stoff}

1) SACHE — «urteil»:
- «falsch»: er BEHAUPTET etwas, das fachlich nicht stimmt (vertauscht, Gegenteil, falsche Teilchen, falsche Ursache). Dann «zitat» = seine falsche Behauptung WÖRTLICH aus der Antwort kopiert (3 bis 15 Wörter am Stück), «richtig» = EIN kurzer richtiger Satz (höchstens 22 Wörter), der genau diesen Fehler berichtigt.
- «lückenhaft»: was er sagt, stimmt, aber es fehlt etwas, ist ungenau oder unbeholfen gesagt. «zitat» und «richtig» leer.
- «richtig»: stimmt und reicht. «zitat» und «richtig» leer.
- «unverständlich»: ergibt keinen Sinn, oder er sagt nur, dass er es nicht weiss, oder er fragt zurück.
Im Zweifel «lückenhaft», nie «falsch». Vereinfachte Schulsprache («Elektronenwolke», «Elektronen gehören allen», «reines Wasser leitet nicht») ist richtig.
2) HÖRFEHLER: Die Spracherkennung verzerrt Wörter nach Klang («Gitarre» = Gitter, «Schotter» = Salz, «Klosersatzstoff» = Chlorwasserstoff, «Medaille» = Metalle, «gelöscht» = gelöst). Das ist NIE ein Fehler von ihm, weder in der Sache noch im Deutschen: lies das gemeinte Wort.
3) DEUTSCH: der EINE Grammatikfehler, der in der Prüfung am meisten stört (Verbstellung, Passiv und Partizip, Artikel, Reflexiv, falsches Verb). «deutschFalsch» = WÖRTLICH aus der Antwort kopiert (3 bis 10 Wörter am Stück), «deutschBesser» = genau diese Wörter richtig, gleicher Sinn, nichts dazu. Kein sicherer Fehler, Versprecher oder Hörfehler: beide leer.

Schweizer Rechtschreibung (ss). Deine Ausgabe ist NUR ein JSON-Objekt und beginnt sofort mit «{» — keine Überlegung, kein Text davor oder danach: {"urteil":"richtig|lückenhaft|falsch|unverständlich","zitat":"","richtig":"","deutschFalsch":"","deutschBesser":""}`;
  return { system, user: `FRAGE: ${a.frage || "(keine)"}\nSEINE ANTWORT (Spracherkennung, enthält Hörfehler):\n${a.antwort}\n\nJSON:` };
}
const normal = (t: string) => t.toLowerCase().replace(/ß/g, "ss").replace(/[^\p{L}\d]+/gu, " ").trim();
/** The quote must really stand in his answer — otherwise the finding is dropped (no correction of something he did not say). */
const steht = (zitat: string, antwort: string) => { const z = normal(zitat); return z.split(" ").length >= 2 && ` ${normal(antwort)} `.includes(` ${z} `); };
/** Parser: fences off, first object; no valid «urteil» → null (no card, never a guess). */
export function parseCheck(text: string, antwort: string): AntwortBefund | null {
  const m = /\{[\s\S]*\}/.exec(String(text ?? "").replace(/```(?:json)?/gi, ""));
  if (!m) return null;
  try {
    const o = JSON.parse(m[0]) as Record<string, unknown>;
    const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string).replace(/\s+/g, " ").replace(/ß/g, "ss").trim().slice(0, 320) : "");
    const u = o.urteil;
    if (u !== "richtig" && u !== "lückenhaft" && u !== "falsch" && u !== "unverständlich") return null;
    const leer = u === "unverständlich";
    const sache = u === "falsch" && steht(s("zitat"), antwort) && s("richtig");
    const df = leer ? "" : s("deutschFalsch"), db = leer ? "" : s("deutschBesser");
    const deutsch = df && db && normal(df) !== normal(db) && steht(df, antwort);
    return { urteil: u === "falsch" && !sache ? "lückenhaft" : u, gesagt: sache ? s("zitat") : "", richtig: sache || "", deutschFalsch: deutsch ? df : "", deutschBesser: deutsch ? db : "" };
  } catch { return null; }
}
export const hatBefund = (b: AntwortBefund) => Boolean(b.richtig || b.deutschBesser);
/** Is this turn worth a check? Short fillers, «weiss nicht» and a call for MAX are not content. */
export function checkLohnt(antwort: string, nichtVerstanden: RegExp): boolean {
  const t = String(antwort ?? "").trim(); const n = t.split(/\s+/).filter(Boolean).length;
  return n >= CHECK_MIN_WOERTER && !(n <= 10 && nichtVerstanden.test(t));
}
export function befundMarke(b: AntwortBefund): string {
  return `${b.richtig ? `\n[Bildschirm: Korrektur — ${b.urteil}${b.gesagt ? ` · gesagt «${b.gesagt}»` : ""} · richtig «${b.richtig}»]` : ""}${b.deutschBesser ? `\n[Bildschirm: Deutsch — «${b.deutschFalsch}» → «${b.deutschBesser}»]` : ""}`;
}
/** One concrete fact for MAX (only when he has not corrected it himself in this turn). */
export function befundNotiz(b: AntwortBefund, maxHatKorrigiert: boolean): string | null {
  if (!b.richtig || maxHatKorrigiert) return null;
  return `(Regie-Notiz, nicht vorlesen: In seiner letzten Antwort stimmte etwas NICHT${b.gesagt ? `: «${b.gesagt}»` : ""}. Richtig ist: ${b.richtig} — Er sieht das auf dem Bildschirm. Die Mitschrift kann sich verhört haben: hast DU es auch so gehört und noch nicht richtiggestellt, beginnst du deinen nächsten Zug genau damit, in einem kurzen Satz, ohne Lob. Hat er es richtig gesagt, ignorierst du diese Notiz.)`;
}
/** After the block: the collected findings, newest facts last, at most three of each, no duplicates. */
export function blockBesprechung(befunde: AntwortBefund[]): { sache: string[]; deutsch: string[] } {
  const ein = (l: string[]) => [...new Set(l)].slice(-3);
  return { sache: ein(befunde.filter((b) => b.richtig).map((b) => b.richtig)), deutsch: ein(befunde.filter((b) => b.deutschBesser).map((b) => `«${b.deutschFalsch}» → «${b.deutschBesser}»`)) };
}
