// Read-only before/after measure of the twin rule (ÇK) on the four web counters (2026-11-21). Runs the REAL exported functions
// (their own SQL) twice: REGELN_ALT (old) and REGELN (new). The DB connection is opened with default_transaction_read_only=on
// and installed as the web's pool (packages/db getDb → globalThis.__maxDbPool__), so every query of the web code is read-only.
// Run: node --env-file=<apps/web/.env.local> node_modules/tsx/dist/cli.mjs scripts/web-ikiz-olcum.ts <out.json> [--pruef]
// (--pruef: only check the invariants on an existing <out.json>, no scan)
import postgres from "../packages/db/node_modules/postgres/src/index.js";
import { drizzle } from "../apps/web/node_modules/drizzle-orm/postgres-js/index.js";
import { sql } from "../apps/web/node_modules/drizzle-orm/index.js";
import { schema } from "../packages/db/src/index.ts";
import { fortschrittAntwort } from "../apps/web/lib/fortschritt.ts";
import { kalanBirim, lernStand } from "../apps/web/lib/exam-plan.ts";
import { ladePrognose } from "../apps/web/lib/prognose.ts";
import { ladeFachEinheiten } from "../apps/web/lib/fach-einheiten.ts";
import { REGELN, REGELN_ALT } from "../apps/web/lib/lern-ablauf.ts";
import { readFileSync, writeFileSync } from "node:fs";

/** Invariants (exit 1 if broken): no twin → ALT = NEU on all four counters; with twins → gesamt/kalan drop by exactly the old twin's
 *  Lernen unit count, Prüfung (fragen) equal everywhere; prognose: only fragen-unchanged, lernen drop = sum of the drops. */
function pruefe(d: { subtopics: any[]; fachSeite: Record<string, any>; prognose: Record<string, any> }, altLernen: Record<string, number>, zwillingsKonzepte: Record<string, number> = {}) {
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const fehler: string[] = [];
  for (const s of d.subtopics) {
    const n = altLernen[s.sub] ?? 0, a = s.fortschritt.alt, b = s.fortschritt.neu;
    if (!eq(a.fragen, b.fragen)) fehler.push(`${s.sub}: fragen changed`);
    if (!n && (!eq(a, b) || s.kalanBirim.alt !== s.kalanBirim.neu || !eq(s.lernStand?.alt, s.lernStand?.neu))) fehler.push(`${s.sub}: changed without twins`);
    if (n && s.lernStand && s.lernStand.alt.gesamt - s.lernStand.neu.gesamt !== (zwillingsKonzepte[s.sub] ?? 0)) fehler.push(`${s.sub}: lernStand gesamt ${s.lernStand.alt.gesamt}→${s.lernStand.neu.gesamt}, expected −${zwillingsKonzepte[s.sub] ?? 0}`);
    if (n && a.gesamt - b.gesamt !== n) fehler.push(`${s.sub}: gesamt ${a.gesamt}→${b.gesamt}, expected −${n}`);
  }
  for (const [f, v] of Object.entries(d.fachSeite)) for (const sub of new Set([...Object.keys(v.alt.proSub), ...Object.keys(v.neu.proSub)])) {
    const t = (x: any) => (x ? x.sitzt + x.unsicher + x.offen : 0), n = altLernen[sub] ?? 0;
    if (!n && !eq(v.alt.proSub[sub], v.neu.proSub[sub])) fehler.push(`page ${f}/${sub}: changed without twins`);
    if (n && t(v.alt.proSub[sub]) - t(v.neu.proSub[sub]) !== n) fehler.push(`page ${f}/${sub}: total drop ≠ ${n}`);
  }
  const summe = Object.values(altLernen).reduce((x, y) => x + y, 0);
  let drop = 0;
  for (const [f, v] of Object.entries(d.prognose)) { if (v.alt?.fragen !== v.neu?.fragen || v.alt?.fragenSitzt !== v.neu?.fragenSitzt) fehler.push(`prognose ${f}: fragen changed`); drop += (v.alt?.lernen ?? 0) - (v.neu?.lernen ?? 0); }
  if (drop !== summe) fehler.push(`prognose lernen drop ${drop} ≠ ${summe}`);
  console.log(JSON.stringify({ subtopics: d.subtopics.length, mitZwilling: Object.keys(altLernen), fehler }, null, 1));
  if (fehler.length) process.exit(1);
}

