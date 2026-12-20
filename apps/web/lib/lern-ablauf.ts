// LERN-ABLAUF — screen-driven Lernen flow gates, extracted from app/call/page.tsx (2026-11-20, Kademe 1).
// Pure module: no React, no fetch, no Date.now(); the only import is the pure Regie-text filter (./regie-text.ts, dalga3). The page owns UI, connection and transcript; it passes
// the clock, the Prüfer call and side-effect callbacks in. Behaviour is the page's behaviour verbatim — the replay test
// (tests/lern-ablauf.test.ts, fixture session 07a32c1e) reproduces the 20 recorded unit results with these constants.
// The comments in Turkish are the original design notes moved here with the code.

import { ohneRegieText } from "./regie-text.ts";
import { duForm, punktFragenDu } from "./du-form.ts";
import { type AntwortBefund, blockBesprechung } from "./antwort-check.ts";

/* Kademe 2 contract (BRIF-KADEME2-ORTAK): session-start may add zeichnen / frageTyp / quelleRef — all optional; absent = old behaviour. */
export type LernPunkt = { nr: number; von: number; unitId: string; art: string; titel: string; text: string; visualId: string | null; visualTitel?: string | null; rolle: string; orig?: number;
  /** B3: drawing step («Zeichne das Energiediagramm …») — the screen shows it; the Punkt does not close before it is done */
  zeichnen?: string | null;
  /** data/soru-tipi-taksonomisi.json id of the block question */
  frageTyp?: string | null;
  /** source_ref of the real exam question (sbfi_aufgabe / eth) — history is kept by source_ref, not uuid */
  quelleRef?: string | null;
  /** DALGA 1 (edge REGELN_EDGE.langStufen): word target of this kern / Prüfungsblock Punkt (250 → 400 → 550); absent = 550 */
  langMin?: number;
  /** DALGA 1 · D2 (edge leiterFeld): the concept's ladder ids with AFB level, incl. the Tagespaket fragetypen; first Punkt only */
  leiter?: { id: string; afb: string; frage: string }[] };
export type UnitResult = { unitId: string; nr: number; status: string; grund?: string; at: number; stufe?: string; frage_id?: string[]; art?: string; quelle_ref?: string; frage_typ?: string;
  /** DALGA 1 · D1 (REGELN.vorZeitOffen): time and content as separate fields — zeit (the screen's clock closed it), spaeter (an
   *  Einstieg postponed to the end), mit_hilfe, pruefer (the Prüfer's verdict at the close), lang_ziel/woerter (Langantwort stage) */
  zeit?: boolean; spaeter?: boolean; mit_hilfe?: boolean; nicht_verstanden?: boolean; pruefer?: string | null; lang_ziel?: number; woerter?: number };
export type PunktArgs = { status?: string; letzte_antwort_ohne_korrektur_richtig?: boolean; hilfe_gebraucht?: boolean; stufe?: string; frage_id?: string[]; eigenes_beispiel?: boolean };
export type PrueferEingabe = { unitId: string; art: string; titel: string; inhalt: string; erwartet: string; antworten: string[]; fragen: string[]; lehrerVorher: string; punktFehler: string[] };
export type PrueferUrteil = { urteil: string; grund: string } | null;
/** Context note for the model (sendContext). respond=true triggers a model turn. */
export type Notiz = { text: string; respond?: boolean };

/* REGELN — the Kademe 1 changes (2026-11-20) are switchable so the replay test can still run the recorded session with the
   rules it actually ran under (REGELN_ALT) next to the new ones (REGELN). The page uses REGELN. */
export type Regeln = {
  /** D1: a technically failed Prüfer-Check («nicht möglich») is NOT a rejection; at most PRUEFER_AUSFALL_MAX per Punkt, then «unsicher». */
  prueferAusfallZaehltNicht: boolean;
  /** D1: rejection counters (gate, ABG_MAX, Prüfer failures, time) belong to the Punkt (unit + round), not to its showing —
   *  showing the same Punkt again (a deferred Einstieg at the end of the plan) does not reset them. A Nochmal round is a new Punkt. */
  zaehlerProPunkt: boolean;
  /** A1 (Suat KARAR 1, 2026-11-20): an «Einstieg» (art vor) gets at most `ablehnungen` rejections or `minuten` on screen, then
   *  it closes «unsicher · später» (NOT sitzt — «anlamadım → geçme» stays, it is only postponed) and comes back once at the END
   *  of the plan, not two Punkte later (so it cannot come back to back and eat the Prüfungsblock). null = old behaviour. */
  vorDeckel: { ablehnungen: number; minuten: number } | null;
  /** A2 (2026-11-20): the n-th Prüfungsblock starts at the latest at minute `minuten[n]` (first ≤ 15) — checked when a Punkt
   *  closes, on the 60 s tick and when punkt_abschliessen is rejected. null = old rule (once, BLOCK_ZWANG_MIN, only on close). */
  blockZwang: { minuten: [number, ...number[]] } | null;
  /** A4a/b (Suat KARAR 2, 2026-11-20): the Prüfer also checks a Punkt that closes «unsicher» and the end of the Prüfungssimulation;
   *  «teilweise»/«falsch» → a NEUTRAL «Richtig ist: …» card on screen (the unit's ERWARTET — no red, no score, no number) and he
   *  says the correct sentence once. That repetition is not counted as an answer of the next Punkt. */
  richtigIstKarte: boolean;
  /** 2026-11-20: no Punkt reminders («über Zeit», «ruf punkt_abschliessen auf») once the Prüfungssimulation runs — 07a32c1e got
   *  «Punkt 8 über Zeit» and the 4-minute reminder for Punkt 8 in the middle of the simulation. */
  keinePunktNotizInSim: boolean;
  /** A8 (2026-11-20): the closing summary may name ONLY what the screen recorded (07a32c1e: «die Temperaturabhängigkeit sitzt» —
   *  never worked on). The end hints and the simulation start carry the list «Nenne NUR: …». */
  abschlussListe: boolean;
  /** A5 (2026-11-20, Kademe 2): MAX answered his own question in the same turn, gave the solution after his answer, or he answered
   *  only after MAX's 2nd hint/correction → this showing of the Punkt cannot close «sitzt»: a sitzt claim closes «unsicher · mit
   *  Hilfe» (no further rejection round) and the Punkt comes back (Nochmal). The Prüfer-reject hint no longer asks MAX to supply
   *  the missing part himself (07a32c1e line 94: «ergänze das Fehlende kurz» → MAX said the answer). */
  mitHilfe: boolean;
  /** A5 part 2: the n-th hint/correction turn (KORREKTUR/KORREKTUR_ABER at the start of a MAX turn after his answer) in one showing
   *  → «mit Hilfe». null = off. 07a32c1e replay: fires in 1 of 7 showings (the 12-min Einstieg with 9 correction turns). */
  mitHilfeHinweise: number | null;
  /** A7 (2026-11-20): Satzbau-Coach cycles are counted on screen (MAX's model sentence / «say it now» + his next turn). Fewer than
   *  SATZBAU_SOLL → one Regie note before the simulation (minute SATZBAU_NOTIZ_MIN) and sitzung_abschliessen is refused ONCE
   *  (lib/abschluss.ts); never a trap: the second call or minute SATZBAU_KACIS_MIN passes. 07a32c1e: 0 cycles in 51 min. */
  satzbau: boolean;
  /** A9 (2026-11-20): (a) a Prüfungsblock that starts on a connection older than BLOCK_RELAY_AB_MS gets a fresh connection FIRST
   *  (page: hold sentence → relay → block text on the new connection), so the 8-min relay does not split the block;
   *  (b) «Ich höre dich nicht» stops the Punkt clock until his next turn (sound back), at most HOER_PAUSE_MAX_MS. */
  blockRelay: boolean;
  hoerPause: boolean;
  /** K1 leftover (a) (2026-11-20): the FIRST block waits until one begriff/schritt Punkt of its own concept closed — at minute
   *  minuten[0] the screen goes to that Punkt instead (Einstiege are cut) — but starts at the latest at `spaetestensMin` (kern ≥ 1
   *  every session). Concept = unitId before «:». A concept without begriff/schritt before its block: no wait. */
  blockNachFokus: { spaetestensMin: number } | null;
  /** K1 leftover (b): the simulation also starts from a REJECTED punkt_abschliessen after SIM_AB_MIN, and from the tick at `abMin`
   *  (the Punkt on screen closes «unsicher · Zeit», untouched → no row). Before, only an accepted close could start it. */
  simZwang: { abMin: number } | null;
  /** K1 leftover (c): the first turn after a «Richtig ist» card is discarded only when it repeats the card (word overlap); a real
   *  answer to the next Punkt counts. Before, it was discarded unconditionally. */
  karteVergleich: boolean;
  /** Kademe 2 contract B3 (web): a Punkt with `zeichnen` shows «Zeichne auf Papier — dann beschreibe»; punkt_abschliessen is not
   *  accepted before the step is done (he says «fertig», the button, or ZEICHNEN_MAX_MS) — not a rejection; «weiter» and the
   *  screen's time closes are not stopped. */
  zeichnen: boolean;
  /** ÇK (2026-11-21, edge REGELN_EDGE.ciftKavram): progress counters on the server screens (/api/exam/fortschritt, exam-plan
   *  kalanBirim, prognose einheiten, /exam/[subject]) drop the older twin's Lernen units and read the newer twin's units with the
   *  edge's zwillingsStatus (lib/ikiz-ilerleme.ts). false = old counts (both twins). Not used by the Lernen flow itself. */
  ciftKavram: boolean;
  /** UYUM (a) (2026-11-22, audit UYUM-DENETIMI H4; 07a32c1e Punkt 6 closed «unsicher · Langantwort ≈ 58 Wörter» without a second
   *  attempt): in a kern/Prüfungsblock Punkt whose longest stretch is below LANG_MIN_WOERTER, a close that is NOT a passing «sitzt»
   *  (an «unsicher» claim, or «sitzt» behind a closed gate) is refused up to `langPflicht` times per Punkt (rows «langantwort_kurz»
   *  since the Punkt was first shown, the old sitzt rejection included) with the instruction to ask the Langantwort-Frage ALONE and
   *  extend with one Nachfrage; after that it closes «unsicher» as before. Exempt: «weiter», ABG_MAX, Wiederholungsstopp. The
   *  screen's time closes (minutenTick) do not go through punkt_abschliessen and are not affected. null = old behaviour. */
  langPflicht: number | null;
  /** UYUM (a): MAX asks two questions/tasks in one turn (07a32c1e Punkt 6: Prüfungsfrage + Langantwort-Frage in one breath) → in a
   *  kern/Prüfungsblock Punkt one screen marker + Regie note per showing: wait for his answer, then the second question alone. */
  eineFrage: boolean;
  /** UYUM (b) (audit H5): «nicht verstanden» only as a SHORT STANDALONE statement (nichtVerstandenKurz) — 07a32c1e's four triggers
   *  were all inside content answers («Eiweiß kann man nichts», «… also ich weiß nicht das Antwort von zweite Frage»). A gap named
   *  inside a content answer gets a lighter «Lücke» note (REGELN.luecke). */
  nvKurz: boolean;
  /** UYUM (b): after a «nicht verstanden» (not in kern/Prüfungsblock — there the Prüfer does not teach) the screen counts the
   *  explaining words of MAX's following turns (erklaerWoerter, summed — small steps with a mini-question each are fine) until
   *  NV_ERKLAER_WOERTER; a turn that adds fewer than NV_SCHRITT_MIN (only evaluation + new question) gets a marker (≤ NV_MAHNUNG_MAX
   *  notes); punkt_abschliessen is refused meanwhile (bounded by the gate counter like the other «nicht verstanden» refusals).
   *  A5 «Lösung vorgesagt» is not raised for an explaining turn while the re-explanation is due and reminders remain. */
  nvErklaerPflicht: boolean;
  /** UYUM (b): a gap named inside a content answer («… aber ich weiß momentan nicht mehr, was …») → a light «Lücke» note (no gate);
   *  not in kern/Prüfungsblock Punkte (there MAX must not step in — it would break the Langantwort). */
  luecke: boolean;
  /** 2026-11-27 (Suat: «soru sorması UZH/ETH/SBFI gibi değil, genel terimlerin anlamlarını soruyor»; 5 oturumda paketin III sorusu
   *  0–1/oturum, 91c82897 paket yüklüyken 1/7): a teaching Punkt (not «vor», not Wiederholung) with a FRAGENLEITER may not close
   *  «unsicher» before one Stufe-III question was asked (frage_id of a III rung). Refused once per Punkt — then «unsicher» as before
   *  (no loop). Exempt: «weiter», ABG_MAX, Wiederholungsstopp, the screen's time close. «sitzt» already needs III. false = old. */
  iiiPflicht: boolean;
  /** DALGA 1 · D1 (2026-12-01, TESHIS K1 / FAZ-A §0.3): the screen's 6-minute close of an Einstieg writes status «offen» with grund
   *  «zeit» (marker «offen · später · Zeit») — not «unsicher»; it still comes back once at the end of the plan. Every close row carries
   *  zeit / spaeter / mit_hilfe / pruefer as separate fields (before, a «mit Hilfe» Einstieg was written grund «spaeter»). */
  vorZeitOffen: boolean;
  /** DALGA 1 · D2 (TESHIS K2): the III requirement is per CONCEPT per session — once a III rung of the concept was asked (any Punkt of
   *  that concept today), its later Punkte need no new one; the ladder also knows the edge's LernPunkt.leiter (fragetypen ids); the
   *  refusal names a not-yet-asked III rung by id. false = per Punkt as on 27.11. */
  iiiProKonzept: boolean;
  /** DALGA 1 · D13 (Suat 2026-12-01): after «mit Hilfe» a sitzt claim is refused ONCE with «ask ONE NEW question, unaided»; during that
   *  round any hint/correction or the same question again keeps it «mit Hilfe»; a correct unaided answer (all other gates) closes «sitzt».
   *  false = A5 (unsicher · mit Hilfe at once). */
  mitHilfeNeueFrage: boolean;
  /** DALGA 1 (Suat 2026-12-01): graduated Langantwort — the Punkt's langMin (250/400/550) replaces 550 in the gates and in the Prüfer's
   *  ERWARTET line. false = 550 always. */
  langStufen: boolean;
  /** DALGA 1 · D7: quelle_ref / frage_typ on EVERY row of the Punkt (rejections too) and the refs of shown Punkte in L.gezeigtRefs
   *  (page → session-end → metrics.exam_gezeigt_refs). false = only the closing row carries them. */
  quelleAlleZeilen: boolean;
  /** DALGA 1b · D5: repetition stopper at the FIRST repeat (note at the 2nd asking, STOPP at the 3rd — relay-devir.wiederholungStufe)
   *  and the relay carries MAX's last 3 questions as «schon gestellt». false = note at 3, STOPP at 4, no list. */
  wiederholungFrueh: boolean;
  /** DALGA 2 round 2 (MAX-SIM S071): a question of an EARLIER session is answered by an immediate «ask another one» note that makes MAX speak again
   *  (respond:true) instead of a note that rides along with the next turn. Optional/off until measured. */
  wiederholungSofort?: boolean;
  /** DALGA 5 (2026-12-13, session 900321ea — Suat hung up after 25 min). Optional, so REGELN_ALT / REGELN_VOR_DALGA1 replay as before:
   *  (a) a «Richtig ist» card he read aloud does not count as Langantwort (words of the discarded turn are taken back);
   *  (b) no card when the next Punkt is a Prüfungsblock (the card = the block's Musterantwort; he read it as his «answer»);
   *  (c) after a Wiederholungsstopp note in this Punkt the «Noch nicht aufgeben … Erklär es ANDERS» gate lets «unsicher» through
   *      (the note offers punkt_abschliessen; the gate refused it twice → deadlock → replay), and never in a Prüfungsblock;
   *  (d) the Einstieg cap waits while he is mid-answer (≤ VOR_GNADE_MS), so his answer stays in its Punkt. */
  dalga5?: boolean;
  /** DALGA 7 (2026-12-15, session e014a94d — 22 of 37 minutes in ONE Prüfungsblock, 28 questions): a full block closes (no «nicht
   *  verstanden» refusal in a block; the screen closes it itself), skipped Punkte come right after the block instead of «next time», the
   *  re-queued Einstieg of a concept whose block is done is dropped, a Vertiefung with help is not «sitzt», no close while MAX's own question
   *  is unanswered, Lernen questions in the du form. */
  dalga7?: boolean;
};
export const REGELN_ALT: Regeln = { prueferAusfallZaehltNicht: false, zaehlerProPunkt: false, vorDeckel: null, blockZwang: null, richtigIstKarte: false, keinePunktNotizInSim: false, abschlussListe: false, mitHilfe: false, mitHilfeHinweise: null, satzbau: false, blockRelay: false, hoerPause: false, blockNachFokus: null, simZwang: null, karteVergleich: false, zeichnen: false, ciftKavram: false, langPflicht: null, eineFrage: false, nvKurz: false, nvErklaerPflicht: false, luecke: false, iiiPflicht: false,
  vorZeitOffen: false, iiiProKonzept: false, mitHilfeNeueFrage: false, langStufen: false, quelleAlleZeilen: false, wiederholungFrueh: false };
/** The rules as deployed at 108fc09 (before DALGA 1) — rollback value and the replay value of the tests written before it. */
export const REGELN_VOR_DALGA1: Regeln = { prueferAusfallZaehltNicht: true, zaehlerProPunkt: true, vorDeckel: { ablehnungen: 2, minuten: 6 }, blockZwang: { minuten: [15, 32] }, richtigIstKarte: true, keinePunktNotizInSim: true, abschlussListe: true, mitHilfe: true, mitHilfeHinweise: 2, satzbau: true, blockRelay: true, hoerPause: true,
  // 20 = 15 + one begriff Punkt: 07a32c1e ≈ 47 s per exchange (65 answers / 51 min), «unsicher» needs 4 answers ≈ 3.1 min, «sitzt» 3
  // + Prüfer ≈ 2.5–4 min; worst case 3 Einstiege × 6-min cap = 18 min leaves ~2 min (then the begriff closes «unsicher · Zeit»).
  blockNachFokus: { spaetestensMin: 20 }, simZwang: { abMin: 47 }, karteVergleich: true, zeichnen: true, ciftKavram: true, // 32 = BLOCK_ZWANG_MIN (second block, unchanged)
  langPflicht: 1, eineFrage: true, nvKurz: true, nvErklaerPflicht: true, luecke: true, iiiPflicht: true,
  vorZeitOffen: false, iiiProKonzept: false, mitHilfeNeueFrage: false, langStufen: false, quelleAlleZeilen: false, wiederholungFrueh: false };
export const REGELN_VOR_DALGA5: Regeln = { ...REGELN_VOR_DALGA1, vorZeitOffen: true, iiiProKonzept: true, mitHilfeNeueFrage: true, langStufen: true, quelleAlleZeilen: true, wiederholungFrueh: true };
export const REGELN_VOR_DALGA7: Regeln = { ...REGELN_VOR_DALGA5, dalga5: true };
export const REGELN: Regeln = { ...REGELN_VOR_DALGA7, dalga7: true };
/** DALGA 7: the block's hard cap; the time the screen waits for punkt_abschliessen once the block is full; first block of a plan with ONE
 *  block (e014a94d: the block at minute 15 cut the only concept after 3 of 5 Punkte); longest wait for his answer to an open question. */
