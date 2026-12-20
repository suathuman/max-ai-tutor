// Read-only plan scan (main session's ~/max-wt-k2merge/scripts/plan-tarama.ts pattern, 2026-11-21): lernplan of EVERY subtopic
// with units, built locally from this tree against the live DB (every method except GET/HEAD is refused). Kademe 3c: --regeln picks
// the rule set (ALT | K2 | K3B | NEU = REGELN_EDGE), --hedef answers typhedef/typetikett from a local tag file (as naht-test).
//   deno run -A --env-file=~/max/.env.local scripts/plan-tarama.ts <out.json> [--regeln NEU] [--aus <flag,…>] [--hedef <tag file>] [--nur <prefix,…>]
// Kademe 5 merge (2026-11-21): --regeln also K3B_REIN (3b without ÇK/MT); --aus switches single flags off (typRegel → rule 1);
// the ÇK scan's fields (scripts/plan-tarama-ck.ts: leer, vor, fremd, echt, echtMitLoesung, visual, zeichnen) are in the summary, and
// every PRÜFUNGSFRAGE is checked against the oral-askability predicates on its line AND on the full question_de (looked up by ref).
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import * as LA from "../supabase/functions/_shared/lern-auswahl.ts";
const arg = (n: string) => (Deno.args.includes(n) ? Deno.args[Deno.args.indexOf(n) + 1] : null);
const name = arg("--regeln") ?? "NEU";
// deno-lint-ignore no-explicit-any
const R = LA as any;
const basis = name === "ALT" ? R.REGELN_EDGE_ALT : name === "K2" ? R.REGELN_EDGE_K2 : name === "K3B" ? (R.REGELN_EDGE_K3B ?? R.REGELN_EDGE) : name === "K3B_REIN" ? R.REGELN_EDGE_K3B_REIN : R.REGELN_EDGE;
const aus = arg("--aus")?.split(",").filter(Boolean) ?? [];
const regeln = { ...basis }; for (const f of aus) { if (f === "typRegel") delete regeln.typRegel; else regeln[f] = false; }
const hedefDatei = arg("--hedef"), nur = arg("--nur")?.split(",") ?? null;
const TAG = hedefDatei ? JSON.parse(Deno.readTextFileSync(hedefDatei)) : null;
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const nurLesen: typeof fetch = (input, init) => {
  const m = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (m !== "GET" && m !== "HEAD") return Promise.reject(new Error(`read-only: ${m} refused`));
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  const hk = TAG && /\/exam_knowledge\?.*key=in\.\(([^)]*typhedef:[^)]*)\)/.exec(url);
  if (hk) {
    const st = /typhedef:([^",)]+)/.exec(hk[1])![1];
    const h = TAG.hedef[st] as { typ: string }[] | undefined;
    const karte: Record<string, string | null> = {}; for (const [k, e] of Object.entries(TAG.etiketler as Record<string, { subtopic: string | null; frageTyp: string | null }>)) if (e.subtopic === st) karte[k] = e.frageTyp;
    const rows = [...(h?.length ? [{ key: `typhedef:${st}`, content: JSON.stringify({ hedef: h.map((x) => x.typ) }) }] : []), { key: `typetikett:${st}`, content: JSON.stringify(karte) }];
    return Promise.resolve(new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } }));
  }
  return fetch(input, init);
};
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
let seed = 7; Math.random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const alle: { subtopic_id: string }[] = [];
for (let o = 0; ; o += 1000) { const { data } = await db.from("exam_units").select("subtopic_id").range(o, o + 999); if (!data?.length) break; alle.push(...data); }
const subs = [...new Set(alle.map((r) => r.subtopic_id))].sort().filter((s) => !nur || nur.some((p) => s.startsWith(p)));
const { data: topics } = await db.from("exam_syllabus_topics").select("subtopic_id,subject_code");
// deno-lint-ignore no-explicit-any
const fachOf = new Map((topics ?? []).map((t: any) => [t.subtopic_id, t.subject_code]));
// deno-lint-ignore no-explicit-any
const qs: any[] = [];
for (let o = 0; ; o += 1000) { const { data } = await db.from("exam_questions").select("source,source_ref,question_de,meta").range(o, o + 999); if (!data?.length) break; qs.push(...data); }
const qByRef = new Map(qs.filter((q) => q.source_ref).map((q) => [q.source_ref, q]));
const unitSub = new Map<string, string>();
// oral-askability check of a block question: line text and (by ref) the full stored task
const pruef = (t: string | null) => !t ? null : { bild: LA.verweistAufAbbildungStreng(t), ankreuz: LA.ankreuzFormat(t), text: LA.verweistAufText(t) };
// deno-lint-ignore no-explicit-any
const rows: any[] = [];
for (const sub of subs) {
  const fach = fachOf.get(sub); if (!fach) { rows.push({ sub, fehler: "kein fach" }); continue; }
  try {
    const d = await buildExamDirective(db, USER, fach, { subtopicId: sub, kind: "lernen", regelnEdge: regeln });
    // deno-lint-ignore no-explicit-any
    const plan = (d?.lernplan ?? []) as any[];
    const ids = plan.map((p) => p.unitId).filter((x) => x && !unitSub.has(x));
    if (ids.length) { const { data } = await db.from("exam_units").select("id,subtopic_id").in("id", ids); (data ?? []).forEach((r: { id: string; subtopic_id: string }) => unitSub.set(r.id, r.subtopic_id)); }
    const bl = plan.filter((p) => p.art === "pruefungsblock");
    rows.push({ sub, fach, n: plan.length, vor: plan.filter((p) => p.art === "vor").length, fremd: plan.filter((p) => unitSub.get(p.unitId) && unitSub.get(p.unitId) !== sub).length,
      bloecke: bl.map((b) => { const bt = { titel: String(b.titel ?? "").replace(/^Prüfungsblock: /, ""), unitId: b.unitId };
        const zeile = /\nPRÜFUNGSFRAGE \([^\n]*?\): ([^\n]*)/.exec(b.text)?.[1] ?? null, voll = b.quelleRef ? qByRef.get(b.quelleRef)?.question_de ?? null : null;
        const pz = pruef(zeile), pv = pruef(voll);
        return { ...bt, typ: b.frageTyp ?? null, ref: b.quelleRef ?? null, blatt: /\nAUFGABE VOM BLATT/.test(b.text), quelle: /\nPRÜFUNGSFRAGE \(([^\n]*?)\): /.exec(b.text)?.[1] ?? null, frage: zeile ? zeile.slice(0, 400) : null,
          loesung: b.quelleRef ? (qByRef.has(b.quelleRef) ? !!(qByRef.get(b.quelleRef)?.meta?.loesung?.length) : "?") : null, visual: !!b.visualId, zeichnen: !!b.zeichnen,
          bild: !!(pz?.bild || pv?.bild), ankreuz: !!(pz?.ankreuz || pv?.ankreuz), textGebunden: !!(pz?.text || pv?.text) };
      }) });
  } catch (e) { rows.push({ sub, fach, fehler: String(e).slice(0, 160) }); }
}
await Deno.writeTextFile(Deno.args[0], JSON.stringify(rows, null, 1));
const B = rows.flatMap((r) => (r.bloecke ?? []).map((b: { typ: string | null }) => ({ ...b, fach: r.fach })));
const proFach: Record<string, { bloecke: number; ohneTyp: number }> = {};
for (const b of B) { const f = proFach[b.fach] ??= { bloecke: 0, ohneTyp: 0 }; f.bloecke++; if (!b.typ) f.ohneTyp++; }
// deno-lint-ignore no-explicit-any
const Bx = B as any[];
console.log(JSON.stringify({ regeln: name, aus, typRegel: regeln.typRegel ?? 1, hedef: !!TAG, ohneFrage: Bx.filter((b) => !b.frage).length, subtopics: rows.length, fehler: rows.filter((r) => r.fehler).length,
  leer: rows.filter((r) => r.n === 0).map((r) => r.sub), fremdMehrAls1: rows.filter((r) => r.fremd > 1).map((r) => r.sub), vorAnteilUeber35: rows.filter((r) => r.n && r.vor / r.n > 0.35).length,
  bloecke: B.length, ohneTyp: Bx.filter((b) => !b.typ).length, echt: Bx.filter((b) => b.ref).length, echtMitLoesung: Bx.filter((b) => b.loesung === true).length, visual: Bx.filter((b) => b.visual).length, zeichnen: Bx.filter((b) => b.zeichnen).length,
  frageBild: Bx.filter((b) => b.bild).length, frageAnkreuz: Bx.filter((b) => b.ankreuz).length, frageTextGebunden: Bx.filter((b) => b.textGebunden).length,
  beispieleVerboten: Bx.filter((b) => b.bild || b.ankreuz || b.textGebunden).slice(0, 8).map((b) => `${b.fach} ${b.ref ?? "-"}: ${String(b.frage ?? "").slice(0, 110)}`), proFach }, null, 1));
