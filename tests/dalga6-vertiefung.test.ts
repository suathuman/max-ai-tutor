// DALGA 6 (2026-12-13) — «tanim-vertiefung»: session 900321ea taught nothing (the definition unit carried the whole Musterantwort).
// exam-sync DALGA5_BIRIM=1 splits «<concept>:tanim-vertiefung» (spoken) and «<concept>:vor-vertiefung» (screen / Lernheft) off.
// Here: the edge planner (ladeEinheitenplan with a recording fake of the database; no network, no model) and the web gates.
import assert from "node:assert/strict";
import { ladeEinheitenplan, lernplanFuerClient } from "../supabase/functions/_shared/exam-mode.ts";
import { REGELN_EDGE, REGELN_EDGE_VOR_DALGA1, VERTIEFUNG_MAX, istVertiefungId, vertiefungEinplanen } from "../supabase/functions/_shared/lern-auswahl.ts";
import { type LernPunkt, REGELN, REGELN_VOR_DALGA5 } from "../apps/web/lib/lern-ablauf.ts";
import { sitzung, SITZT } from "./lern-regeln.test.ts";

type U = { id: string; concept_id: string; idx: number; art: string; phase: string; titel: string; inhalt: string; pruef_frage: string | null; erwartet: string | null; operator: string | null; visual_id: string | null; subtopic_id: string };
const unit = (cid: string, key: string, art: string, idx: number, extra: Partial<U> = {}): U => ({ id: `${cid}:${key}`, concept_id: cid, idx, art, phase: art === "kern" ? "pruefung" : "lernen",
  titel: `${key} ${cid}`, inhalt: `${key} Text von ${cid}`, pruef_frage: null, erwartet: null, operator: null, visual_id: null, subtopic_id: "t-01", ...extra });
/** vor, tanim, [tanim-vertiefung], vor-vertiefung, begriff, kern */
function konzept(cid: string, o: { vert?: boolean; kern?: boolean } = {}): U[] {
  return [unit(cid, "vor", "vor", 0), ...(o.vert ? [unit(cid, "vor-vertiefung", "schritt", 1)] : []), unit(cid, "tanim", "begriff", 2),
    ...(o.vert ? [unit(cid, "tanim-vertiefung", "schritt", 3, { inhalt: `Vertiefung der Definition von ${cid}: warum, wie, Beispiel.`, erwartet: `Vertiefung ${cid}` })] : []),
    unit(cid, "begriff-x", "begriff", 4), ...(o.kern === false ? [] : [unit(cid, "kern", "kern", 9)])];
}
/** the supabase-js chain the planner uses, backed by plain arrays; `in()` filters, everything else is ignored, awaiting returns the rows */
function fakeDb(units: U[], progress: { unit_id: string; status: string; sitzt_am?: string | null; versuche?: number }[] = [], syllabus: unknown[] = []) {
  return { from(t: string) {
    let rows: unknown[] = t === "exam_units" ? units : t === "exam_unit_progress" ? progress : t === "exam_syllabus_topics" ? syllabus : [];
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "order", "limit", "gte", "lt", "not", "like"]) q[m] = () => q;
    q.in = (col: string, vals: string[]) => { rows = (rows as Record<string, string>[]).filter((r) => vals.includes(r[col])); return q; };
    q.maybeSingle = () => Promise.resolve({ data: null, error: null });
    q.then = (res: (v: unknown) => unknown) => res({ data: rows, error: null });
    return q;
  } };
}
const plan = async (units: U[], cids: string[], opt: { progress?: { unit_id: string; status: string }[]; regeln?: typeof REGELN_EDGE; cift?: { ersetzt: Map<string, string>; kaynak: Record<string, string> }; syllabus?: unknown[] } = {}) => {
  const ep = await ladeEinheitenplan(fakeDb(units, opt.progress ?? [], opt.syllabus ?? []), "u1", cids, "lernen", false, opt.regeln ?? REGELN_EDGE, opt.cift);
  assert.ok(ep);
  return ep!;
};
const ids = (ep: Awaited<ReturnType<typeof plan>>) => ep.plan.map((p) => p.u.id);
const vertIds = (ep: Awaited<ReturnType<typeof plan>>) => ep.plan.filter((p) => p.rolle === "vertiefung").map((p) => p.u.id);

