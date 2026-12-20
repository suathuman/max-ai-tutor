// DALGA 1 (2026-12-01) — edge selection/state rules on the REAL sessions (tests/fixtures/dalga1: read-only SELECT export of the 31
// Lernen sessions' metrics — no transcript —, exam_unit_progress, units of chemie + every unit those rows name, df4b66ea's screen
// markers). Each rule is shown twice: the rule set before DALGA 1 reproduces the measured fault (TESHIS/FAZ-A 2026-12-01), the new
// one does not. No network, no model. Run: deno test -A --no-check tests/
import assert from "node:assert/strict";
import {
  type ErgebnisZeile, gefragtAus, gefragtAusFach, GRUNDLAGE_KONZEPT_MAX, grundlageGrund, grundlageKonzepte, grundlageWahl, grundlageWahlBeleg, inhaltBeleg,
  konzeptVon, langZiel, REGELN_EDGE, REGELN_EDGE_VOR_DALGA1, type SitzungKurz, sitztVorher, waehleBlockFrage, werkzeugMerge, werkzeugStatus, zeilenVon,
} from "../supabase/functions/_shared/lern-auswahl.ts";
import { einheitenStatus, punktNummern } from "../supabase/functions/_shared/exam-assess.ts";

const F = new URL("./fixtures/dalga1/", import.meta.url);
const lies = <T>(f: string): T => JSON.parse(Deno.readTextFileSync(new URL(f, F)));
type Sitzung = SitzungKurz & { id: string; started_at: string; duration_sec: number; exam_subject: string; exam_subtopic: string; exam_unit_results: ErgebnisZeile[] };
type Einheit = { id: string; concept_id: string; idx: number; art: string; phase: string; subtopic_id: string; titel: string };
type Fortschritt = { unit_id: string; status: string };
const SITZUNGEN = lies<Sitzung[]>("sessions.json"); // newest first
const EINHEITEN = lies<Einheit[]>("units.json");
const FORTSCHRITT = lies<Fortschritt[]>("progress.json");
const SYLLABUS = lies<{ subtopic_id: string; subject_code: string; sort_order: number }[]>("syllabus.json");
const FRAGEN = lies<{ id: string; source: string; source_ref: string | null; year: number | null; subtopic_id: string; question_de: string }[]>("fragen-chem.json");
const ATOMMODELL = "dd7b7c30-b22f-4831-85e4-067d161ceb88", ISOTOPE = "5885afd4", REINSTOFF = "921d14bd";
const sid = (p: string) => SITZUNGEN.find((s) => s.id.startsWith(p))!;

/** Lernen sessions of a subject that count for the rules (≥ 5 min), newest first — the edge's query. */
const fach = (code: string, liste: Sitzung[] = SITZUNGEN) => liste.filter((s) => s.exam_subject === code && s.duration_sec >= 300);
/** Grundlage candidates exactly as ladeEinheitenplan queries them: «unsicher» progress, an EARLIER subtopic of the subject
 *  (syllabus sort_order), phase lernen, by idx (ties by id — the DB order is unspecified there). */
function kandidaten(sub: string, fortschritt: Map<string, string>): Einheit[] {
  const s = SYLLABUS.find((x) => x.subtopic_id === sub)!;
  const frueher = new Set(SYLLABUS.filter((x) => x.subject_code === s.subject_code && x.sort_order < s.sort_order).map((x) => x.subtopic_id));
  return EINHEITEN.filter((u) => fortschritt.get(u.id) === "unsicher" && frueher.has(u.subtopic_id) && u.phase === "lernen")
    .sort((a, b) => a.idx - b.idx || a.id.localeCompare(b.id));
}
const fortschritt0 = () => new Map(FORTSCHRITT.map((p) => [p.unit_id, p.status]));

