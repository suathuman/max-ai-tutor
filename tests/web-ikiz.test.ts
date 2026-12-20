// ÇK web (2026-11-21) — the web progress counters use the edge's twin rule (one definition). Pure parts of
// apps/web/lib/ikiz-ilerleme.ts; fixture ids/keys as in tests/cift-kavram.test.ts (live bio-mol-01 rows, read-only DB).
// Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import { ikizAnwenden, ikizDelta, ikizKonzeptStand, ikizSicht, type IkizEinheit } from "../apps/web/lib/ikiz-ilerleme.ts";
import { REGELN, REGELN_ALT } from "../apps/web/lib/lern-ablauf.ts";
import { REGELN_EDGE, ciftKavramlar, zwillingsEinheiten, zwillingsKapsama, zwillingsStatus } from "../supabase/functions/_shared/lern-auswahl.ts";

const K = (id: string, subtopic_id: string, idx: number, term_de: string) => ({ id, subtopic_id, idx, term_de });
const SUB = "bio-mol-01";
const KONZEPTE = [K("2f210a21", SUB, 2, "Proteine — Aminosäuren und vier Strukturebenen"), K("ea6ceb8c", SUB, 3, "Proteine — Aminosäuren und vier Strukturebenen"), K("aaaa0001", SUB, 0, "Kohlenhydrate")];
const KAYNAK = { [`${SUB}|2`]: "bio-p01 m3", [`${SUB}|3`]: "bio-p01b m1", [`${SUB}|0`]: "bio-p01 m1" };
const U = (cid: string, key: string, art: string, titel = "", phase = "lernen"): IkizEinheit => ({ id: `${cid}:${key}`, concept_id: cid, art, phase, titel, subtopic_id: SUB });
const ALT = [U("2f210a21", "vor", "vor"), U("2f210a21", "tanim", "begriff", "Proteine — Aminosäuren und vier Strukturebenen"),
  U("2f210a21", "begriff-657c995e", "begriff", "die Aminosäure"), U("2f210a21", "begriff-d4e565d8", "begriff", "die Peptidbindung"),
  U("2f210a21", "begriff-42b2d851", "begriff", "die Primärstruktur"), U("2f210a21", "kern", "kern"),
  U("2f210a21", "frage-206bf6f1", "frage", "Woran erkennen Sie …", "pruefung")];
const NEU = [U("ea6ceb8c", "vor", "vor"), U("ea6ceb8c", "tanim", "begriff", "Proteine — Aminosäuren und vier Strukturebenen"),
  U("ea6ceb8c", "begriff-42b2d851", "begriff", "die Primärstruktur"), U("ea6ceb8c", "blok-definition-bbc5eb9b", "begriff", "die Peptidbindung"),
  U("ea6ceb8c", "kern", "kern"), U("ea6ceb8c", "frage-206bf6f1", "frage", "Woran erkennen Sie …", "pruefung")];
const ANDERE = [U("aaaa0001", "vor", "vor"), U("aaaa0001", "kern", "kern")];
const P = new Map([
  ["2f210a21:vor", { status: "sitzt", sitzt_am: "2026-11-20T14:12:51Z" }],
  ["2f210a21:tanim", { status: "unsicher", sitzt_am: null }],
  ["2f210a21:begriff-657c995e", { status: "sitzt", sitzt_am: "2026-11-20T14:12:51Z" }], // no counterpart → stays in the DB, not counted
  ["2f210a21:begriff-d4e565d8", { status: "gefestigt", sitzt_am: "2026-11-19T10:00:00Z" }],
  ["ea6ceb8c:begriff-42b2d851", { status: "sitzt", sitzt_am: "2026-11-01T00:00:00Z" }],
  ["2f210a21:frage-206bf6f1", { status: "sitzt", sitzt_am: "2026-11-10T00:00:00Z" }], // Prüfung — never moved
  ["aaaa0001:vor", { status: "sitzt", sitzt_am: "2026-11-02T00:00:00Z" }],
]);
const ALLE = [...ALT, ...NEU, ...ANDERE];
// rows as the counters read them: one per unit, status = coalesce(progress, 'offen')
const zeilen = () => ALLE.map((u) => ({ uid: u.id, phase: u.phase ?? "lernen", status: P.get(u.id)?.status ?? "offen" }));