Deno.test("switch: REGELN_EDGE on, every rollback value off", () => {
  assert.equal(REGELN_EDGE.vertiefung, true);
  assert.notEqual(REGELN_EDGE_VOR_DALGA1.vertiefung, true);
  assert.ok(istVertiefungId("a:tanim-vertiefung") && istVertiefungId("a:vor-vertiefung") && !istVertiefungId("a:tanim") && !istVertiefungId("a:tanim-vertiefung-x"));
});

Deno.test("planner: the tanim-vertiefung is a SPOKEN Punkt right after its definition Punkt, rolle/art «vertiefung»", async () => {
  const ep = await plan([...konzept("A", { vert: true }), ...konzept("B", { vert: true })], ["A", "B"]);
  const i = ids(ep).indexOf("A:tanim");
  assert.ok(i >= 0, ids(ep).join(","));
  assert.equal(ep.plan[i + 1].u.id, "A:tanim-vertiefung");
  assert.equal(ep.plan[i + 1].rolle, "vertiefung");
  const lp = lernplanFuerClient(ep, new Map());
  assert.equal(lp[i + 1].art, "vertiefung");
  assert.equal(lp[i + 1].rolle, "vertiefung");
  assert.match(lp[i + 1].text, /VERTIEFUNG/);
  assert.match(lp[i + 1].text, /Vertiefung der Definition von A/);
  assert.match(lp[i + 1].text, /KEINE Stufe III/);
  assert.equal(lp[i].art, "begriff", "the definition itself is unchanged");
});

Deno.test("planner: vor-vertiefung is never spoken, and neither vertiefung unit takes an ordinary slot or the progress count", async () => {
  const ep = await plan([...konzept("A", { vert: true }), ...konzept("B", { vert: true })], ["A", "B"]);
  assert.ok(!ids(ep).some((x) => x.endsWith(":vor-vertiefung")));
  const ohne = await plan([...konzept("A"), ...konzept("B")], ["A", "B"]);
  assert.deepEqual(ids(ep).filter((x) => !x.endsWith("-vertiefung")), ids(ohne), "the ordinary Punkte are exactly those of the plan without rows");
  assert.deepEqual(ep.fortschritt, ohne.fortschritt, "denominator unchanged by the rows");
  // …even if the vor-vertiefung is the ONLY candidate left in a concept
  const nur = await plan([...konzept("A", { vert: true }).filter((u) => !u.id.endsWith(":tanim-vertiefung"))], ["A"]);
  assert.deepEqual(vertIds(nur), []);
  assert.ok(!ids(nur).some((x) => x.endsWith("-vertiefung")));
});

Deno.test("planner: no vertiefung rows (DB not synced) = no-op, the plan is identical to the plan with the feature off", async () => {
  const u = [...konzept("A"), ...konzept("B")];
  const an = await plan(u, ["A", "B"]);
  const aus = await plan(u, ["A", "B"], { regeln: { ...REGELN_EDGE, vertiefung: false } });
  assert.deepEqual(an.plan, aus.plan);
  assert.deepEqual(an.fortschritt, aus.fortschritt);
  assert.deepEqual(vertIds(an), []);
});

Deno.test("planner: rows present but feature off (rollback) = the old behaviour, they are ordinary schritt units", async () => {
  const u = [...konzept("A", { vert: true }), ...konzept("B", { vert: true })];
  const alt = await plan(u, ["A", "B"], { regeln: REGELN_EDGE_VOR_DALGA1 });
  assert.deepEqual(vertIds(alt), []);
  assert.ok(alt.plan.every((p) => p.rolle !== "vertiefung"));
});