Deno.test("D1 evidence: Atommodell's Einstieg has no content evidence (spaeter, hilfe_flag only); its tanim has «mit Hilfe»", () => {
  const S = fach("chemie");
  const vor = zeilenVon(`${ATOMMODELL}:vor`, S), tanim = zeilenVon(`${ATOMMODELL}:tanim`, S);
  assert.deepEqual(vor.map((r) => r.grund), ["hilfe_flag", "spaeter", "spaeter"]);
  assert.equal(inhaltBeleg(vor), false);
  assert.equal(inhaltBeleg(tanim), true);
  assert.equal(inhaltBeleg(zeilenVon(`${ATOMMODELL}:kern`, S)), false, "only langantwort_kurz rejections");
});

Deno.test("D1 Grundlage today (dryRun 01.12 reproduced): old rule opens chem-atom2-01 AND chem-stoff-02 with Atommodell «vor»; new rule does not", () => {
  const P = fortschritt0();
  const letzte = new Set(SITZUNGEN.filter((s) => s.duration_sec >= 300)[0].exam_units ?? []);
  // chem-stoff-02: the only idx-0 candidate is Atommodell's Einstieg (dryRun: «Atommodell, 5. kez»)
  assert.deepEqual(grundlageWahl(kandidaten("chem-stoff-02", P), letzte, REGELN_EDGE_VOR_DALGA1).map((u) => u.id), [`${ATOMMODELL}:vor`]);
  // chem-atom2-01: two idx-0 Einstiege tie (Atommodell, Filtration ac4bbe84) — the DB returned Atommodell (dryRun 01.12); either way
  // the old rule opens with a recycled, evidence-free Einstieg of an earlier subtopic
  const altAtom2 = grundlageWahl(kandidaten("chem-atom2-01", P), letzte, REGELN_EDGE_VOR_DALGA1);
  assert.equal(altAtom2.length, 1); assert.equal(altAtom2[0].art, "vor");
  assert.ok(kandidaten("chem-atom2-01", P).slice(0, 2).some((u) => u.id === `${ATOMMODELL}:vor`));
  assert.equal(inhaltBeleg(zeilenVon(altAtom2[0].id, fach("chemie"))), false);
  // DALGA 1, both subtopics: Atommodell (last 3 chem sessions, already twice Grundlage) and Filtration (last 3) are blocked; the one
  // evidence-backed unit left is Reinstoff/Gemisch «tanim» (24.11: «mit Hilfe»; not in the last 3 chem sessions, never Grundlage) —
  // ONE teaching Punkt, not a recycled Einstieg. What the rule yields, reported as is (not tuned to «no Grundlage»).
  for (const sub of ["chem-atom2-01", "chem-stoff-02"]) {
    const neu = grundlageWahlBeleg(kandidaten(sub, P), fach("chemie"), REGELN_EDGE);
    assert.equal(neu.length, 1, sub);
    assert.equal(konzeptVon(neu[0].id).slice(0, 8), REINSTOFF, sub);
    assert.notEqual(neu[0].art, "vor", sub);
    assert.ok(inhaltBeleg(zeilenVon(neu[0].id, fach("chemie"))), sub);
  }
  assert.equal(grundlageGrund({ id: `${ATOMMODELL}:tanim` }, fach("chemie")), "konzept_kuerzlich");
});

Deno.test("D1 caps: a concept already twice Grundlage never comes again; one in the subject's last 3 sessions waits", () => {
  const S = fach("chemie");
  // Atommodell was Grundlage in 8e119185 and 822f68a2 (planned there, not one of their own concepts)
  assert.equal(S.filter((s) => grundlageKonzepte(s).has(ATOMMODELL)).length, GRUNDLAGE_KONZEPT_MAX);
  const alt = [sid("d6c2d9cf"), sid("ccd58a7d")]; // only older sessions: the 3-session block is gone, the 2× cap still holds
  const mitAlten = [{ ...sid("822f68a2"), exam_units: [], exam_concepts: [] }, { ...sid("8e119185"), exam_units: [], exam_concepts: [] }, { ...sid("91c82897"), exam_units: [], exam_concepts: [] }, ...alt] as SitzungKurz[];
  const tanim = { id: `${ATOMMODELL}:tanim`, concept_id: ATOMMODELL };
  assert.equal(grundlageGrund(tanim, mitAlten), "ok", "without the plan history: evidence only");
  assert.equal(grundlageGrund(tanim, S), "konzept_kuerzlich");
  const nurZaehler = [...Array(3)].map(() => ({ exam_units: [], exam_concepts: [], exam_unit_results: [] })) as SitzungKurz[];
  assert.equal(grundlageGrund(tanim, [...nurZaehler, ...S.slice(0, 3)]), "konzept_max");
});