Deno.test("ÇK web switch: REGELN on, REGELN_ALT off — same default as the edge", () => {
  assert.equal(REGELN.ciftKavram, true);
  assert.equal(REGELN_ALT.ciftKavram, false);
  assert.equal(REGELN.ciftKavram, REGELN_EDGE.ciftKavram);
});

Deno.test("ÇK web off / no twin → null → the counters run their old statements", () => {
  assert.equal(ikizSicht(KONZEPTE, KAYNAK, ALLE, P, REGELN_ALT), null);
  assert.equal(ikizSicht([KONZEPTE[2]], KAYNAK, ANDERE, P, REGELN), null);
  const z = zeilen();
  assert.equal(ikizAnwenden(z, (r) => r.uid, null), z); // identical array, not a copy
  assert.equal(ikizDelta(null).size, 0);
});

Deno.test("ÇK web ikizSicht = edge functions: old Lernen units out, new Lernen units carry zwillingsStatus", () => {
  const s = ikizSicht(KONZEPTE, KAYNAK, ALLE, P, REGELN)!;
  // the edge's own result, computed with the edge's functions on the same input
  const ersetzt = ciftKavramlar(KONZEPTE, KAYNAK);
  const { paare } = zwillingsEinheiten(NEU, ALT, ersetzt);
  const M = zwillingsStatus(P, paare);
  assert.deepEqual([...s.ersetzt], [...ersetzt]);
  for (const u of NEU.filter((x) => x.phase === "lernen")) assert.equal(s.status.get(u.id), paare.has(u.id) ? M.get(u.id)?.status : undefined, u.id);
  assert.deepEqual([...s.ohne].sort(), ALT.filter((u) => u.phase === "lernen").map((u) => u.id).sort());
  assert.equal(s.ohne.has("2f210a21:frage-206bf6f1"), false); // Prüfung unit of the old twin stays
  assert.equal(s.status.get("ea6ceb8c:vor"), "sitzt"); // inherited
  assert.equal(s.status.get("ea6ceb8c:blok-definition-bbc5eb9b"), "gefestigt"); // title tier
  assert.equal(s.status.get("ea6ceb8c:begriff-42b2d851"), "sitzt"); // own record
  assert.equal(s.status.has("ea6ceb8c:frage-206bf6f1"), false); // Prüfung: never touched
});

Deno.test("ÇK web ikizAnwenden: denominator without old Lernen units, Prüfung rows identical, other concepts untouched", () => {
  const s = ikizSicht(KONZEPTE, KAYNAK, ALLE, P, REGELN)!;
  const vor = zeilen(), nach = ikizAnwenden(vor, (r) => r.uid, s);
  const lern = (L: typeof vor) => L.filter((r) => r.phase === "lernen");
  const sitzt = (L: typeof vor) => lern(L).filter((r) => r.status === "sitzt" || r.status === "gefestigt").length;
  assert.equal(lern(vor).length, 6 + 5 + 2);
  assert.equal(lern(nach).length, 5 + 2); // old twin's 6 Lernen units out
  assert.equal(sitzt(vor), 5); // 2f vor, 2f 657c, 2f d4e5, ea 42b2, aaaa vor
  assert.equal(sitzt(nach), 4); // ea vor (inherited), ea blok-definition (inherited gefestigt), ea 42b2, aaaa vor
  assert.deepEqual(nach.filter((r) => r.phase === "pruefung"), vor.filter((r) => r.phase === "pruefung"));
  assert.deepEqual(nach.filter((r) => r.uid.startsWith("aaaa0001")), vor.filter((r) => r.uid.startsWith("aaaa0001")));
  // the new twin's units alone can reach 100 %: all five sitzt → nothing left
  const P2 = new Map([...P, ...NEU.map((u) => [u.id, { status: "sitzt", sitzt_am: "2026-11-21T00:00:00Z" }] as const)]);
  const s2 = ikizSicht(KONZEPTE, KAYNAK, ALLE, P2, REGELN)!;
  const n2 = ikizAnwenden(ALLE.map((u) => ({ uid: u.id, phase: u.phase ?? "lernen", status: P2.get(u.id)?.status ?? "offen" })), (r) => r.uid, s2);
  assert.equal(lern(n2).filter((r) => r.uid.startsWith("ea6ceb8c") && r.status !== "sitzt" && r.status !== "gefestigt").length, 0);
});

