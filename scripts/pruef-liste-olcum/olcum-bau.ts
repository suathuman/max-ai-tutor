// Read-only measurement build (GET/HEAD only): Lernen plan blocks + Prüfung directive question lists of every subtopic with units,
// from the tree ROOT (arg 0) with REGELN_EDGE. Output raw text only — the analysis (olcum-analiz.ts) uses its own independent checks.
//   deno run -A --env-file=~/max/.env.local olcum-bau.ts <ROOT> <out.json> [shard k/n]
import { createClient } from "npm:@supabase/supabase-js@2";
const [ROOT, OUT, SHARD] = Deno.args;
const M = await import(`${ROOT}/supabase/functions/_shared/exam-mode.ts`), LA = await import(`${ROOT}/supabase/functions/_shared/lern-auswahl.ts`);
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const nurLesen: typeof fetch = (input, init) => { const m = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase(); if (m !== "GET" && m !== "HEAD") return Promise.reject(new Error(`read-only: ${m}`)); return fetch(input, init); };
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
const alle: { subtopic_id: string }[] = [];
for (let o = 0; ; o += 1000) { const { data } = await db.from("exam_units").select("subtopic_id").range(o, o + 999); if (!data?.length) break; alle.push(...data); }
const { data: topics } = await db.from("exam_syllabus_topics").select("subtopic_id,subject_code");
const fachOf = new Map((topics ?? []).map((t: any) => [t.subtopic_id, t.subject_code]));
let subs = [...new Set(alle.map((r) => r.subtopic_id))].sort().filter((s) => fachOf.has(s));
if (SHARD) { const [k, n] = SHARD.split("/").map(Number); subs = subs.filter((_, i) => i % n === k); }
const rows: any[] = [];
for (const sub of subs) {
  const fach = fachOf.get(sub);
  const r: any = { sub, fach };
  for (const kind of ["lernen", "pruefung"]) {
    let seed = 7; Math.random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    try {
      const d = await M.buildExamDirective(db, USER, fach, { subtopicId: sub, kind, regelnEdge: LA.REGELN_EDGE });
      if (kind === "lernen") r.bloecke = ((d?.lernplan ?? []) as any[]).filter((p) => p.art === "pruefungsblock").map((p) => ({ text: p.text, quelleRef: p.quelleRef ?? null }));
      r[kind + "Text"] = [d?.directive ?? "", ...((d?.lernplan ?? []) as any[]).map((p) => p.text ?? "")].join("\n");
    } catch (e) { r[kind + "Fehler"] = String(e).slice(0, 200); }
  }
  rows.push(r);
}
await Deno.writeTextFile(OUT, JSON.stringify(rows));
console.log(OUT, rows.length);
