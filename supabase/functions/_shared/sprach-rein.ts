// Language purity for MAX's session-start prompt (pure, no I/O). The printed papers are legitimately bilingual (Turkish explanation next
// to the German line) and exempt from correction, so MAX-side we keep Turkish out of anything MAX may speak in a German/English/French
// session of a NON-language subject: Turkish connector heads, «(Kaynak: …)» suffixes, the «İsteğe bağlı — hızlı geç:» label and the «TR: …»
// half of `erwartet`. Also decides what may serve as an opening anchor / a Kurzfrage (a real question, never a sentence fragment).
// JS `\b` is ASCII-only («Çünkü» fails), so every word test uses Unicode lookarounds with the u flag.

const NB = String.raw`(?<![\p{L}\p{N}])`, NA = String.raw`(?![\p{L}\p{N}])`;
/** Letters that occur in Turkish but in no German/French/English word (ç, â, î, û, ö, ü are deliberately NOT here: French/German). */
const TR_BUCHSTABE = /[ğĞıİşŞ]/u;
/** Turkish words that are unambiguous anywhere in a line. */
const TR_WORT = new RegExp(`${NB}(?:çünkü|bu yüzden|demek ki|isteğe bağlı|hızlı geç|kaynak\\s*:|gerçek görev|örneğin|ayrıca|dolayısıyla)${NA}`, "iu");
/** Connectors that are Turkish only when they OPEN the text (ambiguous elsewhere: «ve», «ama», «yani»). */
const TR_ANFANG = new RegExp(`^\\s*(?:[-–—•·]\\s*)?(?:çünkü|bu yüzden|demek ki|yani|ama|ve|ancak|fakat|ayrıca|böylece|o yüzden|ne zaman|neden|dikkat|peki)${NA}`, "iu");
const TR_LABEL = /(?:^|[\s·|—–-])TR\s*:/;

export function istTuerkisch(s: string | null | undefined): boolean {
  if (!s) return false;
  return TR_BUCHSTABE.test(s) || TR_WORT.test(s) || TR_ANFANG.test(s) || TR_LABEL.test(s);
}

const MAP: Record<string, string> = { "çünkü": "Denn", "bu yüzden": "Deshalb", "o yüzden": "Deshalb", "demek ki": "Also", "yani": "Das heisst", "ama": "Aber", "ancak": "Aber", "fakat": "Aber", "ve": "Und", "dikkat": "Achtung", "peki": "Und" };
/** A Turkish connector at the start of the text or of a sentence (after . ! ? …) becomes its German counterpart; the rest of the sentence is left alone. */
const SATZ_ANFANG = new RegExp(`(^|[.!?…]\\s+)((?:[-–—•·]\\s*)?)(çünkü|bu yüzden|o yüzden|demek ki|yani|ama|ancak|fakat|ve|dikkat|peki)${NA}([,:]?)\\s*`, "giu");
/** Aligned with uzh-prep/tools/turkce-sizinti.js: «Çünkü» + subordinate clause (finite verb after the comma: «Çünkü diese Steuer jeden traf, verband sie …») → «Weil», main clause → «Denn»; «Demek ki» → «Also:», «Yani» → «Das heisst,». */
const BAG = /(?<![\p{L}])(?:dass|weil|wenn|ob|die|der|das|den|dem|des|und|aber|sondern|denn|also|wie|was|wer|als|wo|während|bis|obwohl|so|nicht|nur|ein|eine|einen|einem|einer|zum|zur|im|in|auf|mit|um|damit|sodass|je|nach|vor)(?![\p{L}])/iu;
const mapAnfang = (t: string) => t.replace(SATZ_ANFANG, (m: string, pre: string, bul: string, w: string, sep: string, off: number, ganz: string) => {
  const k = w.toLocaleLowerCase("tr");
  if (k === "çünkü") { const v = ganz.slice(off + m.length).match(/^[^,.;:!?]+,\s*(\p{Ll}+)/u); return `${pre}${bul}${v && !BAG.test(v[1]) ? "Weil" : "Denn"} `; }
  if (k === "demek ki") return `${pre}${bul}Also: `;
  if (k === "yani") return `${pre}${bul}Das heisst, `;
  return `${pre}${bul}${MAP[k]}${k === "dikkat" ? (sep || ":") : ""} `;
});
/** The four unambiguous connectors inside a sentence (after a comma, dash, colon …) — lower-case German. */
const MITTE: Record<string, string> = { "çünkü": "denn", "bu yüzden": "deshalb", "demek ki": "also" };
const mapMitte = (t: string) => t.replace(new RegExp(`(?<=[\\s,;:—–(])(çünkü|bu yüzden|demek ki)${NA}`, "giu"), (_m, w: string) => MITTE[w.toLocaleLowerCase("tr")]);