Deno.test("planner: only when the concept's Prüfungsblock (kern) is in the same session", async () => {
  const ep = await plan([...konzept("A", { vert: true }), ...konzept("B", { vert: true, kern: false })], ["A", "B"]);
  assert.ok(ids(ep).includes("B:tanim"), "B's definition is taught today");
  assert.deepEqual(vertIds(ep), ["A:tanim-vertiefung"], "B has no kern block → no vertiefung");
  // a studied concept (definition already sat, kern still offen/unsicher) now qualifies too — see the «studied concepts» tests below
  const sat = await plan([...konzept("A", { vert: true })], ["A"], { progress: [{ unit_id: "A:tanim", status: "sitzt" }, { unit_id: "A:kern", status: "sitzt" }] });
  assert.deepEqual(vertIds(sat), [], "definition AND kern sat → nothing to deepen");
});

Deno.test("planner: a vertiefung that already sat is not planned again; an unsicher/offen one is", async () => {
  const u = konzept("A", { vert: true });
  assert.deepEqual(vertIds(await plan(u, ["A"], { progress: [{ unit_id: "A:tanim-vertiefung", status: "sitzt" }] })), []);
  assert.deepEqual(vertIds(await plan(u, ["A"], { progress: [{ unit_id: "A:tanim-vertiefung", status: "gefestigt" }] })), []);
  assert.deepEqual(vertIds(await plan(u, ["A"])), ["A:tanim-vertiefung"]);
});

Deno.test("planner: existing progress is untouched and read as before (sitzt units stay sitzt in the count)", async () => {
  const u = [...konzept("A", { vert: true }), ...konzept("B", { vert: true })];
  const pr = [{ unit_id: "A:vor", status: "sitzt" }, { unit_id: "A:begriff-x", status: "unsicher" }, { unit_id: "A:tanim-vertiefung", status: "sitzt" }, { unit_id: "A:vor-vertiefung", status: "unsicher" }];
  const ep = await plan(u, ["A", "B"], { progress: pr });
  const ohne = await plan([...konzept("A"), ...konzept("B")], ["A", "B"], { progress: pr.filter((x) => !x.unit_id.includes("-vertiefung")) });
  assert.deepEqual(ep.fortschritt, ohne.fortschritt);
  assert.ok(!ids(ep).includes("A:vor-vertiefung"), "an unsicher vor-vertiefung is no Grundlage/Nochmal debt");
});

Deno.test("planner: an «unsicher» vertiefung row never returns as a spoken Grundlage Punkt (sync before deploy / rollback / old web)", async () => {
  // Z is an EARLIER subtopic (t-00) of the same subject; its unsicher units are Grundlage candidates (idx order — the vertiefung would come first)
  const z = (key: string, art: string, idx: number) => unit("Z", key, art, idx, { subtopic_id: "t-00" });
  const zs = [z("tanim-vertiefung", "schritt", 1), z("begriff-y", "begriff", 5)];
  const syllabus = [{ subject_code: "f", sort_order: 5, subtopic_id: "t-01" }, { subject_code: "f", sort_order: 1, subtopic_id: "t-00" }];
  const regeln = { ...REGELN_EDGE, grundlageBeleg: false }; // the plain Grundlage rule: first candidate by idx
  const pr = [{ unit_id: "Z:tanim-vertiefung", status: "unsicher" }, { unit_id: "Z:begriff-y", status: "unsicher" }];
  const ep = await plan([...konzept("A", { vert: true }), ...zs], ["A"], { progress: pr, syllabus, regeln });
  assert.deepEqual(ep.plan.filter((p) => p.rolle === "grundlage").map((p) => p.u.id), ["Z:begriff-y"], ids(ep).join(","));
  // control: with the feature off the vertiefung row IS the first Grundlage candidate (the defect this guards against)
  const alt = await plan([...konzept("A", { vert: true }), ...zs], ["A"], { progress: pr, syllabus, regeln: { ...regeln, vertiefung: false } });
  assert.deepEqual(alt.plan.filter((p) => p.rolle === "grundlage").map((p) => p.u.id), ["Z:tanim-vertiefung"]);
});

