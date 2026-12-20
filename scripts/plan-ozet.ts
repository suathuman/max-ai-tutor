// Read-only plan summary (2026-11-21, main session): what the LIVE-equivalent code plans per subtopic.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import { REGELN_EDGE } from "../supabase/functions/_shared/lern-auswahl.ts";
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const nurLesen: typeof fetch = (i, init) => { const m = (init?.method ?? (i instanceof Request ? i.method : "GET")).toUpperCase(); return m !== "GET" && m !== "HEAD" ? Promise.reject(new Error("read-only")) : fetch(i, init); };
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
for (const sub of Deno.args) {
  const { data: t } = await db.from("exam_syllabus_topics").select("subject_code").eq("subtopic_id", sub).maybeSingle();
  const fach = (t as { subject_code?: string } | null)?.subject_code;
  const d = fach ? await buildExamDirective(db, USER, fach, { subtopicId: sub, kind: "lernen", regelnEdge: REGELN_EDGE }) : null;
  const plan = (d?.lernplan ?? []) as Array<Record<string, unknown>>;
  const fremdVor = plan.filter((p) => String(p.unitId ?? "").endsWith(":vor") && p.subtopicId && p.subtopicId !== sub).length;
  console.log(`${sub} (${fach}): ${plan.length} Punkte · art ${JSON.stringify(plan.reduce((a: Record<string, number>, p) => { const k = String(p.art ?? p.unitArt ?? "?"); a[k] = (a[k] ?? 0) + 1; return a; }, {}))} · fremde vor ${fremdVor} · blöcke ${plan.filter((p) => p.art === "pruefungsblock").map((b) => `${b.frageTyp ?? "-"}/${b.quelleRef ?? "gen"}`).join(", ")}`);
}
