// Read-only (GET): FK3 comparative fit of labelled block questions with the library of <libTree> — own (this concept), ref (best
// concept of the task's source subtopic, else of the subject), basis, and the verdict around the stored FK2 score (≥ FK2_SCHWELLE).
//   deno run -A --no-config --no-lock --env-file=… fk3-score.ts <libTree> <qs.json> <rows.json> <out.json> [--eigen]
// rows.json = fk2-score.ts output (sub, bi, term, qid, score). --eigen: own-subtopic rows (holdout) — the source subtopic is the
// block's own, its other concepts (siblings) are the comparators.
const [LIB, QS, ROWS, OUT, MODE] = Deno.args;
const LA = await import(`${LIB}/supabase/functions/_shared/lern-auswahl.ts`);
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: K, Authorization: `Bearer ${K}` };
const get = async (p: string) => { const r = await fetch(`${U}/rest/v1/${p}`, { headers: H }); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); };
const concepts = await get(`exam_concepts?select=id,subtopic_id,term_de,formula,oral_sentences,glossary&limit=5000`);
const topics = await get(`exam_syllabus_topics?select=subtopic_id,subject_code&limit=5000`);
const fachOf = new Map<string, string>(topics.map((t: any) => [t.subtopic_id, t.subject_code]));
const qById = new Map((JSON.parse(Deno.readTextFileSync(QS)) as any[]).map((q) => [q.id, q]));
const flVon = new Map<string, any>();
const out = (JSON.parse(Deno.readTextFileSync(ROWS)) as any[]).map((r) => {
  const q = qById.get(r.qid), fach = fachOf.get(r.sub)!;
  if (!flVon.has(fach)) flVon.set(fach, LA.fachLexikon(concepts.filter((c: any) => fachOf.get(c.subtopic_id) === fach)));
  const c = concepts.find((x: any) => x.term_de === r.term && x.subtopic_id === r.sub) ?? concepts.find((x: any) => x.term_de === r.term);
  const v = LA.fk3Vergleich(q.question_de, c, MODE === "--eigen" ? r.sub : q.subtopic_id, flVon.get(fach));
  const fk2Ok = r.score == null || r.score >= LA.FK2_SCHWELLE;
  return { sub: r.sub, bi: r.bi, fach, qsub: q.subtopic_id, term: r.term, fk2: r.score, fk2Ok, own: +v.own.toFixed(2), ref: +v.ref.toFixed(2), basis: v.basis, fk3: LA.passtKonzeptFremd3(fk2Ok, v) };
});
await Deno.writeTextFile(OUT, JSON.stringify(out, null, 1));
console.log(out.length, out.filter((x) => x.fk3).length);