export const BLOCK_MAX_MIN = 14, BLOCK_VOLL_WARTE_MS = 40_000, EIN_BLOCK_AB_MIN = 20, OFFENE_FRAGE_GNADE_MS = 90_000;
/** DALGA 6: closing phrase of a Vertiefung Punkt (MAX announcing the end or the next topic); caps: his answers / minutes on screen. */
export const VERT_SCHLUSS = /\b(diesen|den|das)\s+(punkt\s+)?(vertieft|abgeschlossen)\b|\bweiter\s+geht\s*(?:'s|es)\s+mit\b|\bkommen\s+wir\s+(jetzt\s+)?zu(r|m)?\b/i;
export const VERT_MAX_ANTWORTEN = 6, VERT_MAX_MIN = 6;
/** DALGA 5 (d): longest wait of the Einstieg cap for his running answer / an open question. */
export const VOR_GNADE_MS = 90_000;
/** Identity of a Punkt for its counters: the unit, and whether this is its Nochmal round. */
export const punktSchluessel = (p: LernPunkt) => `${p.unitId}${p.titel.startsWith("Nochmal: ") ? "#nochmal" : ""}`;
type Zaehler = { gate: number; ausfall: number; erstAt: number; msVorher: number };
export const PRUEFER_AUSFALL_MAX = 2;

/* HARD CAP (2026-10-27, uzh-a4): ≥ ABG_MAX Ablehnungen dieses Punkts → «unsicher». */
export const ABG_MAX = 4;
/* PRÜFUNGSSIMULATION / BLOK ZORLAMASI (2026-10-20, 2026-10-23). */
export const SIM_AB_MIN = 42, SIM_HINWEIS_MIN = 45, BLOCK_ZWANG_MIN = 32;
export const LANG_MIN_WOERTER_DE = 550; // Suat 2026-10-11: 4–5 dk ≈ 550 kelime KESİNTİSİZ (~130 kelime/dk)

// İnceleme 2026-10-10: «Aber du hast … vertauscht» büyük harfle kaçıyordu; «Falsch», «Moment», «Eigentlich» yoktu;
// «halt» «Halten wir fest»i yakalıyordu. Ölçü: tools/max-davranis e2e dökümleri (3–6) — gerçek düzeltmelerin hepsi.
export const KORREKTUR_ABER = /\b(aber|doch|allerdings|nur)\b.{0,70}\b(nicht|vertauscht|verwechselt|falsch|sondern|umgekehrt)\b|[.!?]\s+(aber|allerdings|nur)\b/i;
export const KORREKTUR = /^\W*(fast\b|nicht ganz|nein\b|falsch\b|vorsicht\b|achtung\b|moment\b|stopp\b|halt\b|eher nicht|eigentlich nicht|leider\b|knapp daneben|beinahe\b|ganz so einfach|das ist (so )?nicht (ganz )?(richtig|korrekt)|da (hast|musst|muss) (du|ich)|du hast .{0,40}(vertauscht|verwechselt)|(das )?stimmt (so )?nicht|da (stimmt|fehlt)|(aber|allerdings)\b)/i;
// «ANLAMADIM» KAPISI (2026-10-11; 2026-10-14 «Ich weiß eigentlich nichts», «Ich weiß nur so viel»).
export const NICHT_VERSTANDEN = /(nicht verstanden|versteh\w* (ich )?(das |es )?nicht|keine (ahnung|idee)|wei(ß|ss) (ich )?(\w+ ){0,2}(nicht|nichts)\b|wei(ß|ss) (ich )?nur (so )?(viel|wenig)|kapier\w* (ich )?nicht|nicht klar|noch ?mal erkl|einfacher erkl|anlamad|bilmiyorum|kafam karış)/i;
/* UYUM (b) (2026-11-22). NICHT_VERSTANDEN above stays as it is (REGELN_ALT replay; page.tsx Lob check). With REGELN.nvKurz the
   trigger is nichtVerstandenKurz: the phrase must stand in a SHORT sentence of its own (≤ NV_SATZ_MAX words, the «weiß» anchored
   with a left word boundary — «Eiweiß kann man nichts» no longer matches), and the rest of his turn may carry at most
   NV_INHALT_MAX words of content (questions do not count — «Ich verstehe das nicht. Was ist eine Peptidbindung?» still triggers).
   07a32c1e: 0 of its 4 triggers fire (all four were content answers). A sentence without end punctuation counts only when the
   turn is complete (`fertig`, checked when MAX's turn starts). */
export const NV_STRIKT = /(nicht verstanden|versteh\w* (ich )?(das |es )?nicht|keine (ahnung|idee)|(?<![\p{L}])wei(ß|ss) (ich )?(\w+ ){0,2}(nicht|nichts)\b|(?<![\p{L}])wei(ß|ss) (ich )?nur (so )?(viel|wenig)|kapier\w* (ich )?nicht|nicht klar|noch ?mal erkl|einfacher erkl|anlamad|bilmiyorum|kafam karış)/iu;
export const NV_SATZ_MAX = 10, NV_INHALT_MAX = 8;
const woerterVon = (s: string) => s.split(/\s+/).filter(Boolean).length;
const saetzeVon = (s: string) => s.replace(/\s+/g, " ").trim().split(/(?<=[.!?…])\s+/).filter(Boolean);
export function nichtVerstandenKurz(turn: string, fertig: boolean): boolean {
  const s = saetzeVon(turn);
  let treffer = false, inhalt = 0;
  s.forEach((x, i) => {
    const abgeschlossen = /[.!?…]["»”)]?$/.test(x) || (fertig && i === s.length - 1);
    if (abgeschlossen && woerterVon(x) <= NV_SATZ_MAX && NV_STRIKT.test(x)) treffer = true;
    else if (!/\?["»”)]?$/.test(x) && !NV_STRIKT.test(x)) inhalt += woerterVon(x.replace(/^\W*(?:(?:also|ja|nein|ähm|äh|hm|mhm|okay|ok|sorry|entschuldigung)\W+)+/i, ""));
  });
  return treffer && inhalt <= NV_INHALT_MAX;
}
/** A gap named INSIDE a content answer («… aber ich weiß momentan nicht mehr, was die Bindungen heissen»): not «nicht verstanden»
 *  for the whole Punkt — MAX helps with exactly this gap (no gate). */
export const LUECKE = /(?<![\p{L}])wei(?:ß|ss) (?:ich )?(?:\w+ ){0,2}(?:nicht|nichts)\b|\bfällt mir (?:\w+ ){0,2}nicht (?:mehr )?ein\b|\bkeine (?:ahnung|idee)\b/iu;
export const LUECKE_MIN_WOERTER = 15;
/** UYUM (b): did this MAX turn re-explain? Counts the words of declarative sentences that are neither an evaluation of his answer
 *  («Mhm, du hast richtig beschrieben, dass …») nor a question/task; ≥ NV_ERKLAER_WOERTER → re-explained. 07a32c1e: the three
 *  MAX turns after its triggers 1–3 (evaluation + new question) score below it. */
export const NV_ERKLAER_WOERTER = 40, NV_SCHRITT_MIN = 15;
const BEWERTUNG = /^(?:du hast|sie haben|deine?\b|ihre?\b|das (?:ist|war|stimmt)|genau|richtig|stimmt|korrekt)\b[^.!?]{0,160}\b(?:richtig|korrekt|genau|gut|treffend|beschrieben|erklärt|gesagt|stimmt)\b/i;
export function neuErklaert(turn: string): boolean { return erklaerWoerter(turn) >= NV_ERKLAER_WOERTER; }
export function erklaerWoerter(turn: string): number {
  let n = 0;
  for (const x of saetzeVon(turn)) {
    if (/\?["»”)]?$/.test(x)) continue;
    const s0 = x.replace(/^\W*(?:(?:mhm|hm|okay|ok|gut|ja|also|genau|richtig|prima|super|kein problem)\W+)+/i, "");
    if (woerterVon(s0) <= 2 || BEWERTUNG.test(s0) || AUFTRAG.test(s0)) continue;
    n += woerterVon(s0);
  }
  return n;
}
export const NV_MAHNUNG_MAX = 2;
export const NV_NICHT_ERKLAERT_NOTIZ = "(Regie-Notiz, nicht vorlesen: Er hatte gesagt, dass er es NICHT versteht — und du hast eben NICHT neu erklärt, sondern bewertet und eine neue Frage gestellt (Bildschirm). Nach seiner jetzigen Antwort: ZUERST denselben Inhalt neu erklären — einfacher und anders, ein Bild aus seinem Alltag, Schritt für Schritt (jeder Schritt zwei, drei Sätze, dann eine Mini-Frage), kein Lob davor, keine neue Frage zu etwas anderem. Der Punkt schliesst nicht, bevor das geschehen ist.)";
/* UYUM (a): questions/tasks in one MAX turn. A question = a sentence ending in «?» with ≥ 4 words; a task = a sentence that starts
   with an exam imperative («Erklären Sie …», «Erzählen Sie mir …», «Nenn mir …»), not «Erzählen Sie ruhig weiter». A sentence that
   starts as a task and ends as a question counts twice («Nenn mir … und dann direkt noch die Frage: Was ist …?»). */
export const AUFTRAG = /^(?:(?:und|jetzt|dann|also|bitte|nun|noch)\s+)*(?:erklären sie|erzählen sie|beschreiben sie|nennen sie|vergleichen sie|begründen sie|beurteilen sie|erläutern sie|erklär(?:e)?(?: mir)?\b|erzähl(?: mir)?\b|beschreib(?:e)?\b|nenn(?: mir)?\b)/i;
/** D13: content words (≥ 4 letters) of a text. */
const frageWorte = (t: string) => new Set((t.toLowerCase().normalize("NFC").match(/\p{L}{4,}/gu) ?? []).filter((w) => !/^(eine[mnrs]?|einen|diese[mnrs]?|dieser|haben|wird|werden|nicht|auch|noch|dann|also|bitte|genau|eigentlich|können|könnten|würde|würden|warum|wieso|welche[mnrs]?|wenn|dass|oder|aber|sich|ihnen|ihre[mnrs]?|sind|kann|soll|mal|jetzt|frage|sagen)$/.test(w)));
/** D13: a question of `turn` repeats `frage` (Dice ≥ 0.6 on content words, at least 3 shared) — the same check the measurement uses. */
export function frageAehnlich(turn: string, frage: string): boolean {
  const f = frageWorte(frage); if (f.size < 2) return false;
  for (const satz of String(turn ?? "").split(/(?<=[?])/).filter((x) => x.trim().endsWith("?"))) {
    const w = frageWorte(satz); const g = [...w].filter((x) => f.has(x)).length;
    if (g >= Math.min(3, f.size) && (2 * g) / (w.size + f.size) >= 0.6) return true;
  }
  return false;
}
/** D13: the last question MAX asked in the current Punkt (transcript segment), «» if none. */
export function letzteMaxFrage(transcript: string): string {
  const seg = transcript.slice(Math.max(0, punktSegmentAnfang(transcript)));
  const fragen = seg.split("\n").filter((z) => z.startsWith("Max: ")).flatMap((z) => z.slice(5).split(/(?<=[.!?])\s+/)).filter((x) => x.trim().endsWith("?"));
  return fragen.at(-1)?.trim() ?? "";
}
export function fragenAnzahl(turn: string): number {
  let n = 0;
  for (const x of saetzeVon(turn)) {
    if (/\?["»”)]?$/.test(x) && woerterVon(x) >= 4) n += 1;
    if (AUFTRAG.test(x) && !/\bweiter\b/i.test(x)) n += 1;
  }
  return n;
}
export const EINE_FRAGE_NOTIZ = "(Regie-Notiz, nicht vorlesen: Du hast eben ZWEI Fragen bzw. Aufträge auf einmal gestellt (Bildschirm). Er beantwortet jetzt die ERSTE — warte seine ganze Antwort ab, unterbrich nicht. Die zweite stellst du danach ALLEIN. Ab jetzt pro Zug genau EINE Frage; die Lösung sagst du nicht selbst.)";
/* «WEITER» İSTEĞİ (2026-10-30). Kısa, tek başına «weiter / geç / devam / nächster Punkt». */
export const WEITER_WUNSCH = /^\W*(max\W+)?(ja\W+|okay\W+|ok\W+|bitte\W+)*(weiter(machen)?|mach weiter|geh weiter|lass uns weitermachen|nächster punkt|nächste frage|nächstes|überspring\w*|geç|devam( et)?|sonraki( konu)?)\W*$/i;

/* A5 VORWEGNAHME (2026-11-20, Kademe 2; 07a32c1e audit O-07). Heuristics, measured on ONE session (66 MAX turns): they flag
   exactly the six audit cases (lines 28, 61, 133 = SELBST; 94, 141, 180 = LÖSUNG) and no other Lernen turn. The LÖSUNG phrase
   list is fitted to those three sentences — precision on other sessions is not measured.
   SELBST: a question and, in the SAME MAX turn, an evaluation of an answer nobody gave («…zu tun? Mhm, du hast richtig erklärt»).
   LÖSUNG: after his answer MAX says the solution himself («Genauer gesagt, …», «Tatsächlich liegt das an …»). Not counted: a turn
   that starts as a correction (that is a hint — two hints count), a turn answering his explicit request for the answer, and the
   Prüfungssimulation. */
export const SELBST_ANTWORT = /\?["»”)]?\s*(?:(?:mhm|hm|okay|ok|ja|gut|also)[,.!]?\s+)?(?:genau|richtig|stimmt|korrekt|exakt|(?:du hast|sie haben)\b[^.?!]{0,60}\b(?:richtig|recht|gut|korrekt|genau|treffend))\b/i;
export const LOESUNG_GESAGT = /\b(?:genauer gesagt|tatsächlich\s+(?:liegt|ist|sind|geht|passiert|wird|war)\b|(?:es|das)\s+liegt\s+(?:daran|an)\b|die\s+(?:richtige\s+)?(?:antwort|lösung)\s+(?:ist|lautet|war)\b|der\s+grund\s+ist\b|nicht nur\b[^.?!]{0,40}\.\s+stell dir vor\b)/i;
export const ANTWORT_GEWUENSCHT = /\b(?:(?:sag|sagen|nenn|nennen|wiederhol\w*)\b.{0,40}\b(?:antwort|lösung)|was (?:war|ist) (?:die|das) (?:antwort|lösung)|cevab\w* (?:ne|söyle))/i;
export type Vorwegnahme = "selbst" | "loesung" | null;
/** Classifies one complete-so-far MAX turn. `korrektur` = the turn starts as a correction (KORREKTUR/KORREKTUR_ABER on its start). */
export function vorwegnahme(turn: string, ctx: { korrektur: boolean; antwortVorher: boolean; suatVorher: string }): Vorwegnahme {
  if (SELBST_ANTWORT.test(turn)) return "selbst";
  if (ctx.antwortVorher && !ctx.korrektur && !ANTWORT_GEWUENSCHT.test(ctx.suatVorher) && LOESUNG_GESAGT.test(turn)) return "loesung";
  return null;
}
/* A7 SATZBAU (2026-11-20). A cycle = MAX gives the model sentence / asks him to say it («So klingt es prüfungsreif», «Sag ihn jetzt
   du», EN «Say it now», FR «Dis-le maintenant» — the prompt's own wording, exam-mode SATZBAU-COACH steps 2–3) and he speaks after it.
   Consecutive MAX turns with these steps are ONE cycle (a cycle ends with a MAX turn without them). */
export const SATZBAU_MODELL = /prüfungsreif|\bsag (?:ihn|es|den satz) (?:jetzt )?(?:du|nochmal|selbst)\b|modellsatz|\bsay it (?:now|again)\b|\bdis-le (?:maintenant|encore)\b/i;
/* His recurring target errors (07a32c1e audit F), detected in his own words: «nennt man (das) als …» and plural nouns that take -e
   («die/der Proteinen, Produkten, Enzymen, Substraten»). Genus of Fachbegriffe is NOT detected (it would need a lexicon) — the note
   names it as a type only. */
export const SATZBAU_ZIELE: { name: string; re: RegExp }[] = [
  { name: "«nennt man … als» → «nennt man …»", re: /\bnenn\w*\s+man\s+(?:\S+\s+){0,2}?als\b/i },
  { name: "Plural ohne -en (die Proteine, die Produkte, die Enzyme)", re: /\b(?:[Dd]ie|[Dd]er)\s+\p{Lu}\p{L}*(?:ein|ukt|rat|ym)en\b/u },
];
export const SATZBAU_SOLL = 3, SATZBAU_NOTIZ_MIN = 35, SATZBAU_KACIS_MIN = 55; // 3 cycles, ≤ 1 per 2 min (prompt) → ≥ 6 min before SIM_AB_MIN 42
export function satzbauNotiz(L: LernState): string {
  const gesehen = [...L.satzbauFehler].slice(0, 3);
  return `(Regie-Notiz, nicht vorlesen: Heute erst ${L.satzbauZyklen} von ${SATZBAU_SOLL} Satzbau-Zyklen (Bildschirm). Vor der Prüfungssimulation: nach seiner nächsten Antwort (nie mitten im Satz) die fehlenden Zyklen — Fehler in einem Satz, «So klingt es prüfungsreif: …», «Sag ihn jetzt du.», «Derselbe Bau, anderer Inhalt:». Zuerst: ${gesehen.length ? `seine Fehler von heute — ${gesehen.join("; ")}` : "Genus der Fachbegriffe (die Primärstruktur, die Antwort), Plural (die Proteine, die Produkte), «nennt man …» ohne «als»"}.)`;
}
/* A9 (2026-11-20). Relay budget 8 min (session-relay CONNECTION_BUDGET_MS) − a 4–5-min Langantwort block ≈ 3 min: a block that
   starts on an older connection would be split by the scheduled relay. */
export const BLOCK_RELAY_AB_MS = 3 * 60_000;
export function blockRelayNoetig(L: LernState, verbindungAlterMs: number): boolean {
  const cur = L.plan[L.idx];
  return L.regeln.blockRelay && !L.simAktiv && cur?.art === "pruefungsblock" && verbindungAlterMs > BLOCK_RELAY_AB_MS;
}
export const BLOCK_RELAY_HALTE = "Sag nur: «Einen kurzen Moment — gleich beginnt der Prüfungsblock.» Dann schweig; der Block kommt sofort vom System (die Verbindung wird erneuert).";
/* «Ich höre dich nicht» (07a32c1e 39:19 and 40:56 «Ich höre dich (jetzt schon) nicht (mehr)»; the third, 50:15, came through the ASR
   as «Ich störe dich jetzt nicht mehr» and is NOT caught — 2 of 3). */
export const HOER_AUSFALL = /\bh(?:ö|oe)re? (?:dich|sie|euch|ihn|nichts)\b[^.?!]{0,30}\b(?:nicht|nichts|kaum)\b|\bh(?:ö|oe)re? nichts\b|\bh(?:ö|oe)rst du mich\b|\bh(?:ö|oe)ren sie mich\b|\bkannst du mich h(?:ö|oe)ren\b|\b(?:dich|sie) nicht (?:mehr )?h(?:ö|oe)ren\b|seni duy(?:mu|amı)yorum|ses gelmiyor/i;
export const HOER_PAUSE_MAX_MS = 3 * 60_000;
/* B3 web (2026-11-20). */
export const ZEICHNEN_MAX_MS = 3 * 60_000;
export const ZEICHNEN_FERTIG = /^\W*(?:(?:so|okay|ok|ja|also)\W+)?(?:ich bin |bin )?(?:fertig|erledigt|bitti|bitirdim|çizdim)\b/i;
export function zeichenHinweis(p: LernPunkt | undefined): string {
  return p?.zeichnen ? `\n\nZEICHENSCHRITT (Bildschirm): Auf seinem Bildschirm steht «Zeichne auf Papier — dann beschreibe: ${p.zeichnen}». Sag ihm das in einem Satz, dann SCHWEIG, bis er «fertig» sagt (höchstens drei Minuten, der Bildschirm meldet es). Danach beschreibt ER seine Zeichnung Schritt für Schritt; du fragst nach, du zeichnest und erklärst nichts vor.` : "";
}
export const ZEICHNEN_FERTIG_NOTIZ = "(Regie-Notiz, nicht vorlesen: Die Zeichnung ist fertig (Bildschirm). Lass ihn jetzt seine Zeichnung beschreiben — Achsen, Kurven, Beschriftung, was sie zeigt; du fragst nach und erklärst nichts vor.)";
export const ABBILDUNG_FEHLT_NOTIZ = "(Regie-Notiz, nicht vorlesen: Die Abbildung zu diesem Punkt konnte NICHT geladen werden — er sieht kein Bild. Sprich nicht von «der Abbildung» oder «dem Bild»; stell die Frage ohne Bild.)";
export const MIT_HILFE_NOTIZ = "(Regie-Notiz, nicht vorlesen: Du hast eben die Antwort selbst gegeben — dieser Punkt zählt heute als «mit Hilfe» (Bildschirm). Ab jetzt: eine Frage stellen, dann schweigen und auf SEINE Antwort warten; nie selbst beantworten, nie die Lösung vorsagen.)";

/* DÖKÜM SATIRI (2026-10-14): aynı konuşmacının ardışık parçaları TEK satırda birleşir; metin aynen kalır. */
export function anTranskript(t: string, wer: "Max" | "Suat", text: string): string {
  const son = t.slice(t.lastIndexOf("\n") + 1);
  return son.startsWith(`${wer}: `) ? t + (/^\s/.test(text) ? text : ` ${text}`) : `${t}\n${wer}: ${text.trimStart()}`;
}

/* REGIE-TEXT IM VERLAUF (dalga3, 2026-12-04). The model sometimes SPEAKS a stage-direction note («Regie-Notiz: Er schweigt. Sag dieselbe
   Frage kürzer …», MAX-SIM r7a/r12). Spoken, it lands in the transcript as a «Max:» line — and the relay hands that line back to the
   new connection as «[MAX HAT SCHON GESAGT]» (session-relay summarizeForCarryover), so the model sees its own fake note again.
   regieZeileBereinigen rewrites MAX's current turn (the «Max:» lines after Suat's last line) from the RAW turn text the page
   accumulates (the transcript line cannot be used for detection: anTranskript puts a space between fragments — «Regie- Notiz»).
   Called after every MAX fragment: detection on the raw turn is monotone (once a marker is there it stays), and the lines are
   re-rendered from the raw text each time, so a half-arrived sentence is never cut for good. The turn's «Max:» lines become one line
   at the place of its last one (plus «(nicht abgespielt) » if it was there), followed once by REGIE_VERLAUF_MARKE. Nothing is sent to the model; the raw text stays
   in the page's turnLog (evidence is never deleted). Returns null when nothing changes. */
export const REGIE_VERLAUF_MARKE = "[Bildschirm: Regie-Text gesprochen — aus Verlauf entfernt]";
const NICHT_ABGESPIELT_PRAEFIX = "(nicht abgespielt) "; // = hold-karar NICHT_ABGESPIELT (kept import-free)
export function regieZeileBereinigen(transcript: string, turnRoh: string, opts: { laufend?: boolean } = {}): string | null {
  const r = ohneRegieText(turnRoh, opts);
  if (!r.dropped.length) return null;
  const suat = transcript.lastIndexOf("\nSuat: ");
  const ab = suat < 0 ? 0 : (transcript.indexOf("\n", suat + 1) < 0 ? transcript.length : transcript.indexOf("\n", suat + 1));
  const zeilen = transcript.slice(ab).split("\n");
  // the turn's lines: «Max: …» and what continues it (a fragment may carry a newline — MAX-SIM turns do); «[Bildschirm: …]» / «Suat: » end it
  const maxIdx: number[] = []; let inMax = false;
  zeilen.forEach((z, i) => { if (z.startsWith("Max: ")) { maxIdx.push(i); inMax = true; } else if (inMax && !/^(\[|Suat: )/.test(z)) maxIdx.push(i); else inMax = false; });
  if (!maxIdx.length) return null;
  const praefix = maxIdx.some((i) => zeilen[i].startsWith("Max: " + NICHT_ABGESPIELT_PRAEFIX)) ? NICHT_ABGESPIELT_PRAEFIX : "";
  const markeIdx = zeilen.indexOf(REGIE_VERLAUF_MARKE);
  // re-rendered at the turn's LAST «Max:» line: the clean line, then the marker (once). Not the first: a «[Bildschirm: Punkt N …]» in the
  // middle of the turn would then sit after MAX's new-Punkt question, and readers that cut at the last «[Bildschirm: Punkt » (the dialog
  // segment, beantworteteFragenSeitPunkt) would lose it → re-asked after a relay. At the last line, old-Punkt words move after it instead.
  const anker = maxIdx[maxIdx.length - 1];
  const neu: string[] = [];
  for (let i = 0; i < zeilen.length; i++) {
    if (i === anker) { if (r.text) neu.push(`Max: ${praefix}${r.text}`); neu.push(REGIE_VERLAUF_MARKE); }
    if (i === markeIdx || maxIdx.includes(i)) continue;
    neu.push(zeilen[i]);
  }
  const out = transcript.slice(0, ab) + neu.join("\n");
  return out === transcript ? null : out;
}

export interface LernState {
  regeln: Regeln;
  plan: LernPunkt[];
  idx: number;
  results: UnitResult[];
  lastToolAt: number;
  /** Wiederholungsstopp (≥4×) bu Punkt'ta tetiklendi → «unsicher» kapanışı serbest */
  stoppPunkt: number;
  // ÖĞRETİM DERİNLİĞİ (2026-10-09): Suat'ın bu birimdeki cevap SAYISI.
  userTurns: number;
  sonSprecher: "user" | "max" | null;
  punktStartTurns: number;
  // DÜZELTMEDEN SONRA YENİ SORU (2026-10-09).
  letzteKorrektur: number;
  maxTurnAnfang: string;
  /** bu Punkt'ta kapı retleri — 3'ten sonra kabul */
  gateAblehnung: number;
  punktStartAt: number;
  punktZeitGemeldet: boolean;
  /** DALGA 6: MAX said the closing phrase of a Vertiefung Punkt («Damit haben wir diesen Punkt vertieft», «Weiter geht es mit …») — the next tick closes it. */
  vertSchluss?: boolean;
  vertTail?: string;
  /** bu Punkt'ta Suat'ın söyledikleri (sitzt anahtar kelime denetimi) */
  punktSuat: string;
  // LANGANTWORT «AM STÜCK» (2026-10-11).
  punktWoerter: number;
  streche: number;
  maxTurWoerter: number;
  userTurnText: string;
  weiterWunsch: number;
  nvTurn: number;
  nvTitel: Set<string>;
  nvSayi: number;
  nvGemeldet: number;
  /** bu oturumda yeniden kuyruğa alınmış birimler */
  nochmal: Set<string>;
  planFertig: boolean;
  simText: string;
  simAktiv: boolean;
  simHinweis: boolean;
  blockZwang: boolean;
  /** technically failed Prüfer-Checks in this Punkt (REGELN.prueferAusfallZaehltNicht) */
  prueferAusfall: number;
  /** REGELN.zaehlerProPunkt: counters per Punkt identity (punktSchluessel) */
  zaehler: Map<string, Zaehler>;
  aktSchluessel: string | null;
  /** first time this Punkt was shown (rows «abgelehnt» since then count for ABG_MAX) */
  punktErstAt: number;
  /** a punkt_abschliessen call is running (awaiting the Prüfer) — the tick must not move the screen meanwhile */
  laeuft: boolean;
  /** the screen moved on by itself (tick) — a late punkt_abschliessen meant for the old Punkt must not count on the new one */
  zwang: { idx: number; at: number; treffer: number } | null;
  /** the call is paused (page «Pause») — the screen does not force anything meanwhile */
  pausiert: boolean;
  /** Prüfungsblock Punkte already shown (A2 counts which block is due) */
  bloeckeGezeigt: Set<string>;
  /** «Richtig ist» card: "offen" = on screen, waiting for his one repetition; "gesagt" = he said it (card goes when MAX speaks) */
  karte: "offen" | "gesagt" | null;
  /** the simulation-end Prüfer ran (A4a/b) — sitzung_abschliessen is accepted on the next call */
  simGeprueft: boolean;
  /** A5: the whole current MAX turn (maxTurnAnfang is only its start); reset when a Punkt is shown */
  maxTurnVoll: string;
  /** A5: the current MAX turn started as a correction */
  turnKorrektur: boolean;
  /** A5: hint/correction turns in this showing of the Punkt */
  hinweise: number;
  /** A5: this showing is «mit Hilfe» (why) — a sitzt claim closes «unsicher · mit Hilfe» */
  mitHilfe: "selbst" | "loesung" | "hinweis" | null;
  /** A7: completed Satzbau cycles today; a model sentence is waiting for his turn; the pre-simulation note went out */
  satzbauZyklen: number;
  satzbauOffen: boolean;
  satzbauImZyklus: boolean;
  satzbauNotizGesendet: boolean;
  /** A7: his target errors seen today (verbatim snippets, «name: snippet») */
  satzbauFehler: Set<string>;
  /** A9: he said he cannot hear MAX (since) — the Punkt clock stands until his next turn */
  hoerAusfallAt: number;
  /** K1 (c): the card text, and «his first turn after the card is still to be judged (repetition or real answer)» */
  karteText: string;
  karteOffenTurn: boolean;
  /** DALGA 5 (a): the current turn of his was discarded as a card repetition → its further chunks do not count either */
  karteVerworfenTurn?: boolean;
  /** DALGA 5 (a): punktWoerter before his current turn began */
  punktWoerterVorTurn?: number;
  /** DALGA 7: findings of the answer check inside the running Prüfungsblock (shown after it) · an open question delays a screen switch · key of
   *  the Punkt whose close was put off because MAX's own question was unanswered */
  blockBefunde?: AntwortBefund[]; blockGeprueft?: Set<string>; offeneFrageSeit?: number; offenAbgelehnt?: string;
  /** DALGA 5 (c): Punkt index in which a repetition note (Wiederholungsstopp) fired */
  wiederholtPunkt?: number;
  /** DALGA 5 (d): time of his last transcript chunk */
  letzteUserAt?: number;
  /** DALGA 5 phase 2 (b): a «Richtig ist» card held back because the next Punkt was a Prüfungsblock — shown at the next close after it */
  karteAufgeschoben?: string;
  /** DALGA 5 phase 2: his complete turn before MAX's current turn (praise check after a weak answer) */
  letzteUserAntwort?: string;
  /** DALGA 5 phase 3: userTurns value for which the «weak answer» pre-note was sent (once per turn) */
  vorabTurn?: number;
  /** DALGA 5 phase 4: the running Prüfungsblock, kept by the PAGE (survives a relay; the model's memory does not) */
  block?: BlockZustand;
  /** DALGA 5 phase 4: blocks (punktSchluessel) whose «beendet» was already said */
  blockBeendet?: Set<string>;
  /** DALGA 5 phase 4: ETH questions split off a stacked PRÜFUNGSFRAGE — kept for a later block (session record), never asked together */
  blockRestFragen?: { von: string; frage: string }[];
  /** DALGA 5 phase 4: user turn for which the early-close / screen-claim / restart notes were sent */
  /** DALGA 5 phase 5: time of MAX's last transcript chunk (page passes it; the sim does not need it) */
  letzteMaxAt?: number;
  schlussTurn?: number; bildschirmTurn?: number; neustartTurn?: number; blockFragenTurn?: number; blockMaxTurn?: number;
  /** B3: drawing step of the Punkt on screen */
  zeichnung: { text: string; ab: number; fertig: boolean } | null;
  /** UYUM (b): a re-explanation is due since the last «nicht verstanden» (nvErklaerPflicht); reminders sent for it */
  nvWartet: boolean;
  nvMahnung: number;
  /** explaining words of MAX since the trigger */
  nvErklaert: number;
  /** UYUM (b): state before the trigger of the current user turn (a premature trigger is withdrawn when the turn grew into content) */
  nvVorher: { tur: number; nvTurn: number; nvSayi: number; nvWartet: boolean; titelNeu: string | null } | null;
  /** UYUM (b): user turn in which a «Lücke» note was sent */
  lueckeTurn: number;
  /** UYUM (a): two-questions marker sent in this showing */
  zweiFragenGemeldet: boolean;
  /** DALGA 1 · D7: quelle_ref of every Punkt shown today (REGELN.quelleAlleZeilen) — the page sends it as shownRefs */
  gezeigtRefs: string[];
  /** DALGA 1 · D13: the one «new question without help» round after «mit Hilfe» runs (since his turn `ab`; `frage` = the question
   *  asked before the refusal, which must not come again); reset when a Punkt is shown */
  mitHilfeRunde: { ab: number; frage: string; wiederholt: boolean } | null;
}

export function neuerLernState(regeln: Regeln = REGELN): LernState {
  return {
    regeln, plan: [], idx: 0, results: [], lastToolAt: 0, stoppPunkt: -1,
    userTurns: 0, sonSprecher: null, punktStartTurns: 0, letzteKorrektur: -99, maxTurnAnfang: "",
    gateAblehnung: 0, punktStartAt: 0, punktZeitGemeldet: false, vertSchluss: false, vertTail: "", punktSuat: "",
    punktWoerter: 0, streche: 0, maxTurWoerter: 0, userTurnText: "",
    weiterWunsch: -1, nvTurn: -99, nvTitel: new Set(), nvSayi: 0, nvGemeldet: -1,
    nochmal: new Set(), planFertig: false, simText: "", simAktiv: false, simHinweis: false, blockZwang: false, prueferAusfall: 0,
    zaehler: new Map(), aktSchluessel: null, punktErstAt: 0, laeuft: false, zwang: null, pausiert: false, bloeckeGezeigt: new Set(), karte: null, simGeprueft: false,
    maxTurnVoll: "", turnKorrektur: false, hinweise: 0, mitHilfe: null,
    satzbauZyklen: 0, satzbauOffen: false, satzbauImZyklus: false, satzbauNotizGesendet: false, satzbauFehler: new Set(), hoerAusfallAt: 0, karteText: "", karteOffenTurn: false, zeichnung: null,
    nvWartet: false, nvMahnung: 0, nvErklaert: 0, nvVorher: null, lueckeTurn: -1, zweiFragenGemeldet: false,
    gezeigtRefs: [], mitHilfeRunde: null,
  };
}

/** session-start delivered a Lernplan. Returns the first Punkt (the page shows it). */
const BLOCK_REST = new WeakMap<LernPunkt, string[]>();
export function lernplanSetzen(L: LernState, plan: LernPunkt[], simText: string, now: number): LernPunkt | undefined {
  // DALGA 5 phase 2: the K4/K5 rules ride on every Punkt text as ONE long line — the page's punktKompakt sends a ≥300-character line
  // once per connection and replaces repeats with a short note, so it costs one sending per connection (fresh after each relay).
  if (L.regeln.dalga5) for (const p of plan) if (!p.text.includes(DALGA5_REGELN_KOPF)) p.text = `${p.text}\n${dalga5Regeln(p.art === "pruefungsblock")}`;
  // phase 4: one Prüfungsfrage per block; the rest of a stacked ETH line is kept (session record), never asked in the same turn
  if (L.regeln.dalga5) for (const p of plan) { const rest = blockPunktEinFrage(p); if (rest.length) { BLOCK_REST.set(p, rest); (L.blockRestFragen ??= []).push(...rest.map((frage) => ({ von: punktSchluessel(p), frage }))); } }
  if (L.regeln.dalga7) for (const p of plan) if (!["pruefungsblock", "kern", "fall"].includes(p.art)) {
    p.text = punktFragenDu(p.text);
    if (p.leiter) p.leiter = p.leiter.map((x) => ({ ...x, frage: duForm(x.frage ?? "") }));
  }
  L.plan = plan; L.idx = 0; L.lastToolAt = now; L.simText = simText; L.simAktiv = false; L.simHinweis = false; L.blockZwang = false;
  return plan[0];
}

/** State part of zeigePunkt: per-Punkt counters restart. Returns the transcript marker. */
export function punktZeigen(L: LernState, p: LernPunkt, now: number): string {
  if (L.regeln.zaehlerProPunkt) {
    // 2026-11-20 (D1): save the counters of the Punkt we leave, load (or start) the ones of the Punkt we show.
    if (L.aktSchluessel) { const z = L.zaehler.get(L.aktSchluessel); if (z) { z.gate = L.gateAblehnung; z.ausfall = L.prueferAusfall; z.msVorher += Math.max(0, now - L.punktStartAt); } }
    const key = punktSchluessel(p);
    const z = L.zaehler.get(key) ?? { gate: 0, ausfall: 0, erstAt: now, msVorher: 0 };
    L.zaehler.set(key, z); L.aktSchluessel = key;
    L.gateAblehnung = z.gate; L.prueferAusfall = z.ausfall; L.punktErstAt = z.erstAt;
  } else { L.gateAblehnung = 0; L.prueferAusfall = 0; L.punktErstAt = now; }
  if (p.art === "pruefungsblock") L.bloeckeGezeigt.add(punktSchluessel(p));
  const restMarke = L.regeln.dalga5 && p.art === "pruefungsblock" && BLOCK_REST.get(p)?.length && L.block?.schluessel !== punktSchluessel(p)
    ? `\n[Lernheft: Protokollfragen für einen späteren Block — ${BLOCK_REST.get(p)!.join(" · ")}]` : "";
  /* phase 5: a split-off protocol question of an EARLIER block is scheduled here — as the first follow-up of this block (the cap
     1 + 2 stays: it replaces the second listed follow-up). What is not scheduled today stays on the earlier block's result row
     (frage_rest) — in the session record, not lost. */
  let einplanMarke = "";
  if (L.regeln.dalga5 && p.art === "pruefungsblock" && L.block?.schluessel !== punktSchluessel(p)) {
    // only from a block ALREADY SHOWN (before this Punkt in the plan) — never pull a question of a concept not taught yet
    const gezeigt = new Set(L.plan.slice(0, Math.max(0, L.plan.indexOf(p) < 0 ? L.idx : L.plan.indexOf(p))).map(punktSchluessel));
    const i = (L.blockRestFragen ?? []).findIndex((x) => x.von !== punktSchluessel(p) && gezeigt.has(x.von));
    if (i >= 0) {
      const [x] = L.blockRestFragen!.splice(i, 1);
      const nf = /\nNACHFRAGEN \(steigend\): ([^\n]+)/.exec("\n" + p.text);
      const erste = nf ? nf[1].split(" → ")[0] : "";
      p.text = nf ? ("\n" + p.text).replace(nf[0], `\nNACHFRAGEN (steigend): ${x.frage} → ${erste}`).slice(1) : `${p.text}\nNACHFRAGEN (steigend): ${x.frage}`;
      einplanMarke = `\n[Bildschirm: Protokollfrage aus einem früheren Block eingeplant — ${x.frage}]`;
    }
  }
  if (L.regeln.dalga5 && p.art === "pruefungsblock") blockStarten(L, p);
  L.punktStartTurns = L.userTurns;
  L.punktSuat = ""; L.punktStartAt = now; L.punktZeitGemeldet = false; L.vertSchluss = false; L.vertTail = "";
  L.punktWoerter = 0; L.streche = 0; L.maxTurWoerter = 0;
  L.nvSayi = 0; L.nvTurn = -99;
  L.nvWartet = false; L.nvMahnung = 0; L.nvErklaert = 0; L.nvVorher = null; L.zweiFragenGemeldet = false;
  L.maxTurnVoll = ""; L.hinweise = 0; L.mitHilfe = null; // A5: per showing — a Punkt that comes back can sit
  L.mitHilfeRunde = null;
  if (L.regeln.quelleAlleZeilen && p.quelleRef && !L.gezeigtRefs.includes(p.quelleRef)) L.gezeigtRefs.push(p.quelleRef);
  L.zeichnung = L.regeln.zeichnen && p.zeichnen ? { text: p.zeichnen, ab: now, fertig: false } : null;
  // Dökümde EKRANIN işareti: notlayıcı birim sınırını MAX'ın kendi saymasından değil buradan okur.
  return `\n[Bildschirm: Punkt ${p.nr} von ${p.von} — ${p.titel}]${L.zeichnung ? `\n[Bildschirm: Zeichenschritt — ${L.zeichnung.text}]` : ""}${restMarke}${einplanMarke}`;
}

export type Effekte = { marken: string[]; notizen: Notiz[]; weiterNachfassIdx?: number };

/** user_transcript_final, first part (before the page's question/ASR/repeat checks). `now` (page: Date.now()) is needed only for A9. */
export function userText(L: LernState, text: string, now?: number): Effekte {
  const out: Effekte = { marken: [], notizen: [] };
  // A9b: his next turn after «Ich höre dich nicht» = the sound is back → the Punkt clock goes on (credited like a pause, capped)
  if (L.hoerAusfallAt && now !== undefined && L.sonSprecher !== "user" && !HOER_AUSFALL.test(text)) {
    const ms = Math.min(HOER_PAUSE_MAX_MS, Math.max(0, now - L.hoerAusfallAt));
    L.hoerAusfallAt = 0;
    L.punktStartAt += ms; L.lastToolAt += ms; if (L.zwang) L.zwang.at += ms;
    out.marken.push(`\n[Bildschirm: Ton wieder da — Punkt-Uhr ${Math.round(ms / 1000)} s angehalten]`);
  }
  nvErklaerungPruefen(L, out); // UYUM (b): the MAX turn before this one is complete
  if (L.sonSprecher !== "user") { L.karteVerworfenTurn = false; L.punktWoerterVorTurn = L.punktWoerter; }
  if (now !== undefined) L.letzteUserAt = now;
  if (L.regeln.dalga5 && L.karteVerworfenTurn) { L.userTurnText += " " + text; return out; } // the rest of a card read aloud
  L.punktSuat += " " + text;
  // 2026-10-24 (denetim kural 22): ≥200 kelimeden (~2 dk) sonra gelen KISA ara soru (≤15 kelime) Langantwort'u bölmez.
  if (L.maxTurWoerter > 4 && !(L.maxTurWoerter <= 15 && L.streche >= 200)) L.streche = 0;
  L.maxTurWoerter = 0;
  L.streche += text.split(/\s+/).filter(Boolean).length;
  L.punktWoerter = Math.max(L.punktWoerter, L.streche);
  if (L.sonSprecher !== "user") L.userTurnText = "";
  L.userTurnText += " " + text;
  if (L.regeln.hoerPause && now !== undefined && L.plan.length && !L.hoerAusfallAt && !L.pausiert && HOER_AUSFALL.test(L.userTurnText)) {
    L.hoerAusfallAt = now;
    out.marken.push(`\n[Bildschirm: er hört MAX nicht — Punkt-Uhr angehalten]`);
  }
  if (L.karteOffenTurn && L.sonSprecher === "user") karteWiederholungPruefen(L); // K1 (c): the turn grows chunk by chunk
  if (L.zeichnung && !L.zeichnung.fertig && now !== undefined && L.userTurnText.trim().split(/\s+/).length <= 8 && ZEICHNEN_FERTIG.test(L.userTurnText.trim())) {
    const e = zeichnenFertig(L, now, "er"); out.marken.push(...e.marken); out.notizen.push(...e.notizen);
  }
  if (L.regeln.satzbau && L.satzbauFehler.size < 12) for (const z of SATZBAU_ZIELE) { const m = z.re.exec(L.userTurnText); if (m) L.satzbauFehler.add(`${z.name}: «${m[0]}»`); }
  if (L.plan.length && !L.simAktiv && !L.planFertig && text.split(/\s+/).filter(Boolean).length <= 5 && WEITER_WUNSCH.test(text.trim())) {
    const idx = L.idx;
    if (L.weiterWunsch !== idx) {
      L.weiterWunsch = idx;
      out.marken.push(`\n[Bildschirm: er will weiter — Punkt wird beendet]`);
      out.notizen.push({ text: "(Regie-Notiz, nicht vorlesen: Er hat «weiter» gesagt. KEINE weitere Frage zu diesem Punkt, nichts wiederholen, nichts neu erklären. Sag höchstens «Okay, weiter.» und ruf SOFORT punkt_abschliessen mit status «unsicher» auf; danach beginnst du den nächsten Punkt.)", respond: false });
      out.weiterNachfassIdx = idx;
    }
  }
  const tur = L.userTurns + (L.sonSprecher !== "user" ? 1 : 0);
  const nv = L.regeln.nvKurz ? nichtVerstandenKurz(L.userTurnText, false) : NICHT_VERSTANDEN.test(L.userTurnText);
  if (L.plan.length && nv && L.nvGemeldet !== tur) nvAusloesen(L, tur, out);
  else if (L.regeln.luecke && L.plan.length && !L.simAktiv && L.plan[L.idx] && L.plan[L.idx].art !== "kern" && L.plan[L.idx].art !== "pruefungsblock" && L.nvGemeldet !== tur && L.lueckeTurn !== tur && woerterVon(L.userTurnText) >= LUECKE_MIN_WOERTER && LUECKE.test(L.userTurnText)) {
    L.lueckeTurn = tur;
    out.marken.push(`\n[Bildschirm: Lücke in seiner Antwort — «${LUECKE.exec(L.userTurnText)?.[0] ?? ""}»]`);
    out.notizen.push({ text: LUECKE_NOTIZ, respond: false });
  }
  return out;
}

export const LUECKE_NOTIZ = "(Regie-Notiz, nicht vorlesen: In seiner inhaltlichen Antwort sagt er, dass er EINEN Teil nicht weiss (Bildschirm). Das ist kein «verstehe nicht» für den ganzen Punkt: geh sachlich auf das ein, was er gesagt hat (kein Lob), dann hilf GENAU bei dieser Lücke — eine kleine Hilfe oder Teilfrage, nicht die fertige Lösung — und lass IHN sie schliessen. Keine neue Frage zu etwas anderem, bevor diese Lücke zu ist.)";
/** «nicht verstanden» fires: screen marker, Punkt title for STAND, Regie note (wording unchanged under REGELN_ALT). */
function nvAusloesen(L: LernState, tur: number, out: Effekte): void {
  const cur = L.plan[L.idx];
  const titel = cur ? cur.titel.replace(/^Nochmal: /, "") : null;
  L.nvVorher = { tur, nvTurn: L.nvTurn, nvSayi: L.nvSayi, nvWartet: L.nvWartet, titelNeu: titel && !L.nvTitel.has(titel) ? titel : null };
  L.nvGemeldet = tur; L.nvTurn = tur; L.nvSayi += 1;
  out.marken.push(`\n[Bildschirm: er versteht es nicht (${L.nvSayi}×) — neu erklären]`);
  if (titel) L.nvTitel.add(titel);
  // DALGA 7: in the exam block «weiss nicht» is a missing answer, not a request for a lesson (e014a94d: 9 minutes of re-teaching after «beendet»)
  const imBlock = !L.simAktiv && cur?.art === "pruefungsblock" && L.block?.schluessel === punktSchluessel(cur);
  if (L.regeln.dalga7 && (imBlock || L.simAktiv)) { // the Prüfungssimulation is an exam too (sim of e014a94d: 8 lessons inside / after it)
    const frageUnklar = /\bfrage\b/i.test(L.userTurnText); // «ich verstehe die Frage nicht» = say it again, not the solution
    out.marken[out.marken.length - 1] = `\n[Bildschirm: er versteht es nicht (${L.nvSayi}×) — ${L.simAktiv ? "Prüfungssimulation" : "Prüfungsblock"}, keine Lektion]`;
    out.notizen.push({ text: `(Regie-Notiz, nicht vorlesen: ${frageUnklar ? "Er hat die FRAGE nicht verstanden: stell dieselbe Frage einmal einfacher, ohne Lösung." : `Er weiss diese Antwort nicht. Wir sind ${L.simAktiv ? "in der Prüfungssimulation" : "im Prüfungsblock"}: KEINE Lektion, kein Alltagsbild, keine Mini-Fragen. Sag das Richtige in EINEM Satz. ${imBlock ? blockNaechsterSchritt(L.block!) : "Dann die nächste Prüferfrage — war es die letzte, beende die Simulation; ist sie schon beendet, verabschiede dich kurz."}`})`, respond: false });
    return;
  }
  const pflicht = L.regeln.nvErklaerPflicht && !!cur && cur.art !== "kern" && cur.art !== "pruefungsblock";
  if (pflicht) { L.nvWartet = true; L.nvMahnung = 0; L.nvErklaert = 0; }
  out.notizen.push({ text: `(Regie-Notiz, nicht vorlesen: Er hat gerade gesagt, dass er es NICHT versteht. Geh NICHT weiter und schliess den Punkt NICHT ab.${pflicht ? " Deine NÄCHSTE Antwort ist eine NEUE ERKLÄRUNG (der Bildschirm prüft das): kein Lob, keine Bewertung, keine neue Frage zuerst." : ""} Erkläre DENSELBEN Inhalt jetzt ${L.nvSayi > 1 ? "NOCH EINFACHER, auf einem GANZ ANDEREN Weg als eben — und nenne diesmal für den schwierigen Begriff EINMAL die türkische Entsprechung aus dem Punkt (Zeile «TR:»), dann weiter auf Deutsch" : "EINFACHER und ANDERS"}: ein Bild aus seinem Alltag, ganz kleine Schritte, nach jedem Schritt eine Mini-Frage. Erst wenn er es selbst in ganzen Sätzen erklärt und eine neue Prüffrage ohne Hilfe löst, darfst du abschliessen.)`, respond: false });
}
/** UYUM (b): MAX's turn is complete (he speaks again) — if a re-explanation was due, did this turn give it? */
function nvErklaerungPruefen(L: LernState, out: Effekte): void {
  if (!L.regeln.nvErklaerPflicht || !L.nvWartet || L.sonSprecher !== "max" || !L.plan.length || L.simAktiv || woerterVon(L.maxTurnVoll) <= 3) return;
  const w = erklaerWoerter(L.maxTurnVoll);
  L.nvErklaert += w;
  if (L.nvErklaert >= NV_ERKLAER_WOERTER) { L.nvWartet = false; out.marken.push(`\n[Bildschirm: neu erklärt]`); return; }
  if (w >= NV_SCHRITT_MIN) return; // a small explaining step — the next one follows
  L.nvMahnung += 1;
  out.marken.push(`\n[Bildschirm: nicht neu erklärt (${L.nvMahnung}×) — Bewertung/neue Frage statt Erklärung]`);
  if (L.nvMahnung <= NV_MAHNUNG_MAX) out.notizen.push({ text: NV_NICHT_ERKLAERT_NOTIZ, respond: false });
}

/** B3: the drawing step is done (he said «fertig», the button, or the time). Idempotent. */
export function zeichnenFertig(L: LernState, now: number, wie: "er" | "knopf" | "zeit"): Effekte {
  const out: Effekte = { marken: [], notizen: [] };
  const z = L.zeichnung; if (!z || z.fertig) return out;
  z.fertig = true;
  out.marken.push(`\n[Bildschirm: Zeichnung fertig (${wie === "zeit" ? "Zeit" : wie === "knopf" ? "Knopf" : "er"}, ${Math.round((now - z.ab) / 1000)} s)]`);
  out.notizen.push({ text: ZEICHNEN_FERTIG_NOTIZ, respond: true });
  return out;
}

/** user_transcript_final, end: a new user TURN starts only after MAX spoke (transcript arrives in chunks). */
export function userTurnEnde(L: LernState): boolean {
  const neu = L.sonSprecher !== "user";
  if (neu) L.userTurns += 1;
  // A7: he speaks after MAX's model sentence → one Satzbau cycle
  if (neu && L.sonSprecher === "max") {
    if (L.satzbauOffen) { if (!L.satzbauImZyklus) L.satzbauZyklen += 1; L.satzbauImZyklus = true; } else L.satzbauImZyklus = false;
    L.satzbauOffen = false;
  }
  // A4b: his one repetition of the «Richtig ist» sentence belongs to the previous Punkt — not an answer of this one.
  // K1 (c): with karteVergleich the turn is judged when it is complete (karteAuswerten) — only a repetition is discarded.
  if (neu && L.karte === "offen") {
    L.karte = "gesagt";
    if (L.regeln.karteVergleich) { L.karteOffenTurn = true; karteWiederholungPruefen(L); } else { L.punktStartTurns += 1; L.punktSuat = ""; }
  }
  L.sonSprecher = "user";
  return neu;
}

/** assistant_transcript_final: word count of MAX's turn + correction detection at the start of the turn + A5 Vorwegnahme. */
export function maxText(L: LernState, text: string, now?: number): Effekte {
  const out: Effekte = { marken: [], notizen: [] };
  if (now !== undefined) L.letzteMaxAt = now;
  if (L.sonSprecher === "user") { blockAntwortBuchen(L, L.userTurnText.trim(), L.maxTurnVoll); L.letzteUserAntwort = L.userTurnText.trim(); }
  if (L.karteOffenTurn) { const m = karteAuswerten(L); if (m) out.marken.push(m); }
  if (L.karte === "gesagt") L.karte = null; // MAX speaks again after his repetition → the card goes
  // UYUM (b): his turn is complete now — a trigger that fired on a short first sentence is withdrawn when the turn grew into a
  // content answer; a short statement without end punctuation («keine Ahnung») fires now.
  if (L.regeln.nvKurz && L.sonSprecher === "user" && L.plan.length) {
    const tur = L.userTurns, kurz = nichtVerstandenKurz(L.userTurnText, true);
    if (L.nvGemeldet === tur && L.nvVorher?.tur === tur && !kurz) {
      const v = L.nvVorher;
      L.nvTurn = v.nvTurn; L.nvSayi = v.nvSayi; L.nvWartet = v.nvWartet; if (v.titelNeu) L.nvTitel.delete(v.titelNeu); L.nvVorher = null;
      out.marken.push(`\n[Bildschirm: «verstehe nicht» zurückgenommen — inhaltliche Antwort]`);
    } else if (L.nvGemeldet !== tur && kurz) nvAusloesen(L, tur, out);
  }
  L.maxTurWoerter += text.split(/\s+/).filter(Boolean).length;
  /* DALGA 6: sim gesch-a-01 — MAX said «Damit haben wir diesen Punkt vertieft. Weiter geht es mit …» but never called punkt_abschliessen and
     taught 12 more turns of other material on the Vertiefung screen. The screen notes the closing phrase; the next tick closes the Punkt. */
  if (L.regeln.dalga5 && L.plan[L.idx]?.art === "vertiefung" && !L.simAktiv) {
    L.vertTail = `${L.vertTail ?? ""} ${text}`.slice(-240);
    if (VERT_SCHLUSS.test(L.vertTail)) L.vertSchluss = true;
  }
  // Turun BAŞI (ilk ~200 karakter) düzeltme mi? «Fast! …» ya da övgü + «aber … nicht/sondern/vertauscht».
  if (L.sonSprecher !== "max") { L.maxTurnAnfang = ""; L.maxTurnVoll = ""; L.turnKorrektur = false; L.satzbauOffen = false; }
  if (L.maxTurnAnfang.length < 240) {
    L.maxTurnAnfang += text;
    const a0 = L.maxTurnAnfang;
    if (KORREKTUR.test(a0) || KORREKTUR_ABER.test(a0.slice(0, 240))) {
      L.letzteKorrektur = L.userTurns;
      // A5: a correction after one of his answers in this showing is a hint; the 2nd one → «mit Hilfe»
      if (!L.turnKorrektur && L.userTurns - L.punktStartTurns > 0) {
        L.turnKorrektur = true;
        L.hinweise += 1;
        // D13: in the «new question without help» round ONE hint is already help
        if (L.regeln.mitHilfe && L.regeln.mitHilfeHinweise !== null && L.plan.length && !L.simAktiv && !L.mitHilfe && L.hinweise >= (L.mitHilfeRunde ? 1 : L.regeln.mitHilfeHinweise)) {
          L.mitHilfe = "hinweis";
          out.marken.push(`\n[Bildschirm: mit Hilfe — 2. Hinweis]`);
        }
      }
    }
  }
  if (L.maxTurnVoll.length < 6000) L.maxTurnVoll += text;
  /* D13: the round needs a NEW question — the same question again (≥ 0.6 word overlap with the one before the refusal) does not
     count: Regie note once per turn, and his answers so far no longer count for the round (L.mitHilfeRunde.ab moves on). */
  const mr = L.mitHilfeRunde;
  if (mr && mr.frage && !mr.wiederholt && frageAehnlich(L.maxTurnVoll, mr.frage)) {
    mr.wiederholt = true;
    out.marken.push(`\n[Bildschirm: gleiche Frage wie vor «mit Hilfe» — zählt nicht als neue Frage]`);
    out.notizen.push({ text: "(Regie-Notiz, nicht vorlesen: Das ist dieselbe Frage wie vorhin — sie zählt nicht. Stell eine NEUE Frage zu diesem Punkt: anderer Fall, andere Richtung, ohne Hilfe.)", respond: false });
  } else if (mr?.wiederholt && fragenAnzahl(L.maxTurnVoll) >= 1 && !frageAehnlich(L.maxTurnVoll, mr.frage)) {
    mr.wiederholt = false; mr.ab = L.userTurns; // a new question: his answers count from here
  }
  if (L.regeln.satzbau && !L.satzbauOffen && SATZBAU_MODELL.test(L.maxTurnVoll)) L.satzbauOffen = true;
  // UYUM (a): two questions/tasks in one breath in a kern/Prüfungsblock Punkt → once per showing
  if (L.regeln.eineFrage && L.plan.length && !L.simAktiv && !L.planFertig && !L.zweiFragenGemeldet) {
    const cur = L.plan[L.idx];
    if (cur && (cur.art === "pruefungsblock" || cur.art === "kern") && fragenAnzahl(L.maxTurnVoll) >= 2) {
      L.zweiFragenGemeldet = true;
      out.marken.push(`\n[Bildschirm: zwei Fragen auf einmal]`);
      out.notizen.push({ text: EINE_FRAGE_NOTIZ, respond: false });
    }
  }
  if (L.regeln.mitHilfe && L.plan.length && !L.simAktiv && !L.planFertig && L.karte === null && !L.mitHilfe) {
    const v = vorwegnahme(L.maxTurnVoll, { korrektur: L.turnKorrektur, antwortVorher: L.userTurns - L.punktStartTurns > 0, suatVorher: L.userTurnText });
    // UYUM (b): an explaining turn the screen itself asked for is not «Lösung vorgesagt» (nvWartet is never set in kern/block)
    const erklaerungFaellig = v === "loesung" && L.regeln.nvErklaerPflicht && L.nvWartet && L.nvMahnung <= NV_MAHNUNG_MAX;
    if (v && !erklaerungFaellig) {
      L.mitHilfe = v;
      out.marken.push(`\n[Bildschirm: mit Hilfe — ${v === "selbst" ? "Frage selbst beantwortet" : "Lösung vorgesagt"}]`);
      out.notizen.push({ text: MIT_HILFE_NOTIZ, respond: false });
    }
  }
  if (L.regeln.dalga5) { blockMaxTurn(L, out, L.maxTurnVoll); schlussUndBildschirm(L, out, L.maxTurnVoll); }
  L.sonSprecher = "max";
  return out;
}

/** Pause/resume (page): while paused nothing is forced; on resume the pause is credited to the Punkt clock (the session clock
 *  startedAt is shifted by the page itself). */
export function pauseSetzen(L: LernState, an: boolean, pauseMs = 0): void {
  L.pausiert = an;
  if (!an && pauseMs > 0) { L.punktStartAt += pauseMs; if (L.zwang) L.zwang.at += pauseMs; }
}

/** The page's 60-second tick (the Lernen part; the checkpoint upload stays in the page). */
export function minutenTick(L: LernState, now: number, startedAt: number, d?: AbschlussDeps): Effekte {
  const out: Effekte = { marken: [], notizen: [] };
  const cur = L.plan[L.idx];
  /* DALGA 7 (e014a94d 18.4 min): he had already answered the question aloud; the timer then interrupted MAX with «die Zeichnung ist fertig» and
     MAX said «Ganz genau …, beschreiben Sie Ihre Zeichnung» to a drawing that did not exist. */
  if (L.regeln.dalga7 && L.zeichnung && !L.zeichnung.fertig && now - L.zeichnung.ab >= ZEICHNEN_MAX_MS && L.userTurns > L.punktStartTurns && Math.max(woerterVon(L.userTurnText), woerterVon(L.letzteUserAntwort ?? "")) >= 15) {
    L.zeichnung.fertig = true; out.marken.push("\n[Bildschirm: Zeichenschritt entfällt — er hat mündlich geantwortet]");
  }
  if (L.zeichnung && !L.zeichnung.fertig && now - L.zeichnung.ab >= ZEICHNEN_MAX_MS) { const e = zeichnenFertig(L, now, "zeit"); out.marken.push(...e.marken); out.notizen.push(...e.notizen); }
  // A9b: while he cannot hear MAX (≤ HOER_PAUSE_MAX_MS) the screen forces nothing — like a pause
  if (L.hoerAusfallAt && now - L.hoerAusfallAt < HOER_PAUSE_MAX_MS) return out;
  /* A1 (2026-11-20): the screen closes an «Einstieg» after vorDeckel.minuten on screen — «unsicher · später» — and shows the
     next Punkt (screen enforcement, not an instruction). Not while a punkt_abschliessen call is running. */
  const vd = L.regeln.vorDeckel;
  // DALGA 5 (d): 900321ea — the cap closed Punkt 1 at 6.00 min while he was answering MAX's Zweikammer question (speech 5.81–6.01);
  // his answer then counted for Punkt 2. Wait (≤ VOR_GNADE_MS) while he is speaking (last chunk < 4 s ago). The tick runs every 60 s,
  // so the cap closes at the first tick after his answer — 6:00 → at most 7:30.
  const vorGnade = !!L.regeln.dalga5 && !!vd && now - L.punktStartAt < vd.minuten * 60_000 + VOR_GNADE_MS
    && L.sonSprecher === "user" && now - (L.letzteUserAt ?? 0) < 4_000; // only his RUNNING answer — an open question alone does not stretch the cap
  if (d && vd && cur && cur.art === "vor" && !L.laeuft && !L.pausiert && !L.simAktiv && !L.planFertig && now - L.punktStartAt >= vd.minuten * 60_000 && !vorGnade) {
    // D1 (DALGA 1): the clock is not a content verdict → «offen · später · Zeit» (comes back at the end as before)
    const r = abschlussUndWeiter(L, cur, L.regeln.vorZeitOffen ? "offen" : "unsicher", { zeit: true }, { ...d, now: () => now, startedAt });
    out.notizen.push({ text: wechselNotiz(`Die Zeit für diesen Einstieg ist um (Bildschirm) — er kommt am Ende der Sitzung noch einmal.`, r), respond: false });
    if (L.plan[L.idx]) L.zwang = { idx: L.idx, at: now, treffer: 0 };
    L.lastToolAt = now;
    return out;
  }
  /* DALGA 7: the screen closes the Prüfungsblock itself — full and MAX has not closed it, or the hard cap. Never while he is speaking. */
  if (d && cur && L.regeln.dalga7 && cur.art === "pruefungsblock" && L.block?.schluessel === punktSchluessel(cur) && !L.laeuft && !L.pausiert && !L.simAktiv && !L.planFertig) {
    const b = L.block, spricht = L.sonSprecher === "user" ? now - (L.letzteUserAt ?? 0) < 20_000 : now - (L.letzteMaxAt ?? 0) < 8_000; // nor while MAX gives his feedback
    if (b.voll) b.vollAt ??= now;
    const voll = b.voll && now - b.vollAt! >= BLOCK_VOLL_WARTE_MS, deckel = now - L.punktStartAt >= BLOCK_MAX_MIN * 60_000;
    if ((voll || deckel) && !spricht) {
      out.marken.push(`\n[Bildschirm: Prüfungsblock vom Bildschirm beendet — ${voll ? "vollständig" : `${BLOCK_MAX_MIN} Minuten`}]`);
      const dd = { ...d, now: () => now, startedAt };
      const warum = `Der Prüfungsblock ist zu Ende (Bildschirm). ${L.blockBeendet?.has(b.schluessel) ? "Das hast du schon gesagt." : "Sag EINMAL «Dieser Prüfungsblock ist beendet.»"} ${blockRueckmeldung(L)}Ab jetzt wieder per du.`;
      const r = abschlussUndWeiter(L, cur, "unsicher", { zeit: !voll, lang: true, woerter: L.punktWoerter, langZiel: cur.langMin, keinRequeue: true }, dd);
      out.notizen.push({ text: wechselNotiz(warum, r), respond: false });
      if (L.plan[L.idx]) L.zwang = { idx: L.idx, at: now, treffer: 0 };
      L.lastToolAt = now;
      return out;
    }
  }
  /* DALGA 6: the screen closes a Vertiefung Punkt itself — MAX announced its end (VERT_SCHLUSS), or VERT_MAX_ANTWORTEN answers / VERT_MAX_MIN
     minutes are over. «sitzt» when he answered at least 3 times (the assessor still judges the transcript; a non-sitzt Vertiefung writes no row),
     else «offen». No debt either way (abschlussUndWeiter: vertOffen). */
  if (d && cur && cur.art === "vertiefung" && L.regeln.dalga5 && !L.laeuft && !L.pausiert && !L.simAktiv && !L.planFertig
    && (L.vertSchluss || L.userTurns - L.punktStartTurns >= VERT_MAX_ANTWORTEN || now - L.punktStartAt >= VERT_MAX_MIN * 60_000)) {
    const antworten = L.userTurns - L.punktStartTurns;
    if (offeneFrageAbwarten(L, now)) return out;
    /* DALGA 7 (e014a94d Punkt 3: «sitzt» by answer count although MAX had corrected him twice and the last thing he said was «einmal
       wiederholen»): with help, a correction in his last two turns or a «nicht verstanden» it stays «offen». */
    const ohneHilfe = !L.regeln.dalga7 || (L.mitHilfe === null && L.nvSayi === 0 && !(L.letzteKorrektur >= L.punktStartTurns && L.userTurns - L.letzteKorrektur < 2) && !/\b(wiederhol\w*|noch ?mal)\b/i.test(L.userTurnText));
    const r = abschlussUndWeiter(L, cur, antworten >= 3 && ohneHilfe ? "sitzt" : "offen", { keinRequeue: true }, { ...d, now: () => now, startedAt });
    out.notizen.push({ text: wechselNotiz("Die Vertiefung ist zu Ende (Bildschirm). Bleib NICHT bei diesem Thema und bringe nichts aus dem nächsten Punkt vorweg, bevor du ihn beginnst.", r), respond: false });
    if (L.plan[L.idx]) L.zwang = { idx: L.idx, at: now, treffer: 0 };
    L.lastToolAt = now;
    return out;
  }
  /* A2 (2026-11-20): the due Prüfungsblock also starts from the tick (not only when MAX closes a Punkt). A Punkt he already
     answered in closes «unsicher» (time); an untouched one stays open. */
  if (d && cur && !L.laeuft && !L.pausiert && !L.simAktiv && !L.planFertig) {
    const min = startedAt ? (now - startedAt) / 60_000 : 0;
    const bi = blockFaellig(L, min);
    if (bi > L.idx && offeneFrageAbwarten(L, now)) return out;
    if (bi > L.idx) {
      const dd = { ...d, now: () => now, startedAt };
      let r: Record<string, unknown>;
      if (L.userTurns - L.punktStartTurns > 0) r = abschlussUndWeiter(L, cur, "unsicher", { zeit: true, keinRequeue: true }, dd);
      else {
        springeZu(L, bi, min, dd);
        const next = L.plan[L.idx]; dd.zeigePunkt(next); dd.ladeFortschritt();
        r = { naechster_punkt: `${standText(L)}\n\n${dd.kompakt(next.text)}${zeichenHinweis(next)}` };
      }
      out.notizen.push({ text: wechselNotiz(L.plan[L.idx]?.art === "pruefungsblock" || L.simAktiv ? "Die Zeit für den Prüfungsblock ist da (Bildschirm) — der aktuelle Punkt kommt das nächste Mal wieder." : "Die Zeit für die Einstiege ist um (Bildschirm) — jetzt der Kernbegriff, dann der Prüfungsblock; der aktuelle Punkt kommt das nächste Mal wieder.", r), respond: false });
      if (L.plan[L.idx]) L.zwang = { idx: L.idx, at: now, treffer: 0 };
      L.lastToolAt = now;
      return out;
    }
  }
  /* K1 (b) (2026-11-20): the simulation also starts from the tick (simZwang.abMin) — the Punkt on screen closes «unsicher · Zeit»
     (untouched: no row). Before, only an accepted close started it. */
  const sz = L.regeln.simZwang;
  if (d && sz && cur && L.simText && !L.laeuft && !L.pausiert && !L.simAktiv && !L.planFertig && startedAt && now - startedAt >= sz.abMin * 60_000) {
    const dd = { ...d, now: () => now, startedAt };
    const min = (now - startedAt) / 60_000;
    const r = L.userTurns - L.punktStartTurns > 0 ? abschlussUndWeiter(L, cur, "unsicher", { zeit: true, keinRequeue: true }, dd) : simStarten(L, dd, min);
    out.notizen.push({ text: wechselNotiz("Die Lernzeit ist um (Bildschirm) — jetzt die Prüfungssimulation; der aktuelle Punkt kommt das nächste Mal wieder.", r), respond: false });
    L.lastToolAt = now;
    return out;
  }
  if (L.regeln.keinePunktNotizInSim && L.simAktiv) return out;
  // A7: one Regie note before the simulation when fewer than SATZBAU_SOLL cycles ran
  if (L.regeln.satzbau && cur && L.simText && !L.simAktiv && !L.satzbauNotizGesendet && L.satzbauZyklen < SATZBAU_SOLL && startedAt && now - startedAt >= SATZBAU_NOTIZ_MIN * 60_000) {
    L.satzbauNotizGesendet = true;
    out.notizen.push({ text: satzbauNotiz(L), respond: false });
    out.marken.push(`\n[Bildschirm: Satzbau ${L.satzbauZyklen}/${SATZBAU_SOLL} — Hinweis vor der Simulation]`);
  }
  // YUMUŞAK PUNKT BÜTÇESİ (2026-10-14): 6 dk dolunca BİR KEZ not; kapı ve «anlamadım» kuralı aynen geçerli. Kern 10 dk.
  if (cur && !L.punktZeitGemeldet && L.punktStartAt && now - L.punktStartAt > (cur.art === "kern" ? 10 : 6) * 60_000) {
    L.punktZeitGemeldet = true;
    out.notizen.push({ text: `(Regie-Notiz, nicht vorlesen: Dieser Punkt läuft seit über ${cur.art === "kern" ? 10 : 6} Minuten. Erkläre nichts Neues mehr, auch nichts aus späteren Punkten. Komm zum Abschluss: eine Prüffrage ohne Hilfe — versteht er es nicht, gilt die Regel für «nicht verstanden» weiter; sonst punkt_abschliessen.)`, respond: false });
    out.marken.push(`\n[Bildschirm: Punkt ${cur.nr} über Zeit]`);
  }
  if (cur && L.simText && !L.simAktiv && !L.simHinweis && startedAt && now - startedAt > SIM_HINWEIS_MIN * 60_000) {
    L.simHinweis = true;
    out.notizen.push({ text: "(Regie-Notiz, nicht vorlesen: Die Lernzeit ist fast um. Erkläre nichts Neues mehr — bring den aktuellen Punkt jetzt zum Abschluss (eine Prüffrage ohne Hilfe, dann punkt_abschliessen). Danach kommt die Prüfungssimulation vom System.)", respond: false });
  }
  // Fallsimulation (2026-10-15): ≈ 15 Min. — 4-Min.-Erinnerung würde die Vorbereitung stören.
  if (cur && now - L.lastToolAt > (cur.art === "fall" || cur.art === "pruefungsblock" ? 20 : 4) * 60_000) {
    out.notizen.push({ text: `(Regie-Notiz, nicht vorlesen: Du bist bei Punkt ${cur.nr} von ${cur.von} — ${cur.titel}. Prüf ihn jetzt mit einer Prüffrage ohne Hilfe und ruf dann punkt_abschliessen auf.)`, respond: false });
    L.lastToolAt = now;
  }
  return out;
}

export interface AbschlussDeps {
  now: () => number;
  startedAt: number;
  fach: string | null;
  transcript: () => string;
  mark: (s: string) => void;
  pruefer: (e: PrueferEingabe) => Promise<PrueferUrteil>;
  /** shows the Punkt on screen (page: zeigePunkt → punktZeigen + UI); undefined = no Punkt */
  zeigePunkt: (p: LernPunkt | undefined) => void;
  ladeFortschritt: () => void;
  /** page: punktKompakt (long rule lines already sent on this connection are shortened) */
  kompakt: (text: string) => string;
  /** A4b: show the neutral «Richtig ist» card (null = remove) */
  karte?: (text: string | null) => void;
}

/** Time this Punkt has been on screen in total (all showings), in ms. */
export function punktZeitMs(L: LernState, now: number): number {
  const z = L.aktSchluessel ? L.zaehler.get(L.aktSchluessel) : undefined;
  return (L.regeln.zaehlerProPunkt && z ? z.msVorher : 0) + Math.max(0, now - L.punktStartAt);
}

/* DALGA 5 phase 2 — K4/K5 rules (900321ea): «super»/«gut verstanden» after wrong or half answers, wrong answers confirmed («Du meinst
   …» = MAX said the right answer for him), Deutschfehler never corrected (0 corrections at 1 000+ words of his), «Verfolgen Sie …» in the
   middle of a du-Lernen. One line, sent once per connection with the Punkt text (lernplanSetzen). It overrides rule 6 of the system text
   for the Lernen part: Sie only inside the Prüfungsblock. */
export const DALGA5_REGELN_KOPF = "SO REAGIERST DU AUF SEINE ANTWORTEN (gilt vor allen anderen Regeln):";
export function dalga5Regeln(block: boolean): string {
  return `${DALGA5_REGELN_KOPF} (1) Ist seine Antwort falsch oder halb, sag das als Erstes, kurz und freundlich — «Nicht ganz.», «Das stimmt so nicht.» — und dann in einem Satz, was richtig ist; nie «Du meinst …», wenn er etwas anderes gesagt hat. (2) Kein Lob nach einer falschen, halben oder sehr kurzen Antwort: kein «super», kein «gut verstanden», kein «genau», kein «richtig erklärt» — fang neutral an («Okay.», «Mhm.»). Lob nur für eine vollständige, richtige Antwort in ganzen Sätzen. (3) Pro Zug korrigierst du höchstens EINEN Deutschfehler aus seinem letzten Beitrag, kurz und beiläufig: «Man sagt: …» — nur wenn er einen gemacht hat. (4) ${block ? "In diesem Prüfungsblock bist du Prüfer und sprichst ihn mit Sie an; danach wieder du." : "Ihr seid per du — auch Prüfungsfragen im Lernen stellst du in der du-Form («Erklär mir …», «Begründe …»); Sie nur im Prüfungsblock."} (5) Werkzeug-Antworten und Regie-Notizen sind nur für dich: nie vorlesen, nie wörtlich übernehmen — in eigenen Worten.`;
}
/* DALGA 5 phase 2 (K4): praise anywhere in MAX's turn, not only at its start (900321ea: «Du hast die drei Gewalten super beschrieben»,
   «Du hast die doppelte Begrenzung der Macht also gut verstanden» — page.tsx LOB_ANFANG only looked at the first words). */
const LOB_IRGENDWO = /(?:^|[.!?:]\s+)(?:mhm[,.]?\s+|ja[,.]?\s+|okay[,.]?\s+)?(ganz genau|genau|absolut richtig|richtig|perfekt|super|sehr gut|ausgezeichnet|exakt|prima|klasse|stimmt genau)\b(?!\s+(?:nicht|falsch))|\b(?:du hast|sie haben)\b[^.?!]{0,80}?\b((?:super|gut|richtig|korrekt|treffend|prima|sehr gut|toll)\s+(?:erklärt|beschrieben|verstanden|aufgeteilt|genannt|benannt|aufgezeigt|zusammengefasst|erkannt|gesagt|dargestellt|gemacht))\b/i;
export function lobImTurn(turn: string): string | null {
  const m = LOB_IRGENDWO.exec(String(turn || ""));
  return m ? (m[1] ?? m[2] ?? m[0]).trim() : null;
}
/** Weak = < 15 words, «weiss nicht»/«verstehe nicht», a question, or a filler-only turn («Und ja.»). */
export function schwacheAntwort(antwort: string): boolean {
  const t = String(antwort || "").trim();
  return !t || t.split(/\s+/).length < 15 || NICHT_VERSTANDEN.test(t) || /\?\s*$/.test(t) || /^(und )?(ja|nein|okay|mhm|genau)[.!]?$/i.test(t);
}
/* ---- DALGA 5 phase 4: Prüfungsblock state on the page ------------------------------------------------------------------------
   faz3 sim: after a relay mid-block the new connection got the full Punkt text again (ABLAUF step (1) «kündige an: Jetzt machen wir
   es wie in der Prüfung») and restarted the block (Z.206–229 → Z.239–265), «Dieser Prüfungsblock ist beendet» came twice, and the
   ETH PRÜFUNGSFRAGE «Wie kam es …? Was sind …? Was ist …? Erklären Sie …» was asked as four questions in one turn. The page now
   keeps the block: the question asked, his answer, the Langantwort, the follow-ups (hard cap 1 + 2), «beendet» once; after a relay
   the new connection gets the block POSITION, not the block script. */
export const BLOCK_NACHFRAGEN_MAX = 2;
export interface BlockZustand {
  schluessel: string; frage: string; frageGestellt: boolean; frageAntwort: string; langFrage?: string;
  langGefragt: boolean; langText: string; nachfragen: number; voll: boolean; vollGemeldet: boolean; vollAt?: number;
}
const PF_ZEILE = /\nPRÜFUNGSFRAGE( \([^)]*\))?: ([^\n]+)/;
/** The questions of a stacked ETH PRÜFUNGSFRAGE line, in order («(Gewaltenteilung)» hints stay with their question). */
export function blockFragenTeilen(zeile: string): string[] {
  const teile = String(zeile).match(/[^?]+\?(?:\s*\([^)]*\))?|[^?]+$/g) ?? [];
  return teile.map((x) => x.trim()).filter((x) => x.split(/\s+/).length >= 3);
}
/** lernplanSetzen (dalga5): a block keeps ONE Prüfungsfrage; the rest is kept for a later block (returned, never sent today). */
export function blockPunktEinFrage(p: LernPunkt): string[] {
  if (p.art !== "pruefungsblock") return [];
  const m = PF_ZEILE.exec("\n" + p.text); if (!m) return [];
  const fr = blockFragenTeilen(m[2]); if (fr.length < 2) return [];
  /* faz4 sim: the FIRST question («Wie kam es zur amerikanischen Revolution?») did not fit the Punkt (Verfassungskonvent — its
     REDEPLAN/ERWARTET); the question that shares most content words with the title + ERWARTET is kept (tie → the first). */
  const thema = inhaltsWorte(`${p.titel} ${/(?:ERWARTET|REDEPLAN)[^:\n]*: ([^\n]+)/.exec(p.text)?.[1] ?? ""}`);
  const wert = (q: string) => [...inhaltsWorte(q.replace(/\([^)]*\)/g, ""))].filter((w) => thema.has(w)).length; // «(Gewaltenteilung)» is an answer hint, not the question
  const best = fr.reduce((bi, q, i) => (wert(q) > wert(fr[bi]) ? i : bi), 0);
  const [haupt] = fr.splice(best, 1); fr.unshift(haupt);
  p.text = ("\n" + p.text).replace(PF_ZEILE, `\nPRÜFUNGSFRAGE${m[1] ?? ""}: ${fr[0]}\n(EINE Frage pro Zug — die Prüfungsfrage ist genau diese eine; weitere Protokollfragen kommen in einem späteren Block.)`).slice(1);
  return fr.slice(1);
}
const LANG_AUFFORDERUNG = /(etwa|ungefähr|rund)?\s*(zwei|2|vier bis fünf|4[–-]5)\s*minuten|am stück|alles,? was sie|erzählen sie mir|zusammenhängend/i;
const BLOCK_BEENDET = /prüfungsblock ist (jetzt )?(beendet|vorbei|zu ende)|ende des prüfungsblocks|damit ist der (prüfungs)?block (beendet|vorbei)/i;
const BLOCK_ANKUENDIGUNG = /jetzt machen wir es wie in der prüfung/i;
export const SCHLUSS_FRUEH = /für heute ist schluss|das war'?s für heute|wir hören (für heute )?auf|als kollegen[^.?!]{0,60}quatschen|(?:beim|das) nächste(?:n)? mal (?:machen wir )?(?:genau )?da weiter|bis zum nächsten mal/i;
export const BILDSCHIRM_BEHAUPTUNG = /(steht|ist) (leider |so |aber )?nicht auf (deinem|dem|ihrem) bildschirm/i;
function blockAktiv(L: LernState): LernPunkt | null {
  const cur = L.plan[L.idx];
  return L.regeln.dalga5 && L.plan.length && !L.simAktiv && !L.planFertig && cur?.art === "pruefungsblock" ? cur : null;
}
function blockStarten(L: LernState, p: LernPunkt): void {
  const k = punktSchluessel(p);
  if (L.block?.schluessel === k) return;
  const frage = PF_ZEILE.exec("\n" + p.text)?.[2]?.replace(/\s*\(EINE Frage pro Zug[^)]*\)\s*$/, "").trim() ?? "";
  L.blockBefunde = [];
  L.block = { schluessel: k, frage, frageGestellt: false, frageAntwort: "", langGefragt: false, langText: "", nachfragen: 0, voll: false, vollGemeldet: false };
}
export const BLOCK_VOLL_NOTIZ = "(Regie-Notiz, nicht vorlesen: Der Prüfungsblock ist vollständig — Prüfungsfrage, Langantwort und zwei Nachfragen. Stell KEINE weitere Frage. Sag EINMAL «Dieser Prüfungsblock ist beendet.», dann zurück zum Du, kurze Rückmeldung (was getragen hat, was fehlte), und ruf punkt_abschliessen auf.)";
/** MAX's turn in a block (called from maxText with the turn so far): question count, block position, «beendet» once, no restart. */
function blockMaxTurn(L: LernState, out: Effekte, turn: string): void {
  const cur = blockAktiv(L); const b = L.block;
  // «beendet» once — also after the block Punkt was closed (the next connection said it again at Z.269)
  if (BLOCK_BEENDET.test(turn) && L.blockMaxTurn !== L.userTurns) {
    const key = b?.schluessel ?? "";
    L.blockBeendet ??= new Set();
    if (key && L.blockBeendet.has(key)) {
      L.blockMaxTurn = L.userTurns;
      out.marken.push("\n[Bildschirm: «Prüfungsblock beendet» zum zweiten Mal]");
      out.notizen.push({ text: "(Regie-Notiz, nicht vorlesen: Den Prüfungsblock hast du schon beendet — das sagst du nicht noch einmal. Mach mit dem weiter, was jetzt dran ist.)", respond: false });
    } else if (key) { L.blockBeendet.add(key); L.blockMaxTurn = L.userTurns; }
  }
  if (!cur || !b) return;
  const fragen = fragenAnzahl(turn);
  if (fragen >= 2 && L.blockFragenTurn !== L.userTurns) {
    L.blockFragenTurn = L.userTurns;
    out.marken.push(`\n[Bildschirm: Prüfungsblock — ${fragen} Fragen in einem Zug]`);
    out.notizen.push({ text: EINE_FRAGE_NOTIZ, respond: false });
  }
  if (b.frageGestellt && BLOCK_ANKUENDIGUNG.test(turn) && L.neustartTurn !== L.userTurns) {
    L.neustartTurn = L.userTurns;
    out.marken.push("\n[Bildschirm: Prüfungsblock — Neustart verhindert]");
    out.notizen.push({ text: `(Regie-Notiz, nicht vorlesen: Der Prüfungsblock läuft schon — die Prüfungsfrage «${b.frage}» ist gestellt. Fang NICHT neu an. ${blockNaechsterSchritt(b)})`, respond: false });
  }
}
/** His turn is complete (maxText at the start of MAX's next turn): record what the block has now. */
function blockAntwortBuchen(L: LernState, antwort: string, maxTurnVorher: string): void {
  const b = L.block; if (!blockAktiv(L) || !b || !antwort) return;
  const fragteVorher = fragenAnzahl(maxTurnVorher) >= 1 || /\?\s*$/.test(maxTurnVorher);
  // the question MAX actually ASKED is stored (an «equivalent version» is allowed by the block script) — the Prüfer grades that one
  const gefragt = saetzeVon(maxTurnVorher).filter((x) => /\?["»”)]?$/.test(x) && woerterVon(x) >= 4).pop();
  if (!b.frageGestellt) { if (fragteVorher) { b.frageGestellt = true; b.frageAntwort = antwort; if (gefragt && !LANG_AUFFORDERUNG.test(gefragt)) b.frage = gefragt.trim(); } return; }
  if (!b.langGefragt && LANG_AUFFORDERUNG.test(maxTurnVorher)) {
    b.langGefragt = true; b.langText = antwort;
    b.langFrage = saetzeVon(maxTurnVorher).filter((x) => LANG_AUFFORDERUNG.test(x)).join(" ").slice(0, 300) || undefined;
    return;
  }
  if (b.langGefragt && !b.langText) { b.langText = antwort; return; }
  if (b.langGefragt && fragteVorher) {
    if (antwort.split(/\s+/).length > b.langText.split(/\s+/).length && b.nachfragen === 0 && maxTurnVorher.split(/\s+/).length <= 15) { b.langText += " " + antwort; return; } // the short mid-Langantwort question
    b.nachfragen += 1;
    if (b.nachfragen >= BLOCK_NACHFRAGEN_MAX) b.voll = true;
  }
}
function blockNaechsterSchritt(b: BlockZustand): string {
  if (b.voll) return "Nächster Schritt: Block beenden — EINMAL «Dieser Prüfungsblock ist beendet.», kurze Rückmeldung, punkt_abschliessen.";
  if (!b.frageGestellt) return `Nächster Schritt: stell die Prüfungsfrage «${b.frage}» (Sie-Ton, nur diese eine Frage).`;
  if (!b.langGefragt) return "Nächster Schritt: stell jetzt die LANGANTWORT-FRAGE (etwa zwei Minuten am Stück).";
  if (!b.langText) return "Nächster Schritt: er spricht seine Langantwort — hör zu, höchstens «Mhm».";
  return `Nächster Schritt: Nachfrage ${b.nachfragen + 1} von ${BLOCK_NACHFRAGEN_MAX} (aus NACHFRAGEN) — EINE Frage.`;
}
/** Before MAX's next turn: the block is full → the close note goes out once (pre-emptive, like vorabNotiz). */
export function blockVorabNotiz(L: LernState, now?: number): string | null {
  const b = L.block; if (!blockAktiv(L) || !b || maxSprichtNoch(L, now)) return null;
  // his turn is complete only when MAX starts; here (user turn end + quiet) count the pending answer provisionally
  if (!b.voll && b.langGefragt && b.langText && b.nachfragen === BLOCK_NACHFRAGEN_MAX - 1 && L.sonSprecher === "user" && L.userTurnText.trim()) {
    // the answer to the 2nd follow-up is being given now — the close note may go once he is quiet
    if (fragenAnzahl(L.maxTurnVoll) >= 1) { b.voll = true; b.nachfragen = BLOCK_NACHFRAGEN_MAX; }
  }
  if (!b.voll || b.vollGemeldet) return null;
  b.vollGemeldet = true;
  if (L.regeln.dalga7) { if (now !== undefined) b.vollAt ??= now; const r = blockRueckmeldung(L); if (r) return BLOCK_VOLL_NOTIZ.replace(/\)$/, () => ` ${r.trim()})`); }
  return BLOCK_VOLL_NOTIZ;
}
/** After a relay: where the block stands (instead of the block script, whose step (1) restarts it). */
export function blockRelayNotiz(L: LernState): string | null {
  const cur = blockAktiv(L); const b = L.block; if (!cur || !b) return null;
  const zeilen = cur.text.split("\n").filter((z) => /^(NACHFRAGEN|LANGANTWORT-FRAGE|REDEPLAN|ERWARTET|PRÜFUNGSFRAGE)/.test(z)).map((z) => z.slice(0, 1600));
  const beendet = L.blockBeendet?.has(b.schluessel);
  const stand = [
    b.frageGestellt ? `Prüfungsfrage «${b.frage}» — schon gestellt${b.frageAntwort ? " und beantwortet" : ""}` : "Prüfungsfrage noch nicht gestellt",
    b.langGefragt ? `Langantwort ${b.langText ? `gegeben (≈ ${b.langText.split(/\s+/).length} Wörter)` : "läuft"}` : "Langantwort noch nicht gefragt",
    `Nachfragen ${b.nachfragen} von ${BLOCK_NACHFRAGEN_MAX}`,
  ].join(" · ");
  return `(Regie-Notiz, nicht vorlesen: Die Verbindung wurde erneuert. Die Lernsitzung läuft weiter (Punkt ${cur.nr} von ${cur.von}) — keine Bilanz, kein Abschluss. Ihr seid MITTEN im Prüfungsblock «${cur.titel}»${b.frageGestellt ? " — fang ihn NICHT neu an: keine Ankündigung, keine Begrüssung, die Prüfungsfrage nicht noch einmal" : ""}. Sie-Ton, EINE Frage pro Zug. STAND: ${stand}.${beendet ? " Den Block hast du schon beendet — sag das nicht noch einmal; ruf punkt_abschliessen auf." : ` ${blockNaechsterSchritt(b)}`}\n${zeilen.join("\n")})`;
}
/** Every relay in a Lernen plan: the session is NOT over (faz3: after relay 1 the new connection went to «Für heute ist Schluss»). */
export function sitzungLaeuftSatz(L: LernState): string {
  if (!L.regeln.dalga5 || !L.plan.length || L.planFertig) return "";
  const offen = Math.max(1, L.plan.length - L.idx);
  return `Die Lernsitzung läuft weiter: noch ${offen} von ${L.plan.length} Punkten offen — KEINE Bilanz, kein Abschluss, kein «Für heute ist Schluss». `;
}
/** MAX's turn so far: early close while Punkte are open / «steht nicht auf deinem Bildschirm» (his words are his answer). */
function schlussUndBildschirm(L: LernState, out: Effekte, turn: string): void {
  if (!L.regeln.dalga5 || !L.plan.length || L.simAktiv) return;
  if (!L.planFertig && L.plan[L.idx] && SCHLUSS_FRUEH.test(turn) && L.schlussTurn !== L.userTurns) {
    L.schlussTurn = L.userTurns;
    const offen = L.plan.length - L.idx;
    out.marken.push(`\n[Bildschirm: Abschluss zu früh — noch ${offen} Punkte offen]`);
    out.notizen.push({ text: `(Regie-Notiz, nicht vorlesen: Die Sitzung ist NICHT zu Ende — noch ${offen} von ${L.plan.length} Punkten offen. Sag in EINEM Satz «Moment, wir haben noch etwas vor uns.» und mach mit «${L.plan[L.idx].titel.replace(/^Nochmal: /, "")}» weiter. Keine Bilanz, kein Abschied.)`, respond: false });
  }
  if (BILDSCHIRM_BEHAUPTUNG.test(turn) && L.bildschirmTurn !== L.userTurns) {
    L.bildschirmTurn = L.userTurns;
    out.marken.push("\n[Bildschirm: «steht nicht auf dem Bildschirm» gesagt]");
    out.notizen.push({ text: "(Regie-Notiz, nicht vorlesen: Was er eben gesagt hat, ist SEINE ANTWORT — behandle sie als Antwort (richtig/halb/falsch, kurz). Sag NIE, etwas stehe nicht auf seinem Bildschirm.)", respond: false });
  }
}
/** The «Richtig ist» card (phase 4): only ONE short sentence is read aloud; anything longer (a Musterantwort, a REDEPLAN) becomes a
 *  2–3 sentence summary on screen and the full text goes into the session record («[Lernheft: …]») — nothing is lost. */
/** page.tsx assistant_transcript_final: a tool call read aloud (the audio has already played — the page can only notice it, mark it
 *  and send the apology note; it cannot suppress it). Moved here so the test checks the page's real pattern. */
export const WERKZEUG_LAUT = /\b(sitzung_abschliessen|punkt_abschliessen|zeige_abbildung|material_abrufen|zeit_starten)\b|abschliessen\s+zusammenfassung/i;
export const KARTE_VORLESEN_MAX_WOERTER = 22;
export function karteKurzfassung(text: string): { vorlesen: boolean; kurz: string } {
  let t = String(text).replace(/^heute\s*≈[\s\S]*?Inhaltlich:\s*/i, "").replace(/^(Also|Gut|So),\s*/i, "").trim();
  t = t.charAt(0).toUpperCase() + t.slice(1);
  const saetze = t.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (saetze.length <= 1 && t.split(/\s+/).length <= KARTE_VORLESEN_MAX_WOERTER) return { vorlesen: true, kurz: t };
  const out: string[] = []; let w = 0;
  for (const x of saetze) { const n = x.split(/\s+/).length; if (out.length >= 3 || (out.length >= 2 && w + n > 45)) break; out.push(x); w += n; }
  return { vorlesen: false, kurz: out.join(" ") };
}

/* DALGA 5 phase 3 (K4 still red in the sim: «Wegen die Kontrolle.» → «Mhm, genau»). The prompt rule and the AFTER-praise note do not
   prevent the praise. Deterministic layer: when HIS turn is weak (schwacheAntwort) or repeats his previous answer, a short note goes out
   BEFORE MAX's next turn (page: when his transcript has been quiet for VORAB_RUHE_MS and MAX has not started; sim: right before his
   text is sent). Once per turn; only in a Lernen plan; not while he is giving a Langantwort (≥ 15 words is never weak). */
export const VORAB_RUHE_MS = 350;
/* phase 5 (page only — the sim sends the note before his text): Live's input transcript can arrive AFTER MAX's first output chunk; a late
   chunk of his then opens a «new user turn» while MAX is already talking. No pre-note while MAX spoke within the last VORAB_MAX_RUHE_MS. */
export const VORAB_MAX_RUHE_MS = 1500;
const maxSprichtNoch = (L: LernState, now?: number) => now !== undefined && L.letzteMaxAt !== undefined && now - L.letzteMaxAt < VORAB_MAX_RUHE_MS;
export const VORAB_NOTIZ = "(Regie-Notiz, nicht vorlesen: Seine Antwort eben war kurz, unvollständig oder schon einmal gesagt. Fang deine Antwort NICHT mit «genau», «richtig», «super», «gut» oder anderem Lob an. Sag zuerst freundlich und kurz, was fehlt oder nicht stimmt — dann EINE Frage, auf die er ausführlicher antworten muss.)";
const wortSet = (t: string) => new Set((String(t).toLowerCase().match(/\p{L}{4,}/gu) ?? []));
export function vorabNotiz(L: LernState, now?: number): string | null {
  if (maxSprichtNoch(L, now)) return null;
  if (!L.regeln.dalga5 || !L.plan.length || L.simAktiv || L.sonSprecher !== "user" || L.vorabTurn === L.userTurns) return null;
  const t = L.userTurnText.trim(); if (!t) return null;
  const vorher = L.letzteUserAntwort ?? "";
  const a = wortSet(t), b = wortSet(vorher);
  const wiederholt = a.size >= 3 && [...a].filter((w) => b.has(w)).length / a.size >= 0.7;
  if (!schwacheAntwort(t) && !wiederholt) return null;
  L.vorabTurn = L.userTurns;
  return VORAB_NOTIZ;
}
/** DALGA 5 phase 3 (1b open point): a card still held back when the session closes is shown before the close (sitzung_abschliessen
 *  refused once, like the A4a simulation card). Returns null when nothing is pending. */
export function aufgeschobeneKarteVorEnde(L: LernState, d: AbschlussDeps, opt: { wunsch?: boolean } = {}): Record<string, unknown> | null {
  if (!L.regeln.dalga5 || !L.karteAufgeschoben) return null;
  const k = L.karteAufgeschoben; L.karteAufgeschoben = undefined;
  // HIS wish to stop always closes (91c82897) — the card then goes into the session record (summary/transcript), not on screen
  if (opt.wunsch) { d.mark(`\n[Bildschirm: Richtig ist (aufgeschoben, nicht mehr gezeigt — Zusammenfassung) — ${k}]`); return null; }
  return karteZeigen(L, k, { ok: false, hinweis: "Danach rufst du sitzung_abschliessen noch einmal auf." }, d);
}
/** The Regie note when MAX praised after a weak answer (null = no note). */
export function lobNachSchwach(maxTurn: string, antwort: string): string | null {
  const lob = lobImTurn(maxTurn);
  if (!lob || !schwacheAntwort(antwort)) return null;
  return `(Regie-Notiz, nicht vorlesen: Du hast eben gelobt («${lob}»), obwohl seine Antwort kurz oder unvollständig war. Kein Lob dafür. Sag ihm in einem Satz freundlich, was fehlt oder falsch ist, und lass ihn es ergänzen.)`;
}
/** DALGA 5 phase 2 (K5): a rejection reason is an instruction for MAX, not text for Suat — 900321ea: «Und denk noch an ein eigenes
 *  Beispiel» (the rejection wording) was spoken 2×. With dalga5 every reason is framed as internal and to be paraphrased. */
export const GRUND_RAHMEN = "NUR FÜR DICH — nicht vorlesen, keine Formulierung daraus übernehmen. Sag ihm höchstens in EIGENEN Worten und in der du-Form, was als Nächstes kommt (ein Satz, eine Frage). Inhalt:";
export async function punktAbschliessen(L: LernState, a: PunktArgs, d: AbschlussDeps): Promise<Record<string, unknown>> {
  const r = await punktAbschliessenAussen(L, a, d);
  if (L.regeln.dalga5 && r.abgelehnt === true && typeof r.grund === "string" && !r.grund.startsWith(GRUND_RAHMEN)) return { ...r, grund: `${GRUND_RAHMEN} ${r.grund}` };
  return r;
}
async function punktAbschliessenAussen(L: LernState, a: PunktArgs, d: AbschlussDeps): Promise<Record<string, unknown>> {
  L.laeuft = true;
  try {
    const cur = L.plan[L.idx];
    const r = await punktAbschliessenKern(L, a, d);
    /* A2 (2026-11-20): a rejected call does not delay a due Prüfungsblock — the Punkt closes «unsicher» (time) and the block starts. */
    const minJetzt = d.startedAt ? (d.now() - d.startedAt) / 60_000 : 0;
    const fz = r.abgelehnt && cur && L.plan[L.idx] === cur && !L.simAktiv ? blockFaellig(L, minJetzt) : -1;
    if (cur && fz > L.idx) {
      const zuBlock = L.plan[fz].art === "pruefungsblock";
      const w = abschlussUndWeiter(L, cur, "unsicher", { zeit: true, keinRequeue: true }, d);
      return { ...w, hinweis: zuBlock || L.simAktiv
        ? "Die Zeit für den Prüfungsblock ist da — dieser Punkt bleibt offen (unsicher) und kommt das nächste Mal wieder. Sag in EINEM Satz die richtige Antwort, ohne Bewertung, dann beginne den Block."
        : "Die Zeit für die Einstiege ist um — dieser Punkt bleibt offen (unsicher) und kommt das nächste Mal wieder. Sag in EINEM Satz die richtige Antwort, ohne Bewertung, dann beginne den nächsten Punkt (Kernbegriff)." };
    }
    /* K1 (b) (2026-11-20): a rejected call after SIM_AB_MIN does not delay the Prüfungssimulation — the Punkt closes «unsicher · Zeit». */
    if (r.abgelehnt && cur && L.regeln.simZwang && L.simText && L.plan[L.idx] === cur && !L.simAktiv && minJetzt >= SIM_AB_MIN) {
      const w = abschlussUndWeiter(L, cur, "unsicher", { zeit: true, keinRequeue: true }, d);
      return { ...w, hinweis: "Die Lernzeit ist um — dieser Punkt bleibt offen (unsicher) und kommt das nächste Mal wieder. Sag in EINEM Satz die richtige Antwort, ohne Bewertung; dann beginnt die Prüfungssimulation (unten)." };
    }
    return r;
  } finally { L.laeuft = false; }
}

/** A2: index of the Prüfungsblock that is due now (REGELN.blockZwang), or -1. Due = minute ≥ minuten[n] where n is the number of
 *  blocks already shown, and the Punkt on screen is not a block. */
export function blockFaellig(L: LernState, minuten: number): number {
  const bz = L.regeln.blockZwang; if (!bz) return -1;
  const grenze = bz.minuten[L.bloeckeGezeigt.size];
  if (grenze === undefined || minuten < grenze) return -1;
  // DALGA 7: one concept, one block → teach it first (the block came at minute 15 with 2 of 5 Punkte untaught)
  if (L.regeln.dalga7 && minuten < EIN_BLOCK_AB_MIN && L.bloeckeGezeigt.size === 0 && L.plan.filter((p) => p.art === "pruefungsblock").length === 1) return -1;
  const cur = L.plan[L.idx];
  if (!cur || cur.art === "pruefungsblock") return -1;
  const bi = L.plan.findIndex((p, i) => i >= L.idx && p.art === "pruefungsblock" && !L.bloeckeGezeigt.has(punktSchluessel(p)));
  const nf = L.regeln.blockNachFokus;
  if (bi > L.idx && nf && L.bloeckeGezeigt.size === 0 && minuten < nf.spaetestensMin) {
    const kid = L.plan[bi].unitId.split(":")[0];
    const fokus = (p: LernPunkt) => (p.art === "begriff" || p.art === "schritt") && p.unitId.split(":")[0] === kid;
    if (L.plan.some((p, i) => i < bi && fokus(p))) {
      const zu = L.results.some((r) => r.status !== "abgelehnt" && L.plan.some((p) => p.unitId === r.unitId && fokus(p)));
      if (!zu) {
        if (fokus(cur)) return -1; // the focus Punkt is on screen: let it close (at the latest spaetestensMin)
        const fi = L.plan.findIndex((p, i) => i > L.idx && i < bi && fokus(p));
        if (fi > L.idx) return fi;
      }
    }
  }
  return bi;
}
/** The forced jump to plan[ziel]. Before DALGA 7 the Punkte in between were left for another day even when the session had 20 minutes to
 *  go (e014a94d: Molekülstoffe and the melting points were never taught; after the block the screen went back to Punkt 1). Now they move right
 *  BEHIND the block: new ones first, «Nochmal» rounds after them. A jump to a Kernbegriff (blockNachFokus) keeps the old behaviour. */
function springeZu(L: LernState, ziel: number, minuten: number, d: AbschlussDeps): void {
  const n = ziel - L.idx, wohin = sprungZiel(L, ziel), block = L.plan[ziel]?.art === "pruefungsblock";
  if (L.regeln.dalga7 && block) {
    const weg = L.plan.splice(L.idx, n);
    const nochmal = (p: LernPunkt) => p.titel.startsWith("Nochmal: ");
    L.plan.splice(L.idx + 1, 0, ...weg.filter((p) => !nochmal(p)), ...weg.filter(nochmal));
    d.mark(`\n[Bildschirm: Zeit (${Math.round(minuten)} Min.) — weiter ${wohin}, ${n} Punkte kommen nach dem Block]`);
    return;
  }
  d.mark(`\n[Bildschirm: Zeit (${Math.round(minuten)} Min.) — weiter ${wohin}, ${n} Punkte für das nächste Mal]`);
  L.idx = ziel;
}
/** DALGA 7: MAX's question is open (he has not answered yet) → the screen waits with a switch, at most OFFENE_FRAGE_GNADE_MS. */
function offeneFrageAbwarten(L: LernState, now: number): boolean {
  if (!L.regeln.dalga7 || !L.plan.length) return false;
  const offen = L.sonSprecher === "user" ? now - (L.letzteUserAt ?? 0) < 4_000 : /\?["»”)]?\s*$/.test(L.maxTurnVoll.trim());
  if (!offen) { L.offeneFrageSeit = undefined; return false; }
  L.offeneFrageSeit ??= now;
  if (now - L.offeneFrageSeit < OFFENE_FRAGE_GNADE_MS) return true;
  L.offeneFrageSeit = undefined; return false;
}
/** DALGA 7: what the block showed — for MAX's one-time feedback (the screen shows the same list). */
export function blockRueckmeldung(L: LernState): string {
  const { sache, deutsch } = blockBesprechung(L.blockBefunde ?? []);
  if (!sache.length && !deutsch.length) return "";
  return `Rückmeldung in höchstens drei Sätzen, ehrlich, kein Pauschallob.${sache.length ? ` Das war falsch — richtig ist: ${sache.join(" · ")}` : ""}${deutsch.length ? ` Deutsch: ${deutsch.join(" · ")}` : ""} `;
}
/** Screen text for a forced jump to plan[ziel] (block or, K1 (a), the concept's first begriff/schritt). */
function sprungZiel(L: LernState, ziel: number): string { return L.plan[ziel]?.art === "pruefungsblock" ? "zum Prüfungsblock" : "zum Kernbegriff des Blocks"; }

/** A rejection that counts for ABG_MAX, the Einstieg cap and the Prüfungsblock's two tries — the D13 round row does not (it is a second
 *  chance after help, not a rejection of an answer). */
const zaehltAlsAblehnung = (r: UnitResult) => r.status === "abgelehnt" && r.grund !== "mit_hilfe_neu";
/** Row identity of the Punkt; with REGELN.quelleAlleZeilen (D7) every row also carries the real question's ref and type. */
function zeileBasis(L: LernState, cur: LernPunkt): { unitId: string; nr: number; quelle_ref?: string; frage_typ?: string } {
  return { unitId: cur.unitId, nr: cur.nr, ...(L.regeln.quelleAlleZeilen && cur.quelleRef ? { quelle_ref: cur.quelleRef } : {}), ...(L.regeln.quelleAlleZeilen && cur.frageTyp ? { frage_typ: cur.frageTyp } : {}) };
}
/** D2: the ladder of today's plan — id → AFB level, concept (unitId before «:» of the Punkt whose text or `leiter` field carries it)
 *  and question text. Text lines «- [id] AFB III · …: frage» / «- [id] schwerer als die Prüfung: …» as before; `leiter` adds the
 *  Tagespaket fragetypen ids (REGELN.iiiProKonzept). */
export function leiterKarte(plan: LernPunkt[], mitFeld: boolean): Map<string, { afb: string; konzept: string; frage: string }> {
  const m = new Map<string, { afb: string; konzept: string; frage: string }>();
  for (const p of plan) {
    const k = p.unitId.split(":")[0];
    for (const x of p.text.matchAll(/^- \[([^\]]+)\] AFB (I{1,3}) ·[^:\n]*:\s*([^\n]*)|^- \[([^\]]+)\] (?:schwerer als die Prüfung|Verknüpfung):\s*([^\n]*)/gm)) {
      const id = x[1] ?? x[4]; if (!m.has(id)) m.set(id, { afb: x[2] ?? "III", konzept: k, frage: (x[3] ?? x[5] ?? "").trim() });
    }
    if (mitFeld) for (const q of p.leiter ?? []) if (q?.id && !m.has(q.id)) m.set(q.id, { afb: q.afb === "plus" || q.afb === "verknuepfung" ? "III" : q.afb, konzept: k, frage: q.frage ?? "" });
  }
  return m;
}
/** MAX's turn ends with a real question (≥ 5 words; «Alles klar?» is none). */
export function frageAmEnde(turn: string): boolean {
  const s = saetzeVon(String(turn ?? "")).map((x) => x.trim()).filter(Boolean).slice(-2);
  return s.some((x, i) => /\?["»”)]?$/.test(x) && (woerterVon(x) >= 5 || (i === s.length - 1 && /was sagst du/i.test(x))));
}
async function punktAbschliessenKern(L: LernState, a: PunktArgs, d: AbschlussDeps): Promise<Record<string, unknown>> {
  if (L.karteOffenTurn) { const m = karteAuswerten(L); if (m) d.mark(m); }
  const plan = L.plan; const cur = plan[L.idx];
  L.lastToolAt = d.now();
  if (L.simAktiv) return { ok: true, hinweis: "Die Prüfungssimulation läuft — kein punkt_abschliessen mehr. Mach sie zu Ende (Antwort am Stück, Nachfragen, kurze Rückmeldung ohne Note), dann rufst du sitzung_abschliessen auf." };
  if (!cur) { L.planFertig = true; return { fertig: true, hinweis: `Alle Punkte bearbeitet. Schluss: Gib jetzt eine KURZE Zusammenfassung (höchstens vier Sätze): wie viele Punkte heute sitzen, welche noch unsicher sind, und womit ihr das nächste Mal beginnt.${L.regeln.abschlussListe ? ` ${abschlussListe(L)}` : ""} Danach rufst du sitzung_abschliessen auf und sagst nichts mehr.` }; }
  const antworten0 = L.userTurns - L.punktStartTurns;
  // 2026-11-20 (D1): the screen switched by itself less than a minute ago (or nothing was answered yet) → this call was meant for
  // the previous Punkt. Not counted, no row.
  // Bounded: at most 2 such answers per screen switch, and never against his «weiter».
  /* DALGA 7 (e014a94d Punkt 2): MAX asked the Stufe-III question and called punkt_abschliessen in the SAME turn — «Stufe III» was credited for a
     question he never answered, and his answer fell into the next Punkt. Refused once per Punkt, no gate count. */
  if (L.regeln.dalga7 && L.sonSprecher === "max" && antworten0 > 0 && cur.art !== "pruefungsblock" && L.weiterWunsch !== L.idx && L.offenAbgelehnt !== punktSchluessel(cur)
    && L.wiederholtPunkt !== L.idx && L.stoppPunkt !== L.idx && frageAmEnde(L.maxTurnVoll)) {
    L.offenAbgelehnt = punktSchluessel(cur);
    d.mark("\n[Bildschirm: Abschluss verschoben — deine Frage ist noch offen]");
    return { ok: false, abgelehnt: true, hinweis: "Noch nicht: du hast ihm eben eine Frage gestellt, und er hat noch nicht geantwortet. Sag jetzt NICHTS, stell keine neue Frage — warte seine Antwort ab. Danach rufst du punkt_abschliessen auf." };
  }
  if (L.zwang && L.zwang.idx === L.idx && L.zwang.treffer < 2 && L.weiterWunsch !== L.idx && (d.now() - L.zwang.at < 60_000 || antworten0 === 0)) {
    L.zwang.treffer += 1;
    return { ok: true, hinweis: `Der Bildschirm ist schon bei Punkt ${cur.nr} — ${cur.titel}. Der vorige Punkt ist abgeschlossen; beginne jetzt diesen (kein punkt_abschliessen, bevor er hier geantwortet hat).` };
  }
  L.zwang = null;
  const weiterGewollt = L.weiterWunsch === L.idx;
  if (weiterGewollt) { // Suat «weiter» sagte: alle Kapazitäten zu, ehrlich «unsicher», kein Nochmal
    L.gateAblehnung = Math.max(L.gateAblehnung, 5);
    a = { ...a, status: "unsicher" };
    L.nochmal.add(cur.unitId);
    d.mark(`\n[Bildschirm: Punkt auf seinen Wunsch beendet (weiter)]`);
  }
  /* B3 (2026-11-20): the drawing step is not done → not accepted yet (no row, no gate count); «weiter» passes. */
  if (L.zeichnung && !L.zeichnung.fertig && !weiterGewollt) {
    if (d.now() - L.zeichnung.ab < ZEICHNEN_MAX_MS) return { ok: false, hinweis: "Der Zeichenschritt läuft noch (Bildschirm) — kein punkt_abschliessen. Warte, bis er «fertig» sagt; dann lässt du ihn die Zeichnung beschreiben." };
    const e = zeichnenFertig(L, d.now(), "zeit"); for (const m of e.marken) d.mark(m);
  }
  /* A5 (2026-11-20): this showing is «mit Hilfe» → a sitzt claim closes «unsicher · mit Hilfe» right away, no further rejection
     round (the gates close); the Punkt comes back as Nochmal. */
  /* D13 (DALGA 1, Suat 2026-12-01): after «mit Hilfe» the first sitzt claim is refused ONCE — MAX asks ONE NEW question (never the
     same), without help; the round is watched (maxText: a hint → «mit Hilfe» again; the same question → does not count). A correct
     unaided answer then goes through every other gate and can close «sitzt». The second «mit Hilfe» claim closes as in A5. */
  const abgVorher = L.results.filter((r) => r.unitId === cur.unitId && zaehltAlsAblehnung(r) && r.at >= L.punktErstAt).length;
  const runde = L.mitHilfeRunde;
  if (L.regeln.mitHilfeNeueFrage && runde && a.status === "sitzt" && L.mitHilfe === null && (runde.wiederholt || L.userTurns <= runde.ab)) L.mitHilfe = "hinweis";
  // not for an Einstieg past its cap (the clock rules there), not while a «nicht verstanden» re-explanation is pending (that gate
  // refuses first — the one round is not spent on it)
  const vorGedeckelt = cur.art === "vor" && L.regeln.vorDeckel !== null && (abgVorher >= L.regeln.vorDeckel.ablehnungen || d.now() - L.punktStartAt >= L.regeln.vorDeckel.minuten * 60_000);
  const nvAnstehend = L.nvTurn >= L.punktStartTurns && ((L.regeln.nvErklaerPflicht && L.nvWartet) || L.userTurns - L.nvTurn < 3);
  const d13Frei = L.regeln.mitHilfeNeueFrage && L.regeln.mitHilfe && L.mitHilfe !== null && a.status === "sitzt" && !weiterGewollt && !runde && !vorGedeckelt
    && abgVorher < ABG_MAX && L.stoppPunkt !== L.idx && !L.results.some((r) => r.unitId === cur.unitId && r.grund === "mit_hilfe_neu" && r.at >= L.punktErstAt);
  // «nicht verstanden» pending: neither the round nor the A5 close now — the «nicht verstanden» gate below refuses first, the round stays
  const d13Warten = d13Frei && nvAnstehend;
  if (d13Frei && !nvAnstehend) {
    const frage = letzteMaxFrage(d.transcript());
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "mit_hilfe_neu", at: d.now() });
    d.mark(`\n[Bildschirm: mit Hilfe — eine neue Frage ohne Hilfe]`);
    L.mitHilfe = null; L.hinweise = 0; L.mitHilfeRunde = { ab: L.userTurns, frage, wiederholt: false };
    // the call arrives in the middle of MAX's turn: what he said BEFORE the refusal is not judged again for the new round
    L.maxTurnVoll = ""; L.maxTurnAnfang = "";
    return { abgelehnt: true, grund: `Nicht 'sitzt' — er hatte dabei Hilfe. Stell jetzt EINE NEUE Prüffrage zu diesem Punkt (anderer Fall oder andere Richtung — NICHT noch einmal ${frage ? `«${frage.slice(0, 160)}»` : "dieselbe Frage"}), ohne jede Hilfe, und lass ihn vollständig antworten. Beantwortet er sie selbst richtig, schliesst du mit 'sitzt' ab; braucht er wieder Hilfe, mit 'unsicher'.` };
  }
  const mitHilfeZu = L.regeln.mitHilfe && L.mitHilfe !== null && a.status === "sitzt" && !weiterGewollt && !d13Warten;
  if (mitHilfeZu) { L.gateAblehnung = Math.max(L.gateAblehnung, 5); a = { ...a, status: "unsicher" }; }
  /* HARD CAP (2026-10-27, uzh-a4: bio-mol-01 10-25, tanim 4× abgelehnt in 6 Min.; 10-20 schritt/begriff 6–9× hintereinander —
     2/100 Lernen-Einheiten in 5 Sitzungen). Bei ≥ ABG_MAX Ablehnungen dieses Punkts schliesst er als «unsicher», alle Kapaz
     geschlossen (kein Weiterzählen, keine Prüfer-Ablehnung); die Nochmal-Logik bringt ihn einmal zurück, dann geht es weiter.
     Die erste Prüfung unten lehnte «sitzt» mit Hilfe-Flag ohne Zähler ab → Schleife ohne Ende. */
  const abgAnz = L.results.filter((r) => r.unitId === cur.unitId && zaehltAlsAblehnung(r) && r.at >= L.punktErstAt).length;
  if (abgAnz >= ABG_MAX) {
    L.gateAblehnung = Math.max(L.gateAblehnung, 5);
    a = { ...a, status: "unsicher" };
  }
  /* A1 VOR-DECKEL (2026-11-20, KARAR 1; 07a32c1e: three Einstieg units took 27 of the first 37 minutes, 3–4 rejections each,
     the first Prüfungsblock started at minute 37). After the cap no further rejection: the gates close — a «sitzt» that passes
     the Prüfer still counts, anything else is «unsicher · später». */
  const vorDeckel = cur.art === "vor" && L.regeln.vorDeckel !== null
    && (abgAnz >= L.regeln.vorDeckel.ablehnungen || d.now() - L.punktStartAt >= L.regeln.vorDeckel.minuten * 60_000);
  if (vorDeckel) L.gateAblehnung = Math.max(L.gateAblehnung, 5);
  if (a.status === "sitzt" && (a.letzte_antwort_ohne_korrektur_richtig !== true || a.hilfe_gebraucht !== false)) {
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "hilfe_flag", at: d.now() });
    return { abgelehnt: true, grund: "Nicht 'sitzt': er brauchte Hilfe oder Korrektur. Stell jetzt eine NEUE Prüffrage zu diesem Punkt (andere Variante), ohne Hilfe. Erst wenn er sie selbst richtig beantwortet, schliesst du mit 'sitzt' ab — sonst nach einer weiteren Runde mit 'unsicher'." };
  }
  const antworten = L.userTurns - L.punktStartTurns;
  const wdh = cur.rolle === "wiederholung";
  const kapiAcik = L.gateAblehnung < 3; // 3 retten sonra kapı kapanır (sonsuz ret olmasın)
  const minSitzt = wdh ? 1 : 3, minUnsicher = wdh ? 2 : 4; // 2026-10-17: 3→2 denendi, Suat reddetti (kontrol derinliği azalmaz)
  /* SITZT KALİTESİ (2026-10-14): (a) ERWARTET'teki anahtar kelimelerden HİÇBİRİ onun sözlerinde yoksa «sitzt» şüpheli.
     (b) Kapı kapandıktan sonra şüpheli «sitzt» KABUL EDİLMEZ, «unsicher» yazılır. */
  const kok = (w: string) => w.toLowerCase().normalize("NFC").slice(0, 6);
  const erw = /ERWARTET \(nur für dich\): ([^\n]+)/.exec(cur.text)?.[1] ?? "";
  const anahtar = [...new Set((erw.match(/\p{Lu}[\p{L}-]{6,}/gu) ?? []).map(kok))].slice(0, 12);
  const sozler = new Set((L.punktSuat.match(/[\p{L}-]{6,}/gu) ?? []).map(kok));
  const anahtarYok = anahtar.length >= 3 && !anahtar.some((k) => sozler.has(k));
  const korrekturSonrasi = L.userTurns - L.letzteKorrektur < 2 && L.letzteKorrektur >= L.punktStartTurns;
  if (a.status === "sitzt" && !wdh && anahtarYok) {
    if (kapiAcik) {
      L.gateAblehnung += 1;
      L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "anahtar_yok", at: d.now() });
      return { abgelehnt: true, grund: "Nicht 'sitzt': in seinen eigenen Worten zu diesem Punkt kam noch KEIN Kernbegriff aus dem ERWARTET vor. Lass ihn den Kern zusammenhängend selbst erklären (4–5 Sätze, mit den Fachbegriffen), dann neue Prüffrage ohne Hilfe." };
    }
    a = { ...a, status: "unsicher" };
  }
  if (!kapiAcik && a.status === "sitzt" && !wdh && (korrekturSonrasi || antworten < minSitzt)) a = { ...a, status: "unsicher" };
  if (kapiAcik && a.status === "sitzt" && antworten >= minSitzt && korrekturSonrasi) {
    L.gateAblehnung += 1;
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "korrektur_wiederholt", at: d.now() });
    return { abgelehnt: true, grund: "Nach deiner letzten Korrektur hat er nur das Korrigierte wiederholt — das ist mit Hilfe. Stell jetzt eine NEUE Prüffrage zu diesem Punkt (andere Richtung, anderes Beispiel, Warum-Frage), ohne Hinweis. Erst wenn er DIE selbst richtig beantwortet: «sitzt»." };
  }
  if (kapiAcik && a.status === "sitzt" && antworten < minSitzt) {
    L.gateAblehnung += 1;
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "zu_frueh_sitzt", at: d.now() });
    return { abgelehnt: true, grund: `Zu früh: er hat zu diesem Punkt erst ${antworten}× geantwortet. Vor «sitzt» fehlen noch: (a) ausführlich erklären (2–3 Häppchen mit Beispiel), (b) ER erklärt es zusammenhängend in eigenen Worten zurück, (c) eine Prüffrage auf Prüfungsniveau OHNE Hilfe, die NICHT wörtlich deinem Erklärten entspricht. Mach den nächsten fehlenden Schritt jetzt.` };
  }
  // DALGA 5 (c): after a repetition note in this Punkt an «unsicher» close passes the «not yet» gates (this one, Stufe III, Langantwort):
  // the note offered punkt_abschliessen; 900321ea Punkt 3 was refused at 20.59 + 20.79 and MAX replayed the carryover after each refusal.
  const wiederholtFrei = !!L.regeln.dalga5 && L.wiederholtPunkt === L.idx && a.status !== "sitzt";
  if (kapiAcik && a.status !== "sitzt" && antworten < minUnsicher && L.stoppPunkt !== L.idx
    && !(L.regeln.dalga5 && (wiederholtFrei || cur.art === "pruefungsblock"))) {
    L.gateAblehnung += 1;
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "zu_frueh_unsicher", at: d.now() });
    return { abgelehnt: true, grund: `Noch nicht aufgeben: erst ${antworten} Antworten. Erklär es ANDERS (neues Beispiel, anderer Zugang), lass ihn zurückerklären und stell eine NEUE Prüffrage. «unsicher» erst nach zwei erfolglosen Runden.` };
  }
  const seitNv = L.userTurns - L.nvTurn;
  const nvOffen = L.regeln.nvErklaerPflicht && L.nvWartet && !weiterGewollt;
  if (!(L.regeln.dalga7 && cur.art === "pruefungsblock") && L.nvTurn >= L.punktStartTurns && L.gateAblehnung < 5 && (nvOffen || seitNv < 3 || (a.status !== "sitzt" && L.nvSayi < 2))) {
    L.gateAblehnung += 1;
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "nicht_verstanden", at: d.now() });
    if (nvOffen) return { abgelehnt: true, grund: "Er hat gesagt, dass er es NICHT versteht — und seitdem hast du NICHT neu erklärt (Bildschirm: nur Bewertung und neue Frage). Nicht abschliessen: erkläre DENSELBEN Inhalt jetzt einfacher und anders (Alltagsbild, kleine Schritte mit je einer Mini-Frage), lass ihn es selbst in ganzen Sätzen erklären und stell eine NEUE Prüffrage ohne Hilfe." };
    return { abgelehnt: true, grund: seitNv < 3
      ? `Er hat gesagt, dass er es NICHT versteht — erst ${Math.max(0, seitNv)} Antwort(en) seitdem. Nicht abschliessen: erkläre es einfacher und anders (Alltagsbild, kleine Schritte, Mini-Fragen), lass ihn es selbst in ganzen Sätzen erklären und stell eine NEUE Prüffrage ohne Hilfe.`
      : "Nicht aufgeben: Er hat es nicht verstanden, und du hast es erst EINMAL neu erklärt. Erkläre es ein zweites Mal auf einem ganz anderen Weg (anderes Bild, andere Reihenfolge, ein Wort Türkisch, wenn es hilft) und prüfe erneut." };
  }
  const block = cur.art === "pruefungsblock";
  const lang = (cur.art === "kern" || block) && !wdh;
  /* AFB STUFE (2026-10-24, uzh-prep B — «sitzt yalnız III'ten sonra»). Kimlik paketteyse basamak paketten okunur. */
  const fragenIds = (a.frage_id ?? []).filter((x) => typeof x === "string").slice(0, 12);
  let prueferDiesmal: string | null | undefined; // verdict of the Prüfer in THIS call (undefined = not asked)
  const stufeRang = (x?: string) => x === "III" ? 3 : x === "II" ? 2 : x === "I" ? 1 : 0;
  const leiterAfb = new Map<string, string>();
  for (const p of plan) for (const m of p.text.matchAll(/^- \[([^\]]+)\] AFB (I{1,3}) ·|^- \[([^\]]+)\] (?:schwerer als die Prüfung|Verknüpfung):/gm)) leiterAfb.set(m[1] ?? m[3], m[2] ?? "III");
  /* D2 (DALGA 1): the ladder per concept, with the edge's `leiter` field (fragetypen ids, e.g. «chem-stoff-02:c0:t9» — 30.11 it was
     refused because only FRAGENLEITER lines were read). */
  const pk = L.regeln.iiiProKonzept;
  const lk = pk ? leiterKarte(plan, true) : null;
  if (lk) for (const [id, x] of lk) if (!leiterAfb.has(id)) leiterAfb.set(id, x.afb);
  const kid = cur.unitId.split(":")[0];
  // III ids asked today for THIS concept (any of its Punkte, this call included) / every id asked today (any concept)
  const heuteIds = L.results.flatMap((r) => r.frage_id ?? []);
  const iiiHeuteKonzept = lk ? [...L.results.filter((r) => r.unitId.split(":")[0] === kid).flatMap((r) => r.frage_id ?? []), ...(a.frage_id ?? [])]
    .filter((x) => lk.get(x)?.afb === "III" && lk.get(x)?.konzept === kid) : [];
  const offeneIII = (k: string) => lk ? [...lk].filter(([id, x]) => x.afb === "III" && x.konzept === k && !heuteIds.includes(id) && !(a.frage_id ?? []).includes(id)) : [];
  const naechsteIII = () => { const o = offeneIII(kid)[0]; return o ? ` Nimm diese, noch nicht gestellt: [${o[0]}] ${o[1].frage.slice(0, 220)}` : ""; };
  const belegt = fragenIds.map((x) => leiterAfb.get(x)).filter((x): x is string => Boolean(x));
  const stufe = belegt.length ? belegt.reduce((m, x) => stufeRang(x) > stufeRang(m) ? x : m, "I") : (a.stufe ?? "");
  /* 2026-11-27: fallback rungs («jq:» — operator-labelled jury questions, edge leiterAusKonzept) satisfy the III-Pflicht but do NOT grant
     «sitzt»: their AFB label is a regex (9 of 191 judged by the blind judge — all 9 agreed, 182 unjudged). «sitzt» needs a judged rung. */
  const belegtGeprueft = fragenIds.filter((x) => !x.startsWith("jq:")).map((x) => leiterAfb.get(x)).filter((x): x is string => Boolean(x));
  const stufeSitzt = belegtGeprueft.length ? belegtGeprueft.reduce((m, x) => stufeRang(x) > stufeRang(m) ? x : m, "I") : (belegt.length ? "II" : (a.stufe ?? ""));
  // 2026-10-24 (uzh-prep denetimi §6): «sitzt» her öğretim biriminde III'ten sonra; vor/tekrar serbest.
  /* DALGA 6: a spoken Vertiefung Punkt (the explanation right after the definition) has no Stufe-III / own-example / III-Pflicht gate. */
  const vertFrei = L.regeln.dalga5 === true && cur.art === "vertiefung";
  const stufeMin = !leiterAfb.size || wdh || cur.art === "vor" || vertFrei ? 0 : 3;
  /* EIGENES BEISPIEL (2026-10-24): vor/tekrar dışında kendi örneği yoksa ret. */
  if (a.status === "sitzt" && !wdh && cur.art !== "vor" && !vertFrei && a.eigenes_beispiel !== true) {
    if (kapiAcik) {
      L.gateAblehnung += 1;
      L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "kein_eigenes_beispiel", at: d.now() });
      return { abgelehnt: true, grund: "Nicht 'sitzt': er hat in diesem Punkt noch kein EIGENES Beispiel gebracht (nicht aus deiner Erklärung oder Frage). Verlang jetzt eins («Nennen Sie ein eigenes Beispiel — nicht meins.»), prüfe es auf Richtigkeit; danach erneut punkt_abschliessen mit eigenes_beispiel." };
    }
    a = { ...a, status: "unsicher" };
  }
  if (a.status === "sitzt" && stufeRang(stufeSitzt) < stufeMin) {
    if (kapiAcik) {
      L.gateAblehnung += 1;
      L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "stufe", at: d.now(), stufe, frage_id: fragenIds });
      return { abgelehnt: true, grund: `Nicht 'sitzt': erreicht ist Stufe ${stufe || "?"}, für «sitzt» braucht es Stufe III (Prüfungsfrage ohne Hilfe). Stell jetzt die nächsthöhere Frage aus der FRAGENLEITER (eine noch nicht gestellte), ohne Hilfe; danach erneut punkt_abschliessen mit stufe und frage_id.${pk ? naechsteIII() : ""}` };
    }
    a = { ...a, status: "unsicher" };
  }
  /* STUFE-III-PFLICHT (2026-11-27, REGELN.iiiPflicht): «unsicher» closes only after a III rung was asked (once per Punkt). */
  /* only a III rung id from the ladder counts — MAX's own «stufe: III» claim does not (24–27.11: vor/begriff/schritt closes with stufe III and no frage_id) */
  // D2: per concept — needed while the concept has a III rung not asked today and none of its III rungs was asked today
  const iiiNoetig = pk ? offeneIII(kid).length > 0 && iiiHeuteKonzept.length === 0 : [...leiterAfb.values()].includes("III") && !belegt.includes("III");
  const blockVoll = L.regeln.dalga5 && cur.art === "pruefungsblock" && L.block?.schluessel === punktSchluessel(cur) && L.block.voll; // phase 4: hard cap reached
  if (L.regeln.iiiPflicht && kapiAcik && iiiNoetig && !wdh && cur.art !== "vor" && !vertFrei && a.status !== "sitzt" && !blockVoll
    && !weiterGewollt && abgAnz < ABG_MAX && L.stoppPunkt !== L.idx && !wiederholtFrei
    && !L.results.some((r) => r.unitId === cur.unitId && r.grund === "stufe_iii_fehlt" && r.at >= L.punktErstAt)) {
    L.gateAblehnung += 1;
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "stufe_iii_fehlt", at: d.now(), stufe, frage_id: fragenIds });
    return { abgelehnt: true, grund: `Noch nicht abschliessen: In diesem Punkt wurde noch KEINE Stufe-III-Frage gestellt (erreicht: ${stufe || "keine Stufe"}). Stell JETZT eine noch nicht gestellte AFB-III-Frage aus der FRAGENLEITER dieses Punkts — ${L.regeln.dalga5 && cur.art !== "pruefungsblock" ? "in der du-Form (ihr seid im Lernen)" : "im Sie-Ton wie in der Prüfung"}, ohne Hilfe, eine einzige Frage —, lass ihn vollständig antworten und ruf danach punkt_abschliessen mit stufe und frage_id auf. Eine Definitionsfrage («Was ist …?») zählt nicht.${pk ? naechsteIII() : ""}` };
  }
  /* PRÜFUNGSBLOCK (2026-10-23): öğret + tekrar ile en çok iki deneme — iki retten sonra «unsicher» kapanır (döngü yok). */
  if (block && L.results.filter((r) => r.unitId === cur.unitId && zaehltAlsAblehnung(r) && r.at >= L.punktErstAt).length >= 2 && a.status === "sitzt") a = { ...a, status: "unsicher" };
  const woerter = L.punktWoerter;
  // 2026-10-24 (C): dil dersi bloğunda Langantwort 1–2 dk'lık kapanış monoloğu (A2 ≈ 80 kelime/dk).
  const sprachBlock = block && (d.fach === "englisch" || d.fach === "franzoesisch");
  // DALGA 1 (Suat 2026-12-01): graduated target of this kern unit (edge langMin: 250 → 400 → 550); the end goal stays 4–5 minutes
  const stufeLang = !sprachBlock && L.regeln.langStufen && typeof cur.langMin === "number" && cur.langMin > 0 && cur.langMin < LANG_MIN_WOERTER_DE;
  const LANG_MIN_WOERTER = sprachBlock ? 120 : stufeLang ? cur.langMin! : LANG_MIN_WOERTER_DE;
  const zielSatz = stufeLang ? `Ziel heute: ≈ ${LANG_MIN_WOERTER}+ Wörter am Stück (≈ ${Math.max(2, Math.round(LANG_MIN_WOERTER / 130))} Minuten; Endziel 4–5 Minuten)` : `Ziel: ${sprachBlock ? "1–2" : "4–5"} Minuten am Stück (≈ ${LANG_MIN_WOERTER}+ Wörter)`;
  if (lang && kapiAcik && a.status === "sitzt" && woerter < LANG_MIN_WOERTER && !blockVoll) {
    L.gateAblehnung += 1;
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "langantwort_kurz", at: d.now() });
    return { abgelehnt: true, grund: `Zu kurz für die Prüfungsantwort: er hat am Stück erst etwa ${woerter} Wörter gesprochen (≈ ${Math.max(1, Math.round(woerter / 130))} Min.). ${zielSatz}. Sag ihm konkret, welcher Teil des REDEPLANS fehlt (Gliederung, zweites Beispiel, Vergleich, Brücke zu einem Nachbarthema, Bedeutung, Fazit), und lass ihn die ganze Antwort noch einmal länger halten. Unterbrich ihn dabei nicht.` };
  }
  /* UYUM (a) (2026-11-22): the Langantwort is required, not only for «sitzt». A close below the word target that would end
     «unsicher» (claim «unsicher», or «sitzt» behind the closed gate) is refused up to langPflicht times per Punkt (all
     «langantwort_kurz» rows since the Punkt was first shown count) — then «unsicher» as before (no loop). */
  const lp = L.regeln.langPflicht;
  if (lp !== null && lang && woerter < LANG_MIN_WOERTER && !blockVoll && !weiterGewollt && abgAnz < ABG_MAX && L.stoppPunkt !== L.idx && !wiederholtFrei
    && L.results.filter((r) => r.unitId === cur.unitId && r.status === "abgelehnt" && r.grund === "langantwort_kurz" && r.at >= L.punktErstAt).length < lp) {
    L.gateAblehnung += 1;
    L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "langantwort_kurz", at: d.now() });
    const ziel = sprachBlock ? "ein bis zwei" : "vier bis fünf";
    return { abgelehnt: true, grund: `Noch nicht abschliessen — die Langantwort fehlt: seine längste zusammenhängende Antwort in diesem Punkt waren erst etwa ${woerter} Wörter (${stufeLang ? zielSatz : `Ziel: ${sprachBlock ? "1–2" : "4–5"} Minuten am Stück, ≈ ${LANG_MIN_WOERTER}+ Wörter`}). Stell JETZT die LANGANTWORT-FRAGE ALLEIN — eine Frage, kein zweiter Auftrag im selben Zug: «Sie haben jetzt ${ziel} Minuten. Erzählen Sie zusammenhängend …». Dann SCHWEIG (höchstens «Mhm»). Stockt er, EINE kurze Nachfrage zu einem fehlenden Teil des REDEPLANS («Ein zweites Beispiel?», «Und die Verbindung zu …?») — nie Inhalt, nie die Lösung selbst. Danach erneut punkt_abschliessen; auch ein «unsicher» ist dann möglich.` };
  }
  /* SITZT-PRÜFER (2026-10-14): «sitzt» kabul edilmeden önce sunucuda Claude Haiku son iki cevabı birimin ERWARTET'i +
     INHALT'ıyla karşılaştırır. «richtig» değilse ret (kapı kapalıysa «unsicher»). Hata → KAPALI başarısızlık. */
  if (a.status === "sitzt" && !(lang && woerter < LANG_MIN_WOERTER)) {
    let urteil: string | null = null, grund = "";
    try {
      // DALGA 1: the kern unit's ERWARTET says «≈ 550+ Wörter am Stück» (exam-sync) — with a lower stage the Prüfer reads today's target
      // (an edge text that already names HEUTE-ZIEL — DALGA 1b — is left alone: its «Ziel im Examen ≈550» must stay)
      const curP = stufeLang && !cur.text.includes("HEUTE-ZIEL") ? { ...cur, text: cur.text.replace(/≈\s*550\+?\s*Wörter/g, `≈ ${LANG_MIN_WOERTER}+ Wörter`) } : cur;
      const r = await d.pruefer(prueferEingabe(d.transcript(), curP, undefined, { blockFrage: !!L.regeln.dalga5, block: L.block }));
      if (r && r.urteil) { urteil = r.urteil; grund = r.grund ?? ""; }
    } catch { /* kapalı başarısızlık aşağıda */ }
    prueferDiesmal = urteil;
    // 2026-11-20: the screen must not have moved on while we waited (nothing may close a Punkt that is no longer shown).
    if (L.plan[L.idx] !== cur) return { ok: true, hinweis: "Der Bildschirm ist schon beim nächsten Punkt — mach dort weiter." };
    const ausfall = urteil === null && L.regeln.prueferAusfallZaehltNicht && kapiAcik;
    if (ausfall) L.prueferAusfall += 1;
    d.mark(`\n[Bildschirm: Prüfer-Check Punkt ${cur.orig ?? cur.nr} — ${urteil ?? "nicht möglich"}${grund ? ` · ${grund}` : ausfall ? " · technisch, zählt nicht" : ""}]`);
    /* 2026-10-23 — ASR ÇÖPÜ NOTLANMAZ: kapı sayacı artmaz, birim ret sayılmaz: MAX yalnız tekrar ister. */
    if (urteil === "unverständlich") {
      return { abgelehnt: true, grund: "Seine letzte Antwort kam nicht verständlich an (Spracherkennung). Bewerte und korrigiere sie NICHT — sag nur «Sag das bitte nochmal» und lass ihn antworten; danach erneut punkt_abschliessen." };
    }
    /* 2026-11-20 (D1): «nicht möglich» = the Prüfer could not measure (network, parse). Not his fault → no rejection, no gate
       count; closed failure stays (never «sitzt»): one more Prüffrage, and after PRUEFER_AUSFALL_MAX failures «unsicher». */
    if (ausfall && L.prueferAusfall < PRUEFER_AUSFALL_MAX) {
      return { abgelehnt: true, grund: "Der Prüfer-Check war technisch nicht möglich — das zählt NICHT gegen ihn. Stell noch eine kurze Prüffrage zu diesem Punkt ohne Hilfe; danach erneut punkt_abschliessen." };
    }
    if (ausfall) a = { ...a, status: "unsicher" };
    else if (urteil !== "richtig") {
      if (kapiAcik) {
        L.gateAblehnung += 1;
        L.results.push({ ...zeileBasis(L, cur), status: "abgelehnt", grund: "pruefer", at: d.now() });
        return { abgelehnt: true, grund: urteil ? `Nicht 'sitzt' — Prüfer-Check: ${urteil}. ${grund} ${L.regeln.mitHilfe ? "Sag die Lösung NICHT selbst: nenne in einem Satz, WAS fehlt oder nicht stimmt, und lass IHN es ergänzen; dann eine NEUE Prüffrage ohne Hilfe." : "Korrigiere den Fehler bzw. ergänze das Fehlende kurz, dann eine NEUE Prüffrage ohne Hilfe."}` : "Prüfung nicht möglich — stell noch eine Prüffrage zu diesem Punkt ohne Hilfe; danach erneut punkt_abschliessen." };
      }
      a = { ...a, status: "unsicher" };
    }
  }
  const status = a.status === "sitzt" && !(lang && woerter < LANG_MIN_WOERTER) ? "sitzt" : "unsicher";
  /* A4a (2026-11-20, KARAR 2): an «unsicher» close is checked too — the card shows what is right. Not when he asked to move on. */
  let karte: string | null = null;
  if (L.regeln.richtigIstKarte && status === "unsicher" && !weiterGewollt) {
    if (prueferDiesmal === undefined && L.userTurns - L.punktStartTurns > 0) {
      try { const r = await d.pruefer(prueferEingabe(d.transcript(), cur, undefined, { blockFrage: !!L.regeln.dalga5, block: L.block })); prueferDiesmal = r?.urteil ?? null;
        d.mark(`\n[Bildschirm: Prüfer-Kontrolle beim Abschluss Punkt ${cur.orig ?? cur.nr} — ${r?.urteil ?? "nicht möglich"}${r?.grund ? ` · ${r.grund}` : ""}]`);
      } catch { prueferDiesmal = null; }
      if (L.plan[L.idx] !== cur) return { ok: true, hinweis: "Der Bildschirm ist schon beim nächsten Punkt — mach dort weiter." };
    }
    if (prueferDiesmal === "teilweise" || prueferDiesmal === "falsch") karte = erwartetVon(cur);
  }
  /* DALGA 6: (a) a Vertiefung Punkt shows no «Richtig ist» card of its own (its ERWARTET is a long explanation, not an answer);
     (b) no card when the NEXT Punkt is the Vertiefung of the same concept — it explains exactly that definition, and sim gesch-a-01
     showed the card's «Kurzfassung / Lernheft: Richtige Antwort vollständig» (the definition) as if it belonged to the Vertiefung.
     The card text stays in the session record. */
  if (karte && L.regeln.dalga5 && (cur.art === "vertiefung" || (L.plan[L.idx + 1]?.art === "vertiefung" && L.plan[L.idx + 1].unitId.split(":")[0] === cur.unitId.split(":")[0]))) {
    d.mark(`\n[Bildschirm: Richtig-ist-Karte entfällt — ${cur.art === "vertiefung" ? "Vertiefung" : "die Vertiefung erklärt es gleich"}]`);
    karte = null;
  }
  const w = abschlussUndWeiter(L, cur, status, { stufe, fragenIds, lang, woerter, mitHilfe: mitHilfeZu, pruefer: prueferDiesmal, langZiel: lang ? LANG_MIN_WOERTER : undefined }, d);
  // DALGA 5 (b): 900321ea — the card (Punkt 2's ERWARTET = the whole Musterantwort) stood on screen when the Prüfungsblock began; he
  // read it as his block answer. Before a Prüfungsblock MAX says the right answer in one sentence (wechselNotiz rule) instead.
  if (L.regeln.dalga5 && wiederholtFrei && status === "unsicher") d.mark(`\n[Bildschirm: Abschluss nach Wiederholungsstopp — unsicher${lang && woerter < LANG_MIN_WOERTER ? ` · Langantwort offen (${woerter}/${LANG_MIN_WOERTER})` : ""} · kommt wieder]`);
  // phase 2 (b): the card is NOT dropped — it is held back and shown at the first close after the block (after his answers there),
  // never together with the exam question («Lies den Satz …» + «Entscheiden Sie …» in one turn, 900321ea line 83–89).
  if (karte && L.regeln.dalga5 && L.plan[L.idx]?.art === "pruefungsblock") {
    L.karteAufgeschoben = L.karteAufgeschoben ? `${L.karteAufgeschoben} · ${karte}` : karte;
    d.mark("\n[Bildschirm: Richtig-ist-Karte aufgeschoben — kommt nach dem Prüfungsblock]");
    return w;
  }
  if (L.regeln.dalga5 && L.karteAufgeschoben && L.plan[L.idx]?.art !== "pruefungsblock") {
    const k = karte ? `${karte} · Ausserdem (Punkt vor dem Block): ${L.karteAufgeschoben}` : L.karteAufgeschoben;
    L.karteAufgeschoben = undefined;
    return karteZeigen(L, k, w, d);
  }
  return karte ? karteZeigen(L, karte, w, d) : w;
}

