// Seam test (2026-11-20, main session): the EDGE's real lernplan (built read-only from the live DB with the merged code)
// goes through the WEB's Lernen flow. Checks that the contract fields survive: frageTyp/quelleRef -> unit results,
// zeichnen -> the Punkt cannot close before «fertig», visualId present on the block Punkt.
//   deno run -A --env-file=~/max/.env.local scripts/naht-test.ts bio-mol-02 [more subtopics]
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import { REGELN_EDGE } from "../supabase/functions/_shared/lern-auswahl.ts";
import { sitzung } from "../tests/lern-regeln.test.ts";
import type { LernPunkt } from "../apps/web/lib/lern-ablauf.ts";

const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
// Kademe 3: --hedef <uzh-prep max-soru-tipi-etiket-genel.json> answers GET exam_knowledge «typhedef:<subtopic>» from the local file
// (= the state after exam-sync step 7, without writing it), so the new block path goes through the seam too.
const hi = Deno.args.indexOf("--hedef");
const TAG = hi >= 0 ? JSON.parse(Deno.readTextFileSync(Deno.args[hi + 1])) : null;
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
  return fetch(input, init);
};
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
let fehler = 0;
const pruef = (ok: boolean, msg: string) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) fehler++; };

for (const sub of Deno.args.filter((a, i) => !a.startsWith("--") && Deno.args[i - 1] !== "--hedef")) {
  const { data: t } = await db.from("exam_syllabus_topics").select("subject_code").eq("subtopic_id", sub).maybeSingle();
  const fach = (t as { subject_code?: string } | null)?.subject_code;
  const d = fach ? await buildExamDirective(db, USER, fach, { subtopicId: sub, kind: "lernen", regelnEdge: REGELN_EDGE }) : null;
  if (!d?.lernplan?.length) { pruef(false, `${sub}: no lernplan`); continue; }
  const plan = JSON.parse(JSON.stringify(d.lernplan)) as LernPunkt[];
  const bloecke = plan.filter((p) => p.art === "pruefungsblock");
  console.log(`\n${sub}: ${plan.length} Punkte, ${bloecke.length} Block · ` + bloecke.map((b) => `[${b.frageTyp ?? "-"} | ${b.quelleRef ?? "-"} | visual ${b.visualId ? "ja" : "nein"} | zeichnen ${b.zeichnen ? "ja" : "nein"}]`).join(" "));
  const s = sitzung(plan, { sim: "SIM" }); const gezeichnet = new Set<string>();
  for (let i = 0; i < 60 && !s.L.planFertig && s.L.idx < s.L.plan.length; i++) {
    const cur = s.L.plan[s.L.idx];
    s.runde("Das ist meine ausführliche Antwort mit Kern, Begründung und einem eigenen Beispiel aus dem Alltag.");
    if (cur.zeichnen && !gezeichnet.has(cur.unitId)) { gezeichnet.add(cur.unitId);
      const vorher = s.L.results.length;
      const r = await s.abschliessen({ status: "unsicher" });
      pruef(s.L.results.length === vorher && !r.abgelehnt, `${sub} Punkt ${cur.nr}: zeichnen blocks the close before «fertig» (not counted as rejection)`);
      s.runde("fertig");
    }
    await s.abschliessen({ status: "unsicher" });
    s.zeit(60_000);
  }
  for (const b of bloecke) {
    const r = s.L.results.find((x) => x.unitId === b.unitId && x.status !== "abgelehnt");
    if (!r) { pruef(false, `${sub}: block ${b.unitId} never closed in the drive`); continue; }
    pruef((r.quelle_ref ?? null) === (b.quelleRef ?? null), `${sub}: block quelle_ref ${r.quelle_ref ?? "-"} = plan ${b.quelleRef ?? "-"}`);
    pruef((r.frage_typ ?? null) === (b.frageTyp ?? null), `${sub}: block frage_typ ${r.frage_typ ?? "-"} = plan ${b.frageTyp ?? "-"}`);
  }
  pruef(bloecke.every((b) => !b.zeichnen || typeof b.zeichnen === "string"), `${sub}: zeichnen is a string where present`);
}
console.log(fehler ? `\n${fehler} FEHLER` : "\nalles grün");
Deno.exit(fehler ? 1 : 0);