/* 4 consecutive chem Lernen sessions on the real state. Model of one session (selection only — the model is not simulated): plan =
   Grundlage (the rule under test) + the subtopic's own open units by idx; the first 4 Punkte are shown. Outcomes as measured in the five
   sessions of 26.–30.11: every Einstieg is closed by the 6-minute clock; the first teaching unit closes «unsicher · mit Hilfe»; a
   Grundlage tanim/begriff closes «unsicher · mit Hilfe». Progress is merged the way exam-report does (old: every row → unsicher; new:
   werkzeugStatus — a time-closed Einstieg without evidence writes nothing). */
function simuliere(themen: string[], neu: boolean) {
  let S: Sitzung[] = [...SITZUNGEN];
  const P = fortschritt0();
  const protokoll: { sub: string; punkte: string[]; grundlage: string[] }[] = [];
  themen.forEach((sub, n) => {
    const kand = kandidaten(sub, P);
    const g = neu ? grundlageWahlBeleg(kand, fach("chemie", S), REGELN_EDGE)
      : grundlageWahl(kand, new Set(S.filter((s) => s.duration_sec >= 300)[0].exam_units ?? []), REGELN_EDGE_VOR_DALGA1);
    const eigen = EINHEITEN.filter((u) => u.subtopic_id === sub && u.phase === "lernen" && (P.get(u.id) ?? "offen") !== "sitzt" && (P.get(u.id) ?? "offen") !== "gefestigt")
      .sort((a, b) => a.idx - b.idx || a.id.localeCompare(b.id));
    const plan = [...g, ...eigen];
    const gezeigt = plan.slice(0, 4);
    const rows: ErgebnisZeile[] = [];
    let ersteLehre = true;
    gezeigt.forEach((u, i) => {
      if (u.art === "vor") rows.push(neu ? { unitId: u.id, nr: i + 1, status: "offen", grund: "zeit", zeit: true, spaeter: true, art: "vor" } : { unitId: u.id, nr: i + 1, status: "unsicher", grund: "spaeter", art: "vor" });
      else if (ersteLehre) { ersteLehre = false; rows.push({ unitId: u.id, nr: i + 1, status: "unsicher", grund: "mit_hilfe", ...(neu ? { mit_hilfe: true } : {}), art: u.art }); }
      // the rest of the shown Punkte stay open (session ends / block forcing), as in 3 of the 5 measured sessions
    });
    const tool = neu ? werkzeugStatus(rows) : new Map(rows.map((r) => [r.unitId, r.status === "sitzt" ? "sitzt" : "unsicher"] as [string, string]));
    for (const [id, st] of tool) if (st !== "offen") P.set(id, st);
    const s: Sitzung = { id: `sim-${n}`, started_at: `2026-12-0${2 + n}T10:00:00Z`, duration_sec: 3000, exam_kind: "lernen", exam_subject: "chemie", exam_subtopic: sub,
      exam_units: [...new Set(plan.slice(0, 7).map((u) => u.id))], exam_concepts: [...new Set(eigen.map((u) => u.concept_id))], exam_unit_results: rows };
    S = [s, ...S];
    protokoll.push({ sub, punkte: gezeigt.map((u) => `${u.concept_id.slice(0, 8)}:${u.art}`), grundlage: g.map((u) => u.concept_id.slice(0, 8)) });
  });
  return protokoll;
}
const THEMEN = ["chem-stoff-02", "chem-atom2-01", "chem-atom-02", "chem-atom2-01"];
const THEMEN_ATOM2_ZUERST = ["chem-atom2-01", "chem-stoff-02", "chem-atom2-01", "chem-atom-02"];