Deno.test("scheduler: at most 2 per session, in plan order", () => {
  assert.equal(VERTIEFUNG_MAX, 2);
  const mk = (c: string) => ({ u: { id: `${c}:tanim`, concept_id: c, inhalt: `d ${c}` }, rolle: "neu" });
  const v = (c: string) => ({ id: `${c}:tanim-vertiefung`, concept_id: c, inhalt: `v ${c}` });
  const p = [mk("A"), mk("B"), mk("C"), mk("D")];
  const out = vertiefungEinplanen(p, [v("A"), v("B"), v("C"), v("D")], { status: () => "offen", kernKonzepte: new Set(["A", "B", "C", "D"]) });
  assert.deepEqual(out.map((x) => x.u.id), ["A:tanim", "A:tanim-vertiefung", "B:tanim", "B:tanim-vertiefung", "C:tanim", "D:tanim"]);
  // a concept without kern is skipped and does not use up the cap
  const out2 = vertiefungEinplanen(p, [v("A"), v("B"), v("C"), v("D")], { status: () => "offen", kernKonzepte: new Set(["B", "C", "D"]) });
  assert.deepEqual(out2.filter((x) => x.rolle === "vertiefung").map((x) => x.u.id), ["B:tanim-vertiefung", "C:tanim-vertiefung"]);
  // a Grundlage definition (another subtopic's work) gets none; a Wiederholung one qualifies only through the studied-concept rule
  const out3 = vertiefungEinplanen([{ ...mk("B"), rolle: "grundlage" }], [v("B")], { status: () => "offen", kernKonzepte: new Set(["B"]) });
  assert.equal(out3.length, 1);
  // no candidates → the very same array
  assert.equal(vertiefungEinplanen(p, [], { status: () => "offen", kernKonzepte: new Set(["A"]) }), p);
});

Deno.test("twins: a twin group gets one vertiefung per session and none once the older twin's sat", async () => {
  const ersetzt = new Map([["O", "N"]]);
  const cift = { ersetzt, kaynak: {} };
  const alt = konzept("O", { vert: true }), neu = konzept("N", { vert: true });
  // both twins asked for (older one is dropped from the plan by ÇK, newer one stays) → exactly one
  const ep = await plan([...alt, ...neu], ["N", "O"], { cift });
  assert.deepEqual(vertIds(ep), ["N:tanim-vertiefung"]);
  // the older twin's vertiefung sat in an earlier session → the newer twin's is not taught again
  const ep2 = await plan([...alt, ...neu], ["N"], { cift, progress: [{ unit_id: "O:tanim-vertiefung", status: "sitzt" }] });
  assert.deepEqual(vertIds(ep2), []);
  // …but if it did not sit it is offered once
  const ep3 = await plan([...alt, ...neu], ["N"], { cift });
  assert.deepEqual(vertIds(ep3), ["N:tanim-vertiefung"]);
  // identical copied text in two concepts of one session is planned once
  const a2 = konzept("A", { vert: true }), b2 = konzept("B", { vert: true }).map((u) => u.id.endsWith(":tanim-vertiefung") ? { ...u, inhalt: a2.find((x) => x.id.endsWith(":tanim-vertiefung"))!.inhalt } : u);
  assert.equal(vertIds(await plan([...a2, ...b2], ["A", "B"])).length, 1);
});

// ── web side ────────────────────────────────────────────────────────────────────────────────────────────────────────
const lp = (nr: number, art: string, unitId: string, text = `INHALT:\nText ${nr}\nERWARTET (nur für dich): Kern ${nr} ist richtig.`, rolle = "neu"): LernPunkt =>
  ({ nr, von: 0, unitId, art, titel: `${art} ${nr}`, text, visualId: null, rolle });
const LEITER = "\n- [q1] AFB III · Anwendung: Warum …?";