async function main() {
const client = postgres(process.env.SUPABASE_DB_URL!, { prepare: false, max: 2, connection: { default_transaction_read_only: "on" } as Record<string, string> });
const db = drizzle(client, { schema });
(globalThis as Record<string, unknown>).__maxDbPool__ = db;
const USER = process.env.MAX_USER_ID!;
const rows = <T,>(r: unknown) => ((r as { rows?: T[] }).rows ?? (r as T[])) as T[];
const ro = rows<{ ro: string }>(await db.execute(sql`select current_setting('default_transaction_read_only') as ro`))[0].ro;
if (ro !== "on") throw new Error("connection is not read-only");

const subs = rows<{ sub: string; fach: string | null; nk: number }>(await db.execute(sql`select u.subtopic_id as sub, max(t.subject_code) as fach, (select count(*)::int from exam_concepts c where c.subtopic_id = u.subtopic_id) as nk from exam_units u
  left join exam_syllabus_topics t on t.subtopic_id = u.subtopic_id group by 1 order by 1`));
// old twins' Lernen unit count per subtopic, from the shared rule itself (expected denominator drop)
const { ladeIkizSicht } = await import("../apps/web/lib/ikiz-ilerleme.ts");
const sicht = await ladeIkizSicht(db, USER, null, REGELN);
const altLernen: Record<string, number> = {};
for (const u of sicht?.einheiten ?? []) if (sicht!.ohne.has(u.id)) altLernen[u.subtopic_id] = (altLernen[u.subtopic_id] ?? 0) + 1;
const zwillingsKonzepte: Record<string, number> = {};
const subOf = new Map(rows<{ id: string; sub: string }>(await db.execute(sql`select id, subtopic_id as sub from exam_concepts`)).map((x) => [x.id, x.sub]));
for (const a of sicht?.ersetzt.keys() ?? []) { const s0 = subOf.get(a)!; zwillingsKonzepte[s0] = (zwillingsKonzepte[s0] ?? 0) + 1; }
if (process.argv.includes("--pruef")) { await client.end(); return pruefe(JSON.parse(readFileSync(process.argv[2], "utf8")), altLernen, zwillingsKonzepte); }
const out: Record<string, unknown>[] = [];
const fp = async (sub: string, r: typeof REGELN) => (await (await fortschrittAntwort(new Request(`http://x/api/exam/fortschritt?topic=${sub}`), r)).json()) as { einheiten: { gesamt: number; sitzt: number; unsicher: number; offen: number }; stufe: string; fragen: { gesamt: number; sitzt: number }; begriffe: unknown[]; kern: unknown[] };
for (const { sub, fach, nk } of subs) {
  const a = await fp(sub, REGELN_ALT), n = await fp(sub, REGELN);
  const ka = await kalanBirim(USER, sub, REGELN_ALT), kn = await kalanBirim(USER, sub, REGELN);
  const la = await lernStand(USER, sub, nk, REGELN_ALT), ln = await lernStand(USER, sub, nk, REGELN);
  out.push({ sub, fach, fortschritt: { alt: { ...a.einheiten, stufe: a.stufe, fragen: a.fragen, begriffe: a.begriffe.length, kern: a.kern.length }, neu: { ...n.einheiten, stufe: n.stufe, fragen: n.fragen, begriffe: n.begriffe.length, kern: n.kern.length } }, kalanBirim: { alt: ka, neu: kn }, lernStand: { alt: la, neu: ln } });
}
// /exam/[subject]: units per topic (= the page's topicVMs sum over its madde rows) and per madde row
const fachSeite: Record<string, unknown> = {};
const faecher = rows<{ code: string }>(await db.execute(sql`select code from exam_subjects where active order by sort_order`)).map((x) => x.code);
for (const f of faecher) {
  const ja = (await db.execute(sql`select exists(select 1 from exam_concepts c join exam_syllabus_topics t on t.subtopic_id = c.subtopic_id where t.subject_code = ${f} and t.in_scope) as x`));
  const mit = Boolean(rows<{ x: boolean }>(ja)[0]?.x);
  const seite = async (r: typeof REGELN) => {
    const e = await ladeFachEinheiten(db, USER, f, mit, r);
    const keys = [...new Set(e.concepts.map((c) => `${c.sub}|${c.term}`))];
    const proSub: Record<string, { sitzt: number; unsicher: number; offen: number }> = {};
    const proZeile: Record<string, { sitzt: number; unsicher: number; offen: number }> = {};
    for (const k of keys) { const u = e.unitsOf(k); proZeile[k] = u; const s = k.split("|")[0]; const x = proSub[s] ?? (proSub[s] = { sitzt: 0, unsicher: 0, offen: 0 }); x.sitzt += u.sitzt; x.unsicher += u.unsicher; x.offen += u.offen; }
    return { proSub, proZeile };
  };
  fachSeite[f] = { alt: await seite(REGELN_ALT), neu: await seite(REGELN) };
}
const pa = await ladePrognose(db, USER, REGELN_ALT), pn = await ladePrognose(db, USER, REGELN);
const prognose = Object.fromEntries(pa.subjects.map((s) => [s.code, { alt: s.einheiten, neu: pn.subjects.find((x) => x.code === s.code)?.einheiten, erwartetAlt: s.erwartet, erwartetNeu: pn.subjects.find((x) => x.code === s.code)?.erwartet }]));
writeFileSync(process.argv[2], JSON.stringify({ stand: new Date().toISOString(), subtopics: out, fachSeite, prognose }, null, 1));
await client.end();
console.log("ok", out.length, "subtopics");
pruefe({ subtopics: out, fachSeite, prognose } as never, altLernen, zwillingsKonzepte);
}
main().catch((e) => { console.error(e); process.exit(1); });
