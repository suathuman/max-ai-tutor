// Read-only: foreign real block questions of an olcum-bau run (m/<tree>-{0,1,2}.json) → concept lexicon (DB GET) → FK2 score.
//   deno run -A --no-config --no-lock --env-file=… fk2-score.ts <dir> <tree> <libTree> <out.json>
const [S, TREE, LIB, OUT] = Deno.args;
const LA = await import(`${LIB}/supabase/functions/_shared/lern-auswahl.ts`);
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { apikey: K, Authorization: `Bearer ${K}` };
const get = async (p: string) => { const r = await fetch(`${U}/rest/v1/${p}`, { headers: H }); if (!r.ok) throw new Error(p + " " + r.status); return r.json(); };
const qs = JSON.parse(Deno.readTextFileSync(`${S}/qs.json`)) as any[];
const norm = (t: string) => String(t ?? "").replace(/\s+/g, " ").trim();
const byText = new Map<string, any>(); for (const q of qs) byText.set(norm(q.question_de), q);
const poolVon = new Map<string, string[]>();
for (const q of qs) if (["sbfi_aufgabe", "eth_protocol", "eth_written"].includes(q.source)) { const a = poolVon.get(q.subject_code) ?? []; a.push(String(q.question_de).toLowerCase()); poolVon.set(q.subject_code, a); }
const rows = [0, 1, 2].flatMap((k) => JSON.parse(Deno.readTextFileSync(`${S}/m/${TREE}-${k}.json`)));
const tage = [0, 1, 2, 3].map((d) => new Date(Date.now() - d * 864e5).toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" }));
const out: any[] = [];
for (const r of rows) for (const [bi, b] of (r.bloecke ?? []).entries()) {
  const term = /Prüfungsblock: ([^\n]*)/.exec(b.text)?.[1] ?? "";
  const m = /\nPRÜFUNGSFRAGE \(([^\n]*?)\): ([^\n]*)/.exec(b.text); if (!m) continue;
  const q = byText.get(norm(m[2])); if (!q || q.source === "generiert" || q.source === "realitaetsnah" || q.subtopic_id === r.sub) continue;
  if (!["sbfi_aufgabe", "eth_protocol", "eth_written", "sbfi"].includes(q.source)) continue;
  const cs = await get(`exam_concepts?select=id,subtopic_id,term_de,formula,oral_sentences,glossary&term_de=eq.${encodeURIComponent(term)}`);
  const c = cs.find((x: any) => x.subtopic_id === r.sub) ?? cs[0];
  let kern: string[] | null = null;
  if (c) { const tp = await get(`exam_knowledge?select=key,content&key=in.(${[...new Set([r.sub, c.subtopic_id])].flatMap((s) => tage.map((t) => `"tagespaket:${s}:${t}"`)).join(",")})`);
    for (const x of tp.sort((a: any, b: any) => (a.key < b.key ? 1 : -1))) { const k = (JSON.parse(x.content).konzepte ?? []).find((y: any) => y.concept_id === c.id); if (k) { kern = k.live?.kernaussagen ?? k.kernaussagen ?? null; break; } } }
  const pool = poolVon.get(r.fach) ?? [];
  const memo = new Map<string, number>(); const haeufig = (st: string) => { if (pool.length < 50) return 0; let v = memo.get(st); if (v === undefined) { v = pool.filter((t) => t.includes(st)).length / pool.length; memo.set(st, v); } return v; };
  const lex = c ? LA.konzeptLexikon(c, kern) : new Map();
  const t = String(q.question_de).toLowerCase(), boden = 1 / Math.max(1, pool.length);
  const cap = LA.FK2_HAEUFIG_MAX ?? 0.2, nn = Math.max(2, pool.length);
  const treffer = [...lex].filter(([st]) => t.includes(st)).map(([st, f]) => ({ st, f, h: +haeufig(st).toFixed(3), w: haeufig(st) < cap ? +(f * Math.log(cap / Math.max(haeufig(st), 1 / nn)) / Math.log(cap * nn)).toFixed(2) : 0 })).sort((a, b) => b.w - a.w);
  out.push({ sub: r.sub, bi, fach: r.fach, term, qsub: q.subtopic_id, src: q.source, qid: q.id, kern: Boolean(kern), lexN: lex.size, pool: pool.length,
    score: c ? +LA.fremdKonzeptScore(q.question_de, lex, haeufig, pool.length).toFixed(2) : null, passt2: c ? LA.passtKonzeptFremd2(q.question_de, lex, haeufig, pool.length) : null, treffer, frage: norm(m[2]).slice(0, 600) });
}
await Deno.writeTextFile(OUT, JSON.stringify(out, null, 1));
console.log(out.length);
