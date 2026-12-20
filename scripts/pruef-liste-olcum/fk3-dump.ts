// Read-only (GET): concept lexicons (konzeptLexikon, stored source) of all concepts + the labelled rows' texts, for offline FK3 tuning.
const [FK2, LIB, OUT] = Deno.args;
const LA = await import(`${LIB}/supabase/functions/_shared/lern-auswahl.ts`);
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: K, Authorization: `Bearer ${K}` };
const get = async (p: string) => { const r = await fetch(`${U}/rest/v1/${p}`, { headers: H }); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); };
const concepts = await get(`exam_concepts?select=id,subtopic_id,term_de,formula,oral_sentences,glossary&limit=2000`);
const qs = JSON.parse(Deno.readTextFileSync(`${FK2}/qs.json`)) as any[]; const qById = new Map(qs.map((q) => [q.id, q]));
const lex: Record<string, any> = {}; for (const c of concepts) lex[c.id] = { sub: c.subtopic_id, term: c.term_de, lex: [...LA.konzeptLexikon(c, null)] };
const rows: any[] = [];
for (const [art, file] of [["fremd", "base-score.json"], ["eigen", "base-eigen-score.json"]]) {
  JSON.parse(Deno.readTextFileSync(`${FK2}/${file}`)).forEach((r: any, i: number) => {
    const q = qById.get(r.qid);
    const c = concepts.find((x: any) => x.term_de === r.term && x.subtopic_id === r.sub) ?? concepts.find((x: any) => x.term_de === r.term);
    rows.push({ art, i, sub: r.sub, bi: r.bi, fach: r.fach, qsub: q.subtopic_id, src: q.source, cid: c.id, term: r.term, text: q.question_de });
  });
}
await Deno.writeTextFile(OUT, JSON.stringify({ lex, rows }));
console.log(rows.length, concepts.length);
