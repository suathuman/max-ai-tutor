// KONU İLERLEME PANELİ (2026-10-11). Suat: «yanında o konunun MAX penceresinde kaç kere öğrendiğimi, tüm Begriffe'leri
// anlatıp anlatamadığıma dair seviyemin ne olduğunu, tekrara ihtiyacım var mı — içeren açılır kapanır küçük bir sayfa
// olsun her konu için.» Kaynak: sessions (bu alt konunun biten sınav oturumları) + exam_units / exam_unit_progress.
// 2026-11-21: the computation lives in lib/fortschritt.ts (fortschrittAntwort, switchable for the twin rule ÇK).
import { fortschrittAntwort } from "../../../../lib/fortschritt.ts";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return fortschrittAntwort(req);
}