Deno.test("Simulation, 4 chem Lernen sessions — before DALGA 1: Atommodell opens again and again (the measured loop)", () => {
  const p = simuliere(THEMEN, false);
  const atom = p.filter((x) => x.punkte[0].startsWith(ATOMMODELL.slice(0, 8))).length;
  assert.ok(atom >= 2, `Atommodell opened ${atom} of 4: ${JSON.stringify(p.map((x) => x.punkte[0]))}`);
});

Deno.test("Simulation, 4 chem Lernen sessions — DALGA 1: Atommodell never opens, the opening concept changes every time, Isotope units start", () => {
  const p = simuliere(THEMEN, true);
  for (const x of p) assert.ok(!x.grundlage.includes(ATOMMODELL.slice(0, 8)), `${x.sub}: Atommodell as Grundlage`);
  for (const x of p) assert.ok(!x.punkte[0].startsWith(ATOMMODELL.slice(0, 8)), `${x.sub} opens with Atommodell`);
  const oeffnung = p.map((x) => x.punkte[0].split(":")[0]);
  for (let i = 1; i < oeffnung.length; i++) assert.notEqual(oeffnung[i], oeffnung[i - 1], `opening ${i}: ${oeffnung.join(" → ")}`);
  const atom2 = p[1];
  assert.equal(atom2.sub, "chem-atom2-01");
  assert.ok(atom2.punkte[0].startsWith(ISOTOPE), "chem-atom2-01 opens with its own Isotope Einstieg");
  assert.ok(atom2.punkte.some((x) => x.startsWith(ISOTOPE) && !x.endsWith(":vor")), `an Isotope teaching unit is shown: ${atom2.punkte.join(" ")}`);
  // at most one Grundlage per session, and none is an Einstieg
  for (const x of p) assert.ok(x.grundlage.length <= 1);
});

Deno.test("Simulation, chem-atom2-01 first: Reinstoff/Gemisch (evidence) may open ONCE; Isotope's Einstieg is Punkt 2 and its teaching units follow; nothing opens twice", () => {
  const p = simuliere(THEMEN_ATOM2_ZUERST, true);
  assert.equal(p[0].grundlage.join(), REINSTOFF);
  assert.ok(p[0].punkte[1].startsWith(ISOTOPE) && p[0].punkte.some((x) => x.startsWith(ISOTOPE) && !x.endsWith(":vor")), p[0].punkte.join(" "));
  const g = p.flatMap((x) => x.grundlage);
  assert.equal(new Set(g).size, g.length, `a Grundlage concept twice: ${g.join(" ")}`);
  for (const x of p) assert.ok(!x.punkte[0].startsWith(ATOMMODELL.slice(0, 8)));
  const oeffnung = p.map((x) => x.punkte[0].split(":")[0]);
  for (let i = 1; i < oeffnung.length; i++) assert.notEqual(oeffnung[i], oeffnung[i - 1], oeffnung.join(" → "));
  // second chem-atom2-01 session: no Grundlage at all (everything evidence-backed is blocked) — the Isotope units continue
  assert.deepEqual(p[2].grundlage, []);
  assert.ok(p[2].punkte[0].startsWith(ISOTOPE));
});

Deno.test("D1 report merge (werkzeugStatus): a time-closed Einstieg without evidence stays «offen»; evidence or a real close writes", () => {
  const m = werkzeugStatus([
    { unitId: "a:vor", status: "offen", grund: "zeit", zeit: true },
    { unitId: "b:vor", status: "abgelehnt", grund: "nicht_verstanden" }, { unitId: "b:vor", status: "offen", grund: "zeit" },
    { unitId: "c:kern", status: "abgelehnt", grund: "langantwort_kurz" },
    { unitId: "d:tanim", status: "unsicher", pruefer: "richtig" },
    { unitId: "e:tanim", status: "abgelehnt", grund: "pruefer" },
    { unitId: "f:vor", status: "offen", grund: "zeit" }, { unitId: "f:vor", status: "sitzt" },
  ]);
  assert.deepEqual(Object.fromEntries(m), { "a:vor": "offen", "b:vor": "unsicher", "d:tanim": "unsicher", "e:tanim": "unsicher", "f:vor": "sitzt" });
});

