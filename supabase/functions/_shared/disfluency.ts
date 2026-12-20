// TURNS-WHISPER.md §5 (2026-08-03) — söylem belirteci / tereddüt ayrımı.
// MAX.md §12.2'nin eski `fillerPer100` formülü ters yönlüydü (az olan iyi),
// ama "also", "halt", "weisch", "eigentlich" doğru kullanıldığında AKICILIK
// işaretidir — anadili konuşanlar bunları bolca kullanır. Eski formül
// kullanıcıyı yanlış yöne itiyordu. Üç sınıf: discourse (ceza yok),
// hesitation (ceza), l1 (ceza, Türkçe sızması).
import { normalizeWord } from "./confidence.ts";

const DISCOURSE_MARKERS_DE = new Set([
  "also", "halt", "eigentlich", "weisch", "weisst", "mein", "naja", "nun",
  "sozusagen", "quasi", "irgendwie", "schon", "eben", "gäll", "gell", "oder",
  "jaja", "tja", "okay", "gut",
]);

const HESITATION = new Set(["ähm", "ähh", "äh", "ehm", "öhm", "hm", "hmm", "mhm", "mh"]);

const L1_FILLERS_TR = new Set(["yani", "işte", "şey", "falan", "hani", "ya", "abi"]);

export type FillerClass = "discourse" | "hesitation" | "l1" | "content";

/**
 * `also`, `schon`, `eben`, `gut`, `oder` hem söylem belirteci hem normal
 * kelime olabilir — yalnız duraklama komşuluğuna ve cümle konumuna bakarak
 * sınıflandırılıyor. Şüphedeysen `content` say (yanlış ceza, kaçırmaktan kötü).
 */
export function classifyToken(word: string, prevGapMs: number, isUtteranceInitial: boolean): FillerClass {
  const w = normalizeWord(word);
  if (L1_FILLERS_TR.has(w)) return "l1";
  if (HESITATION.has(w)) return "hesitation";
  if (DISCOURSE_MARKERS_DE.has(w)) {
    // 400ms+ duraklamadan HEMEN SONRA geliyorsa tereddüt sayılır.
    if (prevGapMs > 400 && !isUtteranceInitial) return "hesitation";
    return "discourse";
  }
  return "content";
}
