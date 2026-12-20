// ALTYAZI BİRLEŞTİRİCİ (2026-10-09)
// Suat: «altyazılar çok hızlı ve sadece kelime kelime akıyor, her zaman da sese uymuyor … sınav
// çalışmaları için önemli kelimeleri/Begriffe'leri altyazıda göreyim, çok uyumlu cümleler şeklinde.»
//
// Kök neden: Live API dökümü birkaç kelimelik parçalar halinde gönderiyor; ekran her parçayı
// öncekinin YERİNE koyuyordu (kelime kelime). Zamanlama da kuyruğun sonuna göreydi (sesin gerisinde).
// Burada: parçalar CÜMLEYE birleşir; her cümle kendi sesinin başladığı anda (playAt, webrtc-client)
// görünür; kısa cümle okunabilsin diye en az bir süre ekranda kalır; ekranda önceki cümle soluk +
// şimdiki cümle. Saf mantık — React'a bağlı değil, test edilebilir.

import { ohneBereiche, ohneRegieText, regieVerdacht } from "../../lib/regie-text.ts";

/** tur/von (dalga3): the MAX turn this sentence belongs to and where its text starts in that turn's raw text — text === tur.roh.slice(von, von + text.length). */
export interface CaptionSentence { id: number; text: string; startAt: number; done: boolean; tur?: CaptionTurn; von?: number }
/** One MAX turn as it arrived (raw fragments joined as they came) + the ranges the Regie filter removes from it. */
export interface CaptionTurn { roh: string; bereiche: [number, number][]; verdacht?: boolean }
export interface CaptionView { prev: string | null; current: string | null }

