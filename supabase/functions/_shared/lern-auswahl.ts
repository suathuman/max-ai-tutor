import { istTuerkisch } from "./sprach-rein.ts";
// KADEME 2 (2026-11-20) — Prüfungsblock content selection as PURE functions (no network, no model, no imports).
// exam-mode.ts calls these; tests/lern-auswahl.test.ts proves them. Every rule switches with REGELN_EDGE; REGELN_EDGE_ALT
// reproduces the behaviour before Kademe 2 (v175 = 0e07e60), so old replays keep passing.
//
//   B1  frageTyp      — soru tipi etiketi (uzh-prep data/soru-tipi-taksonomisi.json kimlikleri), operatörden; emin değilse null
//   B1  waehleBlockFrage — önceki oturumlarda sorulan TİPLER (sessions.metrics.exam_unit_results[].frage_typ / quelle_ref)
//                       dışlanır, gerçek soru (sbfi_aufgabe / sbfi / ETH) üretilmişten ÖNCE
//   B3  materialZuteilung — blokların ≥ %40'ı materyalli (YALNIZ freigegeben + stumm); eksik sayı raporlanır
//   B3  zeichnenAufgabe — çizim isteyen soruda «auf Papier zeichnen, dann beschreiben» adımı (sorunun kendi cümlesi)
//   B4  loesungZeile   — çözüm iskeleti TAM metin, yalnız mevcut çözümden (yoksa null)
//   5a  lernSlots      — kern/Prüfungsblock süre payı %40
//   5b  grundlageWahl  — ön koşul tekrarı en çok 1, son oturumda gösterilmediyse
//   ÇK  ciftKavramlar / zwillingsEinheiten / zwillingsStatus — aynı alt konu + aynı term_de iki kez (bio-p01 ↔ bio-p01b):
//       plana yalnız yeni kâğıdın kavramı girer, eskinin ilerlemesi eşlenen birimde birlikte okunur (2026-11-21)

export interface RegelnEdge {
  /** B1: exclude question types asked in earlier sessions; real (sbfi_aufgabe/sbfi/ETH) before generated. */
  typRotation: boolean;
  /** B3: share of Prüfungsblöcke that should open with a material question (null = old: at most one per session, no target). */
  materialQuote: number | null;
  /** B3: drawing step for drawing-type questions. */
  zeichnen: boolean;
  /** B4: full solution skeleton for the block question (only from an existing solution). */
  loesungImBlock: boolean;
  /** 5a: share of the Lernen minutes reserved for the Prüfungsblöcke (null = old: BLOCK_MIN per focus concept). */
  kernPay: number | null;
  /** 5b: at most this many Grundlage units, never one shown in the last session (null = old: 2, no check). */
  grundlageMax: number | null;
  /** B1/B4 budget: real block question + its solution are chosen only if together ≤ this many characters (selection, never cutting). */
  blockZeichenMax: number;
  /** ÇK (2026-11-21): twin concepts (same subtopic + same term_de from an older and a newer paper) — Lernen plans only the newer
   *  one; the older one's progress is read together with it (zwillingsStatus). false = old behaviour (both planned). */
  ciftKavram: boolean;
  /** MT (2026-11-21): a real written task is askable orally only if it does not point at a figure in a way the old filter missed
   *  («Betrachten Sie (die) Abbildung 2», «Abb. 2:», «bekam ich eine Abbildung», «Eine Graphik mit») and is not a tick-box /
   *  single-choice format («nur eine Aussage ist richtig», «Kästchen», «ankreuzen») — UZH has no multiple choice. false = old filter. */
  muendlichTauglich: boolean;
  /** KADEME 3: type rotation over ALL sources by the subtopic's target types (exam_knowledge typhedef:<subtopic>): first a target
   *  type not asked yet; of that type a real question, else a generated one (generiert/realitaetsnah), else a Tagespaket question.
   *  Off (or no target list) = Kademe 2 exactly. Optional so older literals stay valid; absent = off. */
  typAlleQuellen?: boolean;
  /** KADEME 3c: version of the question-type RULE (frageTyp / frageTypen). 1 or absent = the Kademe 2 table byte for byte;
   *  2 = 3c corrections (claims to judge → richtig/falsch, «ob A oder B» → Zuordnung, «beurteilen, warum» → Begründung, …) +
   *  the language operators and types (Textverständnis, Werk im Kontext, Aufsatz) + the text-bound guard (a real task that needs
   *  its text — line references, cloze gaps, V/F with justification — is never a block question without the text). */
  typRegel?: 1 | 2;
  /** EK (2026-11-21): generated/realitätsnah block questions per FOCUS CONCEPT — the loader took only the subtopic's first rows
   *  (one per meta.typ), so a question written for the focus concept never reached its block. On: every generated row of the
   *  subtopic goes to the focus concept it fits best (most distinctive words; tie = every tied concept), and the block asks its
   *  own concept's row first (fresh before last session's, then more hits, then realitätsnah, then the type rotation). exam-mode: a
   *  real task of the fallback rows (qRows) still comes before the generated one. Off/absent = old chain. */
  erzeugtKonzept?: boolean;
  /** BW (2026-11-21, audit item 1): the oral-askability predicate also uses verweistAufAbbildungWeit (protocol narratives «wurde mir
   *  … gegeben», «unten stehende Graphik», «Bild 1», «auf dem Bild», EN/FR). Needs muendlichTauglich. Off/absent = MT filter as before. */
  bildWeit?: boolean;
  /** FK (2026-11-21, audit item 1): a real task from ANOTHER subtopic (subject-wide archive or a concept's twin subtopic) becomes the
   *  block's binding question only if it fits the CONCEPT itself — ≥1 stem of the concept's own term/glossary in the text and ≥2
   *  distinctive keyword hits without generic words (passtEcht counted «keine», «ohne», «reaktion»). Own-subtopic rows keep passtEcht.
   *  Off/absent = passtEcht for every row. */
  fremdKonzept?: boolean;
  /** FK2 (2026-11-22, follow-up of FK): a real task from another subtopic must also reach a WEIGHTED overlap with the concept's
   *  lexicon (term + Begriffe + kernaussagen, konzeptLexikon): every lexicon stem found in the text weighs by its rarity in the
   *  subject pool (normalised log; a stem in ≥ FK2_HAEUFIG_MAX of the pool weighs 0, one found in a single task 1), term stems ×2;
   *  score ≥ FK2_SCHWELLE fits.
   *  Needs fremdKonzept (FK's test stays in front). Off/absent = FK as before. */
  fremdKonzept2?: boolean;
  /** FK3 (2026-11-22, follow-up of FK2): COMPARATIVE fit. The foreign task is scored against this concept and against the concepts
   *  of its own (source) subtopic — or, for a task without a subtopic or from a subtopic without concepts, against every concept of
   *  the subject — with the stored lexicon of each (konzeptLexikon without kernaussagen, the same source on both sides) and stem
   *  weights from the share of the subject's SUBTOPICS whose lexicon holds the stem (fachLexikon), not from the task pool.
   *  FK2's verdict is the default; FK3 vetoes it when the task fits elsewhere clearly better (own < FK3_VETO × best other) and
   *  rescues a FK2 reject when it fits this concept clearly better (own ≥ FK3_RETTUNG × best other and own ≥ FK3_BODEN).
   *  Needs fremdKonzept + fremdKonzept2 (FK's gate stays in front) and a measurable pool (≥ 50 tasks). Off/absent = FK2 as before. */
  fremdKonzept3?: boolean;
  /** GK (DALGA 7): a block question must not fit a SIBLING concept of the subtopic clearly better than the block's own (geschwisterVergleich). */
  geschwister?: boolean;
  /** KE (2026-11-21, audit items 3 + 17): oral_card / sidecar_jury are generated (uzh-prep tools/oral-card-gen.js, claude CLI; the
   *  sidecar jury questions are written by the paper generator) — labelled «KI-generiert, keine Originalfrage», and «echte
   *  Prüfungsfrage» is reserved for ETH protocols, Matura (sbfi, sbfi_aufgabe) and the ETH written exam. A question list without any
   *  topic question no longer prints the ECHTE PRÜFUNGSFRAGEN heading over an empty list. Off/absent = old texts byte for byte. */
  kiEtikett?: boolean;
  /** HL (2026-11-22 alignment audit §3 row 5): the Lernen block's helper list «FRAGEN ZUM THEMA» gets the oral-askability predicate
   *  (nichtMuendlich) and, for real tasks, the block's concept fit (fremdOk = FK/FK2; own-subtopic rows pass) — live geo-atmo-01
   *  listed «Kreuzen Sie diese im Quadrat rechts an», bio-mol-02 Meiose-Kärtchen protocols. Empty list → no heading (as before).
   *  Off/absent = the list unfiltered. */
  hilfsListe?: boolean;
  /** BW2 (2026-11-22, audit row 5): figure / form references BILD_WEIT missed — «Bildteile … in den gestrichelten Rahmen der
   *  Abbildungen (unten) ergänzen», «zeigen die Bilder Mitte bzw. rechts», a bare «(rechts)» after a noun, cloze sheets «(✗)».
   *  Needs muendlichTauglich + bildWeit; reaches every selector through nichtMuendlich. Off/absent = BW as before. */
  bildWeit2?: boolean;
  /** LE (2026-11-22, audit row 5 / H8): the raw cozum JSON of a real task (expected_skeleton «{"soru":…,"adimlar":[…]}», Turkish,
   *  12 rows cut at 12 000) is never printed as «Erwartete Punkte» — the plain meta.loesung line stands there instead (erwartetePunkte);
   *  a solution whose own task label contradicts the task («Teil 1, Aufgabe 1» on task 9.1) is withheld everywhere, loesungZeile
   *  included (loesungWiderspricht). Off/absent = expected_skeleton printed as before. */
  loesungEcht?: boolean;
  /** VF (2026-11-22, audit row 6 / H18): Vertiefung with no Tagespaket of the last 3 days → the paper's Prüfungssimulation
   *  (exam_units art «fall»; on the screen only the German SACHVERHALT + numbered FRAGEN — never TR lines, KRITERIEN, NACHFRAGEN
   *  with answers) of the subtopic, else of the nearest subtopic of the same Vertiefung theme (vert-ar-03 has none of its own).
   *  Off/absent = without a package the Aufgabenstellung is only spoken. */
  vertFall?: boolean;
  /** IU (2026-11-22, audit row 8 + H4): instruction texts follow the current rules (exam-mode ISTEM_UYUM): no «täglich nur 15 bis 20
   *  Minuten», Langantwort «vier bis fünf Minuten» in Prüfung / Werk / Vertiefung / simulation. Off/absent = old texts byte for byte. */
  istemUyum?: boolean;
  /** FA (2026-11-22, audit row 13): written-form residue in a real written task's PRÜFUNGSFRAGE line (render only — question_de and
   *  its quelleRef hash stay): a lone point figure before an imperative («… sein. 8 Begründen Sie»), empty answer labels after
   *  «Kurzformulierungen/Stichworte», a trailing chain of empty labels («a: b: c:»), «missing value», a trailing page footer
   *  «32.5 Punkte 11. Genetik». Off/absent = the text as before. */
  formArtik?: boolean;
  /** LU (2026-11-22, audit H4/H5, coordinator note): Lernen texts — one question per turn in the Prüfungsblock and the Langantwort,
   *  MAX never gives the solution himself (Nachfrage → Hinweis → only then the reasoning), «weiss nicht» inside a content answer
   *  is help at that gap, not «nicht verstanden» (exam-mode LERN_UYUM). Off/absent = old texts byte for byte. */
  lernUyum?: boolean;
  /** DALGA 1 · D1 (2026-12-01, TESHIS K1 / FAZ-A §0.3): Grundlage takes only an «unsicher» unit with CONTENT evidence in its rows
   *  (inhaltBeleg: mit Hilfe, nicht verstanden, Prüfer teilweise/falsch) — a time-closed Einstieg or a unit without any closing row is
   *  no longer a prerequisite to re-teach. Concept caps: not if the concept was in one of the subject's last 3 Lernen sessions, and at
   *  most GRUNDLAGE_KONZEPT_MAX times as Grundlage at all. Off/absent = grundlageWahl (5b) as before. */
  grundlageBeleg?: boolean;
  /** DALGA 1 · D7 (TESHIS K7): the block question's history is read SUBJECT-wide for refs and asked question ids (types stay per
   *  subtopic — Kademe 3 rotation unchanged), and a real task of the block's own subtopic ranks before one from another subtopic
   *  (the Brom task of chem-redox-01 won chem-atom-01 and chem-atom2-01 by its newer year). Off/absent = subtopic history as before. */
  historieFach?: boolean;
  /** DALGA 1 (Suat 2026-12-01): graduated Langantwort — a kern unit sits at ≥ 250 words the first time, then ≥ 400, then ≥ 550
   *  (langZiel, by the number of earlier «sitzt» closes of that unit). The edge writes LernPunkt.langMin; the web reads it with
   *  REGELN.langStufen. Off/absent = no langMin (the web keeps 550). */
  langStufen?: boolean;
  /** DALGA 1 · D2: LernPunkt.leiter — the concept's ladder ids with AFB (fragenleiter + fragetypen) on its first Punkt, so the web's
   *  III gate knows every id MAX can report. Off/absent = no field. */
  leiterFeld?: boolean;
  /** DALGA 1b · D4: LOB_REGEL / VERSTEH_REGEL / the generic ABLAUF once in the instruction (Punkt texts: REGEL_VERWEIS) and the rule
   *  examples «Brot … süss» / «Ei gekocht» / «Küche, Brot, kochendes Wasser» as an abstract pattern (exam-mode D4_TEXT). Off = old texts. */
  regelnEinmal?: boolean;
  /** DALGA 6 (2026-12-13, session 900321ea — no teaching happened: «vor»/«tanim» carried the whole topic): exam-sync DALGA5_BIRIM splits the
   *  rest of the definition into «<concept>:tanim-vertiefung» (spoken) and the rest of the Einstieg into «<concept>:vor-vertiefung» (screen /
   *  Lernheft only). On: both leave the ordinary pool; a tanim-vertiefung is planned as a spoken Punkt right after its definition Punkt
   *  (vertiefungEinplanen). Absent/false (every rollback value) = the units are ordinary «schritt» units as before. No rows = no-op. */
  vertiefung?: boolean;
}
/* Rule sets after the Kademe 5 merge (2026-11-21, test/kademe5-merge = ÇK + MT + web twins + Kademe 3/3c):
 *  ALT      — before Kademe 2 (v175 = 0e07e60): every switch off.
 *  K2       — Kademe 2 as merged in d8997ae, HISTORIC: ÇK, MT and K3 off (equivalence with old trees; d8997ae had neither field).
 *  K3B_REIN — Kademe 3b exactly as f5b5c0a / 0aad4dc's K3B: K2 + typAlleQuellen, ÇK and MT off (equivalence only).
 *  K3B      — ROLLBACK value of 3c: REGELN_EDGE without typRegel 2 (rule 1 + no text guard); the twin rule (ÇK) and the oral
 *             askability filter (MT) STAY on — rolling back 3c undoes only 3c.
 *  REGELN_EDGE — everything on. EK (erzeugtKonzept, added after the merge) is on in K3B too (a 3c rollback keeps it); off = the
 *             merged state before EK (--aus erzeugtKonzept). BW / FK / KE (bildWeit, fremdKonzept, kiEtikett — 2026-11-21 audit
 *             items 1, 3, 17) likewise on in K3B; each can be switched off alone (--aus bildWeit …). */
export const REGELN_EDGE_ALT: RegelnEdge = { typRotation: false, materialQuote: null, zeichnen: false, loesungImBlock: false, kernPay: null, grundlageMax: null, blockZeichenMax: Infinity, ciftKavram: false, muendlichTauglich: false, typAlleQuellen: false };
/** Kademe 2 as deployed-to-be (fix/kademe2-edge) — the K3, ÇK and MT switches off; kept for the equivalence test. */
export const REGELN_EDGE_K2: RegelnEdge = { typRotation: true, materialQuote: 0.4, zeichnen: true, loesungImBlock: true, kernPay: 0.4, grundlageMax: 1, blockZeichenMax: 6000, ciftKavram: false, muendlichTauglich: false, typAlleQuellen: false };
/** Kademe 3b (f5b5c0a) exactly — ÇK and MT off; equivalence with fix/kademe3's K3B only, never a deploy value. */
export const REGELN_EDGE_K3B_REIN: RegelnEdge = { ...REGELN_EDGE_K2, typAlleQuellen: true };
/** 3c rollback value: REGELN_EDGE with rule 1 (typRegel absent); ÇK + MT + EK kept on. */
export const REGELN_EDGE_K3B: RegelnEdge = { ...REGELN_EDGE_K3B_REIN, ciftKavram: true, muendlichTauglich: true, erzeugtKonzept: true, bildWeit: true, fremdKonzept: true, fremdKonzept2: true, fremdKonzept3: true, geschwister: true, kiEtikett: true,
  hilfsListe: true, bildWeit2: true, loesungEcht: true, vertFall: true, istemUyum: true, formArtik: true, lernUyum: true,
  // DALGA 1 (2026-12-01): on in K3B too (a 3c rollback keeps them), like every switch after the Kademe 5 merge
  grundlageBeleg: true, historieFach: true, langStufen: true, leiterFeld: true, regelnEinmal: true,
  // DALGA 6 (2026-12-13): tanim-vertiefung as a spoken Punkt (no rows in the DB = no-op)
  vertiefung: true };