/** Records the close of `cur`, writes the screen marker, moves on (Nochmal / später re-queue, block forcing, simulation) and
 *  returns the tool answer for the model. Used by punkt_abschliessen and by the screen itself (tick). */
function abschlussUndWeiter(L: LernState, cur: LernPunkt, status: "sitzt" | "unsicher" | "offen", info: { stufe?: string; fragenIds?: string[]; lang?: boolean; woerter?: number; zeit?: boolean; keinRequeue?: boolean; mitHilfe?: boolean; pruefer?: string | null; langZiel?: number }, d: AbschlussDeps): Record<string, unknown> {
  const plan = L.plan; const block = cur.art === "pruefungsblock";
  if (block && L.userTurns > L.punktStartTurns) (L.blockGeprueft ??= new Set()).add(cur.unitId);
  /* DALGA 6: a Vertiefung Punkt that did not sit closes «offen» (grund «vertiefung»), never «unsicher»: no Nochmal round, no debt row
     (the edge's report writes no row for it either). The counters/gates above already ran with the claimed status. */
  const vertOffen = L.regeln.dalga5 === true && cur.art === "vertiefung" && (status === "unsicher" || status === "offen");
  if (vertOffen) { status = "offen"; info = { ...info, keinRequeue: true }; }
  const { stufe = "", fragenIds = [], lang = false, woerter = 0 } = info;
  const spaeter = status !== "sitzt" && cur.art === "vor" && L.regeln.vorDeckel !== null;
  // art (2026-10-24, uzh-prep max-seviye K5): «pruefungsblock» kern biriminin sıradan Langantwort punktundan ayrılsın.
  /* D1 (DALGA 1, REGELN.vorZeitOffen): grund = the CONTENT reason (mit_hilfe) or the clock (zeit; «spaeter» only for an Einstieg that
     closed «unsicher» without one); zeit / spaeter / mit_hilfe / pruefer / lang_ziel as separate fields. Off: the old row. */
  const grund = L.regeln.vorZeitOffen
    ? (vertOffen ? "vertiefung" : info.mitHilfe ? "mit_hilfe" : status === "offen" ? "zeit" : spaeter ? "spaeter" : undefined)
    : (spaeter ? "spaeter" : info.mitHilfe ? "mit_hilfe" : undefined);
  // the screen's own evidence of this showing goes on EVERY closing row (the clock's close included): «mit Hilfe» flag, «nicht verstanden»
  const hilfe = info.mitHilfe || L.mitHilfe !== null, nv = L.nvSayi > 0 || L.nvTitel.has(cur.titel);
  const felder = L.regeln.vorZeitOffen ? { ...(info.zeit ? { zeit: true } : {}), ...(spaeter ? { spaeter: true } : {}), ...(hilfe ? { mit_hilfe: true } : {}),
    ...(nv ? { nicht_verstanden: true } : {}), ...(info.pruefer !== undefined ? { pruefer: info.pruefer } : {}) } : {};
  const langF = L.regeln.langStufen && lang ? { ...(info.langZiel ? { lang_ziel: info.langZiel } : {}), woerter } : {};
  L.results.push({ unitId: cur.unitId, nr: cur.nr, status, at: d.now(), art: cur.art, ...(grund ? { grund } : {}), ...felder, ...langF, ...(stufe ? { stufe } : {}), ...(fragenIds.length ? { frage_id: fragenIds } : {}), ...(cur.quelleRef ? { quelle_ref: cur.quelleRef } : {}), ...(cur.frageTyp ? { frage_typ: cur.frageTyp } : {}) });
  if (L.regeln.dalga5 && block) { const rest = (L.blockRestFragen ?? []).filter((x) => x.von === punktSchluessel(cur)).map((x) => x.frage); if (rest.length) (L.results[L.results.length - 1] as Record<string, unknown>).frage_rest = rest; }
  // Nochmal-Runde: işaret ASIL birimin numarasıyla — rapor birimleri sırayla eşler (uzh-cb denetimi 2026-10-11).
  const markerNr = cur.orig ?? cur.nr;
  d.mark(`\n[Bildschirm: Punkt ${markerNr} abgeschlossen — ${status}${spaeter ? " · später" : ""}${info.mitHilfe ? " · mit Hilfe" : ""}${info.zeit ? " · Zeit" : ""}${stufe ? ` · Stufe ${stufe}` : ""}${lang ? ` · Langantwort ≈ ${woerter} Wörter` : ""}${markerNr !== cur.nr ? " · Nochmal" : ""}]`);
  L.idx += 1;
  /* A1 (2026-11-20): an «Einstieg» that did not sit comes back ONCE at the end of the plan (same Punkt, counters continue). */
  // A2 block forcing (keinRequeue): the interrupted Punkt is NOT re-queued today — it comes back next session, as the hint says.
  if (info.keinRequeue) L.nochmal.add(cur.unitId);
  if (spaeter && !L.nochmal.has(cur.unitId)) {
    L.nochmal.add(cur.unitId);
    plan.push({ ...cur });
  }
  /* İKİ BİRİM SONRA TEKRAR (2026-10-14): «unsicher» kapanan birim, iki başka birimden SONRA bir kez, farklı anlatımla geri gelir.
     Numarası (orig) aynı kalır — rapor birimi yine doğru eşler. Plan sonundaki tur kaçanlar için yedek. */
  /* phase 4 (faz3: Punkt 4 Prüfungsblock → «Punkt 3 Nochmal» of the SAME concept): a block of the same concept within the next two
     Punkte is the re-check — no Nochmal round in front of or right behind it (the block's result carries the debt). */
  const base = (u: string) => u.split(":")[0];
  const blockGleich = L.regeln.dalga5 && status === "unsicher" && !block && plan.slice(L.idx, L.idx + 2).some((p) => p.art === "pruefungsblock" && base(p.unitId) === base(cur.unitId));
  if (blockGleich && !L.nochmal.has(cur.unitId)) { L.nochmal.add(cur.unitId); d.mark(`\n[Bildschirm: Punkt ${cur.orig ?? cur.nr} kommt im Prüfungsblock wieder — kein Nochmal]`); }
  if (status === "unsicher" && !block && !L.nochmal.has(cur.unitId) && !cur.titel.startsWith("Nochmal: ")) {
    L.nochmal.add(cur.unitId);
    const orig = cur.orig ?? cur.nr;
    plan.splice(Math.min(plan.length, L.idx + 2), 0, { ...cur, orig, titel: "Nochmal: " + cur.titel,
      text: "NOCHMAL — dieser Punkt sass vorhin NICHT. Erkläre ihn jetzt GANZ ANDERS und EINFACHER als vorhin (neues Alltagsbild, kleinere Schritte), dann prüfe mit einer NEUEN Frage.\n" + cur.text });
  }
  /* ANLAŞILMAYAN BİRİM AYNI OTURUMDA GERİ GELİR (2026-10-11): plan bitince «unsicher» kalan her birim BİR KEZ daha sona eklenir. */
  if (!plan[L.idx]) {
    const sonDurum = new Map<string, string>(); for (const r of L.results) if (r.status !== "abgelehnt") sonDurum.set(r.unitId, r.status);
    const tekrar = plan.filter((p) => p.art !== "pruefungsblock" && sonDurum.get(p.unitId) === "unsicher" && !L.nochmal.has(p.unitId));
    for (const p of tekrar) {
      L.nochmal.add(p.unitId);
      plan.push({ ...p, orig: p.orig ?? p.nr, nr: plan.length + 1, von: plan.length + tekrar.length, titel: "Nochmal: " + p.titel,
        text: "NOCHMAL — dieser Punkt sass vorhin NICHT. Erkläre ihn jetzt GANZ ANDERS und EINFACHER als vorhin (neues Alltagsbild, kleinere Schritte), dann prüfe mit einer NEUEN Frage.\n" + p.text });
    }
  }
  const minutenJetzt = d.startedAt ? (d.now() - d.startedAt) / 60_000 : 0;
  /* BLOK ZORLAMASI (2026-10-23, plan netleştirme 3): kavram bitmediyse en geç BLOCK_ZWANG_MIN'de sıradaki Prüfungsblock'a geçilir
     (atlanan birimler açık kalır → bir sonraki Lernen'de ilk sırada). En çok bir kez; simülasyon SIM_AB_MIN'de. */
  const faellig = blockFaellig(L, minutenJetzt);
  if (faellig > L.idx) {
    springeZu(L, faellig, minutenJetzt, d);
  } else if (!L.regeln.blockZwang && minutenJetzt >= BLOCK_ZWANG_MIN && !L.blockZwang && !block && plan[L.idx]?.art !== "pruefungsblock") {
    const bi = plan.findIndex((p, i) => i >= L.idx && p.art === "pruefungsblock");
    if (bi > L.idx) {
      L.blockZwang = true;
      d.mark(`\n[Bildschirm: Zeit (${Math.round(minutenJetzt)} Min.) — weiter zum Prüfungsblock, ${bi - L.idx} Punkte für das nächste Mal]`);
      L.idx = bi;
    }
  }
  /* DALGA 7 (e014a94d, minute 37.5): after the block of the SAME concept the screen showed «Punkt 1 — Einstieg» again, MAX opened with the
     copper-wire story of minute 0, Suat hung up. The block has tested it — the Einstieg comes back another day, not today. */
  if (L.regeln.dalga7) {
    const kid = (u: string) => u.split(":")[0];
    const blockZu = new Set(L.results.filter((r) => r.art === "pruefungsblock" && r.status !== "abgelehnt" && L.blockGeprueft?.has(r.unitId)).map((r) => kid(r.unitId))); // a block without any answer tested nothing
    while (plan[L.idx]?.art === "vor" && L.nochmal.has(plan[L.idx].unitId) && blockZu.has(kid(plan[L.idx].unitId))) {
      d.mark("\n[Bildschirm: Einstieg entfällt heute — der Prüfungsblock hat ihn schon geprüft]"); L.idx += 1;
    }
  }
  if (L.simText && (!plan[L.idx] || minutenJetzt >= SIM_AB_MIN)) return simStarten(L, d, minutenJetzt);
  const next = plan[L.idx];
  d.zeigePunkt(next);
  d.ladeFortschritt();
  if (!next) {
    const offen = L.results.filter((r) => r.status === "unsicher").map((r) => `Punkt ${r.nr}`);
    // Nochmal turu bitti → her birimin son durumu belli (sitzt ya da unsicher). Plan biter, kapanış özeti.
    L.planFertig = true;
    const sonDurum = new Map<string, string>(); for (const r of L.results) if (r.status !== "abgelehnt") sonDurum.set(r.unitId, r.status);
    const sitztN = [...sonDurum.values()].filter((x) => x === "sitzt").length;
    return { fertig: true, hinweis: `Alle ${plan.length} Punkte bearbeitet (${sitztN} sitzen${offen.length ? `, unsicher: ${[...new Set(offen)].join(", ")}` : ""}). Schluss: Gib jetzt eine KURZE Zusammenfassung (höchstens vier Sätze): wie viele Punkte heute sitzen, welche noch unsicher sind, und womit ihr das nächste Mal beginnt.${L.regeln.abschlussListe ? ` ${abschlussListe(L)}` : ""} Danach rufst du sitzung_abschliessen auf und sagst nichts mehr.` };
  }
  /* STAND (2026-10-14, KREDİ L3): MAX'ın bilmesi gereken durum her geçişte ekrandan gelir. */
  return { naechster_punkt: `${standText(L)}\n\n${d.kompakt(next.text)}${zeichenHinweis(next)}` };
}