Deno.test("web: «sitzt» needs Stufe III on a definition but NOT on a vertiefung Punkt (and no own example)", async () => {
  const s = sitzung([lp(1, "begriff", "A:tanim", `INHALT:\nDef\nERWARTET (nur für dich): Definition ist richtig.${LEITER}`), lp(2, "vertiefung", "A:tanim-vertiefung", "INHALT:\nTiefe\nERWARTET (nur für dich): Tiefe ist richtig.", "vertiefung")]);
  for (let i = 0; i < 3; i++) s.runde();
  const r1 = await s.abschliessen({ ...SITZT, stufe: "II" });
  assert.equal(r1.abgelehnt, true, "definition: Stufe II is refused");
  const s2 = sitzung([lp(1, "vertiefung", "A:tanim-vertiefung", `INHALT:\nTiefe\nERWARTET (nur für dich): Tiefe ist richtig.${LEITER}`, "vertiefung"), lp(2, "begriff", "B:tanim")]);
  for (let i = 0; i < 3; i++) s2.runde();
  const r2 = await s2.abschliessen({ status: "sitzt", letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false });
  assert.ok(!r2.abgelehnt, JSON.stringify(r2));
  assert.deepEqual(s2.L.results.map((r) => [r.unitId, r.status, r.art]), [["A:tanim-vertiefung", "sitzt", "vertiefung"]]);
  // the old rules (replay) still gate it like any other Punkt
  const s3 = sitzung([lp(1, "vertiefung", "A:tanim-vertiefung", `INHALT:\nTiefe${LEITER}`, "vertiefung"), lp(2, "begriff", "B:tanim")], { regeln: REGELN_VOR_DALGA5 });
  for (let i = 0; i < 3; i++) s3.runde();
  assert.equal((await s3.abschliessen({ status: "sitzt", letzte_antwort_ohne_korrektur_richtig: true, hilfe_gebraucht: false })).abgelehnt, true);
});

Deno.test("web: a vertiefung that does not sit closes «offen» — no «unsicher» row, no Nochmal round, no debt", async () => {
  const s = sitzung([lp(1, "vertiefung", "A:tanim-vertiefung", "INHALT:\nTiefe", "vertiefung"), lp(2, "begriff", "B:tanim"), lp(3, "begriff", "B:x")]);
  for (let i = 0; i < 4; i++) s.runde();
  const r = await s.abschliessen({ status: "unsicher" });
  assert.ok(!r.abgelehnt, JSON.stringify(r));
  assert.deepEqual(s.L.results.filter((x) => x.status !== "abgelehnt").map((x) => [x.unitId, x.status, x.grund]), [["A:tanim-vertiefung", "offen", "vertiefung"]]);
  assert.ok(!s.L.plan.some((p) => p.titel.startsWith("Nochmal: ")), "no Nochmal copy of it");
  assert.equal(s.L.plan.length, 3);
  // control: an ordinary begriff closing «unsicher» DOES come back
  const c = sitzung([lp(1, "begriff", "A:tanim"), lp(2, "begriff", "B:tanim"), lp(3, "begriff", "B:x")]);
  for (let i = 0; i < 4; i++) c.runde();
  await c.abschliessen({ status: "unsicher" });
  assert.ok(c.L.plan.some((p) => p.titel.startsWith("Nochmal: ")));
});

// ── studied concepts (the user's real progress: mostly «unsicher») ───────────────────────────────────────────────────────
const mk2 = (c: string, rolle = "neu", key = "tanim") => ({ u: { id: `${c}:${key}`, concept_id: c, inhalt: `d ${c}` }, rolle });
const v2 = (c: string) => ({ id: `${c}:tanim-vertiefung`, concept_id: c, inhalt: `v ${c}` });
const stat = (m: Record<string, string>) => (id: string) => m[id] ?? "offen";
const order = (o: { u: { id: string } }[]) => o.map((x) => x.u.id);

Deno.test("studied: tanim planned as Wiederholung + kern unsicher → the vertiefung comes BEFORE the concept's first Punkt", () => {
  const p = [mk2("A", "neu", "vor"), mk2("A", "wiederholung"), mk2("B", "wiederholung", "vor"), mk2("B", "wiederholung")];
  const o = vertiefungEinplanen(p, [v2("A"), v2("B")], { status: stat({ "A:tanim": "sitzt", "A:kern": "unsicher", "B:tanim": "sitzt", "B:kern": "sitzt" }), kernKonzepte: new Set(["A", "B"]) });
  assert.deepEqual(order(o), ["A:tanim-vertiefung", "A:vor", "A:tanim", "B:vor", "B:tanim"], "A: before its first Punkt; B (tanim and kern sat): none");
  assert.equal(o[0].rolle, "vertiefung");
});

