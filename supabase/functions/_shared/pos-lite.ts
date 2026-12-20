// TURNS-WHISPER.md §6.2 (2026-08-03) — "Duraklama haritası" için kütüphanesiz
// kaba bir POS etiketleyici. Tam bir sözdizimi analizi DEĞİL — dilbilimsel
// doğruluk değil, kaba bir dağılım hedefleniyor (§13 "Yapılmayacaklar": tam
// POS tagger kütüphanesi bundle şişirir, pos-lite kaba ama yeterli).
import { normalizeWord } from "./confidence.ts";

export type PosTag = "article" | "prep" | "conjunction" | "verb" | "noun" | "adjective" | "other";

const ARTICLES = new Set([
  "der", "die", "das", "den", "dem", "des", "ein", "eine", "einen", "einem",
  "einer", "eines", "kein", "keine", "keinen", "keinem", "keiner",
  "mein", "meine", "dein", "deine", "sein", "seine", "ihr", "ihre",
]);

const PREPOSITIONS = new Set([
  "in", "an", "auf", "über", "unter", "vor", "hinter", "neben", "zwischen",
  "mit", "nach", "aus", "bei", "seit", "von", "zu", "durch", "für", "gegen",
  "ohne", "um", "wegen", "trotz", "während", "bis", "ab", "gegenüber",
]);

const CONJUNCTIONS = new Set([
  "und", "oder", "aber", "denn", "weil", "dass", "wenn", "als", "ob", "obwohl",
  "damit", "bevor", "nachdem", "während", "sobald", "falls", "sondern",
]);

const AUX_MODAL = new Set([
  "bin", "bist", "ist", "sind", "seid", "war", "waren", "hab", "habe", "hast",
  "hat", "haben", "hatte", "hatten", "werde", "wirst", "wird", "werden",
  "kann", "kannst", "können", "muss", "musst", "müssen", "will", "willst",
  "wollen", "soll", "sollst", "sollen", "darf", "darfst", "dürfen", "mag",
]);

/**
 * `noun` kuralı büyük harfle başlama — Almanca'da isimler her zaman büyük
 * yazılır, Whisper büyük harfleri koruyor, bu yüzden %90+ doğru. Cümle
 * başındaki kelimeler bu kuralla yanlış "noun" sayılmasın diye
 * `isUtteranceInitial` kontrolü var.
 */
export function posLite(word: string, isUtteranceInitial: boolean): PosTag {
  const w = normalizeWord(word);
  if (ARTICLES.has(w)) return "article";
  if (PREPOSITIONS.has(w)) return "prep";
  if (CONJUNCTIONS.has(w)) return "conjunction";
  if (AUX_MODAL.has(w)) return "verb";

  if (!isUtteranceInitial && /^[A-ZÄÖÜ]/.test(word)) return "noun";

  // -en, -st, -te, -t ile biten ve 3+ harf → muhtemelen fiil.
  if (/(?:en|st|te|t)$/.test(w) && w.length >= 4) return "verb";
  // -ig, -lich, -isch, -bar, -sam, -haft → sıfat.
  if (/(?:ig|lich|isch|bar|sam|haft)$/.test(w)) return "adjective";

  return "other";
}