Deno.test("D11: df4b66ea — the never-shown c695a1b1:vor no longer takes Punkt 4's «unsicher»; the Prüfungsblock is Punkt 4", () => {
  const s = sid("df4b66ea");
  const titel = new Map(EINHEITEN.map((u) => [u.id, u.titel]));
  const units = s.exam_units!.map((id) => ({ id, titel: titel.get(id) ?? "" }));
  const tr = Deno.readTextFileSync(new URL("df4b66ea-bildschirm.txt", F));
  const nrs = punktNummern(units, { kind: "lernen", results: s.exam_unit_results, transcript: tr })!;
  assert.ok(nrs, "order does not match the screen → explicit numbers");
  const by = Object.fromEntries(units.map((u, i) => [u.id.slice(0, 8) + ":" + u.id.split(":")[1].slice(0, 6), nrs[i]]));
  assert.deepEqual(by["c695a1b1:vor"], [], "never on screen");
  assert.deepEqual(by["31e1e6df:kern"], [4], "the Rotation Prüfungsblock");
  assert.deepEqual(by["c695a1b1:kern"], [7]);
  assert.deepEqual(by["31e1e6df:vor"], [1]);
  const modell = [{ punkt: 4, status: "unsicher" }, { punkt: 5, status: "unsicher" }];
  const alt = einheitenStatus(modell, tr, units, "lernen");
  assert.ok(alt[3].id.startsWith("c695a1b1") && alt[3].id.endsWith(":vor"));
  assert.equal(alt[3].status, "unsicher", "index mapping: Punkt 4's verdict lands on c695a1b1:vor (FAZ-A K10)");
  const neu = einheitenStatus(modell, tr, units.map((u, i) => ({ ...u, nrs: nrs[i] })), "lernen");
  assert.equal(neu[3].status, "offen");
  assert.equal(neu.find((e) => e.id.startsWith("31e1e6df") && e.id.endsWith(":kern"))!.status, "unsicher");
});

Deno.test("D11: with metrics.exam_punkte the numbers are exact (kern Punkt and its Prüfungsblock → both numbers, the lower status)", () => {
  const units = [{ id: "a:vor", titel: "Einstieg" }, { id: "a:kern", titel: "Prüfungsantwort" }, { id: "b:vor", titel: "Einstieg" }];
  const nrs = punktNummern(units, { kind: "lernen", punkte: ["a:vor", "a:kern", "b:vor", "a:kern"] })!;
  assert.deepEqual(nrs, [[1], [2, 4], [3]]);
  const st = einheitenStatus([{ punkt: 2, status: "sitzt" }, { punkt: 4, status: "unsicher" }, { punkt: 3, status: "unsicher" }],
    "[Bildschirm: Punkt 2 abgeschlossen — sitzt] [Bildschirm: Punkt 4 abgeschlossen — unsicher] [Bildschirm: Punkt 3 abgeschlossen — offen · später · Zeit]",
    units.map((u, i) => ({ ...u, nrs: nrs[i] })));
  assert.deepEqual(st.map((x) => x.status), ["offen", "unsicher", "offen"]);
  // a consistent older session keeps the index (null) — Prüfung always
  assert.equal(punktNummern(units, { kind: "lernen", results: [{ unitId: "a:kern", nr: 2 }], transcript: "[Bildschirm: Punkt 1 von 3 — Einstieg]" }), null);
  assert.equal(punktNummern(units, { kind: "pruefung", punkte: ["b:vor"] }), null);
});