/** The Prüfungssimulation starts (screen): plan done for today, the open Punkte stay for the next session. */
function simStarten(L: LernState, d: AbschlussDeps, minutenJetzt: number): Record<string, unknown> {
  const plan = L.plan;
  L.simAktiv = true; L.planFertig = true;
  d.zeigePunkt(undefined);
  d.ladeFortschritt();
  d.mark(`\n[Bildschirm: Prüfungssimulation${plan[L.idx] ? ` — Zeit (${Math.round(minutenJetzt)} Min.), noch ${plan.length - L.idx} Punkte für das nächste Mal` : ""}]`);
  return { naechster_punkt: L.regeln.abschlussListe ? `${L.simText}\n\nFÜR DEINE SCHLUSSRÜCKMELDUNG (vom Bildschirm): ${abschlussListe(L)}` : L.simText };
}

/** STAND line for the next Punkt (also SCHON GESICHERT, 2026-10-20 febe2bef). */
export function standText(L: LernState): string {
  const plan = L.plan;
  const durum = new Map<number, string>(); for (const r of L.results) if (r.status !== "abgelehnt") durum.set(r.nr, r.status);
  const ad = (nr: number) => plan.find((p) => p.nr === nr)?.titel ?? `Punkt ${nr}`;
  const sitzt = [...durum].filter(([, v]) => v === "sitzt").map(([k]) => ad(k)), unsicher = [...durum].filter(([, v]) => v === "unsicher").map(([k]) => ad(k));
  const gesichert = [...durum].filter(([, v]) => v === "sitzt").map(([k]) => /ERWARTET \(nur für dich\): ([^\n]+)/.exec(plan.find((p) => p.nr === k)?.text ?? "")?.[1]?.split(/(?<=[.!?])\s/)[0]?.slice(0, 160)).filter(Boolean);
  return `STAND (vom System, nicht vorlesen): ${sitzt.length} sitzen${sitzt.length ? ` (${sitzt.slice(-6).join(" · ")})` : ""}; unsicher: ${unsicher.length ? unsicher.join(" · ") : "keiner"}${L.nvTitel.size ? `; er sagte «verstehe nicht» bei: ${[...L.nvTitel].join(" · ")}` : ""}; noch ${plan.length - L.idx} Punkte heute.${gesichert.length ? `\nSCHON GESICHERT in dieser Sitzung (NICHT noch einmal abfragen — höchstens ein Satz Erinnerung): ${[...new Set(gesichert)].slice(-8).join(" | ")}` : ""}`;
}