Deno.test("ÇK web ikizDelta (prognose correction) = the difference of the row-level counts", () => {
  const s = ikizSicht(KONZEPTE, KAYNAK, ALLE, P, REGELN)!;
  const vor = zeilen(), nach = ikizAnwenden(vor, (r) => r.uid, s);
  const z = (L: typeof vor) => { const l = L.filter((r) => r.phase === "lernen"); return { lernen: l.length, sitzt: l.filter((r) => r.status === "sitzt" || r.status === "gefestigt").length, gefestigt: l.filter((r) => r.status === "gefestigt").length }; };
  const a = z(vor), b = z(nach);
  assert.deepEqual(ikizDelta(s).get(SUB), { lernen: b.lernen - a.lernen, sitzt: b.sitzt - a.sitzt, gefestigt: b.gefestigt - a.gefestigt });
});

Deno.test("ÇK zwillingsKapsama = the former inline edge loop (exam-mode.ts buildExamDirective, 2e248b3)", () => {
  const ersetzt = new Map([["a1", "n1"], ["a2", "n2"], ["a3", "n1"], ["a4", "n4"]]);
  const row = (id: string, g: string) => ({ concept_id: id, last_grade: g });
  const mk = () => new Map([["a1", row("a1", "4")], ["a3", row("a3", "5")], ["n2", row("n2", "3")], ["a2", row("a2", "6")], ["x", row("x", "2")]]);
  const vorher = mk(); // the old statement, verbatim
  for (const [a, n] of ersetzt) if (!vorher.has(n) && vorher.has(a)) vorher.set(n, { ...vorher.get(a)!, concept_id: n });
  const nachher = zwillingsKapsama(mk(), ersetzt, (c, n) => ({ ...c, concept_id: n }));
  assert.deepEqual([...nachher], [...vorher]);
  assert.deepEqual(nachher.get("n1"), { concept_id: "n1", last_grade: "4" }); // first old twin wins
  assert.equal(nachher.get("n2")?.last_grade, "3"); // own row wins
  assert.equal(nachher.has("n4"), false);
});

Deno.test("ÇK ikizKonzeptStand (exam-plan step 4): old twin out of the denominator, its coverage counts for the newer twin", () => {
  const ersetzt = ciftKavramlar(KONZEPTE, KAYNAK); // 2f210a21 → ea6ceb8c
  const ids = KONZEPTE.map((c) => c.id);
  assert.deepEqual(ikizKonzeptStand(ids, new Set(), ersetzt), { touched: 0, gesamt: 2 });
  // bio-mol-01 live shape: only the OLD twin was ever covered → the newer twin counts as touched
  assert.deepEqual(ikizKonzeptStand(ids, new Set(["2f210a21"]), ersetzt), { touched: 1, gesamt: 2 });
  assert.deepEqual(ikizKonzeptStand(ids, new Set(["2f210a21", "aaaa0001"]), ersetzt), { touched: 2, gesamt: 2 }); // → no longer «learn first»
  // without a twin map it is the old count
  assert.deepEqual(ikizKonzeptStand(ids, new Set(["2f210a21"]), new Map()), { touched: 1, gesamt: 3 });
  // an old twin whose newer twin is not in the subtopic stays in the denominator
  assert.deepEqual(ikizKonzeptStand(["2f210a21", "aaaa0001"], new Set(), ersetzt), { touched: 0, gesamt: 2 });
});
