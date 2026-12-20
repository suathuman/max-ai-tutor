// Read-only plan detail (2026-11-21, main session).
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import { REGELN_EDGE } from "../supabase/functions/_shared/lern-auswahl.ts";
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const nurLesen: typeof fetch = (i, init) => { const m = (init?.method ?? (i instanceof Request ? i.method : "GET")).toUpperCase(); return m !== "GET" && m !== "HEAD" ? Promise.reject(new Error("read-only")) : fetch(i, init); };
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
const sub = Deno.args[0];
const { data: t } = await db.from("exam_syllabus_topics").select("subject_code").eq("subtopic_id", sub).maybeSingle();
const d = await buildExamDirective(db, USER, (t as any).subject_code, { subtopicId: sub, kind: "lernen", regelnEdge: REGELN_EDGE });
for (const p of (d?.lernplan ?? []) as any[]) console.log(p.nr, p.art, p.unitId, "|", String(p.titel ?? "").slice(0, 60), p.status ?? "", p.grund ?? "");
console.log(Object.keys(d ?? {}).join(","));
