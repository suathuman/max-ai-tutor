// READ-ONLY measurement (DALGA 5 phase 2): vor/tanim units vs the kern unit of the same concept. Writes only a local JSON.
import { createClient } from "@supabase/supabase-js";
import { writeFileSync } from "node:fs";
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const rows = [];
for (const suf of ["vor", "tanim", "kern"]) {
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("exam_units").select("id,concept_id,subtopic_id,art,inhalt,erwartet").like("id", `%:${suf}`).range(from, from + 999);
    if (error) throw error; rows.push(...data); if (data.length < 1000) break;
  }
}
const concepts = []; for (let f = 0; ; f += 200) { const { data, error } = await db.from("exam_concepts").select("id,subject_code,subtopic_id,term_de").range(f, f + 199); if (error) { console.log("concepts err", error.message); break; } concepts.push(...data); if (data.length < 200) break; }
writeFileSync(process.argv[2], JSON.stringify({ rows, concepts }));
console.log("units", rows.length, "concepts", concepts?.length);
