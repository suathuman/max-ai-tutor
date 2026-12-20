// KADEME 3 — pure payda / coverage / label functions (scripts/kademe3-lib.ts).
import assert from "node:assert/strict";
const assertEquals = (a: unknown, b: unknown) => assert.deepEqual(a, b);
import { echteLuecke, etikett, etikettSchluessel, hedefTypen, kapsam, modulVon, nurNeben, programmTypen } from "../scripts/kademe3-lib.ts";

Deno.test("module = subtopic without its number", () => {
  assertEquals(modulVon("bio-mol-02"), "bio-mol");
  assertEquals(modulVon("bio-gen2-03"), "bio-gen2");
  assertEquals(modulVon("wirt-law-02"), "wirt-law");
});

Deno.test("label key: text for re-created rows, source_ref for material", () => {
  assertEquals(etikettSchluessel("oral_card", "Was ist  ein Enzym?"), etikettSchluessel("oral_card", "Was ist ein Enzym?"));
  assertEquals(etikettSchluessel("material", "egal", "abc:sema"), "material#abc:sema");
  // same text, different source → different key
  assertEquals(etikettSchluessel("paket", "x") === etikettSchluessel("generiert", "x"), false);
});

Deno.test("label = the edge rule; no operator → null; material → material type", () => {
  assertEquals(etikett("generiert", "Vergleichen Sie kompetitive und nicht-kompetitive Hemmung.", "bio-mol-02").frageTyp, "karsilastirma");
  assertEquals(etikett("generiert", "Enzyme in der Waschmittelindustrie.", "bio-mol-02").frageTyp, null);
  assertEquals(etikett("material", "Beschreiben Sie die Abbildung.", "bio-mol-02").frageTyp, "materyal-onunde-serbest-anlatim");
  const e = etikett("paket", "Erklären Sie die RGT-Regel.", "bio-mol-02", { paketTyp: "aciklama" });
  assertEquals([e.frageTyp, e.paketTyp], ["aciklama", "aciklama"]);
});

Deno.test("programme item: «Funktionsweise … erklären» is also a mechanism objective", () => {
  assertEquals(programmTypen("die Funktionsweise der Enzyme erklären").sort(), ["aciklama", "mekanizma-nasil"]);
  assertEquals(programmTypen("pflanzliche und tierische Zellen vergleichen"), ["karsilastirma"]);
});

Deno.test("payda order: most examined first, programme-only types last", () => {
  const h = hedefTypen(new Map([["cizim-sema", 5], ["betimleme", 1]]), new Map([["tanim-cagirma", 2]]), new Map([["aciklama", ["bi-mo-2"]], ["betimleme", ["x"]]]));
  assertEquals(h.map((x) => x.typ), ["cizim-sema", "tanim-cagirma", "betimleme", "aciklama"]);
  assertEquals(h.find((x) => x.typ === "aciklama"), { typ: "aciklama", echtModul: 0, eth: 0, uzh: ["bi-mo-2"] });
});

Deno.test("coverage: a secondary type never fills a cell", () => {
  const k = kapsam(["aciklama", "cizim-sema", "hesap-turetme"], [
    { quelle: "real", haupt: "cizim-sema", typen: ["cizim-sema", "aciklama"] },
    { quelle: "paket", haupt: "cizim-sema", typen: ["cizim-sema"] },
  ]);
  assertEquals(k["cizim-sema"].haupt, { real: 1, paket: 1 });
  assertEquals(echteLuecke(k["aciklama"]), true);
  assertEquals(nurNeben(k["aciklama"]), true);
  assertEquals([echteLuecke(k["hesap-turetme"]), nurNeben(k["hesap-turetme"])], [true, false]);
});

import { gedecktDauerhaft, konzeptGruppen, ordneZu } from "../scripts/kademe3-lib.ts";
Deno.test("3b concept groups: twins of two papers are one group; a question goes to the group with the most distinctive stems", () => {
  const g = konzeptGruppen([
    { id: "a1", subtopic_id: "bio-mol-02", term_de: "Enzyme I — Wirkungsweise" }, { id: "a2", subtopic_id: "bio-mol-02", term_de: "Enzyme I — Wirkungsweise" },
    { id: "b1", subtopic_id: "bio-mol-02", term_de: "das Coenzym und die Proteinstruktur" },
  ], [{ concept_id: "a1", titel: "die Aktivierungsenergie" }, { concept_id: "a2", titel: "das aktive Zentrum" }, { concept_id: "b1", titel: "die Aminosäure" }]).get("bio-mol-02")!;
  assert.equal(g.length, 2);
  assert.deepEqual(g.find((x) => x.ids.length === 2)!.ids, ["a1", "a2"]);
  const amino = ordneZu("Zeichnen Sie die Strukturformel einer Aminosäure.", g);
  assert.deepEqual(amino, [g.find((x) => x.ids[0] === "b1")!.key]);
  assert.deepEqual(ordneZu("Zeichnen Sie das Energiediagramm und markieren Sie die Aktivierungsenergie.", g), [g.find((x) => x.ids.length === 2)!.key]);
  assert.deepEqual(ordneZu("Nichts Passendes hier.", g), []);
});
Deno.test("3b durable coverage: paket, figure-bound real, unreleased material and ambiguous do not cover", () => {
  assertEquals(gedecktDauerhaft({ haupt: { paket: 3, real_bild: 1, material: 1, mehrdeutig: 1 }, neben: {} }), false);
  assertEquals(gedecktDauerhaft({ haupt: { generiert: 1 }, neben: {} }), true);
  assertEquals(gedecktDauerhaft({ haupt: { material_nutzbar: 1 }, neben: {} }), true);
});