export const REGELN_EDGE: RegelnEdge = { ...REGELN_EDGE_K3B, typRegel: 2 };
/** Rollback value of DALGA 1: REGELN_EDGE exactly as at 108fc09 (D1 / D7 / Langantwort stages / ladder field off). */
export const REGELN_EDGE_VOR_DALGA1: RegelnEdge = { ...REGELN_EDGE, grundlageBeleg: false, historieFach: false, langStufen: false, leiterFeld: false, regelnEinmal: false, vertiefung: false };

// ── B1: question type (taxonomy ids) ────────────────────────────────────────────────────────────────────────────────
/* Operator → taxonomy type. The operator lists come from soru-tipi-taksonomisi.json (tipler[].operatorler); where the
   taxonomy lists one operator under two types (nennen, aufzaehlen, ergaenzen, complete, beurteilen) the choice is fixed
   here and written into the report: nennen/aufzählen → secme-listeleme, ergänzen → tamamlama-donusturme,
   beurteilen → degerlendirme-gorus unless the task says richtig/falsch. Order of the list = tie order at the same position. */
const OP: [string, RegExp][] = [
  ["materyal-onunde-serbest-anlatim", /was (?:können|koennen) sie (?:mir )?(?:über|ueber|zu) (?:dies|das|diese)\w* (?:bild|grafik|abbildung|diagramm|foto|karte|material)|what can you tell me about this|que pouvez-vous (?:me )?dire (?:de|sur) (?:cette|ce)|was sehen sie (?:auf|in) (?:diesem|dem|der) (?:bild|abbildung|grafik)|(?:bild|abbildung|grafik|foto)\b[^.?!]{0,40}\b(?:gezeigt|vorgelegt|hingelegt)/i],
  ["dogru-yanlis-gerekce", /\b(?:richtig oder falsch|wahr oder falsch|true or false|vrai ou faux)\b/i],
  ["cizim-sema", /\b(?:zeichne|zeichnen sie|skizzier\w*|konstruier\w*|beschrift\w*|draw|sketch|dessine\w*)\b|\bstellen sie\b[^.?!]{0,60}\b(?:graphisch|grafisch|als diagramm|in einem diagramm)/i],
  ["hesap-turetme", /\b(?:berechne\w*|bestimme\w*|ermittel\w*|ermittle\w*|löse\w*|loese\w*|herleit\w*|leite\w* \w* ?her|ausgleich\w*|gleiche\w* [^.?!]{0,40}\baus\b|calculate|solve|calcule\w*)\b/i],
  ["veriden-okuma", /\b(?:lese\w* sie \w* ?ab|ablesen|markier\w*|kreuzen sie|entnehme\w*)\b/i],
  ["kanit-gosterme", /\b(?:zeige\w* sie|zeigen sie|weise\w* sie \w* ?nach|beweise\w* sie|prüfe\w* sie|pruefe\w* sie|show that|prove|montre\w*)\b/i],
  ["tamamlama-donusturme", /\b(?:ergänze\w*|ergaenze\w*|vervollständig\w*|forme\w* sie \w* ?um|umform\w*|übersetze\w*|uebersetze\w*|fasse\w* sie \w* ?zusammen|zusammenfass\w*|complete|rewrite|summari[sz]e|transforme\w*|complétez|mettez)\b/i],
  ["karsilastirma", /\b(?:vergleich\w*|unterscheide\w*|unterschied\w* zwischen|gegenüberstell\w*|compare|contrast|compar\w*)\b/i],
  ["siniflandirma-atama", /\b(?:ordne\w* sie|zuordn\w*|einordn\w*|klassifizier\w*|classify)\b/i],
  ["tahmin-kestirim", /\b(?:schätze\w*|schaetze\w*|abschätz\w*|estimate)\b/i],
  ["vakaya-uygulama", /\b(?:wende\w* sie|voraussag\w*|vorhersag\w*|übertrage\w*|uebertrage\w*|sage\w* sie \w* ?voraus|was passiert,? wenn|was geschieht,? wenn|what happens if|que se passe-t-il si)\b/i],
  ["degerlendirme-gorus", /\b(?:beurteile\w*|bewerte\w*|diskutier\w*|nehme\w* sie stellung|stellung nehmen|erörter\w*|eroerter\w*|inwiefern|discuss|evaluate|to what extent|dans quelle mesure)\b/i],
  ["neden-sonuc", /\b(?:warum|weshalb|wieso|begründe\w*|begruende\w*|wodurch|why|pourquoi|justifie\w*)\b/i],
  ["aciklama", /\b(?:erkläre\w*|erklaere\w*|erklär\w*|erläuter\w*|erlaeuter\w*|analysier\w*|interpretier\w*|deute\w* sie|explain|expliquez|analy[sz]e\w*)\b/i],
  ["betimleme", /\b(?:beschreibe\w*|charakterisier\w*|describe|décrive\w*|decrive\w*|décrire)\b/i],
  ["mekanizma-nasil", /(?:^|[.?!:\n]\s*|\b(?:und|aber)\s+)wie (?:funktionier|entsteh|verläuft|verlaeuft|wirk|läuft|laeuft|kommt es|kann|wird|werden|ist|sind|hängt|haengt)\w*|\bhow (?:does|do|is|are|can)\b/i],
  ["tanim-cagirma", /\b(?:definier\w*|was versteht man unter|was (?:ist|sind) (?:ein|eine|der|die|das)?\b|what is (?:a|an|the)?\b|qu'est-ce qu)/i],
  ["secme-listeleme", /\b(?:nenne\w*|zähle\w* sie \w* ?auf|zaehle\w* sie \w* ?auf|aufzähl\w*|aufzaehl\w*|gebe\w* sie \w* ?an|geben sie|angeben|welche[mnrs]?|list|name|give|citez|nommez|donnez)\b/i],
];
export const FRAGE_TYPEN = OP.map(([t]) => t);

/* ── KADEME 3c (2026-11-21): rule version 2 ──────────────────────────────────────────────────────────────────────────
   Measured on the K3b blind arbitration (documents/max-oneri/KADEME3B-HAKEM-2026-11-21.md, 40 paket questions where rule and
   paket disagreed: rule right 13, paket 10, neither 17). Only patterns that generalise beyond one sample are encoded:
   - a CLAIM to judge («Beurteilen Sie diese Behauptung/These/Aussage/Deutung», «Prüfen und beurteilen …») → dogru-yanlis-gerekce (6/40)
   - «Beurteilen Sie, ob X A oder B ist / vorliegt / gehört …», «Ist X ein A oder B?», «est-elle A ou B ?» → siniflandirma-atama (4/40)
   - «Ist X noch ein Y?» (yes/no, no alternative) → dogru-yanlis-gerekce
   - «Beurteilen Sie, warum/weshalb …» → neden-sonuc; «Beurteilen Sie, wie sich … erklärt» → aciklama
   - «Analysieren/Erklären Sie den …mechanismus / Ablauf / die Funktionsweise» → mekanizma-nasil
   - operator gaps: «Leiten Sie … her» over several words, «Leiten Sie diese Funktion ab», «Führen Sie den Beweis», «Was geschieht mit/dann», «Wie gelangt/erfolgt …»,
     the adverb «begründet» is not an operator; French défendez/discutez, classez/classement
   - LANGUAGE operators (UZH EN written = Aufsatz, FR written = Textkommentar aufgrund schriftlicher Fragen; SBFI EN/FR papers:
     reading comprehension, use of English, essay): fill in / open cloze / récrivez / remplacez → tamamlama-donusturme,
     V/F «( ) Justification» → dogru-yanlis-gerekce, argue / êtes-vous d'accord → degerlendirme-gorus, tell me about / racontez →
     betimleme, synonym → tanim-cagirma, and three taxonomy types (soru-tipi-taksonomisi.json, 3c):
       metin-anlama           — answer from a given text (according to the text, what does X say about, (l. 12), d'après le texte)
       eser-baglam            — a work in its author / period / movement (UZH FR programme: «Beziehungen zum Autor und seiner Zeit»)
       yazili-metin-uretimi   — essay / Aufsatz topic (Comment on this statement, structured essay, in 250–300 words, rédigez)
   VORRANG entries are matched first; their span is blanked so the generic operator inside («beurteilen», «explain») does not
   count a second time. Positions are kept, the main type is still the first in textual order. */
const DYG_BEHAUPTUNG = /\b(?:(?:prüfe\w*|pruefe\w*)\s+(?:und|sowie)\s+)?(?:beurteile\w*|bewerte\w*|prüfe\w*|pruefe\w*|überprüfe\w*|ueberpruefe\w*|widerlege\w*)(?:\s+sie)?\b[^.?!]{0,30}?\b(?:diese[nrs]?|die|folgende[nrs]?|seine|ihre|deren|dessen|jene[nrs]?)\s+(?:\p{L}+\s+)?(?:behauptung(?:en)?|these|thesen|aussage(?:n)?|deutung|vermutung|hypothese|ansicht|einschätzung|einschaetzung|auffassung)\b|\b(?:cette|l.)\s*affirmation\s+est-elle\b|\bis (?:this|the) (?:statement|claim) (?:true|correct|right)\b/giu;
const OHNE_RF = String.raw`(?![^.?!]*\b(?:richtig oder falsch|wahr oder falsch|vrai ou faux|true or false)\b)`;
const VORRANG_V2: [string, RegExp][] = [
  ["tanim-cagirma", /\bexplain\b[^.?!]{0,40}?\bor give (?:a |an )?synonym\w*|\b(?:give|find|trouvez|donnez)\s+(?:a |an |un |le |les )?synonym\w*/giu],
  ["yazili-metin-uretimi", /\bargue (?:for (?:and|or) against|for or against)\b[^.?!]{0,40}\bstatement\b|\bcomment on (?:this|the|the following|these) (?:statements?|quotations?|quotes?)\b/giu],
  ["dogru-yanlis-gerekce", DYG_BEHAUPTUNG],
  ["siniflandirma-atama", new RegExp(String.raw`(?:^|[.?!:»“”"]\s*)${OHNE_RF}(?:ist|sind|handelt es sich bei)\s[^.?!]{2,160}?\boder\b(?!\s+nicht)[^.?!]{1,100}\?`, "giu")],
  ["dogru-yanlis-gerekce", /(?:^|[.?!:»“”"]\s*)(?:ist|sind|bleibt|bleiben)\s(?=[^.?!]*\bnoch\b)[^.?!]{2,200}\?/giu],
  ["siniflandirma-atama", new RegExp(String.raw`\b(?:est|sont)-(?:il|elle|ils|elles|ce)\b${OHNE_RF}[^.?!]{0,80}?\bou\b[^.?!]{0,80}\?`, "giu")],
  ["siniflandirma-atama", /\bbeurteile\w*(?:\s+sie)?\b[^.?!]{0,60}?\bob\b[^.?!]{0,100}?\boder\b(?!\s+nicht)/giu],
  ["siniflandirma-atama", /\bbeurteile\w*(?:\s+sie)?\b[^.?!]{0,60}?\b(?:ob|welche[mnrs]?)\b[^.?!]{0,120}?\b(?:vorliegt|vorliegen|gehört|gehören|gehoert|gehoeren|zuzuordnen|einzuordnen|handelt|zählt|zaehlt)\b/giu],
  ["neden-sonuc", /\bbeurteile\w*(?:\s+sie)?,?\s+(?:warum|weshalb|wieso)\b/giu],
  ["aciklama", /\bbeurteile\w*(?:\s+sie)?,?\s+wie\b[^.?!]{0,80}?\berklär\w*/giu],
  ["mekanizma-nasil", /\b(?:analysier\w*|erkläre\w*|erklaere\w*|erläutere\w*|erlaeutere\w*|beschreibe\w*)(?:\s+sie)?\s+(?:den|die|das|einen|eine)\s+(?:\p{L}+\s+)?(?:\p{L}*mechanismus|\p{L}*mechanismen|ablauf|funktionsweise|wirkungsweise)\b/giu],
];
const V2_OP: Record<string, RegExp> = {
  "dogru-yanlis-gerekce": /\b(?:richtig oder falsch|wahr oder falsch|true or false|vrai ou faux)\b|\bvraie?\s*\(v\)\s*ou\s+fausse?\s*\(f\)|\(\s*\)\s*(?:\(\d+ points?\)\s*)?\(?justification\b|\bindiquez si l.affirmation/iu,
  "hesap-turetme": /\b(?:berechne\w*|bestimme\w*|ermittel\w*|ermittle\w*|löse\w*|loese\w*|herleit\w*|leite\w* sie\b[^.?!]{0,120}?\bher\b|leite\w* \w* ?her|leite\w* sie\b[^.?!]{0,60}?\bab\b|ausgleich\w*|gleiche\w* [^.?!]{0,40}\baus\b|calculate|solve|calcule\w*)\b/iu,
  "kanit-gosterme": /\b(?:zeige\w* sie|zeigen sie|weise\w* sie \w* ?nach|beweise\w* sie|prüfe\w* sie|pruefe\w* sie|show that|prove|montre\w*|(?:führe\w*|fuehre\w*|erbringe\w*) sie\b[^.?!]{0,40}\bbeweis\w*)\b/iu,
  "tamamlama-donusturme": /\b(?:ergänze\w*|ergaenze\w*|vervollständig\w*|forme\w* sie \w* ?um|umform\w*|übersetze\w*|uebersetze\w*|fasse\w* sie \w* ?zusammen|zusammenfass\w*|complete|rewrite|summari[sz]e|transforme\w*|complétez|completez|mettez|fill in|open cloze|think of the word|use the word given|récrive\w*|recrive\w*|réécrive\w*|reecrive\w*|remplace[zr]|conjugue[zr]|reformule[zr]|posez la question)\b/iu,
  "vakaya-uygulama": /\b(?:wende\w* sie|voraussag\w*|vorhersag\w*|übertrage\w*|uebertrage\w*|sage\w* sie \w* ?voraus|was passiert(?:,? wenn| dann| mit)|was geschieht(?:,? wenn| dann| mit)|what happens if|what would happen|que se passe-t-il si|que se passerait-il)\b/iu,
  "degerlendirme-gorus": /\b(?:beurteile\w*|bewerte\w*|diskutier\w*|nehme\w* sie stellung|stellung nehmen|erörter\w*|eroerter\w*|inwiefern|discuss|evaluate|to what extent|dans quelle mesure|argue|do you agree|êtes-vous d.accord|etes-vous d.accord|à votre avis|a votre avis|selon vous|défende[zr]|defende[zr]|discute[zr])\b/iu,
  "neden-sonuc": /\b(?:warum|weshalb|wieso|begründe(?!t\b)\w*|begruende(?!t\b)\w*|wodurch|why|pourquoi|justifie\w*)\b/iu,
  "aciklama": /\b(?:erkläre\w*|erklaere\w*|erklär\w*|erläuter\w*|erlaeuter\w*|analysier\w*|interpretier\w*|deute\w* sie|explain|expliquez|analy[sz]e\w*|comment(?:ez|er))\b/iu,
  "betimleme": /\b(?:beschreibe\w*|charakterisier\w*|describe|décrive\w*|decrive\w*|décrire|tell me about|raconte[zr]|présente[zr]|presente[zr])\b/iu,
  "mekanizma-nasil": /(?:^|[.?!:\n]\s*|\b(?:und|aber)\s+)wie (?:funktionier|entsteh|verläuft|verlaeuft|wirk|läuft|laeuft|kommt es|kann|wird|werden|ist|sind|hängt|haengt|gelang|erfolg|geschieh|veränder|veraender|reagier|entwickel|schütz|schuetz|reguli|steuer)\w*|\bhow (?:does|do|is|are|can)\b|\bcomment (?:fonctionne|se forme|se produit|se passe)\b/iu,
  "siniflandirma-atama": /\b(?:ordne\w* sie|zuordn\w*|einordn\w*|klassifizier\w*|classify|classe[zr]|classement)\b/iu,
};
/* Language types (3c): appended after the German table so a German instruction keeps its old order at equal positions. */
const V2_NEU: [string, RegExp][] = [
  ["metin-anlama", /\b(?:according to (?:the )?(?:text|article|author|passage|writer)|(?:in|from) the (?:text|article|passage|extract)\b|what (?:does|do|did) (?:the )?[\p{L} .'-]{1,60}? (?:say|think|write|tell|suggest|mean)\b|what do we learn|what picture of|in what sense|in your own words|d.après (?:le texte|l.auteur|l.article|le journal)|selon (?:le texte|l.auteur|l.article|le journal)|(?:dans|du) (?:le )?texte\b|référez-vous au texte|referez-vous au texte|avec vos propres mots|citez (?:\d|deux|trois|un|une)\b)|\((?:l\.|ll\.|lines?|lignes?)\s*\d/iu],
  ["eser-baglam", /\b(?:literary (?:period|movement|context|epoch)|(?:its|his|her|their) (?:literary )?(?:period|era|epoch)\b|period of the (?:work|novel|play|book)|historical (?:context|background)|(?:time|period|era) (?:is|are) visible|mouvement littéraire|mouvement litteraire|courant littéraire|courant litteraire|contexte historique|situe[zr] (?:l.œuvre|l.oeuvre|le roman|la pièce|la piece|le texte|l.auteur|ce texte|cette œuvre|cette oeuvre)|replace[zr] (?:l.œuvre|l.oeuvre|le texte|le roman|la pièce|la piece) dans)\b/iu],
  ["yazili-metin-uretimi", /\b(?:structured essay|write (?:a|an) (?:[\p{L}-]+ ){0,2}(?:essay|article|letter|speech|report|text)|in (?:about |between )?\d+(?: and \d+)? words|rédige[zr]|redige[zr])\b|(?:^|[.»”"“]\s*)comment\.(?=\s|$)/iu],
];
const OP_V2: [string, RegExp][] = [...OP.map(([t, re]) => [t, V2_OP[t] ?? re] as [string, RegExp]), ...V2_NEU];
export const FRAGE_TYPEN_V2 = [...FRAGE_TYPEN, ...V2_NEU.map(([t]) => t)];
export const frageTypenListe = (version: 1 | 2 = 1) => (version >= 2 ? FRAGE_TYPEN_V2 : FRAGE_TYPEN);

/* Only INSTRUCTION sentences are labelled (measured 2026-11-20: a long SBFI task's context sentence «… am Ende nachweisbar»
   made a Wechselzahl prediction a «kanit-gosterme»): a sentence with a Sie/vous imperative, a question mark, or an EN imperative
   at its start. No instruction sentence found → the whole text (short ETH notes have none). */
const ANWEISUNG = /\b[\p{L}]+(?:en|n)\s+sie\b|\?|\b(?:vous|veuillez)\b|^\s*(?:explain|describe|discuss|compare|name|give|state|calculate|draw|complete|write)\b/iu;
// 3c: + French imperative at the sentence start (Récrivez, Remplacez, Citez …), EN imperatives of the language papers, V/F «( )»
const ANWEISUNG_V2 = /\b[\p{L}]+(?:en|n)\s+sie\b|\?|\b(?:vous|veuillez)\b|^[\s«»"“”'(*–—-]*(?:[IVX\d]+(?:\.\d+)*[.)]?\s*)?(?:[A-D]\.\s*)?(?:explain|describe|discuss|compare|name|give|state|calculate|draw|complete|write|fill|argue|comment|tell|read|rewrite|use|think|find|choose|put|place|situate|show|analy[sz]e|summari[sz]e|[\p{L}]+ez)\b|\(\s*\)/iu;
function anweisungen(t: string, version: 1 | 2 = 1): string {
  const saetze = t.split(/(?<=[.?!:])\s+/);
  const re = version >= 2 ? ANWEISUNG_V2 : ANWEISUNG;
  const a = saetze.filter((x) => re.test(x));
  return a.length ? a.join(" ") : t;
}
/** All taxonomy types of a question in textual order (first = main type); [] = no operator found. version 1 = Kademe 2 table. */
export function frageTypen(text: string, version: 1 | 2 = 1): string[] {
  if (version < 2) {
    const t = anweisungen(String(text ?? "").replace(/\s+/g, " ").slice(0, 6000));
    const hits: { typ: string; pos: number; ord: number }[] = [];
    OP.forEach(([typ, re], ord) => { const m = re.exec(t); if (m) hits.push({ typ, pos: m.index, ord }); });
    hits.sort((a, b) => a.pos - b.pos || a.ord - b.ord);
    const out: string[] = [];
    for (const h of hits) if (!out.includes(h.typ)) out.push(h.typ);
    // «beurteilen» on a richtig/falsch task is the richtig/falsch type, not an opinion.
    if (out.includes("dogru-yanlis-gerekce")) return out.filter((x) => x !== "degerlendirme-gorus");
    return out;
  }
  const voll = entTrennt(String(text ?? "")).slice(0, 6000);
  const typen = typenV2(anweisungen(voll, 2));
  // the wider instruction filter of rule 2 must never lose a type rule 1 found: fall back to rule 1's text (its instruction
  // sentences, or the whole text when it has none) — never to context sentences rule 1 did not read («emin değilse null»)
  return typen.length ? typen : typenV2(anweisungen(voll, 1));
}
function typenV2(text: string): string[] {
  let t = text;
  const hits: { typ: string; pos: number; ord: number }[] = [];
  VORRANG_V2.forEach(([typ, re], ord) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null; let erst = -1;
    while ((m = re.exec(t)) !== null) { if (erst < 0) erst = m.index; if (!m[0].length) { re.lastIndex++; continue; } }
    if (erst < 0) return;
    hits.push({ typ, pos: erst, ord: -100 + ord });
    t = t.replace(re, (x) => " ".repeat(x.length)); // span blanked: the generic operator inside is not counted again
  });
  OP_V2.forEach(([typ, re], ord) => { const m = re.exec(t); if (m) hits.push({ typ, pos: m.index, ord }); });
  hits.sort((a, b) => a.pos - b.pos || a.ord - b.ord);
  const out: string[] = [];
  for (const h of hits) if (!out.includes(h.typ)) out.push(h.typ);
  if (out.includes("dogru-yanlis-gerekce")) return out.filter((x) => x !== "degerlendirme-gorus");
  return out;
}
/** Main type or null (no operator found = not sure → null, never a guess). A material question is always the material type. */
export function frageTyp(q: { question_de: string; source?: string }, version: 1 | 2 = 1): string | null {
  if (q.source === "material") return "materyal-onunde-serbest-anlatim";
  return frageTypen(q.question_de, version)[0] ?? null;
}
/** Rule version of a rule set (absent = 1 = Kademe 2 table). */
export const typRegelVon = (r: RegelnEdge): 1 | 2 => (r.typRegel ?? 1) >= 2 ? 2 : 1;

/** KADEME 3c: a real task that needs ITS TEXT (language papers: line references «(l. 34-35)», cloze gaps «……», «(0. climb)»,
 *  V/F «( ) Justification», «in the text», «référez-vous au texte», underlined parts) cannot be asked orally without that text —
 *  skipped by selection under rule 2, like a task pointing at an absent figure. */
export const verweistAufText = (text: string) =>
  /\((?:l\.|ll\.|lines?|lignes?|z\.)\s*\d|\b(?:lines?|lignes?)\s+\d|\b(?:in|from|of) the (?:text|article|passage|extract)\b|\bthe article\b|\b(?:dans|du|au) (?:le )?texte\b|\bselon le texte|\bd.après le texte|(?<!\b(?:avec|mettez|ajoutez|choisissez|employez|utilisez|sans) )\bl.article\b(?!\s*(?:défini|indéfini|partitif|contracté|élidé|un\b|une\b|le\b|la\b|les\b|des\b|du\b))|\(\s*\)\s*(?:\(\d+ points?\)\s*)?\(?justification|\bopen cloze\b|\bfill in\b|soulign[ée]\w*|underlined|\bthe author\b/iu.test(entTrennt(text))
  // verb gap «(1. be)», «(2. not think)»: lower-case word only (German «(1. Säule)», «(1. Jahr)» are not gaps). Answer lines «……» are
  // NOT a signal (measured 2026-11-21: they mark 226 askable German tasks — Geschichte, Geografie, Chemie footers/answer lines).
  || /\(\d{1,2}\.\s*[a-zà-ÿ][a-zà-ÿ ]*\)/u.test(entTrennt(text));

/** A real task that points at a figure the screen does not have («Bild unten», «abgebildete Substanz») cannot be asked
 *  orally — it is skipped by selection (the picture is never invented and never opened without release). */
export const verweistAufAbbildung = (text: string) =>
  /\(\s*(?:wie |siehe |s\. ?)?(?:die |das |der |den )?[\p{L}-]+ (?:rechts|links|unten|oben)\s*\)|\bs\. ?[\p{L}-]+ (?:unten|oben|rechts|links)\b|\bgezeichnet (?:war|wurde|ist)\b|\bwar (?:eine?|ein) [\p{L}-]+ gezeichnet|\b(?:bild|abbildung|abb\.|grafik|graphik|tabelle|diagramm|skizze|karte|foto)\s*(?:\d+\s*)?(?:unten|oben|rechts|links|nebenan|daneben)\b|\b(?:unten|oben|rechts|links)\s+(?:\w+\s+)?abgebildet\w*|\babgebildete[nmrs]?\b|\b(?:in|auf|aus) (?:der|dem) (?:abbildung|grafik|tabelle|diagramm|bild)\b|\bsiehe (?:bild|abb|abbildung|tabelle)|\b(?:dies|dem|einem)\w* (?:bild|foto|abbildung|grafik)\b|\b(?:bild|foto|abbildung|grafik|zeichnung|modell)\b[^.?!]{0,40}\b(?:wurde|wurden|war|bekam)\b[^.?!]{0,20}\b(?:gezeigt|vorgelegt|gezeichnet|hingelegt)/iu.test(entTrennt(text));

/** MT: figure references the first filter misses, and tick-box / single-choice formats (2026-11-21, measured on live block questions). */
export const verweistAufAbbildungStreng = (text: string) => verweistAufAbbildung(text) ||
  /\bbetrachten sie (?:die |das |den |folgende )?(?:abbildung|abb\.|grafik|graphik|tabelle|karte|diagramm|bild|foto|karikatur|quelle)\b|\babb\.\s*\d|\babbildung\s+\d|\b(?:bekam|erhielt|bekommen)\b[^.?!]{0,25}\b(?:abbildung|grafik|graphik|karte|tabelle|bild|foto|messung|diagramm)\b|\beine? (?:grafik|graphik|karte|tabelle|abbildung) (?:mit|zu|von|über)\b|\b(?:fig\.|figure)\s*\d|\blook at (?:the )?(?:figure|graph|map|table|picture)\b/iu.test(entTrennt(text));
/** BW (2026-11-21, independent audit item 1): figure / object references in ETH protocol narratives and SBFI tasks that the strict
 *  filter misses — live bio-mol-02 asked «Unten stehenden Graphik wurde mir geben … Folgen Bilder wurden mir geben … Bild 1.» as a
 *  binding block question. Covers «wurde(n) mir … (ge)geben/gezeigt/vorgelegt», «bekam ich … Bilder/Skizze/Präparat», «unten
 *  stehende / obige / folgende Graphik», «Bild 1», «anhand der Grafik», «auf dem Bild», «was sehen Sie», English and French
 *  equivalents. False positives measured on the live pool (tests/bild-weit.test.ts). */
const BILD_NOMEN_LISTE = String.raw`abbildung(?:en)?|abb\.|grafik(?:en)?|graphik(?:en)?|bild(?:er|ern|es)?|fotos?|karten?|tabellen?|diagramme?|klimadiagramme?|skizzen?|zeichnung(?:en)?|schemas?|karikatur(?:en)?|illustration(?:en)?|kurven?|präparate?|praeparate?`;
const BILD_NOMEN = `(?:${BILD_NOMEN_LISTE})`;
const BILD_WEIT = new RegExp([
  // «… wurde(n) mir … (ge)geben/gezeigt/vorgelegt» only with a figure/object noun in the clause («Eine Funktion wurde mir gegeben» is
  // askable orally — measured FP); the noun may stand before or after the verb.
  String.raw`\b` + BILD_NOMEN + String.raw`\b[^.?!]{0,40}?\b(?:wurden?|wird|werden)\s+(?:mir|uns|ihm|ihr)\b[^.?!]{0,40}?\b(?:ge)?(?:geben|zeigt|vorgelegt|hingelegt|ausgeteilt|präsentiert)\b`,
  String.raw`\b(?:(?:wurden?|wird|werden)\s+(?:mir|uns|ihm|ihr)|(?:mir|uns)\s+(?:wurden?|wird|werden))\b[^.?!]{0,60}?\b(?:` + BILD_NOMEN_LISTE + String.raw`|wirbel|knochen|schädel|schaedel|präparat|steine?|gesteine?|mineral(?:ien)?|objekte?|gegenst(?:ä|ae)nde?|modelle?)\b[^.?!]{0,60}?\b(?:ge)?(?:geben|zeigt|vorgelegt|hingelegt|ausgeteilt|präsentiert)\b`,
  String.raw`\b(?:bekam|erhielt|bekommen|erhalten|kriegte?)\b[^.?!]{0,40}?\b(?:abbildung(?:en)?|grafik(?:en)?|graphik(?:en)?|bilder|zeichnung(?:en)?|skizzen?|schemas?|präparate?|praeparate?|modelle?|objekte?|gegenst(?:ä|ae)nde?|wirbel|knochen|steine?|gesteine?|mineralien|fotos)\b`,
  // 2026-11-22 (live audit, ETH 2026 A8): drawing INTO a printed figure — «Zeichnen Sie f + g an den entsprechenden Stellen unten ein»,
  // «Tragen Sie … ins Koordinatensystem ein». A drawing the candidate makes from scratch («Zeichnen Sie ein Baumdiagramm») stays askable.
  String.raw`\b(?:zeichnen|skizzieren|tragen|markieren|schraffieren)\s+sie\b[^.?!]{0,80}?\b(?:unten|oben|an den (?:entsprechenden|vorgesehenen) stellen|in (?:die|der|das|den) (?:vorgegebene[nm]? |obige[nm]? |untenstehende[nm]? )?(?:abbildung|grafik|graphik|figur|skizze|karte|koordinatensystem|diagramm|tabelle)|ins (?:vorgegebene |obige |untenstehende )?(?:koordinatensystem|diagramm|bild))\b[^.?!]{0,30}?\bein\b`,
  String.raw`\b(?:unten|oben)\s*stehende[nmrs]?\s+` + BILD_NOMEN,
  String.raw`\b(?:obige[nmrs]?|nachfolgende[nmrs]?|beiliegende[nmrs]?|beigelegte[nmrs]?)\s+(?:\p{L}+\s+)?` + BILD_NOMEN + String.raw`\b`,
  // measured on the after-run (independent check, 2026-11-21): «Es sind drei Diagramme gegeben», «(gegeben: Modell einer Synapse)»,
  // «die Karte auf Seite 4», «mit Bezug auf die zeitgenössische Illustration»
  String.raw`\b(?:sind|ist|waren|war|werden|wird|wurden|wurde)\s+(?:\p{L}+\s+){0,3}?` + BILD_NOMEN + String.raw`\s+(?:ge)?(?:geben|gezeigt|vorgelegt)\b|\(\s*gegeben\s*:\s*(?:eine?[nmrs]?\s+)?(?:\p{L}+\s+)?(?:` + BILD_NOMEN_LISTE + String.raw`|modell|wirbel|knochen|schädel|steine?|gesteine?|objekt)\b`,
  String.raw`\b` + BILD_NOMEN + String.raw`\s+auf\s+seite\s+\d|\bmit\s+bezug\s+auf\s+(?:die|das|den|diese[nrs]?)\s+(?:\p{L}+\s+)?(?:illustration|abbildung|karikatur|karte|grafik|graphik|bild|fotografie|foto)\b`,
  // «folgende/vorliegende Tabelle» is often printed inline in the task text («Ergänzen Sie die folgende Tabelle: Element Nukleonenzahl …»)
  // — measured FP; tables only with «unten stehend / obig / nachfolgend / zeigt».
  String.raw`\b(?:folgen(?:de[nmrs]?)?|vorliegende[nmrs]?)\s+(?:abbildung(?:en)?|abb\.|grafik(?:en)?|graphik(?:en)?|bild(?:er|ern|es)?|fotos?|karten?|diagramme?|klimadiagramme?|skizzen?|zeichnung(?:en)?|schemas?|karikatur(?:en)?|kurven?|präparate?)\b`,
  String.raw`\b(?:bild|bilder|grafik|graphik|tabelle|karte|diagramm|skizze|foto|material)\s*[1-9]\b`,
  String.raw`\banhand\s+(?:der|des|dem|den|einer|eines|dieser|dieses|von)\s+(?:\p{L}+\s+)?` + BILD_NOMEN + String.raw`\b`,
  String.raw`\b(?:im|auf dem|auf den|in den|auf diesem|auf diesen|in diesem)\s+(?:bild|bildern|foto|fotos|abbildungen|grafiken|graphiken)\b`,
  String.raw`\b(?:die|das|diese[rs]?)\s+(?:grafik|graphik|abbildung|bild|foto|karte|tabelle|diagramm|karikatur|skizze)\s+(?:zeigt|stellt)\b`,
  String.raw`\b(?:unten|oben|rechts|links|nebenan|hier|nachfolgend)\s+dargestellte[nmrs]?\b`,
  // «Was sehen Sie als Hauptursache?» is askable — «was sehen Sie» only as a whole question or with a place («hier», «auf der …»)
  String.raw`\bwas\s+(?:können|koennen)\s+sie\s+(?:hier\s+|darauf\s+)?(?:sehen|erkennen)\b|\bwas\s+sie\s+(?:hier\s+|darauf\s+)?sehen\b|\bwas\s+sehen\s+sie(?:\s*\?|\s+(?:hier|darauf|auf\s+(?:dem|der|den)|in\s+(?:dem|der|den)|im)\b)`,
  // English
  String.raw`\b(?:the|this)\s+(?:picture|photo(?:graph)?|image|figure|graph|chart|diagram|map|table|cartoon|drawing)s?\s+(?:below|above|shown|opposite)\b|\b(?:shown|pictured|depicted)\s+(?:below|above)\b`,
  String.raw`\b(?:in|on)\s+the\s+(?:picture|photo(?:graph)?|image|cartoon|drawing)s?\b|\b(?:look at|describe|study)\s+(?:the|this|these)\s+(?:picture|photo(?:graph)?|image|cartoon|chart|diagram|drawing)s?\b|\bi\s+was\s+(?:given|shown)\s+(?:a|an|the|some)\s+(?:picture|photo|image|graph|chart|map|diagram|drawing)s?\b`,
  // French
  String.raw`\b(?:regardez|observez|décrivez|decrivez)\s+(?:l['’]|la\s+|le\s+|les\s+|cette\s+|ce\s+|ces\s+)(?:image|photo|illustration|graphique|carte|tableau|dessin|caricature|document)s?\b`,
  String.raw`\b(?:image|photo|illustration|graphique|carte|tableau|dessin|caricature|document)s?\s+(?:ci-dessous|ci-dessus|ci-contre)\b|\b(?:sur|dans)\s+(?:l['’]|la\s+|le\s+)(?:image|photo|illustration|dessin|caricature)\b|\bon\s+m['’]a\s+(?:donné|donne|montré|montre)\s+(?:une?|des)\s+(?:image|photo|graphique|carte|dessin|document)s?\b|\bdocument\s+[1-9]\b`,
].join("|"), "iu");
/** The matched phrase (null = none) — for the measurement script and tests. */
export const bildWeitTreffer = (text: string): string | null => BILD_WEIT.exec(entTrennt(text))?.[0] ?? null;
export const verweistAufAbbildungWeit = (text: string) => verweistAufAbbildungStreng(text) || BILD_WEIT.test(entTrennt(text));
export const ankreuzFormat = (text: string) =>
  /k[äa]stchen|ankreuzen|☐|\bnur eine (?:einzige )?(?:der (?:vier|drei|fünf) )?aussagen? (?:ist )?richtig|\bdavon ist jeweils nur eine|\bkreuzen sie\b|\btick the (?:correct )?box|\bcochez\b/iu.test(entTrennt(text));

/** Kademe 5 merge (2026-11-21): ONE oral-askability predicate for every real-task selector (waehleBlockFrage, waehleNachHedef,
 *  exam-mode's last block fallback). true = the task cannot be asked orally as it stands. Each part keeps its own switch:
 *   - figure: MT on → verweistAufAbbildungStreng (⊇ verweistAufAbbildung) + ankreuzFormat (tick-box / single choice); MT off → the old
 *     verweistAufAbbildung only;
 *   - text: typRegel 2 (3c) → verweistAufText (line refs, cloze gaps, V/F with justification, «in the text»).
 *  So switching one flag off reproduces the branch that did not have it (MT off = fix/kademe3, typRegel 1 = fix/cift-kavram). */
export const nichtMuendlich = (text: string, regeln: RegelnEdge): boolean =>
  (regeln.muendlichTauglich ? (regeln.bildWeit ? verweistAufAbbildungWeit(text) || (regeln.bildWeit2 === true && bildWeit2Treffer(text) !== null) : verweistAufAbbildungStreng(text)) || ankreuzFormat(text) : verweistAufAbbildung(text))
  || (typRegelVon(regeln) >= 2 && verweistAufText(text));

/** BW2 (2026-11-22, alignment audit row 5): the forms BILD_WEIT missed, mined on the live pool (3367 questions: 9 newly caught,
 *  measured FPs excluded — «zeigt die Karte» in a card-drawing task, «(rechts)» inside a written figure description «[Abbildung: …]»):
 *  plural / place forms «die Bilder Mitte bzw. rechts», «Schema rechts», «Bild Mitte»; «Bildteile … in den gestrichelten Rahmen der
 *  Abbildungen (unten) ergänzen»; a bare «(links)» / «(Mitte)» after a name or noun (photos: «Barry White (links)»); «zeigen die Bilder»;
 *  a cloze sheet «Ergänzen Sie die noch offenen Stellen (✗)». */
const BW2_NOMEN = String.raw`(?:abbildung(?:en)?|abb\.|bild(?:er|ern)?|grafik(?:en)?|graphik(?:en)?|fotos?|skizzen?|diagramme?|tabellen?|zeichnung(?:en)?|schemas?)`;
const BILD_WEIT2 = new RegExp([
  String.raw`\bbildteile?\b|\bbildausschnitte?\b`,
  // after the run (2026-11-22, helper-list check): «Das Familienbild zeigt vier Generationen (siehe Zeichnung)» — 1 row in the pool
  String.raw`\bsiehe\s+(?:die |das |den )?(?:zeichnung|skizze|grafik|graphik|karte|schema|diagramm|foto|stammbaum)\b`,
  String.raw`\bgestrichelte[nmrs]?\s+(?:rahmen|linien?|kästchen|kaestchen|felder?|kasten|bereich)\b`,
  String.raw`\b` + BW2_NOMEN + String.raw`\s*\(\s*(?:unten|oben|rechts|links|mitte|nebenan)\s*\)`,
  String.raw`\b` + BW2_NOMEN + String.raw`\s+(?:links|rechts|mitte|oben|unten)\b`,
  String.raw`\b(?:zeigen|zeigt)\s+(?:die|diese|beide[nm]?)\s+` + BW2_NOMEN + String.raw`\b|\b(?:die|diese)\s+(?:bilder|abbildungen|grafiken|graphiken|fotos|skizzen|diagramme)\s+(?:zeigen|stellen)\b`,
  String.raw`\(\s*✗\s*\)|\boffenen?\s+stellen\b[^.?!]{0,40}\bergänz|\bergänzen sie (?:die |im )?(?:noch )?offenen stellen`,
].join("|"), "iu");
const ORT_KLAMMER = /\(\s*(?:rechts|links|oben|unten|mitte|rechts oben|rechts unten|links oben|links unten|right|left|above|below|à droite|à gauche)\s*\)/iu;
/** The matched BW2 phrase (null = none). A written figure description «[Abbildung: …]» is the figure in words — a place word
 *  inside it does not count. */
export const bildWeit2Treffer = (text: string): string | null => {
  const t = entTrennt(text);
  return BILD_WEIT2.exec(t)?.[0] ?? ORT_KLAMMER.exec(t.replace(/\[[^\]]*\]/g, " "))?.[0] ?? null;
};

/** Kademe 5b (2026-11-21): the instruction-level question lists (ECHTE PRÜFUNGSFRAGEN, simulation list) get the same oral-askability
 *  predicate as the block selectors — a task that needs a figure, a Kästchen grid or an unprinted text is dropped there too (it stays
 *  reachable via material_abrufen). Flag off → list unchanged (REGELN_EDGE_ALT byte-identical). */
export const muendlichListe = <T extends { question_de: string }>(qs: T[], regeln: RegelnEdge): T[] =>
  regeln.muendlichTauglich ? qs.filter((q) => !nichtMuendlich(q.question_de, regeln)) : qs;

/** HL (2026-11-22): the Prüfungsblock's helper list «FRAGEN ZUM THEMA». With hilfsListe: oral askability (muendlichListe — needs
 *  muendlichTauglich, as everywhere) and, for REAL tasks (ECHT_QUELLEN), the block's concept fit `passt` (exam-mode's fremdOk:
 *  own-subtopic rows pass, foreign rows need FK/FK2). Generated cards (oral_card, sidecar_jury, generiert, realitaetsnah) keep
 *  their place — they were written for the subtopic. Off → the list unchanged. */
export const hilfsListeFilter = <T extends { question_de: string; source: string }>(qs: T[], regeln: RegelnEdge, passt: (q: T) => boolean): T[] =>
  regeln.hilfsListe ? muendlichListe(qs, regeln).filter((q) => !ECHT_QUELLEN.has(q.source) || passt(q)) : qs;

/** PDF line-break hyphenation («Übersichts-Tabelle un- ten») joined before matching. */
export const entTrennt = (t: string) => String(t ?? "").replace(/\s+/g, " ").replace(/(\p{L})- (\p{Ll})/gu, "$1$2");

// ── B1: source key ─────────────────────────────────────────────────────────────────────────────────────────────────
/** FNV-1a 32 bit, hex — deterministic, no crypto import (same in the uzh-prep tag file generator). */
export function fnv8(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
export const ECHT_QUELLEN = new Set(["sbfi_aufgabe", "sbfi", "eth_protocol", "eth_written"]);
/** quelleRef: the question's source_ref. Measured 2026-11-20: eth_protocol 128 rows share 19 refs (one ref = one protocol
 *  PDF) and sbfi 387/408 have no ref — there the key is «<ref>#<fnv8(text)>» so one question never blocks its siblings.
 *  sbfi_aufgabe / eth_written refs are unique (1272/1272, 192/192). Non-real sources → null. */
export function quelleRef(q: { source: string; source_ref: string | null; question_de: string }): string | null {
  if (!ECHT_QUELLEN.has(q.source)) return null;
  const norm = String(q.question_de ?? "").replace(/\s+/g, " ").trim();
  if (q.source === "eth_protocol" || q.source === "sbfi") return `${q.source_ref ?? q.source}#${fnv8(norm)}`;
  return q.source_ref ?? `${q.source}#${fnv8(norm)}`;
}

// ── B1: history ────────────────────────────────────────────────────────────────────────────────────────────────────
/** zuletzt: type → index of the newest session that asked it (sessions come newest first; 0 = last session). Kademe 3 uses it
 *  to restart the cycle with the type asked LONGEST ago once every target type was asked; Kademe 2 reads only typen/refs. */
/** ids (DALGA 1 · D7, historieFach): exam_questions ids already asked in an earlier session of the subject — sessions written before
 *  the web carried quelle_ref on every row only have metrics.exam_fragen (see gefragtAusFach). Absent = not checked. */
export interface Gefragt { typen: Set<string>; refs: Set<string>; zuletzt?: Map<string, number>; ids?: Set<string> }
/** Types and refs asked in earlier sessions (sessions.metrics.exam_unit_results[].frage_typ / quelle_ref — written by the web). */
export function gefragtAus(sessions: { metrics?: { exam_unit_results?: { frage_typ?: string | null; quelle_ref?: string | null; unitId?: string }[] } | null }[],
  opt: { unit?: (unitId: string) => boolean; typ?: Map<string, string | null> } = {}): Gefragt {
  const g: Gefragt = { typen: new Set(), refs: new Set(), zuletzt: new Map() };
  sessions.forEach((s, i) => { for (const r of s.metrics?.exam_unit_results ?? []) {
    if (r?.quelle_ref) g.refs.add(r.quelle_ref);
    // KADEME 3b: per concept (unit filter) and the type derived at READ time from the current label map (a type written at asking
    // time stays only as fallback — a later corrected label is not buried in the history)
    if (opt.unit && !(r?.unitId && opt.unit(r.unitId))) continue;
    const t = r?.quelle_ref && opt.typ?.has(r.quelle_ref) ? opt.typ.get(r.quelle_ref) ?? null : r?.frage_typ ?? null;
    if (t) { g.typen.add(t); if (!g.zuletzt!.has(t)) g.zuletzt!.set(t, i); }
  } });
  return g;
}

// ── FK: concept fit of a real task from another subtopic ─────────────────────────────────────────────────────────────
/** Word stems of a concept's own term and glossary (article dropped, letters only, ≥5 letters, first 7) — the same stem rule as
 *  exam-mode's archive scoring, but for ONE concept. */
export function konzeptStaemme(terme: (string | null | undefined)[]): string[] {
  return [...new Set(terme.flatMap((t) => String(t ?? "").replace(/^(der|die|das)\s+/i, "").split(/[\s(),—–:-]+/))
    .map((w) => w.toLowerCase().replace(/[^\p{L}]/gu, "")).filter((w) => w.length >= 5).map((w) => w.slice(0, 7)))];
}
/** Words of ≥4 letters that carry no topic (measured 2026-11-21: «keine», «ohne», «reaktion» made a Luchs/Wirbel ETH protocol
 *  «fit» the Cofaktor concept). */
export const KW_GENERISCH = new Set(["keine", "kein", "keinen", "keiner", "keinem", "ohne", "sowie", "durch", "beim", "einer", "einem", "einen",
  "seine", "seinen", "seiner", "ihre", "ihren", "ihrer", "dieser", "diese", "dieses", "diesen", "werden", "wurde", "wurden", "worden", "kann",
  "können", "muss", "müssen", "soll", "sollen", "mehr", "sehr", "immer", "dabei", "dass", "nach", "über", "unter", "zwischen", "viele",
  "vielen", "andere", "anderen", "anderer", "beispiel", "beispiele", "folgende", "folgenden", "zwei", "drei", "vier", "erste", "ersten",
  "zweite", "reaktion", "reaktionen", "prozess", "prozesse", "funktion", "funktionen", "wichtig", "wichtige", "wichtigen", "bedeutung", "rolle",
  "unterschied", "unterschiede", "aufgabe", "aufgaben", "frage", "fragen", "punkte", "beschreiben", "erklären", "nennen", "geben", "gibt",
  "zusammen", "allgemein", "allgemeine", "einfach", "genau", "etwas", "dann", "wenn", "weil", "damit", "darauf", "daraus", "davon", "dazu",
  "hier", "dort", "heute", "jetzt", "eigentlich", "ganz", "gross", "grosse", "klein", "kleine", "neue", "neuen", "alle", "allen", "jede", "jeder"]);
/** FK: true = a real task from another subtopic fits this concept: ≥1 of the concept's own stems occurs in the text AND ≥2 distinct
 *  keyword hits that are not generic words. */
export function passtKonzeptFremd(text: string, staemme: string[], kw: Set<string>, haeufig?: (stamm: string) => number): boolean {
  const t = String(text ?? "").toLowerCase();
  // 2026-11-22: a stem that occurs in many of the subject's tasks («funktio», «gleichu», «entwick», «globale») says nothing about the
  // concept — vert-ar-03 «Arbeitsteilung» got a Börsengang task, math-alg-07 an Analysis task through them. With a frequency
  // function only stems in < 5 % of the subject pool count.
  const selten = haeufig ? staemme.filter((st) => haeufig(st) < 0.05) : staemme;
  if (!selten.some((st) => t.includes(st))) return false;
  return new Set((t.match(/[\p{L}]{4,}/gu) ?? []).filter((w) => kw.has(w) && !KW_GENERISCH.has(w))).size >= 2;
}

// ── FK2: weighted concept fit (2026-11-22) ───────────────────────────────────────────────────────────────────────────
/* Measured 2026-11-22 (scripts/pruef-liste-olcum/fk2-*.ts, 200 subtopics, 33 foreign real block questions hand-labelled: 14 fit,
   10 off-concept, 9 partial). FK's 5 % frequency cut zeroes the concept's own head words in the small subject pools (wirtschaft 75
   tasks, geschichte 106, mathematik 351): «Kaufvertrag», «Allel», «Genotyp», «Imperialismus», «Kalkulation», «Druck/Temperatur»
   are in ≥ 5 % of the pool BECAUSE they are frequent exam topics. With that cut the best threshold rejected 4–5 of the 10
   off-concept tasks at 0 fitting lost; with the FK2 cap of 20 % 7 of 10 (Deutsch: pool < 50, not weighted). FK (5 %)
   stays the gate in front. */
/** Lexicon of ONE concept: stem → factor. Term and glossary terms (the Begriffe) count FK2_TERM_FAKTOR (no noun filter); the
 *  glossary definitions and the kernaussagen (Tagespaket; without one the concept's formula and oral sentences, its stored core
 *  statements) count 1, NOUNS only (capitalised tokens — prose verbs and adverbs matched long SBFI texts by chance). Stem rule as
 *  konzeptStaemme (article dropped, letters only, ≥5 letters, first 7). */
export interface KonzeptLexikonQuelle { term_de: string; glossary?: { terim?: string | null; de?: string | null }[] | null; formula?: string | null; oral_sentences?: { de?: string | null }[] | null }
export const FK2_TERM_FAKTOR = 2;
/** FK2 frequency cap: a stem in ≥ this share of the subject pool weighs 0 (see the measurement above for why not FK's 5 %). */
export const FK2_HAEUFIG_MAX = 0.2;
/** FK2 threshold, measured on the 33 labelled rows: off-concept tasks scored 1.0–3.66 (plus two lexical look-alikes at 5.3 and
 *  7.4: «staatliche Eingriffe» in a Strafrecht task, «Klimawandel» in a Wasserkraft text), the lowest fitting one 3.82. 3.6
 *  rejects 7 of 10 off-concept, 0 of 13 fitting (3 of 9 partial) and keeps 0.2 to the fitting side; the off-concept one at 3.66
 *  stays rather than cutting closer to 3.82. */
export const FK2_SCHWELLE = 3.6;
const nomenStaemme = (texte: (string | null | undefined)[]) => [...new Set(texte.flatMap((t) => String(t ?? "").replace(/^(der|die|das)\s+/i, "").split(/[\s(),—–:-]+/))
  .filter((w) => /^\p{Lu}/u.test(w)).map((w) => w.toLowerCase().replace(/[^\p{L}]/gu, "")).filter((w) => w.length >= 5).map((w) => w.slice(0, 7)))];
export function konzeptLexikon(c: KonzeptLexikonQuelle, kernaussagen?: string[] | null): Map<string, number> {
  const lex = new Map<string, number>();
  for (const st of konzeptStaemme([c.term_de, ...(c.glossary ?? []).map((g) => g?.terim ?? "")])) lex.set(st, FK2_TERM_FAKTOR);
  const kern = kernaussagen?.length ? kernaussagen : [c.formula ?? "", ...(c.oral_sentences ?? []).map((o) => o?.de ?? "")];
  for (const st of nomenStaemme([...(c.glossary ?? []).map((g) => g?.de ?? ""), ...kern])) if (!lex.has(st)) lex.set(st, 1);
  return lex;
}
/** Weighted overlap: Σ factor × w over the lexicon stems found in the text, w = ln(cap / share) / ln(cap · poolSize) ∈ (0, 1]
 *  (share = part of the subject pool's tasks containing the stem, floored at 1/poolSize; share ≥ cap → 0) — normalised so that
 *  one threshold holds for pools of 75 and of 350 tasks. */
export function fremdKonzeptScore(text: string, lex: Map<string, number>, haeufig: (stamm: string) => number, poolGroesse: number, cap = FK2_HAEUFIG_MAX): number {
  const t = String(text ?? "").toLowerCase(), n = Math.max(2, poolGroesse), nenner = Math.log(cap * n);
  if (!(nenner > 0)) return 0;
  let s = 0;
  for (const [st, f] of lex) if (t.includes(st)) { const h = haeufig(st); if (h < cap) s += f * Math.log(cap / Math.max(h, 1 / n)) / nenner; }
  return s;
}
/** FK2: a foreign real task fits when its weighted overlap reaches FK2_SCHWELLE. A pool too small to measure frequencies (< 50
 *  tasks, exam-mode's stammHaeufig gives 0 there) → true (FK alone decides, as before). */
export function passtKonzeptFremd2(text: string, lex: Map<string, number>, haeufig: (stamm: string) => number, poolGroesse: number, schwelle = FK2_SCHWELLE): boolean {
  if (poolGroesse < 50) return true;
  return fremdKonzeptScore(text, lex, haeufig, poolGroesse) >= schwelle;
}

// ── FK3: comparative concept fit (2026-11-22) ────────────────────────────────────────────────────────────────────────
/* Measured 2026-11-22 (scripts/pruef-liste-olcum/fk3-*, the 33 FK2-labelled foreign rows; parameters chosen on those 33 only,
   then the 47 own-subtopic real block tasks scored once as holdout). FK2's absolute score cannot tell a task that shares words
   with the concept from one that is ABOUT it: «staatliche Eingriffe» put a Strafrecht task (5.3) over the threshold of
   «Staatliche Eingriffe in die Preisbildung» while the subject's Strafgesetzbuch concept scores it 20.3; an ETH tangent task
   scored 3.66 for «Wurzeln und rationale Exponenten» and 9.0 for an Analysis concept. FK3 ALONE (replacing FK2) met the hard
   constraints (named rejects out, 14 of 14 fits kept, no FK2 reject re-admitted) at no ratio; as veto / rescue around FK2 it
   does. Pool-share weights on top of the subtopic share changed nothing on the 33, so the subtopic share alone is used. Title
   lexicons for concept-less subtopics (660 real tasks sit in such subtopics) let Strafrecht fit Preisbildung again (title
   «Strafrecht» 1.7 vs 5.0) — those tasks are compared subject-wide, like tasks without a subtopic. */
/** Veto: own < FK3_VETO × best other concept → reject although FK2 passed. The named off-concept rows had 0.15–0.26, the lowest
 *  fitting row 0.60 (bio-gen-03 «Dominant-rezessiv» vs its source's Mendel concept); 0.4 sits between. */
export const FK3_VETO = 0.4;
/** Rescue: own ≥ FK3_RETTUNG × best other (and ≥ FK3_BODEN) → accept although FK2 rejected. The highest FK2-rejected off-concept
 *  row had 1.19 (Katalysator vs Gleichgewicht); 1.5 keeps a margin above it. */
export const FK3_RETTUNG = 1.5;
/** Rescue floor: one fully rare term stem (FK2_TERM_FAKTOR × 1) — a ratio of two near-zero scores proves nothing. */
export const FK3_BODEN = 2;
export interface FachKonzept { id: string; sub: string; term: string; lex: Map<string, number> }
/** Subject lexicon: every concept's stored lexicon (konzeptLexikon without kernaussagen) and, per stem, the number of the
 *  subject's subtopics (those with concepts) whose lexicon holds it. */
export interface FachLexikon { konzepte: FachKonzept[]; df: Map<string, number>; n: number }
export function fachLexikon(rows: (KonzeptLexikonQuelle & { id: string; subtopic_id: string })[]): FachLexikon {
  const konzepte = rows.map((c) => ({ id: c.id, sub: c.subtopic_id, term: c.term_de, lex: konzeptLexikon(c, null) }));
  const proSub = new Map<string, Set<string>>();
  for (const k of konzepte) { const s = proSub.get(k.sub) ?? new Set<string>(); for (const st of k.lex.keys()) s.add(st); proSub.set(k.sub, s); }
  const df = new Map<string, number>();
  for (const s of proSub.values()) for (const st of s) df.set(st, (df.get(st) ?? 0) + 1);
  return { konzepte, df, n: proSub.size };
}
/** Σ factor × w over the lexicon stems found in the text, w = ln(n / df) / ln(n) ∈ [0, 1] (df = subtopics holding the stem,
 *  floored at 1; a stem in every subtopic weighs 0, one in a single subtopic 1). */
export function fk3Score(text: string, lex: Map<string, number>, fl: FachLexikon): number {
  if (fl.n < 2) return 0;
  const t = String(text ?? "").toLowerCase(), nenner = Math.log(fl.n);
  let s = 0;
  for (const [st, f] of lex) if (t.includes(st)) s += f * Math.log(fl.n / Math.max(1, fl.df.get(st) ?? 0)) / nenner;
  return s;
}
/** own = this concept's score, ref = best score among the comparators: the concepts of the task's source subtopic, or — no
 *  subtopic, or one without (other) concepts — all concepts of the subject; this concept and its twins (same term_de) excluded. */
export function fk3Vergleich(text: string, konzept: KonzeptLexikonQuelle & { id: string }, quellSub: string | null | undefined, fl: FachLexikon): { own: number; ref: number; basis: "sub" | "fach" } {
  const eigenLex = fl.konzepte.find((k) => k.id === konzept.id)?.lex ?? konzeptLexikon(konzept, null);
  const andere = fl.konzepte.filter((k) => k.id !== konzept.id && k.term !== konzept.term_de);
  const ausSub = quellSub ? andere.filter((k) => k.sub === quellSub) : [];
  const basis = ausSub.length ? "sub" : "fach";
  const ref = Math.max(0, ...(basis === "sub" ? ausSub : andere).map((k) => fk3Score(text, k.lex, fl)));
  return { own: fk3Score(text, eigenLex, fl), ref, basis };
}
/** FK3 verdict around FK2's: FK2 pass → kept unless own < FK3_VETO × ref; FK2 reject → accepted only if own ≥ FK3_BODEN and
 *  own ≥ FK3_RETTUNG × ref. No comparator score (ref 0) never vetoes; a rescue then needs only the floor. */
export function passtKonzeptFremd3(fk2Ok: boolean, v: { own: number; ref: number }): boolean {
  if (fk2Ok) return !(v.own < FK3_VETO * v.ref);
  return v.own >= FK3_BODEN && v.own >= FK3_RETTUNG * v.ref;
}

// ── GK: sibling fit (DALGA 7, 2026-12-15, session e014a94d) ───────────────────────────────────────────────────────────
/* The block of «die Stoffeigenschaften aus der Bindungsart deuten» asked NaCl vs HCl with the electronegativity difference — that is
   the sibling concept «Elektronegativität und polare Bindung», not taught yet. Every guard above stops at the subtopic border (`eigen`)
   or asks for ONE shared word. Here the question is compared with the subtopic's OTHER concepts: it must not fit one of them clearly
   better than the block's own. Stems held by every sibling weigh 0, a stem of one concept alone weighs 1. */
export interface GeschwisterFit { own: number; ref: number; bester: string | null }
export function geschwisterVergleich(text: string, konzept: { id: string; term_de: string }, geschwister: (KonzeptLexikonQuelle & { id: string })[]): GeschwisterFit {
  geschwister = geschwister.filter((c) => c.id === konzept.id || !/^Devir-Wiederholung/i.test(c.term_de)); // a collective review concept holds everybody's words
  const gruppen = new Map<string, Map<string, number>>(); // twins (same term_de, two papers) are ONE concept
  for (const c of geschwister) { const g = gruppen.get(c.term_de) ?? new Map<string, number>(); for (const [st, f] of konzeptLexikon(c, null)) g.set(st, Math.max(f, g.get(st) ?? 0)); gruppen.set(c.term_de, g); }
  const eigen = gruppen.get(konzept.term_de), n = gruppen.size;
  if (!eigen || n < 2) return { own: 0, ref: 0, bester: null };
  const t = String(text ?? "").toLowerCase(), nenner = Math.log(n), df = (st: string) => [...gruppen.values()].filter((l) => l.has(st)).length;
  const score = (lex: Map<string, number>) => { let s = 0; for (const [st, f] of lex) if (t.includes(st)) s += f * Math.log(n / df(st)) / nenner; return s; };
  let ref = 0, bester: string | null = null;
  for (const [term, lex] of gruppen) if (term !== konzept.term_de) { const s = score(lex); if (s > ref) { ref = s; bester = term; } }
  return { own: score(eigen), ref, bester };
}
/** Reject: a sibling fits clearly better (own < verhaeltnis × ref) and its fit rests on term stems of its own (ref ≥ boden).
 *  Measured 2026-12-15 on 827 paper tasks (every 4th «aufgabe» unit, own concept vs one sibling): 0.75 / 1.5 rejects 21.9 % of a concept's
 *  OWN tasks (71 % of the siblings'), 0.5 / 2.5 only 9.4 % (49.8 %); the wrong block question of e014a94d (80c84427) has 0.48. Generated rows are plentiful → strict; real exam tasks are scarce → the
 *  second pair. */
export const GK_VERHAELTNIS = 0.75, GK_BODEN = 1.5, GK_ECHT_VERHAELTNIS = 0.5, GK_ECHT_BODEN = 2.5;
export const passtGeschwister = (f: GeschwisterFit, verhaeltnis = GK_VERHAELTNIS, boden = GK_BODEN): boolean => !(f.ref >= boden && f.own < verhaeltnis * f.ref);
/** GK fallback: the concept's OWN exam tasks (exam_units «aufgabe», then «frage», with a model answer) — used when no question of the pool
 *  fits the concept (the guard left 59 of 355 blocks without a question, 10 before). Not asked before first; then the longest unasked order by id. */
const HOCH = /(?<![\p{L}])(?:beurteil|begründ|vergleich|inwiefern|warum|weshalb|bewert|gilt|stimmt)/iu; // «frage» units: judging / reasoning before naming steps
export interface EigeneEinheit { id: string; art: string; pruef_frage: string | null; erwartet: string | null }
export function eigeneBlockFrage(einheiten: EigeneEinheit[], gefragtRefs: Set<string>, regeln: RegelnEdge): { frage: string; erwartet: string; ref: string } | null {
  const k = einheiten.filter((u) => u.pruef_frage && istAuftrag(u.pruef_frage) && !nichtMuendlich(u.pruef_frage, regeln) && !/was versteht man unter|definier/i.test(u.pruef_frage))
    .map((u) => ({ frage: u.pruef_frage!.replace(/\s+/g, " ").trim(), erwartet: String(u.erwartet ?? "").split("\n").filter((z) => !/^\s*TR:/.test(z)).join(" ").replace(/\s+/g, " ").trim(), art: u.art, id: u.id }))
    .map((u) => ({ ...u, ref: paketRef(u.frage) }))
    .sort((a, b) => Number(gefragtRefs.has(a.ref)) - Number(gefragtRefs.has(b.ref)) || Number(!a.erwartet) - Number(!b.erwartet) || Number(a.art !== "aufgabe") - Number(b.art !== "aufgabe") || Number(!HOCH.test(a.frage)) - Number(!HOCH.test(b.frage)) || a.id.localeCompare(b.id));
  return k[0] ? { frage: k[0].frage, erwartet: k[0].erwartet, ref: k[0].ref } : null;
}
/** A stored row that only states something («Das Salz Kupfersulfat-Pentahydrat besitzt die Verhältnisformel …») is no question to open a
 *  block with: it needs a question mark, a question word or a task verb. */
const AUFTRAG_WORT = /\?|(?<![\p{L}])(?:was|wie|wo|wer|wen|wem|wann|warum|weshalb|wieso|welche[mnrs]?|wodurch|womit|wofür|woran|woher|inwiefern|inwieweit)(?![\p{L}])|(?<![\p{L}])\p{L}+(?:en|ern|eln) sie(?![\p{L}])|(?<![\p{L}])(?:erklär|erläuter|nenn|benenn|beschreib|vergleich|begründ|beurteil|bestimm|berechn|zeichn|skizzier|diskutier|interpretier|analysier|bewert|unterscheid|definier|formulier|identifizier|untersuch|ermittl|ergänz|schilder|wähl|schätz|fass)e?(?![\p{L}])|(?<![\p{L}])(?:gib|wende|ordne|leite|löse|zeige?|weise)(?![\p{L}])/iu;
/** ETH protocols in which the candidate TELLS about the exam («damit war er nicht zufrieden. Weis nicht was er wollte») are no question to
 *  read aloud. Quotes are cut out first — a source text inside a task may say «ich habe». */
const ERZAEHLT = /(?<![\p{L}])(?:weiss? (?:ich )?nicht (?:mehr|was|ob|wie)|war (?:er|sie) (?:nicht |sehr )?zufrieden|(?:er|sie) wollte|(?:danach|dann) hat(?:te)? (?:er|sie)|ich (?:habe|hatte|musste|konnte|wusste|sollte|durfte|bekam)|(?:habe|hatte|musste|konnte|wusste|sollte|durfte|bekam) ich|(?:prüfer|experte|professor)(?:in)? (?:war|wollte|hat|hatte|fragte|meinte))(?![\p{L}])/iu;
export const istErzaehlt = (text: string): boolean => ERZAEHLT.test(String(text ?? "").replace(/[«"„“][^»"“”]{0,1500}[»"“”]/g, " "));
export const istAuftrag = (text: string): boolean => AUFTRAG_WORT.test(String(text ?? ""));
/** …only the protocols are checked for a story: in an exam text «sie wollte» belongs to the task. */
export const istBlockAuftrag = (q: { question_de: string; source: string }): boolean => istAuftrag(q.question_de) && !(q.source.startsWith("eth_") && istErzaehlt(q.question_de));
/** ETH protocols trail off («Was ist …, wie entsteht diese, warum entsteht diese…»): read aloud the question ends with «?». */
export const ohneAbbruch = (text: string): string => String(text ?? "").replace(/(?<=[\p{L}\d])\s*(?:\.\.\.|…)\s*$/u, "?");

// ── B1 + B4: block question choice ─────────────────────────────────────────────────────────────────────────────────
export interface KandidatQ { id?: string; question_de: string; source: string; source_ref: string | null; year?: number | null; expected_skeleton?: unknown; meta?: Record<string, unknown> | null }
export interface BlockWahl<Q> { q: Q; frageTyp: string | null; quelleRef: string | null; grund: string }
const MUENDL_ECHT = new Set(["eth_protocol"]);
/** Solution text of a real question, FULL length, one line (the web card reads one line), ONLY from meta.loesung (exam-sync B4).
 *  No fallback to expected_skeleton: for sbfi_aufgabe that is the raw cozum JSON (105 rows, Turkish steps, 12 cut at 12 000) —
 *  it must not land on the «Richtig ist» card. null = no solution → no ERWARTET line. */
export function loesungZeile(q: KandidatQ, regeln?: RegelnEdge): string | null {
  if (regeln?.loesungEcht && loesungWiderspricht(q)) return null; // LE: another task's solution never reaches the card
  const l = q.meta?.loesung;
  const parts = Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : typeof l === "string" ? [l] : [];
  const z = parts.map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).join(" · ");
  return z || null;
}
/** LE (2026-11-22): expected_skeleton entry that is the raw cozum JSON of a real task (exam-sync 2f: «{"soru":…,"adimlar":[…]}»,
 *  12 rows cut at 12 000 — detected by prefix, never parsed). */
export const rohCozumJson = (s: unknown): boolean => typeof s === "string" && /^\s*\{\s*"(?:soru|adimlar|cozum|sonuc)"\s*:/.test(s);
/** LE: the solution belongs to ANOTHER task — its own task label («Teil 1, Aufgabe 1», read from the cozum JSON's "soru") names a
 *  different main number than the task text's leading label («9.1 Bei Hühnern …»). Measured 2026-11-22 on the live pool: 2 of 105
 *  solved sbfi_aufgabe rows (2020b-biologie-22gf-a91 Fotosynthese on the egg task, 2021b-biologie-13sfr-a101 Eutrophierung on the
 *  ear task; uzh-prep v1→v2 transfer). Only rows whose solution names its task are checkable; no label on either side → false. */
export function loesungWiderspricht(q: { question_de: string; expected_skeleton?: unknown }): boolean {
  const roh = Array.isArray(q.expected_skeleton) ? q.expected_skeleton.find(rohCozumJson) as string | undefined : undefined;
  const soru = roh ? /"soru"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(roh)?.[1] ?? "" : "";
  const sNr = /\bAufgab(?:e|en|a)\s+(\d{1,2})(?:\.(\d{1,2}))?\b/.exec(soru);
  const aNr = /^[\s*#]*(\d{1,2})(?:\.(\d{1,2}))?(?=[\s*)])/.exec(String(q.question_de ?? ""));
  return Boolean(sNr && aNr && sNr[1] !== aNr[1]);
}
/** LE: «Erwartete Punkte» of a question list item / block question. With loesungEcht the raw cozum JSON is replaced by the plain
 *  solution line (loesungZeile — none when it contradicts the task); every other skeleton entry stays. Off = expected_skeleton
 *  strings as before. */
export function erwartetePunkte(q: KandidatQ, regeln?: RegelnEdge): string[] {
  // Turkish halves of the bilingual SBFI/ETH skeletons («1. Adım — … tanımla») are not expected answers MAX can use in a German session (2026-12-02)
  const sk = Array.isArray(q.expected_skeleton) ? (q.expected_skeleton as unknown[]).filter((x): x is string => typeof x === "string") : [];
  if (!regeln?.loesungEcht || !sk.some(rohCozumJson)) return sk.filter((x) => rohCozumJson(x) || !istTuerkisch(x));
  const l = loesungZeile(q, regeln);
  return [...sk.filter((x) => !rohCozumJson(x) && !istTuerkisch(x)), ...(l ? [l] : [])];
}
/**
 * Real question for the Prüfungsblock of one concept.
 *  - real = ECHT_QUELLEN, relevant to the concept (passt — the caller's keyword guard), not yet set today
 *  - its main type and its ref were not asked in earlier sessions (typRotation); unknown type (null) counts as not asked
 *  - question + solution ≤ blockZeichenMax (selection, never cutting)
 *  - order: oral ETH protocol first, then questions with a solution, then newer year
 * Returns null → the caller keeps the old chain (generated → Tagespaket III → qRows), so a block is never empty.
 */
export function waehleBlockFrage<Q extends KandidatQ>(kandidaten: Q[], passt: (q: Q) => boolean, gefragt: Gefragt, gesetzt: Set<string>, regeln: RegelnEdge,
  eigen?: (q: Q) => boolean): BlockWahl<Q> | null {
  if (!regeln.typRotation) return null;
  const vorn = eigenZuerst(regeln, eigen);
  const v = typRegelVon(regeln), ft = (q: Q) => frageTyp(q, v);
  const seen = new Set<string>();
  const echte = kandidaten.filter((q) => {
    // askable as it stands: a real instruction (type known) and no absent figure; ETH memory notes without one are skipped.
    // askable as it stands: a real instruction (type known), orally askable (nichtMuendlich: figure / tick-box / text-bound);
    // ETH memory notes without one are skipped.
    if (!ECHT_QUELLEN.has(q.source) || !passt(q) || nichtMuendlich(q.question_de, regeln) || !ft(q) || /\b(?:andere|man) bekam\w*/i.test(q.question_de)) return false;
    const k = quelleRef(q) ?? q.question_de; if (seen.has(k) || gesetzt.has(k) || (q.id && gesetzt.has(q.id)) || schonGefragtId(regeln, gefragt, q)) return false; seen.add(k); return true;
  });
  const laenge = (q: Q) => q.question_de.length + (regeln.loesungImBlock ? (loesungZeile(q, regeln)?.length ?? 0) : 0);
  const rang = (q: Q) => [vorn(q), MUENDL_ECHT.has(q.source) ? 0 : 1, loesungZeile(q, regeln) ? 0 : 1, -(q.year ?? 0)];
  const cmp = (a: Q, b: Q) => { const x = rang(a), y = rang(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return String(a.id ?? "").localeCompare(String(b.id ?? "")); };
  const passend = echte.filter((q) => laenge(q) <= regeln.blockZeichenMax).sort(cmp);
  const neu = passend.find((q) => { const t = ft(q); const r = quelleRef(q); return !(t && gefragt.typen.has(t)) && !(r && gefragt.refs.has(r)); });
  if (neu) return { q: neu, frageTyp: ft(neu), quelleRef: quelleRef(neu), grund: "echt, Typ neu" };
  return null;
}
/** D7: rank key «own subtopic first» (0 own, 1 other); 0 for every row when historieFach is off or no predicate is given. */
function eigenZuerst<Q>(regeln: RegelnEdge, eigen?: (q: Q) => boolean): (q: Q) => number {
  return regeln.historieFach && eigen ? (q: Q) => (eigen(q) ? 0 : 1) : () => 0;
}
/** D7: the question id was asked in an earlier session of the subject (Gefragt.ids). */
function schonGefragtId(regeln: RegelnEdge, gefragt: Gefragt, q: { id?: string }): boolean {
  return Boolean(regeln.historieFach && q.id && gefragt.ids?.has(q.id));
}

// ── KADEME 3: type rotation over all sources ──────────────────────────────────────────────────────────────────────
export const MATERIAL_TYP = "materyal-onunde-serbest-anlatim";
/** Type of a generated row: the label exam-sync carried (meta.frage_typ, may be null = unsure) or, before that sync, the same rule. */
export const typVon = (q: { question_de: string; source?: string; meta?: Record<string, unknown> | null }, version: 1 | 2 = 1): string | null =>
  q.meta && "frage_typ" in q.meta ? ((q.meta.frage_typ as string | null) ?? null) : frageTyp(q, version);
export interface PaketFrage { id: string; afb?: string; frage: string; erwartet?: string[]; nachfragen?: string[]; typ?: string }
/** KADEME 3b: STABLE id of every block question (history key; the type is derived from it at read time). Real = quelleRef;
 *  material = material#<visual id>; generated / paket = <source>#fnv8(text) — the same key as the uzh-prep tag file
 *  (scripts/kademe3-lib.etikettSchluessel). A paket question's daily position id (bio-mol-02:c3:t11) is NOT stable across days. */
export const normFrage = (t: string) => String(t ?? "").replace(/\s+/g, " ").trim();
export function quelleRefAlle(q: { source: string; source_ref: string | null; question_de: string }): string {
  if (ECHT_QUELLEN.has(q.source)) return quelleRef(q)!;
  if (q.source === "material" && q.source_ref) return `material#${q.source_ref}`;
  return `${q.source}#${fnv8(normFrage(q.question_de))}`;
}
export const paketRef = (frage: string) => `paket#${fnv8(normFrage(frage))}`;
/** Paket type: the rule; where the rule finds no operator, the generator's fragetypen typ if it is an operator type (arbitration
 *  2026-11-21: of 8 blind samples with rule = null the paket label was right in 7). */
export const paketTyp = (p: PaketFrage, version: 1 | 2 = 1): string | null => frageTyp({ question_de: p.frage }, version) ?? (p.typ && frageTypenListe(version).includes(p.typ) ? p.typ : null);
export type TypWahl<Q> =
  | { art: "echt"; q: Q; frageTyp: string; quelleRef: string | null; grund: string }
  | { art: "erzeugt"; q: Q; frageTyp: string; quelleRef: string; grund: string }
  | { art: "paket"; p: PaketFrage; frageTyp: string; quelleRef: string; grund: string };
/** Target types parsed from exam_knowledge typhedef:<subtopic> content; anything malformed = [] (→ Kademe 2). */
export function hedefAus(content: string | null | undefined): string[] {
  try { const h = (JSON.parse(String(content ?? "")) as { hedef?: unknown }).hedef; return Array.isArray(h) ? h.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
/**
 * Prüfungsblock question by TARGET TYPE over every source (Kademe 3).
 *  - order of types: target types not asked in earlier sessions (hedef order = most examined first); when every target type
 *    was asked, the cycle restarts with the one asked longest ago (gefragt.zuletzt), never-recorded order kept
 *  - the material type is left to materialZuteilung (B3 opens released silent figures; a block never invents one)
 *  - of the chosen type: a real question (same askability guards as waehleBlockFrage: known type, no absent figure, ref not
 *    asked, not set today, ≤ blockZeichenMax) → else a generated one (generiert/realitaetsnah; erzeugtPasst = keyword guard,
 *    not set today) → else an AFB III Tagespaket question of the concept not asked before (paketGefragt)
 *  - a type with no candidate in any source is skipped (that is a content gap — reported by kademe3-kapsam, never filled here)
 * null → the caller keeps the Kademe 2 chain unchanged.
 */
export function waehleNachHedef<Q extends KandidatQ>(hedef: string[], echt: Q[], echtPasst: (q: Q) => boolean, erzeugt: Q[], erzeugtPasst: (q: Q) => boolean,
  paket: PaketFrage[], gefragt: Gefragt, gesetzt: Set<string>, paketGefragt: Set<string>, regeln: RegelnEdge, eigen?: (q: Q) => boolean): TypWahl<Q> | null {
  if (!regeln.typAlleQuellen || !regeln.typRotation || !hedef.length) return null;
  const vorn = eigenZuerst(regeln, eigen);
  const v = typRegelVon(regeln), ft = (q: Q) => frageTyp(q, v);
  const ziele = [...new Set(hedef)].filter((t) => t !== MATERIAL_TYP);
  const offen = ziele.filter((t) => !gefragt.typen.has(t));
  const alt = ziele.filter((t) => gefragt.typen.has(t)).sort((a, b) => (gefragt.zuletzt?.get(b) ?? 0) - (gefragt.zuletzt?.get(a) ?? 0));
  const reihe = [...offen, ...alt];
  const seen = new Set<string>();
  const echte = echt.filter((q) => {
    if (!ECHT_QUELLEN.has(q.source) || !echtPasst(q) || nichtMuendlich(q.question_de, regeln) || !ft(q) || /\b(?:andere|man) bekam\w*/i.test(q.question_de)) return false;
    const r = quelleRef(q) ?? q.question_de; if (seen.has(r) || gesetzt.has(r) || (q.id && gesetzt.has(q.id)) || gefragt.refs.has(r) || schonGefragtId(regeln, gefragt, q)) return false;
    seen.add(r); return q.question_de.length + (regeln.loesungImBlock ? (loesungZeile(q, regeln)?.length ?? 0) : 0) <= regeln.blockZeichenMax;
  });
  const rang = (q: Q) => [vorn(q), MUENDL_ECHT.has(q.source) ? 0 : 1, loesungZeile(q, regeln) ? 0 : 1, -(q.year ?? 0)];
  const cmp = (a: Q, b: Q) => { const x = rang(a), y = rang(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return String(a.id ?? "").localeCompare(String(b.id ?? "")); };
  const erz = erzeugt.filter((q) => (q.source === "generiert" || q.source === "realitaetsnah") && erzeugtPasst(q) && !(q.id && gesetzt.has(q.id)) && !gefragt.refs.has(quelleRefAlle(q)) && !schonGefragtId(regeln, gefragt, q))
    .sort((a, b) => Number(b.source === "realitaetsnah") - Number(a.source === "realitaetsnah") || String(a.id ?? "").localeCompare(String(b.id ?? "")));
  // Tagespaket: only AFB III (as Kademe 2's block fallback) — the web closes «sitzt» only at Stufe III; an AFB I/II ladder rung
  // must not become the block's examination question.
  const pk = paket.filter((p) => p.frage && p.afb === "III" && !paketGefragt.has(p.id) && !gesetzt.has(p.id) && !gefragt.refs.has(paketRef(p.frage)));
  for (const t of reihe) {
    const grund = offen.includes(t) ? "Typ neu" : "Typ am längsten nicht gefragt";
    const e = echte.filter((q) => ft(q) === t).sort(cmp)[0];
    if (e) return { art: "echt", q: e, frageTyp: t, quelleRef: quelleRef(e), grund: `echt, ${grund}` };
    const g = erz.find((q) => typVon(q, v) === t);
    if (g) return { art: "erzeugt", q: g, frageTyp: t, quelleRef: quelleRefAlle(g), grund: `${g.source}, ${grund}` };
    const p = pk.find((x) => paketTyp(x, v) === t);
    if (p) return { art: "paket", p, frageTyp: t, quelleRef: paketRef(p.frage), grund: `Tagespaket, ${grund}` };
  }
  return null;
}

// ── B3: material share ─────────────────────────────────────────────────────────────────────────────────────────────
export interface MaterialKandidat { id?: string; cid: string; freigegeben: boolean; stumm: boolean; visualDa: boolean }
/** Usable material: ONLY freigegeben AND stumm (the picture does not write the answer) AND the visual exists. */
export const materialNutzbar = (m: MaterialKandidat) => m.freigegeben && m.stumm && m.visualDa;
/**
 * Which blocks open with a material question. Target = ceil(quote × blocks) (denominator: Prüfungsblöcke of this session).
 * A block gets material only from its own concept, each material at most once, earlier-unused first (zuletzt = ids of the last
 * sessions). fehlend = target − assigned (reported, never filled with a non-released picture).
 * Old rule (quote null): one material at most, for the first block whose concept has one.
 */
export function materialZuteilung<M extends MaterialKandidat>(blockCids: string[], kandidaten: M[], zuletzt: Set<string>, regeln: RegelnEdge): { zuteilung: Map<string, M>; soll: number; fehlend: number } {
  const nutzbar = kandidaten.filter(materialNutzbar).sort((a, b) => Number(zuletzt.has(a.id ?? "")) - Number(zuletzt.has(b.id ?? "")) || String(a.id ?? "").localeCompare(String(b.id ?? "")));
  const soll = regeln.materialQuote === null ? Math.min(1, blockCids.length) : Math.ceil(regeln.materialQuote * blockCids.length - 1e-9);
  const zuteilung = new Map<string, M>(); const benutzt = new Set<M>();
  const max = regeln.materialQuote === null ? 1 : blockCids.length;
  for (const cid of blockCids) {
    if (zuteilung.size >= max) break;
    const m = nutzbar.find((x) => x.cid === cid && !benutzt.has(x));
    if (m) { zuteilung.set(cid, m); benutzt.add(m); }
  }
  return { zuteilung, soll, fehlend: Math.max(0, soll - zuteilung.size) };
}

// ── B3: drawing step ───────────────────────────────────────────────────────────────────────────────────────────────
/* A drawing is REQUESTED by a drawing verb (zeichnen/skizzieren/konstruieren/beschriften Sie, draw, sketch, dessinez), or by a
   drawing object (Strukturformel, Lewisformel, Energiediagramm, Schema, Skizze, Graph) together with a request verb. Nouns
   alone («die Beschriftung», «im Schema») do not trigger it — the web holds the Punkt until «fertig» or 3 min. */
const ZEICHEN_VERB = /\b(?:zeichne\w*|aufzeichne\w*|skizzier\w*|konstruier\w*|beschrifte(?:n sie|n)?\b|draw|sketch|dessine[zr])\b/i;
const ZEICHEN_OBJ = /\b(?:struktur|lewis|skelett|keil|valenzstrich)formel\w*|\benergie(?:diagramm|profil)\w*|\bschema\b|\bskizze\b|\bgraph(?:en)?\b/i;
const ANFORDERN = /\b(?:geben sie|stellen sie|erstellen sie|formulieren sie|notieren sie|ergänzen sie|wie sieht|aufstellen|darstellen|angeben)\b/i;
/** Drawing step text from the question itself (no invented task): the sentence that asks for the drawing. null = no drawing. */
export function zeichnenAufgabe(frage: string, regeln: RegelnEdge): string | null {
  if (!regeln.zeichnen) return null;
  const saetze = entTrennt(frage).split(/(?<=[.?!:])\s+/);
  const m = saetze.find((x) => ZEICHEN_VERB.test(x) && !/\bbeschriftung\b/i.test(x.replace(ZEICHEN_VERB, ""))) ?? saetze.find((x) => ZEICHEN_OBJ.test(x) && ANFORDERN.test(x));
  if (!m) return null;
  const satz = m.trim().replace(/^[-–•\d.)\s]+/, "");
  return satz.length >= 8 ? `Zeichne auf Papier: ${satz} — dann beschreibe Schritt für Schritt, was du gezeichnet hast.` : null;
}

// ── 5a: Lernen slots with a 40 % share for the blocks ──────────────────────────────────────────────────────────────
/** Number of Lernen Punkte before the blocks. Old: (minutes − blockMin × focus) / minutesPerUnit; new: the blocks get at least
 *  kernPay × minutes. Bounds unchanged (4 … maxPunkte). */
export function lernSlots(minutes: number, fokus: number, blockMin: number, dpb: number, maxPunkte: number, regeln: RegelnEdge): number {
  const block = fokus ? Math.max(blockMin * fokus, regeln.kernPay === null ? 0 : regeln.kernPay * minutes) : 0;
  return Math.min(maxPunkte, Math.max(4, Math.round((minutes - block) / dpb)));
}

// ── 5b: Grundlage ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Grundlage units (unsicher, earlier subtopic) for today. Old: the first 2 by idx (= always the two Einstieg units).
 *  New: at most grundlageMax, never a unit shown in the last session (letzteUnits = metrics.exam_units of the last Lernen). */
export function grundlageWahl<U extends { id: string }>(kandidaten: U[], letzteUnits: Set<string>, regeln: RegelnEdge): U[] {
  if (regeln.grundlageMax === null) return kandidaten.slice(0, 2);
  return kandidaten.filter((u) => !letzteUnits.has(u.id)).slice(0, regeln.grundlageMax);
}

// ── DALGA 1 (2026-12-01): evidence, Grundlage caps, subject-wide history, Langantwort stages ─────────────────────────
/** One row of sessions.metrics.exam_unit_results (written by the web). Old rows carry only unitId/nr/status/grund/at/…; the DALGA 1
 *  web adds zeit / spaeter / mit_hilfe / pruefer / lang_ziel and quelle_ref on every row. */
export interface ErgebnisZeile { unitId: string; nr?: number; status: string; grund?: string; at?: number; art?: string; stufe?: string; frage_id?: string[];
  quelle_ref?: string | null; frage_typ?: string | null; zeit?: boolean; spaeter?: boolean; mit_hilfe?: boolean; nicht_verstanden?: boolean; pruefer?: string | null; lang_ziel?: number; woerter?: number }
/** A session reduced to what the selection reads (select metrics->… only: no transcript, no latencyLog). Newest first in every list. */
export interface SitzungKurz { id?: string; started_at?: string; duration_sec?: number | null; exam_kind?: string | null; exam_subtopic?: string | null;
  exam_units?: string[] | null; exam_concepts?: string[] | null; exam_unit_results?: ErgebnisZeile[] | null; exam_fragen?: string[] | null; exam_gezeigt_refs?: string[] | null }
/** Concept of a unit id («<concept uuid>:<key>», exam-sync KARARLI KİMLİK). */
export const konzeptVon = (unitId: string) => String(unitId ?? "").split(":")[0];
/** Grounds that are CONTENT evidence (Suat 2026-12-01: mit Hilfe, nicht verstanden, Prüfer teilweise/falsch). «spaeter», «zeit»,
 *  «langantwort_kurz», «stufe_iii_fehlt», «zu_frueh_*» are not: they say the clock or a gate stopped the Punkt, not that he failed it. */
export const BELEG_GRUENDE = new Set(["mit_hilfe", "mit_hilfe_neu", "nicht_verstanden", "pruefer"]);
/** D1: the rows of ONE unit show that he could not do it (content), not only that time or a gate ended the Punkt. */
export function inhaltBeleg(rows: ErgebnisZeile[]): boolean {
  return rows.some((r) => BELEG_GRUENDE.has(r.grund ?? "") || r.mit_hilfe === true || r.nicht_verstanden === true || r.pruefer === "teilweise" || r.pruefer === "falsch");
}
/** D1: the screen's verdict per unit from the rows of ONE session (exam-report merge). Last closing row decides: sitzt → «sitzt»,
 *  unsicher → «unsicher», offen (the screen's clock closed an Einstieg) → «unsicher» only with content evidence, else «offen».
 *  A unit with rejections only → «unsicher» with content evidence, else no verdict (the grader alone decides). */
export function werkzeugStatus(rows: ErgebnisZeile[]): Map<string, "sitzt" | "unsicher" | "offen"> {
  const proEinheit = new Map<string, ErgebnisZeile[]>();
  for (const r of rows ?? []) if (r?.unitId) (proEinheit.get(r.unitId) ?? proEinheit.set(r.unitId, []).get(r.unitId)!).push(r);
  const out = new Map<string, "sitzt" | "unsicher" | "offen">();
  for (const [id, rs] of proEinheit) {
    const zu = rs.filter((r) => r.status === "sitzt" || r.status === "unsicher" || r.status === "offen").pop();
    const beleg = inhaltBeleg(rs);
    if (zu?.status === "sitzt") out.set(id, "sitzt");
    else if (zu?.status === "unsicher") out.set(id, "unsicher");
    else if (zu?.status === "offen") out.set(id, beleg ? "unsicher" : "offen");
    else if (beleg) out.set(id, "unsicher");
  }
  return out;
}
/** exam-report: the grader's unit statuses merged with the screen's rows (the THIRD evidence, 2026-10-09) — the LOWER wins; a grader
 *  «offen» with a screen close becomes «unsicher» (as before). DALGA 1 (grundlageBeleg, Lernen only): the screen's verdict comes from
 *  werkzeugStatus (a clock-closed Einstieg without evidence → «offen»), and a unit the screen never closed (rejections without evidence
 *  included) is NOT written from the transcript alone → «offen» (FAZ-A acceptance «no unsicher without a closing row»). Prüfung/Werk
 *  and the switch off: every row → sitzt/unsicher, units without rows keep the grader's status, exactly as before. */
export function werkzeugMerge<E extends { id: string; status: "sitzt" | "unsicher" | "offen"; quelle: string }>(einheiten: E[], rows: ErgebnisZeile[], kind: string, regeln: RegelnEdge): E[] {
  const rang: Record<string, number> = { offen: 0, unsicher: 1, sitzt: 2 };
  const neu = Boolean(regeln.grundlageBeleg) && kind === "lernen";
  const tool = new Map<string, string>();
  if (neu) for (const [id, s] of werkzeugStatus(rows)) tool.set(id, s);
  else for (const r of rows) tool.set(r.unitId, r.status === "sitzt" ? "sitzt" : "unsicher");
  return einheiten.map((e) => {
    const t = tool.get(e.id);
    if (!t) return neu && e.status !== "offen" ? { ...e, status: "offen", quelle: e.quelle + "+kein Abschluss auf dem Bildschirm" } : e;
    if (t === "offen") return e.status === "offen" ? e : { ...e, status: "offen", quelle: e.quelle + "+werkzeug: Zeit ohne Beleg" };
    if (e.status === "offen") return { ...e, status: "unsicher", quelle: "werkzeug ohne Beleg im Transkript" };
    return rang[t] < rang[e.status] ? { ...e, status: t as "sitzt" | "unsicher", quelle: e.quelle + "+werkzeug (tiefer)" } : { ...e, quelle: e.quelle + "+werkzeug" };
  });
}
/** All rows of a unit in the given sessions. */
export const zeilenVon = (unitId: string, sitzungen: SitzungKurz[]) => sitzungen.flatMap((s) => (s.exam_unit_results ?? []).filter((r) => r?.unitId === unitId));
/** A concept counts as Grundlage in a session when one of its units was planned there but the concept was not one of the session's
 *  own concepts (exam_concepts) — exactly how ladeEinheitenplan puts Grundlage units before the session's own concepts. */
export function grundlageKonzepte(s: SitzungKurz): Set<string> {
  const eigene = new Set(s.exam_concepts ?? []);
  return new Set((s.exam_units ?? []).map(konzeptVon).filter((k) => k && !eigene.has(k)));
}
export const GRUNDLAGE_KONZEPT_MAX = 2, GRUNDLAGE_SPERRE_SITZUNGEN = 3;
/** D1 Grundlage (REGELN_EDGE.grundlageBeleg): candidates = «unsicher» units of earlier subtopics in idx order (the caller's query).
 *  Kept: content evidence in their own rows (inhaltBeleg); their concept NOT in the subject's last GRUNDLAGE_SPERRE_SITZUNGEN Lernen
 *  sessions (planned units or own concepts); their concept Grundlage fewer than GRUNDLAGE_KONZEPT_MAX times so far. At most
 *  grundlageMax (1). `sitzungen` = the SUBJECT's Lernen sessions, newest first. Off → grundlageWahl with the last session's units. */
export function grundlageWahlBeleg<U extends { id: string; concept_id?: string }>(kandidaten: U[], sitzungen: SitzungKurz[], regeln: RegelnEdge): U[] {
  if (!regeln.grundlageBeleg) return grundlageWahl(kandidaten, new Set(sitzungen[0]?.exam_units ?? []), regeln);
  const gesperrt = new Set<string>();
  for (const s of sitzungen.slice(0, GRUNDLAGE_SPERRE_SITZUNGEN)) { for (const u of s.exam_units ?? []) gesperrt.add(konzeptVon(u)); for (const c of s.exam_concepts ?? []) gesperrt.add(c); }
  const mal = new Map<string, number>();
  for (const s of sitzungen) for (const k of grundlageKonzepte(s)) mal.set(k, (mal.get(k) ?? 0) + 1);
  const k = (u: U) => u.concept_id ?? konzeptVon(u.id);
  return kandidaten.filter((u) => inhaltBeleg(zeilenVon(u.id, sitzungen)) && !gesperrt.has(k(u)) && (mal.get(k(u)) ?? 0) < GRUNDLAGE_KONZEPT_MAX)
    .slice(0, regeln.grundlageMax ?? 1);
}
/** D1 explanation for one candidate (sweep / relabel report): why it is or is not a Grundlage today. */
export function grundlageGrund(u: { id: string; concept_id?: string }, sitzungen: SitzungKurz[]): "ok" | "kein_beleg" | "konzept_kuerzlich" | "konzept_max" {
  const kk = u.concept_id ?? konzeptVon(u.id);
  if (!inhaltBeleg(zeilenVon(u.id, sitzungen))) return "kein_beleg";
  if (sitzungen.slice(0, GRUNDLAGE_SPERRE_SITZUNGEN).some((s) => (s.exam_units ?? []).some((x) => konzeptVon(x) === kk) || (s.exam_concepts ?? []).includes(kk))) return "konzept_kuerzlich";
  if (sitzungen.filter((s) => grundlageKonzepte(s).has(kk)).length >= GRUNDLAGE_KONZEPT_MAX) return "konzept_max";
  return "ok";
}
/** D7 (historieFach): question history of the SUBJECT. Types (+ zuletzt) only from the own subtopic's sessions — the Kademe 3 type
 *  rotation is per subtopic and stays so; refs from every session of the subject (quelle_ref on any row, exam_gezeigt_refs); ids =
 *  exam_fragen of every session that reached a block (a row of a kern unit or of a Prüfungsblock — sessions written before quelle_ref
 *  was on every row: 91c82897 asked Brom in its block, but the block never closed, so no quelle_ref was stored). Off → gefragtAus of
 *  the own subtopic, as before. */
export function gefragtAusFach(sitzungen: SitzungKurz[], eigenSub: string | null, regeln: RegelnEdge,
  opt: { unit?: (unitId: string) => boolean; typ?: Map<string, string | null> } = {}): Gefragt {
  const eigen = sitzungen.filter((s) => s.exam_subtopic === eigenSub);
  const zuMetrics = (s: SitzungKurz) => ({ metrics: { exam_unit_results: s.exam_unit_results ?? [] } });
  const g = gefragtAus(eigen.map(zuMetrics), opt);
  if (!regeln.historieFach) return g;
  const ids = new Set<string>();
  for (const s of sitzungen) {
    for (const r of s.exam_unit_results ?? []) if (r?.quelle_ref) g.refs.add(r.quelle_ref);
    for (const r of s.exam_gezeigt_refs ?? []) if (r) g.refs.add(r);
    const erreicht = (s.exam_unit_results ?? []).some((r) => r?.art === "pruefungsblock" || /:kern$/.test(r?.unitId ?? ""));
    if (erreicht) for (const id of s.exam_fragen ?? []) ids.add(id);
  }
  return { ...g, ids };
}
/** Langantwort stages (Suat 2026-12-01): 250 → 400 → 550 words by earlier «sitzt» closes of the unit. Target stays 550 (4–5 min). */
export const LANG_STUFEN = [250, 400, 550] as const;
export const langZiel = (sitztVorher: number) => LANG_STUFEN[Math.max(0, Math.min(LANG_STUFEN.length - 1, sitztVorher))];
/** Number of earlier sessions in which the unit closed «sitzt» on screen (one per session). */
export function sitztVorher(unitId: string, sitzungen: SitzungKurz[]): number {
  return sitzungen.filter((s) => (s.exam_unit_results ?? []).some((r) => r?.unitId === unitId && r.status === "sitzt")).length;
}

// ── 6: local measure of instruction growth ─────────────────────────────────────────────────────────────────────────
/** Relative growth of the text the model receives (directive + every Regie/Punkt text + simulation). */
export function textWachstum(alt: { directive: string; punkte: string[]; sim?: string }, neu: { directive: string; punkte: string[]; sim?: string }) {
  const n = (x: typeof alt) => x.directive.length + x.punkte.reduce((s, p) => s + p.length, 0) + (x.sim?.length ?? 0);
  const a = n(alt), b = n(neu);
  return { alt: a, neu: b, prozent: a ? ((b - a) / a) * 100 : 0 };
}

// ── ÇK: twin concepts (2026-11-21) ──────────────────────────────────────────────────────────────────────────────────
/* Measured on the live DB (2026-11-21, read-only): 6 of 580 concepts exist twice with the same subtopic + term_de, all
   bio-p01 ↔ bio-p01b (exam_knowledge 'kavram-kaynak'). uzh-prep data/ders-pdf-takvimi.json: «bio-p01b — bio-p01'in 3-8.
   maddeleri hoca-v3 şema diliyle yeniden yazıldı … var olanı yeniliyor»; bio-p01b.json maddeBaslangic 3. The Lernen plan
   carried both (bio-mol-02: 4 of 7 Punkte «vor», two Enzyme II blocks) and progress was split over two ids.
   NEWER = later paper in 'kavram-kaynak' («bio-p01b» > «bio-p01», same order as the pinned sort in exam-mode.ts), else the
   larger idx (exam-sync numbers concepts per subtopic in paper file order). No order → no twin (nothing is dropped). */
export interface KavramZeile { id: string; subtopic_id: string; idx: number; term_de: string }
const kavramNorm = (t: string) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim();
/** old concept id → newer twin's id. Only exact (case/space-normalised) term_de within the same subtopic. */
export function ciftKavramlar(rows: KavramZeile[], kaynak: Record<string, string>): Map<string, string> {
  const gruppen = new Map<string, KavramZeile[]>();
  for (const c of rows) { const k = `${c.subtopic_id}|${kavramNorm(c.term_de)}`; (gruppen.get(k) ?? gruppen.set(k, []).get(k)!).push(c); }
  const kagit = (c: KavramZeile) => String(kaynak[`${c.subtopic_id}|${c.idx}`] ?? "").split(" ")[0];
  const neuer = (a: KavramZeile, b: KavramZeile) => { const ka = kagit(a), kb = kagit(b); if (ka && kb && ka !== kb) return kb.localeCompare(ka); return Number(b.idx) - Number(a.idx); };
  const out = new Map<string, string>();
  for (const g of gruppen.values()) {
    if (new Set(g.map((c) => c.id)).size < 2) continue;
    const s = [...g].sort(neuer);
    if (neuer(s[0], s[1]) === 0) continue; // order unknown → keep both
    for (const c of s.slice(1)) if (c.id !== s[0].id) out.set(c.id, s[0].id);
  }
  return out;
}
/** Pool without the older twins whose newer twin is in the same pool (an old twin alone stays — nothing to replace it with). */
export function ohneAlteZwillinge<T extends { id: string }>(liste: T[], ersetzt: Map<string, string>): T[] {
  const da = new Set(liste.map((c) => c.id));
  return liste.filter((c) => !(ersetzt.has(c.id) && da.has(ersetzt.get(c.id)!)));
}

/* Unit pairing old → new twin. exam-sync builds unit ids as «<concept id>:<key>» with CONTENT keys (KARARLI KİMLİK
   2026-10-09): begriff-/frage-/schritt-/beispiel-… + sha1(term or first sentence)[0..8]. Three tiers, in this order:
     inhalt — same content key (same Begriff, same question text, same first step sentence);
     rolle  — the concept's own role slots vor (Einstieg), tanim (definition of the same term), kern (Langantwort of the same
              term); the text is rewritten in the newer paper, the skill asked is the same;
     titel  — art «begriff» with the same term as title under another key (bio-p01b hoca-v3 blocks: «die Peptidbindung» is
              blok-definition-…, in bio-p01 begriff-…).
   NOT paired: paper-numbered keys (aufgabe-A3.1 ≠ aufgabe-A1.1 — numbering per paper) and generic slots (falle, merkhilfe,
   bedeutung, vergleich …) whose content differs per paper. Their old progress is listed as ohneGegenstueck (reported). */
export interface EinheitKurz { id: string; concept_id: string; art: string; phase?: string | null; titel?: string | null }
const INHALT_SCHLUESSEL = /^(?:begriff|frage|schritt|beispiel|teste|durchgerechnet|aufgabe|blok-[a-z]+)-[0-9a-f]{8}(?:~\d+)?$/;
const ROLLEN_SCHLUESSEL = new Set(["vor", "tanim", "kern"]);
export const einheitSchluessel = (id: string) => { const i = id.indexOf(":"); return i < 0 ? "" : id.slice(i + 1); };
const begriffTitel = (t: string | null | undefined) => kavramNorm(String(t ?? "")).replace(/^(der|die|das)\s+/, "");
export type PaarStufe = "inhalt" | "rolle" | "titel";
export function zwillingsEinheiten(neu: EinheitKurz[], alt: EinheitKurz[], ersetzt: Map<string, string>): { paare: Map<string, { alt: string[]; stufe: PaarStufe[] }>; ohneGegenstueck: string[] } {
  const neuById = new Map(neu.map((x) => [x.id, x]));
  const paare = new Map<string, { alt: string[]; stufe: PaarStufe[] }>();
  const ohne: string[] = [];
  for (const a of alt) {
    const nc = ersetzt.get(a.concept_id);
    if (!nc) continue;
    const k = einheitSchluessel(a.id);
    let ziel: EinheitKurz | undefined, stufe: PaarStufe | undefined;
    const gleich = neuById.get(`${nc}:${k}`);
    if (gleich && gleich.art === a.art && INHALT_SCHLUESSEL.test(k)) { ziel = gleich; stufe = "inhalt"; }
    else if (gleich && gleich.art === a.art && ROLLEN_SCHLUESSEL.has(k)) { ziel = gleich; stufe = "rolle"; }
    else if (a.art === "begriff" && begriffTitel(a.titel)) {
      ziel = neu.find((n) => n.concept_id === nc && n.art === "begriff" && (n.phase ?? "lernen") === (a.phase ?? "lernen") && begriffTitel(n.titel) === begriffTitel(a.titel));
      if (ziel) stufe = "titel";
    }
    if (!ziel || !stufe) { ohne.push(a.id); continue; }
    const e = paare.get(ziel.id) ?? paare.set(ziel.id, { alt: [], stufe: [] }).get(ziel.id)!;
    e.alt.push(a.id); e.stufe.push(stufe);
  }
  return { paare, ohneGegenstueck: ohne };
}
/** Coverage read together (2026-11-21, moved out of exam-mode.ts buildExamDirective so web and edge share it): a newer twin
 *  WITHOUT its own coverage row is read with the older twin's row (rewritten to the newer id). Own row wins; the first old twin
 *  in map order wins when several point to one newer concept. Mutates and returns `cov`. */
export function zwillingsKapsama<C>(cov: Map<string, C>, ersetzt: Map<string, string>, umschreiben: (c: C, neuId: string) => C = (c) => c): Map<string, C> {
  for (const [a, n] of ersetzt) if (!cov.has(n) && cov.has(a)) cov.set(n, umschreiben(cov.get(a)!, n));
  return cov;
}
const FORTSCHRITT_RANG: Record<string, number> = { offen: 0, unsicher: 1, sitzt: 2, gefestigt: 3 };
/** Progress read together: a new unit WITHOUT its own assessed record (none or «offen») inherits the best record of its paired
 *  old units (status + sitzt_am travel together, so an inherited «sitzt» also reaches Wiederholung). Once the new unit has
 *  its own record (unsicher/sitzt/gefestigt) that record wins — the old row can never change again, so it must not freeze a
 *  later «unsicher» on the new unit as «sitzt». Nothing is written. */
export function zwillingsStatus<P extends { status: string; sitzt_am?: string | null }>(fortschritt: Map<string, P>, paare: Map<string, { alt: string[] }>): Map<string, P> {
  const out = new Map(fortschritt);
  for (const [nid, { alt }] of paare) {
    const eigen = fortschritt.get(nid);
    if (eigen && (FORTSCHRITT_RANG[eigen.status] ?? 0) > 0) continue;
    let best = eigen;
    for (const aid of alt) {
      const r = fortschritt.get(aid);
      if (!r) continue;
      const rb = best ? (FORTSCHRITT_RANG[best.status] ?? 0) : -1, ra = FORTSCHRITT_RANG[r.status] ?? 0;
      if (ra > rb || (ra === rb && best !== fortschritt.get(nid) && Date.parse(r.sitzt_am ?? "") > Date.parse(best?.sitzt_am ?? ""))) best = r;
    }
    if (best) out.set(nid, best);
  }
  return out;
}


// ── EK: generated block question per focus concept (2026-11-21) ─────────────────────────────────────────────────────
export interface KonzeptKw { cid: string; kw: Set<string> }
/** Distinctive words of the concept found in the question (the block's `passt` guard is treffer ≥ 1). */
export const treffer = (frage: string, kw: Set<string>) => new Set((String(frage ?? "").toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).filter((w) => kw.has(w))).size;
/**
 * Generated (generiert / realitaetsnah) rows of a subtopic → focus concept they belong to. A row fitting several focus concepts
 * (sibling concepts share words) goes to the one with the MOST distinctive words; a tie keeps it for every tied concept
 * (mehrdeutig, counted). Order per concept: not given in the last session first (`zuletzt`), then more hits, then realitaetsnah
 * before generiert, then the session's type rotation (`reihe` of meta.typ: kern → transfer → verknuepfung, shifted as in the loader),
 * then id. Pure; the caller takes the first row not set today.
 */
export function erzeugtProKonzept<Q extends KandidatQ>(rows: Q[], konzepte: KonzeptKw[], reihe: string[], zuletzt: Set<string>): { proKonzept: Map<string, Q[]>; mehrdeutig: number } {
  const proKonzept = new Map<string, { q: Q; n: number }[]>(); let mehrdeutig = 0;
  for (const q of rows) {
    if (q.source !== "generiert" && q.source !== "realitaetsnah") continue;
    const t = konzepte.map((k) => ({ cid: k.cid, n: treffer(q.question_de, k.kw) }));
    const best = Math.max(0, ...t.map((x) => x.n));
    if (!best) continue;
    const sieger = t.filter((x) => x.n === best);
    if (sieger.length > 1) mehrdeutig++;
    for (const x of sieger) { const l = proKonzept.get(x.cid) ?? []; l.push({ q, n: x.n }); proKonzept.set(x.cid, l); }
  }
  const typ = (q: Q) => { const i = reihe.indexOf(String((q.meta as { typ?: unknown } | null | undefined)?.typ ?? "")); return i < 0 ? reihe.length : i; };
  const out = new Map<string, Q[]>();
  // 2026-11-21 decision: hits (distinctive words) BEFORE the source kind — a row written for the concept beats an older
  // realitätsnah row that only shares one word (fr-vocab-05).
  for (const [cid, l] of proKonzept) out.set(cid, l.sort((a, b) => Number(zuletzt.has(a.q.id ?? "")) - Number(zuletzt.has(b.q.id ?? "")) || b.n - a.n
    || Number(b.q.source === "realitaetsnah") - Number(a.q.source === "realitaetsnah") || typ(a.q) - typ(b.q)
    || String(a.q.id ?? "").localeCompare(String(b.q.id ?? ""))).map((x) => x.q));
  return { proKonzept: out, mehrdeutig };
}

// ── VF: Vertiefung Aufgabenstellung from the paper's Prüfungssimulation ──────────────────────────────────────────────
/** exam_units «fall» text (exam-sync: FALLSIMULATION / SACHVERHALT / VORBEREITUNG / ZEITPLAN (TR) / FRAGEN / KRITERIEN / NACHFRAGEN
 *  / VERBUNDENE THEMEN, each German line followed by «  TR: …») → what the candidate may see: the German case and the numbered
 *  questions (operator tag «(beschreiben)» removed). KRITERIEN, NACHFRAGEN (with «Antwort:»), ZEITPLAN and every TR line stay off
 *  the screen. null = neither a case nor a question. */
export function fallAufgabe(inhalt: string): { titel: string; text: string } | null {
  const zeilen = String(inhalt ?? "").split("\n");
  const titel = (/^FALLSIMULATION:\s*(.*)$/.exec(zeilen[0] ?? "")?.[1] ?? "").replace(/^Prüfungssimulation\s*(?:Aufgabe\s*)?\d*\s*[—–-]\s*/, "").trim();
  const KOPF = /^[A-ZÄÖÜ][A-ZÄÖÜ -]+(?:\([^)]*\))?:/;
  const sach: string[] = [], fragen: string[] = [];
  let teil: "" | "sach" | "fragen" = "";
  for (const z of zeilen) {
    if (/^SACHVERHALT\b[^:]*:/.test(z)) { teil = "sach"; continue; }
    if (/^FRAGEN\b[^:]*:/.test(z)) { teil = "fragen"; continue; }
    if (KOPF.test(z)) { teil = ""; continue; }
    if (/^\s+TR:/.test(z) || !z.trim()) continue;
    if (teil === "sach") { if (/^\s/.test(z)) continue; sach.push(z.trim()); }
    else if (teil === "fragen") { if (!/^\d+\.\s/.test(z)) { teil = ""; continue; } fragen.push(z.trim().replace(/^(\d+\.)\s*\([\p{L}-]+\)\s*/u, "$1 ")); }
  }
  if (!sach.length && !fragen.length) return null;
  return { titel, text: [...sach, ...fragen].join("\n") };
}
/** VF: which «fall» row a Vertiefung session without a package shows. Own subtopic first; else the nearest subtopic number of the
 *  same theme (vert-ar-03 → vert-ar-02 / -04; tie → the lower); within the chosen subtopic rotated by day. Rows of another theme
 *  never count. null = nothing fitting. */
export function vertFallWahl<R extends { id: string; subtopic_id: string; inhalt: string }>(rows: R[], subtopicId: string, tag: number): R | null {
  const m = /^(vert-[a-z]+)-(\d+)$/.exec(subtopicId);
  if (!m) return null;
  const nr = (s: string) => Number(/-(\d+)$/.exec(s)?.[1] ?? NaN);
  const ok = rows.filter((r) => r.subtopic_id.startsWith(`${m[1]}-`) && Number.isFinite(nr(r.subtopic_id)) && fallAufgabe(r.inhalt));
  if (!ok.length) return null;
  const n0 = Number(m[2]);
  const bester = [...new Set(ok.map((r) => r.subtopic_id))].sort((a, b) => Math.abs(nr(a) - n0) - Math.abs(nr(b) - n0) || nr(a) - nr(b))[0];
  const kand = ok.filter((r) => r.subtopic_id === bester).sort((a, b) => (a.id < b.id ? -1 : 1));
  return kand[((tag % kand.length) + kand.length) % kand.length];
}

// ── FA: written-form residue in a spoken real task ───────────────────────────────────────────────────────────────────
/** FA (2026-11-22): the three residue forms measured on the live pool (sbfi_aufgabe + sbfi, 3367 questions): a point figure standing
 *  alone before an imperative «… Sie» (6 tasks), «Kurzformulierungen/Stichworte» + empty answer labels (1), a trailing chain of ≥ 2
 *  empty labels (5), the table export residue «missing value» (58) and a trailing page footer «32.5 Punkte 11. Genetik» (46).
 *  Works on the one-line text (whitespace already collapsed); anything else stays as it is. */
export function formArtikTemiz(text: string): string {
  return String(text ?? "")
    .replace(/(?<=[.?!:)] )\d{1,2} (?=[A-ZÄÖÜ][a-zäöüß]+ Sie\b)/gu, "")
    .replace(/\s*\b(?:Kurzformulierung(?:en)?|Stichworte?)(?: [\p{L}][\p{L}-]{1,30}:){2,}/gu, "")
    .replace(/(?:\s*\bmissing value\b)+/gu, "")
    .replace(/\s+\d{1,2}(?:[.,]5)? Punkte \d{1,2}\. [\p{L}][\p{L} ,-]{1,40}$/u, "")
    .replace(/(?<=:)(?: [\p{L}][\p{L}.-]{0,30}:)+\s*$/u, "") // keeps the first label («… und E:»), drops the empty ones after it
    .trim();
}
export const FORM_ARTIK_QUELLEN = new Set(["sbfi_aufgabe", "sbfi"]);


// ── DALGA 6: tanim-vertiefung as a spoken Punkt ───────────────────────────────────────────────────────────────────────
/** exam-sync (DALGA5_BIRIM=1) split units: «<concept>:tanim-vertiefung» (spoken) and «<concept>:vor-vertiefung» (screen / Lernheft only). */
export const istVertiefungId = (id: string) => /:(tanim|vor)-vertiefung$/.test(id);
export const istTanimVertiefungId = (id: string) => /:tanim-vertiefung$/.test(id);
/** At most this many spoken Vertiefung Punkte per session (each adds ~3–5 minutes). */
export const VERTIEFUNG_MAX = 2;
const VERT_FERTIG = new Set(["sitzt", "gefestigt"]);
/**
 * Plans «tanim-vertiefung» units as SPOKEN Punkte (rolle «vertiefung», art «vertiefung», no Stufe-III gate). Pure — the caller
 * (ladeEinheitenplan) passes the already built plan and the units it took out of the ordinary pool.
 * A concept qualifies when its Prüfungsblock (kern) is in the same session (`kernKonzepte` = blockEinheit keys) and its vertiefung has not sat, and
 *  - class 0 (neu): its definition «<cid>:tanim» is in today's plan as «neu» → the Punkt goes RIGHT AFTER that definition; or
 *  - class 1 (studied): its tanim is planned as Wiederholung / not in the plan at all (reached via its kern block) and its tanim OR kern progress is
 *    not sitzt/gefestigt (unsicher or offen — the 900321ea case) → the Punkt goes BEFORE the concept's first Punkt of the session (at the end of the plan if
 *    the concept has none; its Prüfungsblock then follows it).
 * At most `max` per session: class 0 first, then class 1, each in plan order. Twins (`ersetzt`: older → newer concept): one per twin group per session,
 * none when the older twin's one already sat. Identical copied text of another concept is planned once. Nothing is remembered between sessions: a
 * vertiefung that closed «offen» (never written) or was skipped is simply offered again under the same conditions. «vor-vertiefung» is never planned.
 * No candidate units = the plan is returned unchanged (same array).
 */
export function vertiefungEinplanen<P extends { u: { id: string; concept_id: string; inhalt?: string | null }; rolle: string }>(
  plan: P[], vert: P["u"][], opt: { status: (id: string) => string; kernKonzepte: ReadonlySet<string>; ersetzt?: ReadonlyMap<string, string>; max?: number; vorhandeneAlte?: P["u"][] },
): (P | { u: P["u"]; rolle: "vertiefung" })[] {
  const max = opt.max ?? VERTIEFUNG_MAX;
  const kand = vert.filter((v) => istTanimVertiefungId(v.id));
  if (!kand.length || max <= 0) return plan;
  const byId = new Map(kand.map((v) => [v.id, v]));
  const ersetzt = opt.ersetzt ?? new Map<string, string>();
  const gruppe = (cid: string) => ersetzt.get(cid) ?? cid;
  const fertig = (id: string) => VERT_FERTIG.has(opt.status(id));
  // an older twin's vertiefung that already sat covers the whole twin group (once, ever)
  const gruppeFertig = new Set<string>();
  for (const a of opt.vorhandeneAlte ?? []) if (istTanimVertiefungId(a.id) && fertig(a.id)) gruppeFertig.add(gruppe(a.concept_id));
  const norm = (t?: string | null) => String(t ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  // candidates in plan order, class 0 before class 1
  const konzepte: string[] = [];
  for (const p of plan) if (!konzepte.includes(p.u.concept_id)) konzepte.push(p.u.concept_id);
  for (const c of opt.kernKonzepte) if (!konzepte.includes(c)) konzepte.push(c);
  const cands: { cid: string; v: P["u"]; klasse: 0 | 1 }[] = [];
  for (const cid of konzepte) {
    const v = byId.get(`${cid}:tanim-vertiefung`);
    if (!v || !opt.kernKonzepte.has(cid) || fertig(v.id)) continue;
    const tanim = plan.find((p) => p.u.id === `${cid}:tanim`);
    if (tanim?.rolle === "neu") { cands.push({ cid, v, klasse: 0 }); continue; }
    if (tanim && tanim.rolle !== "wiederholung") continue; // e.g. Grundlage: not this concept's own session work
    if (!fertig(`${cid}:tanim`) || !fertig(`${cid}:kern`)) cands.push({ cid, v, klasse: 1 });
  }
  const gewaehlt: typeof cands = [];
  const gruppenHeute = new Set<string>(), texte = new Set<string>();
  for (const c of [...cands.filter((x) => x.klasse === 0), ...cands.filter((x) => x.klasse === 1)]) {
    if (gewaehlt.length >= max) break;
    const g = gruppe(c.cid);
    if (gruppenHeute.has(g) || gruppeFertig.has(g) || texte.has(norm(c.v.inhalt))) continue;
    gruppenHeute.add(g); texte.add(norm(c.v.inhalt)); gewaehlt.push(c);
  }
  if (!gewaehlt.length) return plan;
  const nach = new Map(gewaehlt.filter((c) => c.klasse === 0).map((c) => [`${c.cid}:tanim`, c.v]));
  const vor = new Map(gewaehlt.filter((c) => c.klasse === 1).map((c) => [c.cid, c.v]));
  const out: (P | { u: P["u"]; rolle: "vertiefung" })[] = [];
  const eingefuegt = new Set<string>();
  for (const p of plan) {
    const vv = vor.get(p.u.concept_id);
    if (vv && !eingefuegt.has(p.u.concept_id)) { eingefuegt.add(p.u.concept_id); out.push({ u: vv, rolle: "vertiefung" }); }
    out.push(p);
    const na = nach.get(p.u.id);
    if (na) out.push({ u: na, rolle: "vertiefung" });
  }
  for (const [cid, vv] of vor) if (!eingefuegt.has(cid)) out.push({ u: vv, rolle: "vertiefung" }); // concept without a Punkt today: its block follows this one
  return out;
}

/* ---------- long id lists ---------- */
/** PostgREST puts `.in()` ids into the URL. Measured 2026-12-15: from the edge runtime a URL of ≈18 000 characters and more fails, and the
 *  code read only `data` → the WHOLE stored progress looked empty and big subtopics (chem-atom-01, chem-bond-01, gesch-usa-01) started
 *  from zero in every session; 14 400 characters still worked. 80 unit ids ≈ 3 500 characters. */
export const IN_STUECK = 80;
// deno-lint-ignore no-explicit-any
export async function inStuecken<T>(ids: string[], abfrage: (teil: string[]) => PromiseLike<{ data: any; error?: any }>, was: string, n = IN_STUECK): Promise<T[]> {
  const eindeutig = [...new Set(ids)], teile: string[][] = [];
  for (let i = 0; i < eindeutig.length; i += n) teile.push(eindeutig.slice(i, i + n));
  const lesen = async (teil: string[]) => {
    for (let v = 0; v < 2; v++) {
      const { data, error } = await abfrage(teil);
      if (!error) return (data ?? []) as T[];
      console.error(`${was}: Abfrage fehlgeschlagen (${teil.length} Ids, Versuch ${v + 1}):`, error?.message ?? error);
    }
    return [] as T[];
  };
  return (await Promise.all(teile.map(lesen))).flat();
}