Deno.test("studied: tanim NOT in the plan (reached via its kern block), tanim or kern unsicher/offen → qualifies; before the concept's first Punkt", () => {
  const p = [mk2("A", "neu", "begriff-x"), mk2("A", "neu", "begriff-y")];
  const o = vertiefungEinplanen(p, [v2("A")], { status: stat({ "A:tanim": "unsicher", "A:kern": "sitzt" }), kernKonzepte: new Set(["A"]) });
  assert.deepEqual(order(o), ["A:tanim-vertiefung", "A:begriff-x", "A:begriff-y"]);
  const o2 = vertiefungEinplanen(p, [v2("A")], { status: stat({ "A:tanim": "sitzt", "A:kern": "offen" }), kernKonzepte: new Set(["A"]) });
  assert.equal(order(o2)[0], "A:tanim-vertiefung");
  assert.equal(vertiefungEinplanen(p, [v2("A")], { status: stat({ "A:tanim": "gefestigt", "A:kern": "sitzt" }), kernKonzepte: new Set(["A"]) }), p, "both sat → unchanged");
  assert.equal(vertiefungEinplanen(p, [v2("A")], { status: stat({}), kernKonzepte: new Set() }), p, "no kern block today → none");
});

Deno.test("studied: a concept without any Punkt today (only its block) gets the vertiefung at the END of the plan, the block follows it", () => {
  const p = [mk2("A", "wiederholung")];
  const o = vertiefungEinplanen(p, [v2("A"), v2("K")], { status: stat({ "A:tanim": "sitzt", "A:kern": "sitzt" }), kernKonzepte: new Set(["A", "K"]) });
  assert.deepEqual(order(o), ["A:tanim", "K:tanim-vertiefung"]);
});

Deno.test("studied: cap 2 — neu first, then unsicher/offen studied ones in plan order", () => {
  const p = [mk2("S1", "wiederholung"), mk2("S2", "wiederholung"), mk2("N1"), mk2("N2")];
  const kern = new Set(["S1", "S2", "N1", "N2"]);
  const vs = [v2("S1"), v2("S2"), v2("N1"), v2("N2")];
  const o1 = vertiefungEinplanen(p, vs, { status: stat({ "S1:tanim": "sitzt", "S2:tanim": "sitzt" }), kernKonzepte: kern });
  assert.deepEqual(o1.filter((x) => x.rolle === "vertiefung").map((x) => x.u.id), ["N1:tanim-vertiefung", "N2:tanim-vertiefung"], "two neu fill the cap");
  assert.deepEqual(order(o1), ["S1:tanim", "S2:tanim", "N1:tanim", "N1:tanim-vertiefung", "N2:tanim", "N2:tanim-vertiefung"]);
  const o2 = vertiefungEinplanen(p.slice(0, 3), vs, { status: stat({ "S1:tanim": "sitzt", "S2:tanim": "sitzt" }), kernKonzepte: kern });
  assert.deepEqual(order(o2), ["S1:tanim-vertiefung", "S1:tanim", "S2:tanim", "N1:tanim", "N1:tanim-vertiefung"], "neu first, then the first studied one (plan order); S2 over the cap");
  assert.equal(o2.filter((x) => x.rolle === "vertiefung").length, 2);
});

Deno.test("studied: twin group once per session across both classes; skipped when the older twin's sat; a sat vertiefung is skipped", () => {
  const ersetzt = new Map([["O", "N"]]);
  const p = [mk2("N", "wiederholung"), mk2("O", "wiederholung")];
  const o = vertiefungEinplanen(p, [v2("N"), v2("O")], { status: stat({ "N:tanim": "sitzt", "O:tanim": "sitzt" }), kernKonzepte: new Set(["N", "O"]), ersetzt });
  assert.equal(o.filter((x) => x.rolle === "vertiefung").length, 1);
  const o2 = vertiefungEinplanen([mk2("N", "wiederholung")], [v2("N")], { status: stat({ "O:tanim-vertiefung": "sitzt" }), kernKonzepte: new Set(["N"]), ersetzt, vorhandeneAlte: [v2("O")] });
  assert.equal(o2.filter((x) => x.rolle === "vertiefung").length, 0);
  const o3 = vertiefungEinplanen([mk2("A", "wiederholung")], [v2("A")], { status: stat({ "A:tanim-vertiefung": "sitzt" }), kernKonzepte: new Set(["A"]) });
  assert.equal(o3.filter((x) => x.rolle === "vertiefung").length, 0);
});

