// KADEME 3 item 7 — deterministic silent figure (scripts/kademe3-stumm-lib.ts), on the main session's prototype figure
// «Drei reversible Hemmungen» (b15a9fcf…:sema): explanation boxes must NOT be numbered, the key stays separate.
import assert from "node:assert/strict";
import { DATEN, stumm } from "../scripts/kademe3-stumm-lib.ts";

const HEMMUNG = `<svg viewBox="0 0 660 300" xmlns="http://www.w3.org/2000/svg" font-family="Georgia,serif">
<text x="330" y="16" text-anchor="middle" font-size="12" fill="#64748b">Drei reversible Hemmungen — der Bindungsort entscheidet</text>
<text x="110" y="42" text-anchor="middle" font-size="11" fill="#1d4ed8">kompetitiv</text>
<path d="M60 60 q50 -26 100 0 q-12 44 -50 54 q-38 -10 -50 -54z" fill="#eff6ff" stroke="#1d4ed8"/>
<rect x="98" y="62" width="24" height="14" fill="#b91c1c"/>
<text x="110" y="132" text-anchor="middle" font-size="10" fill="#0f172a">Hemmstoff im freien Zentrum</text>
<text x="330" y="42" text-anchor="middle" font-size="11" fill="#15803d">nicht-kompetitiv</text>
<path d="M280 60 q50 -26 100 0 q-12 44 -50 54 q-38 -10 -50 -54z" fill="#ecfdf5" stroke="#15803d"/>
<circle cx="286" cy="96" r="8" fill="#b91c1c"/>
<text x="330" y="148" text-anchor="middle" font-size="10" fill="#64748b">stört frei und besetzt gleichermassen</text>
<line x1="30" y1="170" x2="630" y2="170" stroke="#e2e8f0" stroke-width="1"/>
<text x="30" y="192" font-size="11" fill="#b45309">DIE SPRACHFALLE</text>
<rect x="30" y="202" width="600" height="46" rx="6" fill="#fef2f2" stroke="#b91c1c"/>
<text x="44" y="222" font-size="11" fill="#b91c1c">«unkompetitiv» ist NICHT dasselbe wie «nicht-kompetitiv».</text>
</svg>`;

Deno.test("stumm: only the figure region, title and sentences removed, short labels numbered, key separate", () => {
  const r = stumm(HEMMUNG);
  assert.equal(r.ok, true, r.grund);
  assert.deepEqual(r.schluessel!.map((s) => s.text), ["kompetitiv", "Hemmstoff im freien Zentrum", "nicht-kompetitiv"]);
  assert.deepEqual(r.schluessel!.map((s) => s.zeichen), ["①", "②", "③"]);
  const grund = Object.fromEntries(r.entfernt!.map((e) => [e.text, e.grund]));
  assert.equal(grund["Drei reversible Hemmungen — der Bindungsort entscheidet"], "titel");
  assert.equal(grund["stört frei und besetzt gleichermassen"], "satz");
  assert.equal(grund["DIE SPRACHFALLE"], "unter-trenner");
  // nothing of the answer on the picture; the explanation box below the separator is gone; viewBox cropped
  assert.ok(!/Hemm|kompetitiv|SPRACHFALLE|Bindungsort|<line/.test(r.svg!));
  assert.ok(!/width="600"/.test(r.svg!));
  assert.match(r.svg!, /viewBox="0 0 660 174"/);
  assert.equal(r.formen, 4);
});

Deno.test("stumm: no full-width separator → not made (never guessed); nested SVG → skipped", () => {
  assert.equal(stumm(HEMMUNG.replace('x1="30" y1="170" x2="630"', 'x1="30" y1="170" x2="200"')).ok, false);
  assert.match(stumm(HEMMUNG.replace("<path", '<g transform="x"><path')).grund!, /nicht flach/);
});

Deno.test("stumm: axis values and one-letter marks are data and stay; words are numbered", () => {
  const svg = `<svg viewBox='0 0 400 300'><text x='200' y='14'>Klimadiagramm Zürich</text><rect x='40' y='60' width='20' height='80'/><rect x='70' y='60' width='20' height='80'/>
<line x1='40' y1='140' x2='340' y2='140'/><polyline points='40,100 80,90 120,80'/><text x='20' y='140'>0</text><text x='20' y='100'>20 °C</text><text x='45' y='155'>J</text>
<text x='300' y='80'>Niederschlag</text><text x='300' y='100'>Temperatur</text><line x1='0' y1='200' x2='400' y2='200'/><text x='10' y='230'>Lesen Sie zuerst die Achsen und dann die Kurve.</text></svg>`;
  const r = stumm(svg);
  assert.equal(r.ok, true, r.grund);
  assert.deepEqual(r.schluessel!.map((s) => s.text), ["Niederschlag", "Temperatur"]);
  assert.deepEqual(r.daten, ["0", "20 °C", "J"]);
  assert.match(r.svg!, />20 °C</); assert.ok(!/Zürich|Niederschlag|Achsen/.test(r.svg!));
});

Deno.test("stumm: dates and year ranges are data", () => {
  for (const t of ["1798", "1881/1883", "20./21. Jh.", "44 v. Chr.", "−10", "15,5 °C"]) assert.ok(DATEN.test(t), t);
  for (const t of ["Umsatz", "Gewinn = 0", "Zunft"]) assert.ok(!DATEN.test(t), t);
});
