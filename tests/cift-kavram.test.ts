// ÇK (2026-11-21) — twin concepts (same subtopic + same term_de from two papers). Pure functions in
// supabase/functions/_shared/lern-auswahl.ts. Fixture ids/keys are the live bio-mol-01/02 rows (read-only DB, 2026-11-21).
// Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { REGELN_EDGE, REGELN_EDGE_ALT, ciftKavramlar, einheitSchluessel, ohneAlteZwillinge, zwillingsEinheiten, zwillingsStatus } from "../supabase/functions/_shared/lern-auswahl.ts";

const K = (id: string, subtopic_id: string, idx: number, term_de: string) => ({ id, subtopic_id, idx, term_de });
const KAYNAK = { "bio-mol-02|0": "bio-p01 m4", "bio-mol-02|1": "bio-p01 m5", "bio-mol-02|2": "bio-p01b m2", "bio-mol-02|3": "bio-p01b m3", "bio-mol-02|4": "bio-p01c m1",
  "bio-cell-02|0": "bio-p01 m6", "bio-cell-02|1": "bio-p01b m4" };
const MOL2 = [K("4c47f30d", "bio-mol-02", 0, "Enzyme I — Wirkungsweise und Spezifität"), K("e441b4d6", "bio-mol-02", 1, "Enzyme II — Temperatur, pH und Hemmung"),
  K("44e22431", "bio-mol-02", 2, "Enzyme I — Wirkungsweise und Spezifität"), K("bd44f234", "bio-mol-02", 3, "Enzyme II —  Temperatur, pH und Hemmung "),
  K("9c741714", "bio-mol-02", 4, "der Cofaktor, das Coenzym und die prosthetische Gruppe")];

Deno.test("ÇK switch: REGELN_EDGE on, REGELN_EDGE_ALT off", () => {
  assert.equal(REGELN_EDGE.ciftKavram, true);
  assert.equal(REGELN_EDGE_ALT.ciftKavram, false);
});

Deno.test("ÇK ciftKavramlar: older paper → newer paper (kavram-kaynak), normalised term, other concepts untouched", () => {
  const z = ciftKavramlar(MOL2, KAYNAK);
  assert.deepEqual([...z].sort(), [["4c47f30d", "44e22431"], ["e441b4d6", "bd44f234"]]);
  // without kavram-kaynak the larger idx is newer (exam-sync numbers concepts in paper file order)
  assert.deepEqual([...ciftKavramlar(MOL2, {})].sort(), [["4c47f30d", "44e22431"], ["e441b4d6", "bd44f234"]]);
  // paper order wins over idx: bio-cell-02 has the bio-p01b concept at idx 1 and bio-p01 at idx 0 — and if the idx were reversed
  const cell = [K("4183db9c", "bio-cell-02", 0, "Prokaryoten und Eukaryoten im mikroskopischen Bild"), K("0f6243cd", "bio-cell-02", 1, "Prokaryoten und Eukaryoten im mikroskopischen Bild")];
  assert.deepEqual([...ciftKavramlar(cell, { "bio-cell-02|0": "bio-p01b m4", "bio-cell-02|1": "bio-p01 m6" })], [["0f6243cd", "4183db9c"]]);
  // same term in ANOTHER subtopic is not a twin; an article variant is not a twin (bio-p01c «die pflanzliche und die tierische …»)
  assert.equal(ciftKavramlar([K("a", "s1", 0, "Enzyme"), K("b", "s2", 1, "Enzyme")], {}).size, 0);
  assert.equal(ciftKavramlar([K("a", "s1", 0, "Pflanzliche und tierische Zelle im Vergleich"), K("b", "s1", 1, "die pflanzliche und die tierische Zelle im Vergleich")], {}).size, 0);
  // order unknown (same paper, same idx) → nothing is dropped
  assert.equal(ciftKavramlar([K("a", "s1", 3, "X"), K("b", "s1", 3, "X")], { "s1|3": "p m1" }).size, 0);
});

Deno.test("ÇK ohneAlteZwillinge: old twin leaves the pool only when its newer twin is in it", () => {
  const z = ciftKavramlar(MOL2, KAYNAK);
  assert.deepEqual(ohneAlteZwillinge(MOL2, z).map((c) => c.id), ["44e22431", "bd44f234", "9c741714"]);
  assert.deepEqual(ohneAlteZwillinge([MOL2[0], MOL2[4]], z).map((c) => c.id), ["4c47f30d", "9c741714"]);
});

const U = (cid: string, key: string, art: string, titel = "", phase = "lernen") => ({ id: `${cid}:${key}`, concept_id: cid, art, phase, titel });
// 2f210a21 = bio-p01 m3 Proteine (old), ea6ceb8c = bio-p01b m1 Proteine (new) — keys as in exam_units
const ALT = [U("2f210a21", "vor", "vor"), U("2f210a21", "tanim", "begriff", "Proteine — Aminosäuren und vier Strukturebenen"),
  U("2f210a21", "begriff-657c995e", "begriff", "die Aminosäure"), U("2f210a21", "begriff-d4e565d8", "begriff", "die Peptidbindung"),
  U("2f210a21", "begriff-42b2d851", "begriff", "die Primärstruktur"), U("2f210a21", "schritt-165fe2f6", "schritt", "Proteine enthalten …"),
  U("2f210a21", "aufgabe-A3.1", "aufgabe", "Aufgabe A3.1"), U("2f210a21", "bedeutung", "schritt", "Warum das wichtig ist"), U("2f210a21", "kern", "kern"),
  U("2f210a21", "frage-206bf6f1", "frage", "Woran erkennen Sie …", "pruefung")];