Deno.test("studied, through the planner: progress like the real one (tanim sat, kern unsicher) gets the vertiefung; one closed «offen»/skipped is offered again next session", async () => {
  const u = konzept("A", { vert: true });
  // session N: tanim sitzt, kern unsicher → qualifies although the definition is not «neu»
  const pr = [{ unit_id: "A:tanim", status: "sitzt" }, { unit_id: "A:kern", status: "unsicher" }];
  const ep = await plan(u, ["A"], { progress: pr });
  assert.deepEqual(vertIds(ep), ["A:tanim-vertiefung"]);
  const first = ids(ep).indexOf("A:tanim-vertiefung");
  assert.ok(first >= 0 && ep.plan.slice(0, first).every((p) => p.u.concept_id !== "A"), "before the concept's first Punkt");
  // a vertiefung closed «offen» leaves no progress row (exam-report) → the very same conditions offer it again next session
  const ep2 = await plan(u, ["A"], { progress: pr });
  assert.deepEqual(ids(ep2), ids(ep));
  // once it sat it is gone
  assert.deepEqual(vertIds(await plan(u, ["A"], { progress: [...pr, { unit_id: "A:tanim-vertiefung", status: "sitzt" }] })), []);
  // fortschritt/denominator unaffected
  assert.deepEqual(ep.fortschritt, (await plan(konzept("A"), ["A"], { progress: pr })).fortschritt);
});

// ── closing the Vertiefung Punkt (sim gesch-a-01: «Damit haben wir diesen Punkt vertieft.» then 12 turns of other material) ──
const vplan = () => [lp(1, "vertiefung", "A:tanim-vertiefung", "INHALT:\nTiefe\nERWARTET (nur für dich): Tiefe ist richtig.", "vertiefung"), lp(2, "begriff", "B:tanim"), lp(3, "begriff", "B:x")];
const nonAbg = (s: ReturnType<typeof sitzung>) => s.L.results.filter((r) => r.status !== "abgelehnt").map((r) => [r.unitId, r.status, r.grund]);

Deno.test("close: MAX's closing phrase on a Vertiefung Punkt → the next tick closes it (sitzt after ≥3 answers) and shows the next Punkt", () => {
  const s = sitzung(vplan());
  for (let i = 0; i < 4; i++) s.runde("Ich erkläre es mit meinen Worten.", "Gut. Und der nächste Schritt?");
  assert.equal(s.tick().notizen.length, 0, "nothing to close yet");
  s.runde("Das ist meine Zusammenfassung.", "Genau. Damit haben wir diesen Punkt vertieft. Weiter geht es mit der Ständegesellschaft.");
  assert.equal(s.L.vertSchluss, true);
  const e = s.tick();
  assert.deepEqual(nonAbg(s), [["A:tanim-vertiefung", "sitzt", undefined]]);
  assert.equal(s.L.idx, 1, "next Punkt on screen");
  assert.match(e.notizen[0].text, /Vertiefung ist zu Ende/);
  assert.match(e.notizen[0].text, /Text 2/);
});

Deno.test("close: fewer than 3 answers → «offen» (grund vertiefung), no Nochmal, no unsicher", () => {
  const s = sitzung(vplan());
  s.runde("Kurz.", "Damit haben wir diesen Punkt vertieft.");
  s.tick();
  assert.deepEqual(nonAbg(s), [["A:tanim-vertiefung", "offen", "vertiefung"]]);
  assert.ok(!s.L.plan.some((p) => p.titel.startsWith("Nochmal: ")));
});

