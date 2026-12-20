// KADEME 2 — LOCAL measure (2026-11-20). Builds the Lernen directive + lernplan with the CURRENT worktree code twice
// (REGELN_EDGE_ALT = before, REGELN_EDGE = after) against the live DB in READ-ONLY mode: the fetch wrapper refuses every
// method except GET/HEAD, so nothing can be written. Does NOT call the deployed edge (dryrun-dump / prompt-diff do).
//
//   deno run -A --env-file=~/max/.env.local scripts/kademe2-vergleich.ts bio-mol-02:lernen [chem-…:lernen …] [--json out.json]
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import { REGELN_EDGE, REGELN_EDGE_ALT, textWachstum } from "../supabase/functions/_shared/lern-auswahl.ts";

const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const blockiert: string[] = [];
const nurLesen: typeof fetch = (input, init) => {
  const m = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (m !== "GET" && m !== "HEAD") { blockiert.push(`${m} ${String(input instanceof Request ? input.url : input).slice(0, 120)}`); return Promise.reject(new Error(`read-only: ${m} refused`)); }
  return fetch(input, init);
};
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });

const args = Deno.args.filter((a) => !a.startsWith("--"));
const jsonOut = Deno.args.includes("--json") ? Deno.args[Deno.args.indexOf("--json") + 1] : null;
const out: Record<string, unknown> = {};
for (const kombi of args.filter((a) => a.includes(":"))) {
  const [sub, kind] = kombi.split(":");
  const { data: t } = await db.from("exam_syllabus_topics").select("subject_code").eq("subtopic_id", sub).maybeSingle();
  const fach = (t as { subject_code?: string } | null)?.subject_code;
  if (!fach) { console.log(`${kombi}: unknown subtopic`); continue; }
  const run = (regelnEdge: typeof REGELN_EDGE) => buildExamDirective(db, USER, fach, { subtopicId: sub, kind: kind as "lernen", regelnEdge });
  const a = await run(REGELN_EDGE_ALT), b = await run(REGELN_EDGE);
  if (!a || !b) { console.log(`${kombi}: no directive`); continue; }
  const w = textWachstum({ directive: a.directive, punkte: (a.lernplan ?? []).map((p) => p.text), sim: a.pruefungssimulation },
    { directive: b.directive, punkte: (b.lernplan ?? []).map((p) => p.text), sim: b.pruefungssimulation });
  const bl = (d: typeof a) => (d.lernplan ?? []).filter((p) => p.art === "pruefungsblock").map((p) => ({
    titel: p.titel, zeichen: p.text.length, visualId: p.visualId, visualTitel: p.visualTitel, frageTyp: p.frageTyp ?? null, quelleRef: p.quelleRef ?? null,
    zeichnen: p.zeichnen ?? null, pruefungsfrage: /PRÜFUNGSFRAGE \((.+?)\): ([^\n]*)/.exec(p.text)?.slice(1, 3).join(" | ") ?? null,
    erwartet: (/ERWARTET \(nur für dich\): ([^\n]+)/.exec(p.text)?.[1] ?? "").length, material: p.text.includes("MATERIALFRAGE ZUERST"),
  }));
  const res = {
    alt: { punkte: a.lernplan?.length ?? 0, arten: (a.lernplan ?? []).map((p) => `${p.art}${p.rolle === "grundlage" ? "(G)" : ""}`).join(" "), bloecke: bl(a) },
    neu: { punkte: b.lernplan?.length ?? 0, arten: (b.lernplan ?? []).map((p) => `${p.art}${p.rolle === "grundlage" ? "(G)" : ""}`).join(" "), bloecke: bl(b) },
    text: w,
  };
  out[kombi] = res;
  console.log(`\n== ${kombi} (${fach})`);
  console.log(`  ALT ${res.alt.punkte} Punkte: ${res.alt.arten}`);
  console.log(`  NEU ${res.neu.punkte} Punkte: ${res.neu.arten}`);
  for (const [k, xs] of [["ALT", res.alt.bloecke], ["NEU", res.neu.bloecke]] as const) for (const x of xs) console.log(`  ${k} block: ${JSON.stringify(x)}`);
  console.log(`  Text: ${w.alt} → ${w.neu} Zeichen (${w.prozent.toFixed(1)} %)`);
}
console.log(`\nblocked non-GET requests: ${blockiert.length}${blockiert.length ? "\n  " + [...new Set(blockiert)].join("\n  ") : ""}`);
if (jsonOut) Deno.writeTextFileSync(jsonOut, JSON.stringify({ ...out, blockiert }, null, 1));