Deno.test("D7: the Brom task (chem-redox-01) — old history (own subtopic) offers it to chem-atom2-01; subject history + own subtopic first gives Kupfer", () => {
  const brom = FRAGEN.find((q) => q.id.startsWith("3d060242"))!, kupfer = FRAGEN.find((q) => q.id.startsWith("04e9f65e"))!;
  assert.equal(brom.subtopic_id, "chem-redox-01");
  const pool = FRAGEN.filter((q) => q.source === "sbfi_aufgabe");
  const eigen = (q: { subtopic_id: string }) => q.subtopic_id === "chem-atom2-01";
  const chem = SITZUNGEN.filter((s) => s.exam_subject === "chemie");
  const alt = gefragtAus(chem.filter((s) => s.exam_subtopic === "chem-atom2-01").map((s) => ({ metrics: { exam_unit_results: s.exam_unit_results } })));
  assert.equal(waehleBlockFrage(pool, () => true, alt, new Set(), REGELN_EDGE_VOR_DALGA1)?.q.id, brom.id, "before: Brom (newest year) — 3rd time");
  const g = gefragtAusFach(chem, "chem-atom2-01", REGELN_EDGE);
  assert.ok(g.ids!.has(brom.id), "91c82897 reached its block with Brom (exam_fragen) — asked");
  const w = waehleBlockFrage(pool, () => true, g, new Set(), REGELN_EDGE, eigen);
  assert.ok(w && eigen(w.q), `own subtopic first: ${w?.q.id}`);
  assert.equal(w!.q.id, kupfer.id);
  // types stay per own subtopic (Kademe 3 rotation untouched)
  assert.deepEqual([...g.typen], [...alt.typen]);
});

Deno.test("Langantwort stages: 250 → 400 → 550 by earlier «sitzt» closes of the unit (one per session)", () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(langZiel), [250, 400, 550, 550, 550]);
  const S: SitzungKurz[] = [
    { exam_unit_results: [{ unitId: "k:kern", status: "abgelehnt", grund: "langantwort_kurz" }, { unitId: "k:kern", status: "sitzt" }] },
    { exam_unit_results: [{ unitId: "k:kern", status: "unsicher" }] },
    { exam_unit_results: [{ unitId: "k:kern", status: "sitzt" }, { unitId: "k:kern", status: "sitzt" }] },
  ];
  assert.equal(sitztVorher("k:kern", S), 2);
  assert.equal(langZiel(sitztVorher("k:kern", S)), 550);
  assert.equal(langZiel(sitztVorher("x:kern", S)), 250);
  // the real state: no kern ever sat (FAZ-A §2.2) → every kern starts at 250
  for (const u of EINHEITEN.filter((x) => x.art === "kern").slice(0, 50)) assert.equal(langZiel(sitztVorher(u.id, SITZUNGEN)), 250);
});

Deno.test("D1 report merge: Lernen — no screen close → «offen» (FAZ-A acceptance); Prüfung and the old rules unchanged", () => {
  type E = { id: string; status: "sitzt" | "unsicher" | "offen"; quelle: string };
  const einheiten: E[] = [
    { id: "a:vor", status: "unsicher", quelle: "modell" }, // clock-closed, no evidence
    { id: "b:tanim", status: "unsicher", quelle: "modell" }, // shown, never closed, no rows
    { id: "c:kern", status: "unsicher", quelle: "modell" }, // rejections only, no evidence
    { id: "d:tanim", status: "offen", quelle: "modell" }, // grader missed it, the screen closed it
    { id: "e:tanim", status: "sitzt", quelle: "modell" },
  ];
  const rows: ErgebnisZeile[] = [{ unitId: "a:vor", status: "offen", grund: "zeit" }, { unitId: "c:kern", status: "abgelehnt", grund: "langantwort_kurz" },
    { unitId: "d:tanim", status: "unsicher", grund: "mit_hilfe" }, { unitId: "e:tanim", status: "sitzt" }];
  const st = (x: E[]) => x.map((e) => e.status);
  assert.deepEqual(st(werkzeugMerge(einheiten, rows, "lernen", REGELN_EDGE)), ["offen", "offen", "offen", "unsicher", "sitzt"]);
  assert.deepEqual(st(werkzeugMerge(einheiten, rows, "lernen", REGELN_EDGE_VOR_DALGA1)), ["unsicher", "unsicher", "unsicher", "unsicher", "sitzt"]);
  assert.deepEqual(st(werkzeugMerge(einheiten, rows, "pruefung", REGELN_EDGE)), st(werkzeugMerge(einheiten, rows, "pruefung", REGELN_EDGE_VOR_DALGA1)));
});
