// ALT equivalence: base tree (1a11cfb) vs this tree, REGELN_EDGE_ALT, same subtopics × kinds, read-only DB (GET/HEAD only).
import { createClient } from "npm:@supabase/supabase-js@2";
const BASE = Deno.args[0], NEU = Deno.args[3] ?? "~/max-wt-pl";
const A = await import(`${BASE}/supabase/functions/_shared/exam-mode.ts`), B = await import(`${NEU}/supabase/functions/_shared/exam-mode.ts`);
const LA_A = await import(`${BASE}/supabase/functions/_shared/lern-auswahl.ts`), LA_B = await import(`${NEU}/supabase/functions/_shared/lern-auswahl.ts`);
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const nurLesen: typeof fetch = (input, init) => { const m = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase(); if (m !== "GET" && m !== "HEAD") return Promise.reject(new Error(`read-only: ${m}`)); return fetch(input, init); };
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
const { data: topics } = await db.from("exam_syllabus_topics").select("subtopic_id,subject_code").order("subtopic_id");
const all = (topics ?? []) as { subtopic_id: string; subject_code: string }[];
// every 6th subtopic + the audit's named ones
const named = new Set(["bio-mol-02", "en-write-01", "geo-atmo-01", "bio-gen-02", "chem-bond-01", "math-alg-07", "fr-vocab-05", "wirt-law-02", "de-gram-10"]);
const sel = all.filter((t, i) => i % 6 === 0 || named.has(t.subtopic_id));
const kinds = (Deno.args[1] ?? "lernen,pruefung,vertiefung,lernprobe,gesamt").split(",");
let gleich = 0, diff = 0, neuAnders = 0, fehler = 0; const diffs: string[] = [];
for (const t of sel) for (const kind of kinds) {
  const run = async (M: any, R: any) => { let seed = 7; Math.random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    try { return JSON.stringify(await M.buildExamDirective(db, USER, t.subject_code, { subtopicId: t.subtopic_id, kind, regelnEdge: R })); } catch (e) { return "ERR " + String(e).slice(0, 120); } };
  const a = await run(A, LA_A.REGELN_EDGE_ALT), b = await run(B, LA_B.REGELN_EDGE_ALT);
  if (a.startsWith("ERR") || b.startsWith("ERR")) fehler++;
  if (a === b) gleich++; else { diff++; diffs.push(`${t.subtopic_id}/${kind}`); }
  if (Deno.args[2] === "--neu") { const n = await run(B, LA_B.REGELN_EDGE); if (n !== b) neuAnders++; }
}
console.log(JSON.stringify({ kombis: gleich + diff, gleich, diff, fehler, neuAnders, diffs: diffs.slice(0, 20) }));