/** Start of the current Punkt in the transcript: the last «[Bildschirm: Punkt n von N — …]» marker. 2026-11-20: lastIndexOf
 *  («[Bildschirm: Punkt ») also hit «[Bildschirm: Punkt n über Zeit]» — 07a32c1e #6: the Prüfer got his answer without the
 *  question (the segment began at the «über Zeit» marker) and judged it «not the Lehrstoff». */
export function punktSegmentAnfang(transcript: string): number {
  let at = -1; for (const m of transcript.matchAll(/\[Bildschirm: Punkt \d+ von \d+ — /g)) at = m.index ?? at;
  return at >= 0 ? at : transcript.lastIndexOf("[Bildschirm: Punkt ");
}

/** What the Prüfer sees (SITZT-PRÜFER, 2026-10-14/-25): the last two answers in this Punkt with MAX's question before each, MAX's
 *  two turns before the last question (echo check) and the errors MAX corrected in this Punkt; INHALT/ERWARTET from the Punkt text. */
export function prueferEingabe(transcript: string, cur: LernPunkt, segment?: string, opt: { blockFrage?: boolean; block?: BlockZustand } = {}): PrueferEingabe {
  const seg = segment ?? transcript.slice(punktSegmentAnfang(transcript));
  const zeilen = seg.split("\n"); const antworten: string[] = [], fragen: string[] = []; let letzteMax = "";
  // 2026-10-25 (uzh-a4 şartname §3): yargıç MAX'ın SORUDAN ÖNCEKİ 2 konuşmasını ve bu Punkt'ta düzeltilmiş hataları görür.
  const maxHist: string[] = []; let lehrerVorher = ""; const punktFehler: string[] = [];
  for (const z of zeilen) {
    if (z.startsWith("Max: ")) {
      letzteMax = z.slice(5); maxHist.push(letzteMax);
      const m = /(?:Ein Punkt stimmt nicht|stimmt (?:so )?nicht|richtig ist)[^\n]{0,200}/i.exec(letzteMax);
      if (m && punktFehler.length < 5) punktFehler.push(m[0].trim());
    } else if (z.startsWith("Suat: ")) { antworten.push(z.slice(6)); fragen.push(letzteMax.slice(-500)); lehrerVorher = maxHist.slice(-3, -1).join("\n"); }
  }
  const inhalt = /\nINHALT:\n([\s\S]*?)(?:\n(?:KORREKTUR ZUM INHALT|PRÜFFRAGE|ERWARTET)|$)/.exec(cur.text)?.[1] ?? cur.text;
  const erwartet = /ERWARTET \(nur für dich\): ([^\n]+)/.exec(cur.text)?.[1] ?? /KERNPUNKTE \(KI-generiert[^)]*\): ([^\n]+)/.exec(cur.text)?.[1] ?? "";
  /* DALGA 5 (900321ea): in the Prüfungsblock the «last two answers» were his answers to a Lernen question MAX replayed from the carryover
     («Was passiert mit diesem Gesetz …» / Pressefreiheit) — the Prüfer graded those against the block's ERWARTET. In a block the
     Prüfer now sees the block's PRÜFUNGSFRAGE and his two LONGEST answers of the block (the block is the Langantwort). */
  const pf = opt.blockFrage && cur.art === "pruefungsblock" ? /\nPRÜFUNGSFRAGE \([^)]*\): ([^\n]+)/.exec("\n" + cur.text)?.[1] : undefined;
  // phase 2 (a): a «Richtig ist» card he read aloud is not an answer — 900321ea line 90 (198 words, the card) was the LONGEST «answer»
  if (opt.blockFrage) {
    const karten = [...seg.matchAll(/^\[Bildschirm: Richtig ist — (.+)\]$/gm)].map((m) => m[1]);
    for (let i = antworten.length - 1; i >= 0; i--) if (karten.some((k) => karteWiederholt(antworten[i], k))) { antworten.splice(i, 1); fragen.splice(i, 1); }
  }
  /* phase 4: the page kept the block — the Prüfer grades the question that was ASKED and his answer to it plus the Langantwort */
  const b = opt.block;
  if (opt.blockFrage && cur.art === "pruefungsblock" && b && b.schluessel === punktSchluessel(cur) && b.frageGestellt) {
    const karten = [...seg.matchAll(/^\[Bildschirm: Richtig ist — (.+)\]$/gm)].map((m) => m[1]);
    const lf = b.langFrage ?? "LANGANTWORT-FRAGE (am Stück zum Thema des Punkts)";
    const paare = ([[b.frage, b.frageAntwort], [lf, b.langText]] as const).filter(([, a]) => a && !karten.some((k) => karteWiederholt(a, k)));
    // faz4 sim: «bewerte seine Antworten an DIESER Frage: <Revolution>» made the Prüfer grade the Konvent-Langantwort against the
    // Revolution question («falsch»). Each answer is graded against ITS question.
    if (paare.length) return { unitId: cur.unitId, art: cur.art, titel: cur.titel, inhalt: `PRÜFUNGSBLOCK — bewerte JEDE Antwort an IHRER Frage (Antwort 1 → Frage 1, Antwort 2 → Frage 2): PRÜFUNGSFRAGE DES BLOCKS: ${b.frage}${b.langText ? ` · LANGANTWORT-FRAGE: ${lf}` : ""}\n${inhalt}`, erwartet,
      antworten: paare.map(([, a]) => a), fragen: paare.map(([f]) => f), lehrerVorher: lehrerVorher.slice(-1500), punktFehler };
  }
  if (pf) {
    const idx = antworten.map((a, i) => i).sort((x, y) => antworten[y].split(/\s+/).length - antworten[x].split(/\s+/).length).slice(0, 2).sort((x, y) => x - y);
    return { unitId: cur.unitId, art: cur.art, titel: cur.titel, inhalt: `PRÜFUNGSFRAGE DES BLOCKS (bewerte seine Antworten an DIESER Frage): ${pf}\n${inhalt}`, erwartet,
      antworten: idx.map((i) => antworten[i]), fragen: idx.map((i) => fragen[i]), lehrerVorher: lehrerVorher.slice(-1500), punktFehler };
  }
  return { unitId: cur.unitId, art: cur.art, titel: cur.titel, inhalt, erwartet, antworten: antworten.slice(-2), fragen: fragen.slice(-2), lehrerVorher: lehrerVorher.slice(-1500), punktFehler };
}

