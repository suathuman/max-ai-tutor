const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: K, Authorization: `Bearer ${K}` };
const out: unknown[] = [];
for (let o = 0; ; o += 1000) { const r = await (await fetch(`${U}/rest/v1/exam_questions?select=id,source,source_ref,subtopic_id,subject_code,year,question_de&order=id&limit=1000&offset=${o}`, { headers: H })).json(); out.push(...r); if (r.length < 1000) break; }
await Deno.writeTextFile(Deno.args[0], JSON.stringify(out));
console.log(out.length);
