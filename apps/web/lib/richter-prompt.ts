// SITZT-PRÜFER prompt + answer parser — import-free so the Deno tests and the flip script use the SAME text as the server
// route (lib/sitzt-richter.ts imports these). Moved here unchanged 2026-11-20 (Kademe 1); parser added.

export type Urteil = "richtig" | "teilweise" | "falsch" | "unverständlich";

/* EINSTIEG (A4c, 2026-11-20 — session 07a32c1e): Einstieg units («vor», prerequisites) were judged like exam answers:
   «Brot ist kein gutes Beispiel», «Mulde ist vereinfacht» → «teilweise» → rejected, 3–4 rejections per Einstieg. For «vor» the
   measure is the core: core right → «richtig»; a real factual error or a missing/broken-off core stays «teilweise».
   The examples below are deliberately NOT the 07a32c1e cases — those are the flip test (scripts/flip-pruefer.ts). */
const VOR_MASSSTAB = `
EINSTIEG (Voraussetzungen, Lernstufe — noch nicht Prüfungsniveau): Massstab ist NUR der KERN dessen, was die Frage verlangt.
Ist der Kern sachlich richtig, ist das Urteil «richtig» — auch wenn ein Alltagsbeispiel nicht ideal gewählt ist, ein Bild
vereinfacht (z. B. «Schlüssel und Schloss» ohne die induzierte Passform), eine Nebensache oder ein zweites Beispiel fehlt.
Ein Beispiel ist nur dann ein Fehler, wenn es FALSCH ist (z. B. «Fleisch enthält viel Cellulose») — ein schwaches, ungenaues
oder nicht typisches Beispiel, das nicht falsch ist, ist KEIN Abzug.
«teilweise» NUR, wenn (a) eine sachlich FALSCHE Aussage drin ist (z. B. «Stärke ist ein Protein»), oder (b) der Kern der Frage
fehlt — die Antwort bricht ab oder bleibt allgemein, bevor sie das Verlangte sagt (z. B. nur «die Hefe macht etwas mit dem
Zucker», ohne zu sagen, dass sie ihn zu CO₂ und Ethanol vergärt).
`;
/* DİL DERSİ (2026-10-20, 3adc00fa EN: «move → moved, just add d» «teilweise» sayıldı, çünkü «the e stays» demedi → unsicher →
   Nochmal → aynı soru yine). A1/A2 dil Lernen'inde ölçüt: yapıyı kendi cümlelerinde kullanması ve kuralın özü. */