/** Regie note when the SCREEN moved on by itself: the model gets the same text a punkt_abschliessen answer would carry. */
export function wechselNotiz(warum: string, r: Record<string, unknown>): string {
  const weiter = typeof r.naechster_punkt === "string" ? `Beginne jetzt — ohne Nummer anzusagen — den nächsten Punkt:\n${r.naechster_punkt}` : typeof r.hinweis === "string" ? r.hinweis : "";
  return `(Regie-Notiz, nicht vorlesen: ${warum} Lass ihn den Satz beenden; sag in EINEM Satz die richtige Antwort auf deine letzte Frage, ohne Bewertung. Ruf für den vorigen Punkt KEIN punkt_abschliessen mehr auf. ${weiter})`;
}

/** The unit's ERWARTET (the card text). Full text — not shortened; no ERWARTET → no card (nothing is made up). */
export function erwartetVon(p: LernPunkt): string | null {
  return /ERWARTET \(nur für dich\): ([^\n]+)/.exec(p.text)?.[1]?.trim() || null;
}

/** K1 (c): his (complete) first turn after the card — a repetition of the card (≥ half of the card's content words, or ≥ 70 % of
 *  his words are card words) is discarded for the current Punkt; anything else is a real answer and counts. Returns the marker. */
const inhaltsWorte = (t: string) => new Set((t.toLowerCase().normalize("NFC").match(/\p{L}{4,}/gu) ?? []));
export function karteWiederholt(turn: string, karte: string): boolean {
  const k = inhaltsWorte(karte), u = inhaltsWorte(turn);
  if (!k.size || !u.size) return false;
  const gemeinsam = [...u].filter((w) => k.has(w)).length;
  return gemeinsam / k.size >= 0.5 || (gemeinsam >= 3 && gemeinsam / u.size >= 0.7);
}
/** DALGA 5 (c): the page's repetition check fired a note («notiz») or STOPP in the current Punkt. */
export function wiederholungGemeldet(L: LernState, stufe: "notiz" | "stopp"): void {
  if (stufe === "stopp") L.stoppPunkt = L.idx;
  L.wiederholtPunkt = L.idx;
}
/** As soon as the turn so far repeats the card: discard it for the current Punkt (once). */
function karteWiederholungPruefen(L: LernState): void {
  if (!L.karteOffenTurn || !karteWiederholt(L.userTurnText, L.karteText)) return;
  L.karteOffenTurn = false;
  L.punktStartTurns += 1;
  const t = L.userTurnText; if (L.punktSuat.endsWith(t)) L.punktSuat = L.punktSuat.slice(0, L.punktSuat.length - t.length);
  if (L.regeln.dalga5) {
    // 900321ea: the card he read (198 words) stayed in streche/punktWoerter → «Langantwort ≈ 197 Wörter» for a text read aloud
    L.karteVerworfenTurn = true;
    L.streche = 0;
    L.punktWoerter = L.punktWoerterVorTurn ?? 0;
  }
}
/** The turn is complete (MAX speaks / a punkt_abschliessen call) and never repeated the card → it is a real answer and counts. */
export function karteAuswerten(L: LernState): string | null {
  if (!L.karteOffenTurn) return null;
  L.karteOffenTurn = false;
  return "\n[Bildschirm: Karte nicht vorgelesen — seine Antwort zählt für diesen Punkt]";
}

