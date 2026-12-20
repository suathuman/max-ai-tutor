// KADEME 3 — LOCAL equivalence + effect measure (2026-11-21). Builds the Lernen directive + lernplan of a code tree against the
// live DB READ-ONLY (every method except GET/HEAD is refused). Does NOT call the deployed edge.
//   deno run -A --env-file=~/max/.env.local scripts/kademe3-vergleich.ts --root <tree> --regeln ALT|K2|K3B|K3B_REIN|NEU [--aus <flag,…>]
//        [--hedef <uzh-prep max-soru-tipi-etiket-genel.json>] [--verlauf <typ,typ,…>] --out <file.json> <subtopic …>
//   --hedef   : answers GET exam_knowledge «typhedef:<subtopic>» from the local tag file (= the state AFTER exam-sync step 7,
//               without writing it); without it the DB answers (today: no typhedef row → Kademe 2 behaviour)
//   --verlauf : simulated earlier asked types (sessions GET answered with one session carrying these frage_typ) — shows rotation
// Output: { <subtopic>: { directive, lernplan } } — compared byte by byte by the caller (cmp).
import { createClient } from "npm:@supabase/supabase-js@2";

const arg = (n: string) => (Deno.args.includes(n) ? Deno.args[Deno.args.indexOf(n) + 1] : null);
const root = arg("--root")!, out = arg("--out")!, regelnName = arg("--regeln") ?? "NEU";
const hedefDatei = arg("--hedef"), verlauf = arg("--verlauf");
const subs = Deno.args.filter((a, i) => !a.startsWith("--") && !Deno.args[i - 1]?.startsWith("--"));
const { buildExamDirective } = await import(`${root}/supabase/functions/_shared/exam-mode.ts`);
const LA = await import(`${root}/supabase/functions/_shared/lern-auswahl.ts`);
const basis = regelnName === "ALT" ? LA.REGELN_EDGE_ALT : regelnName === "K2" ? (LA.REGELN_EDGE_K2 ?? LA.REGELN_EDGE) : regelnName === "K3B" ? (LA.REGELN_EDGE_K3B ?? LA.REGELN_EDGE) : regelnName === "K3B_REIN" ? LA.REGELN_EDGE_K3B_REIN : LA.REGELN_EDGE;
// Kademe 5 merge: --aus <flag,…> switches single flags off (typRegel → absent = rule 1), for the per-flag equivalence with older trees.
const aus = arg("--aus")?.split(",").filter(Boolean) ?? [];
const regeln = { ...basis }; for (const f of aus) { if (f === "typRegel") delete regeln.typRegel; else regeln[f] = false; }
let seed = 7; Math.random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };

const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const TAG = hedefDatei ? JSON.parse(Deno.readTextFileSync(hedefDatei)) : null;
const json = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
const nurLesen: typeof fetch = (input, init) => {
  const m = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (m !== "GET" && m !== "HEAD") return Promise.reject(new Error(`read-only: ${m} refused`));
  const url = decodeURIComponent(String(input instanceof Request ? input.url : input));
  // Kademe 3b: typhedef + typetikett come in ONE «key=in.(…)» query → answered from the local tag file (state after exam-sync 7.)
  const hk = TAG && /\/exam_knowledge\?.*key=in\.\(([^)]*typhedef:[^)]*)\)/.exec(url);
  if (hk) {
    const st = /typhedef:([^",)]+)/.exec(hk[1])![1];
    const h = TAG.hedef[st] as { typ: string }[] | undefined;
    const karte: Record<string, string | null> = {}; for (const [k, e] of Object.entries(TAG.etiketler as Record<string, { subtopic: string | null; frageTyp: string | null }>)) if (e.subtopic === st) karte[k] = e.frageTyp;
    const rows = [...(h?.length ? [{ key: `typhedef:${st}`, content: JSON.stringify({ hedef: h.map((x) => x.typ) }) }] : []), { key: `typetikett:${st}`, content: JSON.stringify(karte) }];
    return Promise.resolve(new Response(JSON.stringify(rows), { status: 200, headers: { "content-type": "application/json" } }));
  }
  if (verlauf && /\/sessions\?.*select=metrics/.test(url) && /exam_subtopic/.test(url)) return Promise.resolve(json([{ metrics: { exam_subtopic: "x", exam_unit_results: verlauf.split(",").map((t) => ({ frage_typ: t })) } }]));
  return fetch(input, init);
};
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
const res: Record<string, unknown> = {};
for (const sub of subs) {
  const { data: t } = await db.from("exam_syllabus_topics").select("subject_code").eq("subtopic_id", sub).maybeSingle();
  const fach = (t as { subject_code?: string } | null)?.subject_code;
  const d = fach ? await buildExamDirective(db, USER, fach, { subtopicId: sub, kind: "lernen", regelnEdge: regeln }) : null;
  res[sub] = d ? { directive: d.directive, lernplan: d.lernplan } : null;
  const bl = ((d?.lernplan ?? []) as { art: string; frageTyp?: string | null; quelleRef?: string | null; text: string }[]).filter((p) => p.art === "pruefungsblock");
  console.log(`${regelnName}${aus.length ? `-${aus.join("-")}` : ""}${TAG ? "+hedef" : ""}${verlauf ? `+verlauf(${verlauf})` : ""} ${sub}: ${bl.map((b) => `[${b.frageTyp ?? "-"} | ${b.quelleRef ?? "-"} | ${(/PRÜFUNGSFRAGE \(([^)]*)\)/.exec(b.text)?.[1] ?? "-").slice(0, 60)}]`).join(" ")}`);
}
Deno.writeTextFileSync(out, JSON.stringify(res));
