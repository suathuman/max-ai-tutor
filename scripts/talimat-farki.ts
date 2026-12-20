// Read-only (2026-11-21, main session): prompt growth NEU (REGELN_EDGE) vs ALT (REGELN_EDGE_ALT) — directive + every lernplan Punkt text.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import { REGELN_EDGE, REGELN_EDGE_ALT } from "../supabase/functions/_shared/lern-auswahl.ts";
const nurLesen: typeof fetch = (i, init) => { const m = (init?.method ?? (i instanceof Request ? i.method : "GET")).toUpperCase(); return m !== "GET" && m !== "HEAD" ? Promise.reject(new Error("read-only")) : fetch(i, init); };
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false }, global: { fetch: nurLesen } });
const USER = Deno.env.get("MAX_USER_ID")!;
const scan = JSON.parse(await Deno.readTextFile(Deno.args[0])) as { sub: string; fach: string }[];
const len = (d: any) => ({ dir: String(d?.directive ?? "").length, plan: JSON.stringify(d?.lernplan ?? []).length });
let A = { dir: 0, plan: 0 }, N = { dir: 0, plan: 0 }; const pro: number[] = [];
for (const r of scan) {
  const a = len(await buildExamDirective(db, USER, r.fach, { subtopicId: r.sub, kind: "lernen", regelnEdge: REGELN_EDGE_ALT }));
  const n = len(await buildExamDirective(db, USER, r.fach, { subtopicId: r.sub, kind: "lernen", regelnEdge: REGELN_EDGE }));
  A.dir += a.dir; A.plan += a.plan; N.dir += n.dir; N.plan += n.plan; if (a.dir + a.plan) pro.push((n.dir + n.plan) / (a.dir + a.plan) - 1);
}
pro.sort((x, y) => x - y);
const p = (x: number) => (x * 100).toFixed(1) + " %";
console.log({ alt: A, neu: N, directive: p(N.dir / A.dir - 1), plan: p(N.plan / A.plan - 1), gesamt: p((N.dir + N.plan) / (A.dir + A.plan) - 1), median: p(pro[pro.length >> 1]), p90: p(pro[Math.floor(pro.length * 0.9)]), max: p(pro[pro.length - 1]), ueber10: pro.filter((x) => x > 0.1).length });
