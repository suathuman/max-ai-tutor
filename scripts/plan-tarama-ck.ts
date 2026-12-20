// Read-only scan (2026-11-21, main session): lernplan of EVERY subtopic with units, with the merged (= deployed v176) code.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import { REGELN_EDGE } from "../supabase/functions/_shared/lern-auswahl.ts";
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const nurLesen: typeof fetch = (i, init) => { const m = (init?.method ?? (i instanceof Request ? i.method : "GET")).toUpperCase(); return m !== "GET" && m !== "HEAD" ? Promise.reject(new Error("read-only")) : fetch(i, init); };
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
const alle: { subtopic_id: string }[] = [];
for (let o = 0; ; o += 1000) { const { data } = await db.from("exam_units").select("subtopic_id").range(o, o + 999); if (!data?.length) break; alle.push(...data); }
const subs = [...new Set(alle.map((r) => r.subtopic_id))].sort();
const { data: topics } = await db.from("exam_syllabus_topics").select("subtopic_id,subject_code");
const fachOf = new Map((topics ?? []).map((t: any) => [t.subtopic_id, t.subject_code]));
const qs: any[] = [];
for (let o = 0; ; o += 1000) { const { data } = await db.from("exam_questions").select("source,source_ref,meta").range(o, o + 999); if (!data?.length) break; qs.push(...data); }
const loes = new Map(qs.filter((q) => q.source_ref).map((q) => [q.source_ref, !!(q.meta?.loesung?.length)]));
const unitSub = new Map<string, string>();
const rows: any[] = [];
for (const sub of subs) {
  const fach = fachOf.get(sub); if (!fach) { rows.push({ sub, fehler: "kein fach" }); continue; }
  try {
    const d = await buildExamDirective(db, USER, fach, { subtopicId: sub, kind: "lernen", regelnEdge: REGELN_EDGE });
    const plan = (d?.lernplan ?? []) as any[];
    const ids = plan.map((p) => p.unitId).filter((x) => x && !unitSub.has(x));
    if (ids.length) { const { data } = await db.from("exam_units").select("id,subtopic_id").in("id", ids); (data ?? []).forEach((r: any) => unitSub.set(r.id, r.subtopic_id)); }
    const bl = plan.filter((p) => p.art === "pruefungsblock");
    rows.push({ sub, fach, n: plan.length, vor: plan.filter((p) => p.art === "vor").length, fremd: plan.filter((p) => unitSub.get(p.unitId) && unitSub.get(p.unitId) !== sub).length,
      bloecke: bl.map((b) => ({ typ: b.frageTyp ?? null, ref: b.quelleRef ?? null, loesung: b.quelleRef ? (loes.get(b.quelleRef) ?? "?") : null, visual: !!b.visualId, zeichnen: !!b.zeichnen })) });
  } catch (e) { rows.push({ sub, fach, fehler: String(e).slice(0, 120) }); }
}
await Deno.writeTextFile(Deno.args[0], JSON.stringify(rows, null, 1));
const B = rows.flatMap((r) => r.bloecke ?? []);
console.log(JSON.stringify({ subtopics: rows.length, fehler: rows.filter((r) => r.fehler).length, leer: rows.filter((r) => r.n === 0).map((r) => r.sub), fremdMehrAls1: rows.filter((r) => r.fremd > 1).map((r) => r.sub),
  vorAnteilUeber35: rows.filter((r) => r.n && r.vor / r.n > 0.35).length, bloecke: B.length, ohneTyp: B.filter((b) => !b.typ).length, echt: B.filter((b) => b.ref).length, echtMitLoesung: B.filter((b) => b.loesung === true).length, visual: B.filter((b) => b.visual).length, zeichnen: B.filter((b) => b.zeichnen).length }, null, 1));