Deno.test("close: caps without a closing phrase — 6 answers, or 6 minutes on screen", () => {
  const a = sitzung(vplan());
  for (let i = 0; i < 6; i++) a.runde();
  a.tick();
  assert.equal(a.L.idx, 1);
  assert.deepEqual(nonAbg(a)[0].slice(0, 2), ["A:tanim-vertiefung", "sitzt"]);
  const b = sitzung(vplan());
  b.runde(); b.zeit(6 * 60_000 + 1000); b.tick();
  assert.equal(b.L.idx, 1);
  assert.deepEqual(nonAbg(b), [["A:tanim-vertiefung", "offen", "vertiefung"]]);
});

Deno.test("close: the phrase only counts on a Vertiefung Punkt; old rules (replay) never close by phrase", () => {
  const s = sitzung([lp(1, "begriff", "A:tanim"), lp(2, "begriff", "B:tanim")]);
  s.runde("x", "Damit haben wir diesen Punkt vertieft. Weiter geht es mit etwas anderem.");
  assert.ok(!s.L.vertSchluss); s.tick(); assert.equal(s.L.idx, 0);
  const o = sitzung(vplan(), { regeln: REGELN_VOR_DALGA5 });
  o.runde("x", "Damit haben wir diesen Punkt vertieft."); o.tick(); assert.equal(o.L.idx, 0);
});

Deno.test("card: the Punkt before a Vertiefung shows no «Richtig ist»/Kurzfassung card (the Vertiefung explains it), the Vertiefung shows none of its own", async () => {
  const text = "INHALT:\nDef\nERWARTET (nur für dich): Der Absolutismus ist die Herrschaftsform, in der alle Staatsgewalt beim Fürsten liegt.";
  const s = sitzung([lp(1, "begriff", "A:tanim", text), lp(2, "vertiefung", "A:tanim-vertiefung", "INHALT:\nTiefe\nERWARTET (nur für dich): Eine lange Vertiefung. Mit mehreren Sätzen. Und noch einer.", "vertiefung"), lp(3, "begriff", "B:tanim")], { verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "x" }] });
  for (let i = 0; i < 4; i++) s.runde();
  const r = await s.abschliessen({ status: "unsicher" });
  assert.ok(!r.abgelehnt, JSON.stringify(r));
  assert.doesNotMatch(s.tr, /Kurzfassung|Richtig ist —|Richtige Antwort vollständig/);
  assert.match(s.tr, /Richtig-ist-Karte entfällt — die Vertiefung erklärt es gleich/);
  assert.equal(s.L.results.find((x) => x.unitId === "A:tanim")?.status, "unsicher", "the debt of the definition itself stays");
  // control: with a Punkt of ANOTHER concept next, the card is shown as before
  const c = sitzung([lp(1, "begriff", "A:tanim", text), lp(2, "begriff", "B:tanim")], { verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "x" }] });
  for (let i = 0; i < 4; i++) c.runde();
  await c.abschliessen({ status: "unsicher" });
  assert.match(c.tr, /Richtig ist —|Kurzfassung/);
  // the Vertiefung's own non-sitzt close: no card either
  const v = sitzung(vplan(), { verdicts: [{ urteil: "teilweise", grund: "x" }, { urteil: "teilweise", grund: "x" }] });
  for (let i = 0; i < 4; i++) v.runde();
  await v.abschliessen({ status: "unsicher" });
  assert.doesNotMatch(v.tr, /Kurzfassung|Richtig ist —/);
});

Deno.test("edge text: VERTIEFUNG_ABLAUF names the close — max 4 steps, then punkt_abschliessen, no announcement, no Prüfungsfrage, nothing outside the INHALT", async () => {
  const { VERTIEFUNG_ABLAUF } = await import("../supabase/functions/_shared/exam-mode.ts");
  for (const re of [/HÖCHSTENS 4/, /SOFORT danach punkt_abschliessen/, /NICHT «damit haben wir diesen Punkt vertieft»/, /VERBOTEN.*«Prüfungsfrage»/, /NICHT im INHALT/, /KEINE Stufe III/]) assert.match(VERTIEFUNG_ABLAUF, re);
});