const SATZENDE = /([.!?…]+["»”)]?)(\s+|$)/;
const MAX_WOERTER = 22;
/** En kısa gösterim: 1,2 sn taban, karakter başına 35 ms (Almanca konuşma ~75 ms/karakter — uzun cümle
 *  zaten sesi kadar kalır; bu yalnız kısa cümlenin göz açıp kapayınca kaybolmasını önler). Ölçüldü:
 *  50 ms/karakter altyazıyı sesin ~1 sn gerisine itiyordu. */
export const minAnzeigeMs = (t: string) => Math.min(3500, Math.max(1200, t.length * 35));

/** dalga2.1: the live model sometimes writes a tool call into its transcription («frage_bewerten{nr:1,status:unsicher}Mhm. …»,
 *  «call:material_abrufen(begriff=…)», key=value lists split over sentences). Never shown as a caption; ordinary speech is unchanged. */
const WERKZEUG = "frage_bewerten|punkt_abschliessen|material_abrufen|zeit_starten|sitzung_abschliessen|bild_zeigen|zeichnung_zeigen|visual_zeigen";
const WZ_AUFRUF = new RegExp(`(?:\\b(?:start|star)?call\\s*:|\\bresponse\\s*:|\\blink\\s*:|\\bDokument\\s*:)?\\s*\\b(?:${WERKZEUG})\\b\\s*(?:\\{[^}]*\\}?|\\([^)]*\\)?|\\?[^\\s]*|(?:\\s*\\w+\\s*=\\s*[^\\s,]*,?)*)`, "gi");
const WZ_PAAR = /(^|[\s,{(])\{?\s*(?:nr|status|grund|interventionen|eigenes_beispiel|urteil_mit_schluss|frage_id|hilfe_gebraucht|letzte_antwort_ohne_korrektur_richtig|begriff|hinweis|result|zusammenfassung|phase|minuten)\s*[:=][^,}\n]*(?=[,}]|$)/gi;
export function ohneWerkzeugText(t: string): string {
  if (!/[_{}]/.test(t) && !new RegExp(`\\b(?:${WERKZEUG})`, "i").test(t)) return t; // ordinary speech («Phase: …», «Begriff: …») stays untouched
  let x = t.replace(/<[^>]+>/g, " ").replace(WZ_AUFRUF, " ");
  x = x.replace(WZ_PAAR, "$1"); // separators stay, so a value can never run into the speech after it
  x = x.replace(/\b\w+_\w+(?:_\w+)*\b\s*[:=]?\s*\w*\s*\}?/g, " ").replace(/[{}]/g, " ").replace(/(?:\s*,){2,}/g, ",").replace(/,\s*(?=\p{Lu})/gu, " ");
  return x === t ? t : x.replace(/\s{2,}/g, " ").replace(/^\s*[,.;:]\s*/, "").trim();
}

/** dalga3: what a sentence shows — without spoken Regie text (lib/regie-text.ts, decided on the whole turn so far) and without tool text. */
export function satzAnzeige(s: CaptionSentence): string {
  const t = s.tur && s.von != null ? ohneBereiche(s.text, s.von, s.tur.bereiche) : s.text;
  return ohneWerkzeugText(t).trim();
}

export class CaptionComposer {
  private satze: CaptionSentence[] = [];
  private nextId = 1;
  private shownId: number | null = null;
  private shownSince = 0;
  /* dalga3: the model sometimes SPEAKS a stage-direction note («Regie-Notiz: Er schweigt. Sag dieselbe Frage kürzer …», MAX-SIM r7a/r12).
     A per-sentence test is not enough: the note's second sentence has no marker, «…dargestellt?(Regie-Notiz, …» has no space after «?»,
     a bracketed note closes several fragments later and the 22-word split cuts it into marker-less tails. So the composer keeps the raw
     turn, the filter runs on all of it after every fragment (laufend: an unclosed note is hidden up to the end) and view() shows each
     sentence minus the removed ranges. A new turn starts at schliesseSatz() (his turn) and reset(). */
  private tur: CaptionTurn = { roh: "", bereiche: [] };
  private neuerTur = false;

  /** Max'ın döküm parçası. playAt = bu parçanın sesinin başlama anı (epoch ms). */
  add(fragment: string, playAt: number, msPerChar = 0) {
    if (this.neuerTur) { this.tur = { roh: "", bereiche: [] }; this.neuerTur = false; }
    const tur = this.tur, basis = tur.roh.length;
    tur.roh += fragment;
    // cheap incremental pre-check (fragment + the 40 characters before it): ordinary turns never run the filter (review F: 6000 fragments)
    if (!tur.verdacht && regieVerdacht(tur.roh.slice(Math.max(0, basis - 40)))) tur.verdacht = true;
    if (tur.verdacht) tur.bereiche = ohneRegieText(tur.roh, { laufend: true }).bereiche;
    let rest = fragment;
    let konum = 0; // parçanın içinde yeni cümle başlarsa: kendi sesi parçanın başından konum × msPerChar sonra (2026-10-11)
    let last = this.satze[this.satze.length - 1];
    if (last && !last.done && last.tur !== tur) { if (last.text.trim()) last.done = true; else { last.text = ""; last.tur = tur; } }
    if (!last || last.done) { last = { id: this.nextId++, text: "", startAt: playAt, done: false, tur }; this.satze.push(last); }
    const ilk = last;
    const anhaengen = (s: CaptionSentence, x: string) => { if (!s.text) s.von = basis + konum; s.text += x; };
    while (rest.length) {
      const m = SATZENDE.exec(rest);
      if (!m) { anhaengen(last, rest); rest = ""; break; }
      const cut = m.index + m[1].length;
      anhaengen(last, rest.slice(0, cut));
      last.done = true;
      konum += cut + m[2].length;
      rest = rest.slice(cut + m[2].length);
      if (rest.trim()) { last = { id: this.nextId++, text: "", startAt: playAt + konum * msPerChar, done: false, tur }; this.satze.push(last); }
    }
    // Çok uzun cümle: virgülde (yoksa sözcük sınırında) böl — iki satırdan uzun altyazı okunmuyor.
    // Bu çağrıda dokunulan BÜTÜN cümlelere uygulanır, tamamlanmışlar dahil (inceleme 2026-10-10: noktayla aynı
    // parçada biten uzun cümle hiç bölünmüyordu). Sınır gerçek sözcük konumundan ölçülür (çift boşlukta kaymaz).
    for (let k = Math.max(0, this.satze.indexOf(ilk)); k < this.satze.length; k++) {
      const sz = this.satze[k];
      const kelimeler = [...sz.text.matchAll(/\S+/g)];
      if (kelimeler.length <= MAX_WOERTER) continue;
      const son = kelimeler[MAX_WOERTER - 1], sinir = son.index! + son[0].length;
      const komma = sz.text.lastIndexOf(", ", sinir);
      const at = komma > kelimeler[0].index! + (sinir - kelimeler[0].index!) * 0.4 ? komma + 1 : sinir;
      const tail = sz.text.slice(at).trimStart();
      const tailVon = sz.von == null ? undefined : sz.von + sz.text.length - tail.length;
      this.satze.splice(k + 1, 0, { id: this.nextId++, text: tail, startAt: sz.startAt, done: sz.done, tur: sz.tur, von: tailVon });
      const kopf = sz.text.slice(0, at);
      sz.text = kopf.trimStart(); if (sz.von != null) sz.von += kopf.length - sz.text.length; sz.done = true;
    }
    if (this.satze.length > 60) this.satze = this.satze.slice(-30);
  }

  /** Şimdi ne gösterilmeli. Sesi başlamış en eski gösterilmemiş cümleye geçer — ama şimdiki
   *  cümle en kısa okuma süresini doldurmadan değil (geride kalırsa ikiden fazla atlanmaz). */
  view(now: number): CaptionView {
    const started = this.satze.filter((s) => s.startAt <= now && satzAnzeige(s));
    if (!started.length) return { prev: null, current: null };
    const idx = this.shownId == null ? -1 : started.findIndex((s) => s.id === this.shownId);
    let next = idx + 1;
    const cur = idx >= 0 ? started[idx] : null;
    if (next < started.length && (!cur || now - this.shownSince >= minAnzeigeMs(cur.tur?.bereiche.length ? satzAnzeige(cur) : cur.text))) {
      if (started.length - next > 2) next = started.length - 2; // çok geride: yetiş
      this.shownId = started[next].id; this.shownSince = now;
    }
    const i = started.findIndex((s) => s.id === this.shownId);
    return { prev: i > 0 ? satzAnzeige(started[i - 1]) : null, current: i >= 0 ? satzAnzeige(started[i]) : null };
  }

  /** Tur bitti (Suat konuşmaya başladı): açık cümle kapanır — yoksa noktasız/yarıda kesilen tur bir sonraki
   *  turun ilk sözcükleriyle ESKİ zamanla birleşiyordu (gözden geçirme 2026-10-09). */
  schliesseSatz() {
    const last = this.satze[this.satze.length - 1]; if (last && !last.done && last.text.trim()) last.done = true;
    // the turn is over: final decision without the streaming extras — the screen now shows what the transcript keeps
    if (this.tur.verdacht) this.tur.bereiche = ohneRegieText(this.tur.roh).bereiche;
    this.neuerTur = true;
  }

  reset() { this.satze = []; this.shownId = null; this.neuerTur = true; }
}

/** Begriff vurgusu: «das Isotop» → «Isotop» kökü; çoğul/çekim için kök başta eşleşir (Isotope, Isotopen). */
export interface CaptionTerm { terim: string; tr?: string }
export function termStems(terms: CaptionTerm[]): { stem: string; term: CaptionTerm }[] {
  const out: { stem: string; term: CaptionTerm }[] = [];
  for (const t of terms) {
    const ohneArtikel = t.terim.replace(/^(der|die|das|den|dem|des|ein|eine|le|la|les|l'|the|a|an)\s+/i, "").trim();
    for (const w of ohneArtikel.split(/[\s—–-]+/)) {
      const stem = w.replace(/[^\p{L}]/gu, "");
      if (stem.length >= 5) out.push({ stem: stem.length > 7 ? stem.slice(0, stem.length - 1) : stem, term: t });
    }
  }
  return out.sort((a, b) => b.stem.length - a.stem.length);
}
/** Metni parçalara böler: {text, term?} — term olan parçalar vurgulanır. */
export function markTerms(text: string, stems: { stem: string; term: CaptionTerm }[]): { text: string; term?: CaptionTerm }[] {
  if (!stems.length) return [{ text }];
  const parts: { text: string; term?: CaptionTerm }[] = [];
  const re = /\p{L}+/gu; let last = 0; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const w = m[0], lw = w.toLowerCase();
    const hit = stems.find((s) => lw.startsWith(s.stem.toLowerCase()));
    if (hit) { if (m.index > last) parts.push({ text: text.slice(last, m.index) }); parts.push({ text: w, term: hit.term }); last = m.index + w.length; }
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
