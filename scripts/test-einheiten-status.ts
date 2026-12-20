// Birim durumu testi (2026-10-10) — deno run -A scripts/test-einheiten-status.ts
import { einheitenStatus } from "../supabase/functions/_shared/exam-assess.ts";
const U = [{ id: "a" }, { id: "b" }, { id: "c" }];
let f = 0; const t = (ad: string, k: boolean) => { if (!k) f++; console.log((k ? "✓ " : "✗ ") + ad); };
const tr1 = "[Bildschirm: Punkt 1 von 3 — X]\nMax: Punkt 1 ist noch unsicher, wir üben.\n[Bildschirm: Punkt 1 abgeschlossen — sitzt]\n[Bildschirm: Punkt 2 von 3 — Y]\nMax: Das Atom besitzt Elektronen.\n[Bildschirm: Punkt 2 abgeschlossen — unsicher]";
const r1 = einheitenStatus([{ punkt: 1, status: "sitzt" }, { punkt: 2, status: "sitzt" }], tr1, U, "lernen");
t("işaret ilk duyuruyu geçer (1 sitzt)", r1[0].status === "sitzt");
t("alttaki geçer: model sitzt + işaret unsicher → unsicher", r1[1].status === "unsicher");
t("anılmayan 3 → offen", r1[2].status === "offen");
const r2 = einheitenStatus([{ punkt: 1, status: "sitzt" }], "Max: Frage 1 sitzt.", U, "pruefung");
t("Prüfung: «Frage 1 sitzt» tanınır", r2[0].status === "sitzt");
const r3 = einheitenStatus([{ punkt: 2, status: "sitzt" }], "Max: Gute Antwort.", U, "pruefung");
t("Prüfung: numarasız soru modelin kararıyla sitzt kalır", r3[1].status === "sitzt");
const r4 = einheitenStatus([{ punkt: 2, status: "sitzt" }], "Max: Gute Antwort.", U, "lernen");
t("Lernen: işaretsiz sitzt → unsicher", r4[1].status === "unsicher");
const r5 = einheitenStatus([{ punkt: 1, status: "sitzt" }], "[Bildschirm: Punkt 1 von 3 — Die Messunsicherheit]\nSuat: …", U, "lernen");
t("başlıktaki «Messunsicherheit» duyuru sayılmaz", r5[0].status === "sitzt");
console.log(f ? `${f} düştü` : "hepsi geçti"); if (f) Deno.exit(1);