/** A4b: card on screen + transcript marker + instruction in the tool answer (he says it once; no rating, no new correction). */
function karteZeigen(L: LernState, text: string, r: Record<string, unknown>, d: AbschlussDeps): Record<string, unknown> {
  if (L.regeln.dalga5) {
    const k = karteKurzfassung(text);
    if (!k.vorlesen) {
      // faz3 Z.279: the whole Musterantwort/REDEPLAN stood as «Richtig ist» with «Lies den Satz laut» — he said something else and MAX
      // answered «Das steht leider nicht auf deinem Bildschirm». Now: a 2–3 sentence summary, nothing to read aloud, full text recorded.
      L.karte = null; L.karteOffenTurn = false;
      d.karte?.(k.kurz);
      d.mark(`\n[Bildschirm: Kurzfassung — ${k.kurz}]\n[Lernheft: Richtige Antwort vollständig — ${text}]`);
      const zuerstK = "ZUERST (Bildschirm): Auf seinem Bildschirm steht jetzt eine Kurzfassung der richtigen Antwort (die ganze Antwort ist im Lernheft). Lass ihn NICHTS vorlesen. Sag in EINEM Satz den wichtigsten Punkt daraus, ohne Bewertung — dann sofort weiter:";
      if (typeof r.naechster_punkt === "string") return { ...r, naechster_punkt: `${zuerstK}\n\n${r.naechster_punkt}` };
      return { ...r, hinweis: `${zuerstK} ${String(r.hinweis ?? "")}`.trim() };
    }
    text = k.kurz;
  }
  L.karte = "offen"; L.karteText = text; L.karteOffenTurn = false;
  d.karte?.(text);
  d.mark(`\n[Bildschirm: Richtig ist — ${text}]`);
  const zuerst = "ZUERST (Bildschirm): Auf seinem Bildschirm steht jetzt neutral «Richtig ist: …» mit der richtigen Aussage zum eben beendeten Punkt. Sag nur: «Lies den Satz auf deinem Bildschirm bitte einmal laut.» Danach KEINE Bewertung, keine neue Korrektur, kein Lob — sofort weiter:" + (L.regeln.dalga5 ? " (Sagt er etwas anderes als den Satz, ist das seine Antwort — behandle sie als Antwort; sag NIE, etwas stehe nicht auf seinem Bildschirm.)" : "");
  if (typeof r.naechster_punkt === "string") return { ...r, naechster_punkt: `${zuerst}\n\n${r.naechster_punkt}` };
  return { ...r, hinweis: `${zuerst} ${String(r.hinweis ?? "")}`.trim() };
}