const NEU = [U("ea6ceb8c", "vor", "vor"), U("ea6ceb8c", "tanim", "begriff", "Proteine — Aminosäuren und vier Strukturebenen"),
  U("ea6ceb8c", "begriff-42b2d851", "begriff", "die Primärstruktur"), U("ea6ceb8c", "blok-definition-bbc5eb9b", "begriff", "die Peptidbindung"),
  U("ea6ceb8c", "aufgabe-A3.1", "aufgabe", "Aufgabe A3.1"), U("ea6ceb8c", "bedeutung", "schritt", "Warum das wichtig ist"), U("ea6ceb8c", "kern", "kern")];
const E = new Map([["2f210a21", "ea6ceb8c"]]);

Deno.test("ÇK zwillingsEinheiten: content key, role slot, begriff title — never paper numbering or generic slots", () => {
  assert.equal(einheitSchluessel("2f210a21:begriff-657c995e"), "begriff-657c995e");
  const { paare, ohneGegenstueck } = zwillingsEinheiten(NEU, ALT, E);
  const p = Object.fromEntries([...paare].map(([n, v]) => [n.split(":")[1], v]));
  assert.deepEqual(p["begriff-42b2d851"], { alt: ["2f210a21:begriff-42b2d851"], stufe: ["inhalt"] });
  assert.deepEqual(p["vor"].stufe, ["rolle"]);
  assert.deepEqual(p["tanim"].stufe, ["rolle"]);
  assert.deepEqual(p["kern"].stufe, ["rolle"]);
  assert.deepEqual(p["blok-definition-bbc5eb9b"], { alt: ["2f210a21:begriff-d4e565d8"], stufe: ["titel"] });
  assert.equal(p["aufgabe-A3.1"], undefined); // A3.1 in bio-p01 is not A3.1 of bio-p01b
  assert.equal(p["bedeutung"], undefined);
  assert.deepEqual(ohneGegenstueck.sort(), ["2f210a21:aufgabe-A3.1", "2f210a21:bedeutung", "2f210a21:begriff-657c995e", "2f210a21:frage-206bf6f1", "2f210a21:schritt-165fe2f6"]);
});

Deno.test("ÇK zwillingsStatus: best of both ids, sitzt_am travels with the status, the new unit's own assessed record wins", () => {
  const { paare } = zwillingsEinheiten(NEU, ALT, E);
  const P = new Map([
    ["2f210a21:vor", { status: "sitzt", sitzt_am: "2026-11-20T14:12:51Z" }],
    ["2f210a21:tanim", { status: "unsicher", sitzt_am: null }],
    ["2f210a21:begriff-42b2d851", { status: "unsicher", sitzt_am: null }],
    ["ea6ceb8c:begriff-42b2d851", { status: "sitzt", sitzt_am: "2026-11-01T00:00:00Z" }],
    ["2f210a21:begriff-d4e565d8", { status: "unsicher", sitzt_am: null }],
  ]);
  const M = zwillingsStatus(P, paare);
  assert.deepEqual(M.get("ea6ceb8c:vor"), { status: "sitzt", sitzt_am: "2026-11-20T14:12:51Z" }); // old Einstieg sitzt → not again from zero
  assert.equal(M.get("ea6ceb8c:tanim")?.status, "unsicher");
  assert.equal(M.get("ea6ceb8c:begriff-42b2d851")?.status, "sitzt"); // own record stays
  assert.equal(M.get("ea6ceb8c:blok-definition-bbc5eb9b")?.status, "unsicher");
  assert.equal(M.get("ea6ceb8c:kern"), undefined); // no record anywhere → offen
  assert.equal(M.get("2f210a21:vor")?.status, "sitzt"); // input untouched, old rows still readable
  assert.equal(P.has("ea6ceb8c:vor"), false);
  // the old row never changes again: once the new unit has its own assessed record, that record wins (no frozen «sitzt»)
  const P2 = new Map([["2f210a21:vor", { status: "sitzt", sitzt_am: "2026-11-20T14:12:51Z" }], ["ea6ceb8c:vor", { status: "unsicher", sitzt_am: null }],
    ["2f210a21:tanim", { status: "sitzt", sitzt_am: "2026-11-20T14:12:51Z" }], ["ea6ceb8c:tanim", { status: "offen", sitzt_am: null }]]);
  const M2 = zwillingsStatus(P2, paare);
  assert.equal(M2.get("ea6ceb8c:vor")?.status, "unsicher");
  assert.equal(M2.get("ea6ceb8c:tanim")?.status, "sitzt"); // an «offen» row is no assessment → inherits
});
