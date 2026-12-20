// Altyazı birleştirici testi (2026-10-09) — deno run -A scripts/test-caption-composer.ts
// Kapsam: tur sonu kapanışı, cümle bölme, en az gösterim, uzun cümle bölme, Begriff vurgusu.
import { CaptionComposer, minAnzeigeMs, termStems, markTerms } from "../apps/web/app/call/caption-composer.ts";
let ok = 0, fail = 0; const t = (ad: string, k: boolean) => { k ? ok++ : fail++; console.log((k ? "✓ " : "✗ ") + ad); };
// 1) noktasız tur kapanır, sonraki turla birleşmez
const c = new CaptionComposer();
c.add("Genau richtig gebaut", 1000); c.schliesseSatz(); c.add("Jetzt kommt die Nuklidschreibweise.", 5000);
let v = c.view(1500); t("ilk tur kendi cümlesi", v.current === "Genau richtig gebaut");
v = c.view(5000 + 100); t("ikinci tur ayrı cümle, kendi zamanında", v.current === "Jetzt kommt die Nuklidschreibweise." && v.prev === "Genau richtig gebaut");
// 2) eskisi: kapatmadan birleşirdi (davranışı belgele)
const e = new CaptionComposer(); e.add("Genau richtig gebaut", 1000); e.add("Jetzt kommt", 5000);
t("kapatılmazsa birleşir (eski hata — schliesseSatz gerekli)", e.view(1500).current === "Genau richtig gebautJetzt kommt");
// 3) cümle bölme ve en az gösterim
const f = new CaptionComposer(); f.add("Isotope sind Atome. Sie haben", 0); f.add(" gleich viele Protonen.", 300);
t("ilk cümle görünür", f.view(10).current === "Isotope sind Atome.");
t("en az gösterim dolmadan geçmez", f.view(500).current === "Isotope sind Atome.");
t("süre dolunca ikinci cümle", f.view(10 + minAnzeigeMs("Isotope sind Atome.") + 5).current === "Sie haben gleich viele Protonen.");
// 4) çok uzun cümle bölünür
const g = new CaptionComposer(); g.add(Array.from({ length: 30 }, (_, i) => "wort" + i).join(" "), 0);
t("22 sözcükten uzun cümle bölünür", (g.view(1).current ?? "").split(" ").length <= 22);
// 4b) noktayla AYNI parçada biten uzun cümle de bölünür; çift boşluk sözcük ortasından kesmez
const h = new CaptionComposer(); h.add(Array.from({ length: 30 }, (_, i) => "wort" + i).join("  ") + ".", 0);
const h1 = h.view(1).current ?? "";
t("noktayla biten uzun cümle bölünür", h1.split(/\s+/).length <= 22);
t("çift boşlukta sözcük bütün kalır", h1.split(/\s+/).every((w) => /^wort\d+$/.test(w)));
// 5) terim vurgusu
const st = termStems([{ terim: "das Isotop" }, { terim: "die Ordnungszahl" }]);
const p = markTerms("Isotopen haben dieselbe Ordnungszahl.", st);
t("Isotopen + Ordnungszahl vurgulu", p.filter((x) => x.term).map((x) => x.text).join(",") === "Isotopen,Ordnungszahl");
// 6) parçanın ORTASINDA başlayan cümle kendi konumunun zamanında görünür (2026-10-11: sese uymuyordu)
const k = new CaptionComposer(); k.add("Gut gemacht. Jetzt kommt das Isotop.", 0, 70);
const kOn = 13 * 70; // «Gut gemacht. » = 13 karakter
t("ikinci cümle konumundan önce görünmez", k.view(kOn - 200).current === "Gut gemacht.");
t("ikinci cümle konumunda görünür", k.view(kOn - 200 + minAnzeigeMs("Gut gemacht.") + 5).current === "Jetzt kommt das Isotop.");
console.log(`${ok} geçti · ${fail} düştü`); if (fail) Deno.exit(1);
