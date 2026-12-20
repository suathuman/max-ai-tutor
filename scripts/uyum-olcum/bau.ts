// Read-only measurement build for the 2026-11-22 alignment audit (uzh-prep documents/max-oneri/UYUM-DENETIMI-2026-11-22.md §3
// rows 5, 6, 8, 13). Every DB call is GET/HEAD; the deployed edge is NOT called. Same Math.random seed per build.
//   deno run -A --env-file=~/max/.env.local scripts/uyum-olcum/bau.ts <ROOT> <out.json> [shard k/n] [--regeln ALT]
// Per subtopic with units: Lernen blocks (full text), Prüfung + Gesamt question-list lines, Vertiefung screen material (vert-*).
import { createClient } from "npm:@supabase/supabase-js@2";
const pos = Deno.args.filter((a, i) => !a.startsWith("--") && !Deno.args[i - 1]?.startsWith("--"));
const [ROOT, OUT, SHARD] = pos;
const regelnName = Deno.args.includes("--regeln") ? Deno.args[Deno.args.indexOf("--regeln") + 1] : "EDGE";
const M = await import(`${ROOT}/supabase/functions/_shared/exam-mode.ts`), LA = await import(`${ROOT}/supabase/functions/_shared/lern-auswahl.ts`);
const REGELN = regelnName === "ALT" ? LA.REGELN_EDGE_ALT : LA.REGELN_EDGE;
const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, USER = Deno.env.get("MAX_USER_ID")!;
const nurLesen: typeof fetch = (input, init) => { const m = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase(); if (m !== "GET" && m !== "HEAD") return Promise.reject(new Error(`read-only: ${m}`)); return fetch(input, init); };
const db = createClient(U, K, { auth: { persistSession: false }, global: { fetch: nurLesen } });
const alle: { subtopic_id: string }[] = [];
for (let o = 0; ; o += 1000) { const { data } = await db.from("exam_units").select("subtopic_id").range(o, o + 999); if (!data?.length) break; alle.push(...data); }
const { data: topics } = await db.from("exam_syllabus_topics").select("subtopic_id,subject_code");
const fachOf = new Map((topics ?? []).map((t: any) => [t.subtopic_id, t.subject_code]));
let subs = [...new Set(alle.map((r) => r.subtopic_id))].sort().filter((s) => fachOf.has(s));
if (SHARD) { const [k, n] = SHARD.split("/").map(Number); subs = subs.filter((_, i) => i % n === k); }
/** question-list lines: «- [Quelle] …» + their indented detail lines */
const listen = (t: string) => { const out: string[] = []; let cur: string | null = null;
  for (const l of t.split("\n")) { if (/^- \[/.test(l)) { if (cur) out.push(cur); cur = l; } else if (cur !== null && /^ {2,}\S/.test(l)) cur += "\n" + l; else { if (cur) out.push(cur); cur = null; } }
  if (cur) out.push(cur); return out; };
const rows: any[] = [];
for (const sub of subs) {
  const fach = fachOf.get(sub);
  const r: any = { sub, fach };
  const kinds = ["lernen", "pruefung", "gesamt", ...(sub.startsWith("vert-") ? ["vertiefung"] : [])];
  for (const kind of kinds) {
    let seed = 7; Math.random = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    try {
      const d = await M.buildExamDirective(db, USER, fach, { subtopicId: sub, kind, regelnEdge: REGELN });
      const voll = [d?.directive ?? "", ...((d?.lernplan ?? []) as any[]).map((p) => p.text ?? "")].join("\n");
      r[kind + "Adimlar"] = (voll.match(/"adimlar"/g) ?? []).length;
      r[kind + "JsonSkel"] = (voll.match(/Erwartete Punkte[^:\n]*: \{"soru"/g) ?? []).length;
      if (kind === "lernen") r.bloecke = ((d?.lernplan ?? []) as any[]).filter((p) => p.art === "pruefungsblock").map((p) => ({ text: p.text, quelleRef: p.quelleRef ?? null }));
      else r[kind + "Liste"] = listen(d?.directive ?? "");
      if (kind === "vertiefung") { r.vorbereitung = d?.pruefungsMaterial?.vorbereitung ?? null; r.keinMaterial = /Auf dem Bildschirm steht KEIN Material/.test(d?.directive ?? ""); }
      if (kind !== "lernen") r[kind + "Text"] = (d?.directive ?? "").length;
    } catch (e) { r[kind + "Fehler"] = String(e).slice(0, 200); }
  }
  rows.push(r);
}
await Deno.writeTextFile(OUT, JSON.stringify(rows));
console.log(`${OUT}: ${rows.length} subtopics`);