/** Strips the Turkish furniture of one text; maps Turkish connector sentence heads to German. Returns the cleaned text (may still be Turkish: check istTuerkisch). */
export function bereinige(s: string | null | undefined): string | null {
  if (s == null) return null;
  let t = String(s);
  t = t.replace(/\s*\(\s*Kaynak(?:lar)?\s*:[^)]*(?:\)|$)/giu, ""); // «(Kaynak: … gerçek görev)» — dropped; stored titles are cut at ~80 chars, so the «)» may be missing
  t = t.replace(/(^|[«„"]\s*)\s*[İiI]steğe bağlı\s*(?:[—–-]\s*)?(?:hızlı geç\s*)?(?:\([^)]*(?:\)|$)\s*)?[:：—–-]?\s*/u, "$1"); // «İsteğe bağlı — hızlı geç (gerekçe: …):» label
  t = t.replace(/\s*\(○\)/g, ""); // the «optional» marker of those labelled units
  t = t.replace(/^(Aus (?:dem|den) Videos?)\s*\([^)]*(?:\)|$)\s*:?\s*/u, (_m, a: string) => `${a}: `).replace(/^(Aus (?:dem|den) Videos?):\s*$/u, "$1"); // «Aus dem Video (Bıyıklı Matematik, …): …» — channel names are metadata
  const tr = TR_LABEL.exec(t); if (tr) t = t.slice(0, tr.index); // «… TR: …» — the Turkish half of `erwartet`
  t = mapMitte(mapAnfang(t));
  t = t.replace(/\s+/g, " ").replace(/[\s·|—–-]+$/u, "").trim();
  return t;
}

/** Turkish function words (no ç/ğ/ı/ş/ö/ü needed): a remainder containing one is a Turkish line, not German with a Turkish head. */
const TR_FUNKTION = new RegExp(`${NB}(?:bir|ve|için|ile|olan|olarak|gibi|daha|çok|değil|neden|nasıl|hangi|sınav\\w*)${NA}`, "iu");
/** Multi-line text (unit `inhalt`). The «TR:» halves and Turkish aid lines of the printed paper STAY (the prompt tells MAX not to read the Turkish parts aloud, and the second «versteh nicht» may use them).
 *  Only a GERMAN sentence that merely opens with a Turkish connector («Demek ki der Staat …», measured: 227 lines, all `schritt` units) gets the German connector — MAX reads those aloud. */
export function inhaltBereinigt(s: string | null | undefined): string | null {
  if (s == null) return null;
  return String(s).split("\n").map((z) => {
    if (/^\s*TR\s*:/.test(z) || !TR_ANFANG.test(z)) return z;
    const rest = z.replace(SATZ_ANFANG, "");
    if (rest === z || TR_BUCHSTABE.test(rest) || TR_FUNKTION.test(rest) || TR_WORT.test(rest)) return z;
    return mapAnfang(z);
  }).join("\n");
}

const OPERATOR = /^(?:erklären|beschreiben|nennen|erläutern|begründen|vergleichen|beurteilen|bewerten|definieren|unterscheiden|zeigen|erörtern|analysieren|skizzieren|stellen|geben|legen|fassen|ordnen|wie|was|warum|wieso|weshalb|welche[mnrs]?|wer|wann|wo|wozu|woran|wodurch|worin|womit|inwiefern|inwieweit|nehmen|berechnen|bestimmen|zeichnen|diskutieren|interpretieren|explain|describe|what|why|how|which|expliquez|décrivez|pourquoi|comment|qu'est)(?![\p{L}])/iu;
/** A real, askable question: ends with «?» or opens with an operator/interrogative, is not a Turkish line and has ≥3 words. */
export function istFrage(s: string | null | undefined): boolean {
  const t = (s ?? "").trim();
  if (t.split(/\s+/).length < 3 || istTuerkisch(t)) return false;
  return t.endsWith("?") || OPERATOR.test(t);
}

/** A term (not a sentence): 1–4 words, no sentence punctuation, no Turkish, no ellipsis. */
export function istBegriff(s: string | null | undefined): boolean {
  const t = (s ?? "").trim();
  if (!t || istTuerkisch(t) || /[.!?;:…]|\.\.\./.test(t)) return false;
  const w = t.split(/\s+/);
  return w.length <= 4 && /^[\p{Lu}«"„(]/u.test(t);
}

/** Question to ask for a unit: its own (cleaned) pruef_frage if real, else «Was versteht man unter X?» for a begriff unit whose titel is a term. Else null. */
export function kurzFrageFuer(u: { art?: string; titel?: string | null; pruef_frage?: string | null }): string | null {
  const q = bereinige(u.pruef_frage);
  if (q && istFrage(q)) return q;
  if (u.art === "begriff" && istBegriff(bereinige(u.titel))) return `Was versteht man unter «${bereinige(u.titel)}»?`;
  return null;
}

const ART_TITEL: Record<string, string> = { begriff: "Begriff", schritt: "Schritt", beispiel: "Beispiel", aufgabe: "Aufgabe", frage: "Frage", kern: "Kernaussage", vor: "Vorwissen", fall: "Fall", vergleich: "Vergleich" };
type Einheit = { titel: string; pruef_frage: string | null; erwartet: string | null; inhalt?: string; inhalt_orig?: string };
/** Language-purity pass over one unit (non-language subjects): cleaned titel/pruef_frage/erwartet; a still-Turkish pruef_frage/erwartet is dropped. `inhalt` is cleaned line-wise, the original kept in inhalt_orig (hash key of the KI notes). */
export function einheitRein<T extends Einheit>(u: T): T {
  let titel = bereinige(u.titel) || "";
  if (!titel || istTuerkisch(titel)) titel = ART_TITEL[(u as { art?: string }).art ?? ""] ?? "Abschnitt"; // a still-Turkish title (e.g. «Durchgerechnet: Değişken …») never heads a Punkt
  const pf = bereinige(u.pruef_frage), er = bereinige(u.erwartet);
  const out = { ...u, titel, pruef_frage: pf && !istTuerkisch(pf) ? pf : null, erwartet: er && !istTuerkisch(er) ? er : null };
  if (typeof u.inhalt === "string") { const ih = inhaltBereinigt(u.inhalt) ?? u.inhalt; if (ih !== u.inhalt) { out.inhalt_orig = u.inhalt_orig ?? u.inhalt; out.inhalt = ih; } } // KI notes are keyed by the ORIGINAL inhalt hash
  return out;
}