const SPRACH_MASSSTAB = `
SPRACHFACH (Lernstufe A1–A2): Massstab ist, ob er die Struktur in SEINEN eigenen Sätzen/Beispielen überwiegend richtig
anwendet oder den Kern der Regel nennt. Die Regel vollständig zu definieren oder alle Teilregeln aufzuzählen ist KEIN Kriterium
(Beispiel: «move → moved, just add d» ist «richtig», auch ohne «the e stays»). «teilweise» nur, wenn er die Struktur in seinem
Beispiel falsch bildet; «falsch», wenn er sie nicht anwenden kann.
`;
export type RichterEingabe = { art?: string; titel: string; inhalt: string; erwartet: string; antworten: string[]; fragen?: string[]; sprachFach?: boolean; lehrerVorher?: string; punktFehler?: string[] };
export function richterPrompt(a: RichterEingabe): string {
  return `Du bist Prüfer an der mündlichen Aufnahmeprüfung der Universität Zürich. Ein Kandidat (Deutsch B1, Muttersprache Türkisch) hat einen Lernpunkt bearbeitet. Beurteile NUR seine letzten Antworten unten — streng in der Sache, nachsichtig in der Sprache.

LERNPUNKT: ${a.titel}
INHALT (Lehrstoff):
${a.inhalt}

ERWARTET (Kern, den er selbst sagen muss):
${a.erwartet || "(kein eigenes ERWARTET — nimm den Kern des INHALTS)"}

DIE LETZTEN FRAGEN DES LEHRERS UND SEINE ANTWORTEN (Spracherkennung, kann Hörfehler enthalten — Hörfehler und Grammatik NICHT bewerten):
${a.antworten.map((x, i) => `${a.fragen?.[i] ? `Lehrer: ${a.fragen[i]}\n` : ""}Kandidat: ${x}`).join("\n\n")}

${a.lehrerVorher ? `WAS DER LEHRER VOR DER LETZTEN FRAGE SELBST GESAGT HAT (hier kann die Antwort schon vorgesagt worden sein):
${a.lehrerVorher}

` : ""}${a.punktFehler?.length ? `IN DIESEM PUNKT WURDEN DIESE FEHLER VON IHM KORRIGIERT (er muss sie jetzt selbst richtig sagen):
${a.punktFehler.map((x) => `- ${x}`).join("\n")}

` : ""}Beurteile, ob er die zuletzt gestellte FRAGE sachlich richtig beantwortet hat. Er muss NICHT den ganzen Lehrstoff wiederholen —
nur das, was diese Frage verlangt. ERWARTET und INHALT sind der Massstab für die Richtigkeit, nicht für die Länge.
Sei NICHT pedantisch: was in seiner Antwort offensichtlich mitgemeint ist, gilt als gesagt; fehlende Nebensachen sind kein Abzug.
Werte nur, wofür ein UZH-Prüfer in der mündlichen Prüfung tatsächlich Punkte abziehen würde.
PRÜFE JEDE FACHAUSSAGE in seinen Antworten gegen INHALT und Fachwissen — auch Zusatzaussagen, die über die Frage hinausgehen.
Eine sachlich falsche Zusatzaussage macht die Antwort höchstens «teilweise» (2026-10-20 gemessen: «Lipide sind über eine
Eigenschaft definiert: ein Teil wasserliebend, ein Teil wasserhassend» wurde «richtig, vertieftes Verständnis» — das beschreibt
Phospholipide, nicht Lipide allgemein; richtig wäre: alle Lipide sind apolar/wasserunlöslich). Vertauschte Zahlen oder Elemente
(«6 C, 12 Sauerstoff, 6 Wasserstoff») sind ein Fehler, kein Hörfehler. ABER: ein KLANGÄHNLICHES Zerrwort eines erwarteten
Fachbegriffs ist ein Erkennungsfehler und gilt als der richtige Begriff (2026-10-20 gemessen: «Konsultation» = Kondensation,
«Photolyse/Hydrolose/hydrologisch/Witze lose» = Hydrolyse, «Vertrauen» = Verdauen, «Faserstoff» = Wasserstoff) — kein Abzug;
nur ein klar ANDERER echter Fachbegriff ist ein Fehler. Passt seine Antwort gar nicht zur Frage, ist sie nicht «richtig».
${a.sprachFach ? SPRACH_MASSSTAB : ""}${a.art === "vor" ? VOR_MASSSTAB : ""}- "richtig": Was die Frage verlangt, sagt er sachlich richtig (in eigenen Worten genügt); kein falscher Fachbegriff, keine falsche Zahl, keine falsche Aussage.
- "teilweise": Ein für DIESE Frage zentraler Teil fehlt, oder neben Richtigem steht ein sachlicher Fehler (falscher Begriff, falsche Zahl, Verwechslung).
- "falsch": Die Antwort ist falsch oder fehlt; oder nur ein Wort / «weiss nicht»; oder er wiederholt bloss, was der Lehrer gerade vorgesagt hat.
  NACHGESPROCHEN: Übernimmt er Wörter oder Inhalt aus «WAS DER LEHRER VOR DER LETZTEN FRAGE SELBST GESAGT HAT» ohne eigenen Beitrag
  (eigenes Beispiel, eigene Begründung, neuer Fall), ist es höchstens «falsch» — nie «richtig» oder «teilweise».
  OFFENER FEHLER: Steht oben eine Fehlerliste und er sagt den Punkt daraus nicht selbst RICHTIG (oder wiederholt den Fehler), ist das Urteil höchstens «teilweise».
- "unverständlich": Die LETZTE Antwort ist offensichtlich ein Erkennungsfehler und keine Antwort auf die Frage — eine andere Sprache
  oder Schrift (z. B. Japanisch, Koreanisch, Portugiesisch), Wortsalat ohne Satzzusammenhang, oder er spricht hörbar mit jemand
  anderem (2026-10-22 gemessen: «Max Weber en galga de biologie», «주», «Weil wo wo war der Lachs?» wurden «falsch» gewertet).
  Das ist KEIN Urteil über sein Wissen. Im Zweifel zwischen «falsch» und «unverständlich»: «unverständlich».
Dein «grund» muss zu deinem Urteil passen und darf sich nicht widersprechen: nenne bei einem Fehler seine falsche Aussage und die richtige Fassung.
Antworte NUR als JSON: {"urteil":"richtig|teilweise|falsch|unverständlich","grund":"ein kurzer Satz auf Deutsch: was fehlte oder falsch war"}`;
}

/* ANTWORT-PARSER (2026-11-20, session 07a32c1e 13:32:58 — nextprod.log «SyntaxError: Unexpected token '`', "```json»,
   usage_ledger token_out = 200 = max_tokens): Haiku wrapped the JSON in a ```json fence and was cut off at 200 tokens, so there
   was no closing brace; the old regex found nothing and JSON.parse ran on the fenced text → «nicht möglich» → counted as a
   rejection. Now: fences are removed, the first {...} is parsed; a cut-off object still yields its «urteil» (it comes first)
   and whatever «grund» text arrived. No urteil → throws (the route answers ok:false). */
export function parseRichterAntwort(text: string): { urteil: Urteil; grund: string } {
  const t = String(text ?? "").replace(/```(?:json)?/gi, "").trim();
  const m = t.match(/\{[\s\S]*\}/);
  let o: { urteil?: string; grund?: string } | null = null;
  try { o = JSON.parse(m ? m[0] : t) as { urteil?: string; grund?: string }; } catch {
    const u = /"urteil"\s*:\s*"(richtig|teilweise|falsch|unverständlich)"/.exec(t);
    if (u) { const g = /"grund"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(t); o = { urteil: u[1], grund: g ? g[1].replace(/\\"/g, '"') : "" }; }
  }
  const urteil = o?.urteil;
  if (urteil !== "richtig" && urteil !== "teilweise" && urteil !== "falsch" && urteil !== "unverständlich") throw new Error("urteil fehlt");
  return { urteil, grund: String(o?.grund ?? "") };
}