/** A4a: the end of the Prüfungssimulation (sitzung_abschliessen during the simulation). His answers since the simulation started
 *  are checked against the ERWARTET of today's Prüfungsblock Punkte; «teilweise»/«falsch» → card + he says it once, then the next
 *  sitzung_abschliessen is accepted. Returns null when the session may close now. */
export async function simAbschlussPruefen(L: LernState, d: AbschlussDeps): Promise<Record<string, unknown> | null> {
  if (!L.regeln.richtigIstKarte || !L.simAktiv || L.simGeprueft) return null;
  L.simGeprueft = true;
  const erw = [...new Set(L.plan.filter((p) => p.art === "pruefungsblock").map(erwartetVon).filter((x): x is string => Boolean(x)))];
  const tr = d.transcript(); const ab = tr.lastIndexOf("[Bildschirm: Prüfungssimulation");
  if (ab < 0 || !erw.length) return null;
  const sim: LernPunkt = { nr: 0, von: 0, unitId: "simulation", art: "simulation", titel: "Prüfungssimulation", visualId: null, rolle: "sim",
    text: `INHALT:\n${L.simText}\nERWARTET (nur für dich): ${erw.join(" ")}` };
  const e = prueferEingabe(tr, sim, tr.slice(ab));
  if (!e.antworten.length) return null;
  let r: PrueferUrteil = null;
  try { r = await d.pruefer(e); } catch { r = null; }
  d.mark(`\n[Bildschirm: Prüfer-Kontrolle Prüfungssimulation — ${r?.urteil ?? "nicht möglich"}${r?.grund ? ` · ${r.grund}` : ""}]`);
  if (r?.urteil !== "teilweise" && r?.urteil !== "falsch") return null;
  const text = erw.join(" ");
  return karteZeigen(L, text, { ok: false, hinweis: "Danach rufst du sitzung_abschliessen noch einmal auf." }, d);
}

/** A8: what the screen recorded today, by title — the only things the closing summary may name. Full titles, nothing shortened. */
export function abschlussListe(L: LernState): string {
  const titel = (unitId: string) => (L.plan.find((p) => p.unitId === unitId)?.titel ?? unitId).replace(/^Nochmal: /, "");
  const letzte = new Map<string, string>(); for (const r of L.results) if (r.status !== "abgelehnt") letzte.set(r.unitId, r.status);
  const sitzt = [...new Set([...letzte].filter(([, v]) => v === "sitzt").map(([k]) => titel(k)))];
  const unsicher = [...new Set([...letzte].filter(([, v]) => v === "unsicher").map(([k]) => titel(k)))];
  const offen = [...new Set(L.plan.filter((p) => !letzte.has(p.unitId) || letzte.get(p.unitId) === "offen").map((p) => titel(p.unitId)))];
  return `Nenne NUR diese Punkte, keine anderen Themen — sitzt: ${sitzt.length ? sitzt.join(" · ") : "keiner"}; unsicher: ${unsicher.length ? unsicher.join(" · ") : "keiner"}${offen.length ? `; heute nicht dran (kommen das nächste Mal zuerst): ${offen.join(" · ")}` : ""}.`;
}
