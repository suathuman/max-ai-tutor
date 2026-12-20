// DALGA 1 — LOCAL dryRun-equivalent: runs THIS tree's buildExamDirective (exam-mode.ts) against the live database through a client
// whose every write is blocked (insert/update/upsert/delete/rpc throw), once with REGELN_EDGE_VOR_DALGA1 and once with REGELN_EDGE.
// buildExamDirective itself has no write and no model call; the block makes that a guarantee here. Prints Punkt 1 (opening), the
// Grundlage Punkte, the block question source and the new LernPunkt fields (langMin, leiter). No model, no Supabase write.
//   deno run --allow-net --allow-read --allow-env scripts/dalga1-dryrun-lokal.ts chemie:chem-atom2-01 chemie:chem-stoff-02 …
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildExamDirective } from "../supabase/functions/_shared/exam-mode.ts";
import { istTuerkisch } from "../supabase/functions/_shared/sprach-rein.ts";
import { REGELN_EDGE, REGELN_EDGE_VOR_DALGA1 } from "../supabase/functions/_shared/lern-auswahl.ts";

const env: Record<string, string> = {};
for (const l of Deno.readTextFileSync(`${Deno.env.get("HOME")}/max/.env.local`).split("\n")) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l.trim()); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const echt = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const SCHREIBEN = new Set(["insert", "update", "upsert", "delete"]);
/* --relabel <relabel-set.json>: SIMULATES the relabel (unsicher → offen) on every exam_unit_progress read — nothing is written. */
const ri = Deno.args.indexOf("--relabel");
const RELABEL = new Set<string>(ri >= 0 ? (JSON.parse(Deno.readTextFileSync(Deno.args[ri + 1])).set as { unit_id: string }[]).map((x) => x.unit_id) : []);
// deno-lint-ignore no-explicit-any
const umetikett = (q: any): any => new Proxy(q, { get(o, m) {
  if (SCHREIBEN.has(String(m))) throw new Error(`dalga1-dryrun: ${String(m)} blocked`);
  // deno-lint-ignore no-explicit-any
  if (m === "then") return (ok: any, err: any) => o.then((r: any) => ok(r?.data ? { ...r, data: r.data.map((x: any) => RELABEL.has(x.unit_id) && x.status === "unsicher" ? { ...x, status: "offen" } : x) } : r), err);
  const v = (o as never)[m]; return typeof v === "function" ? (...a: unknown[]) => { const z = (v as (...a: unknown[]) => unknown).apply(o, a); return z && typeof z === "object" ? umetikett(z) : z; } : v;
} });
// deno-lint-ignore no-explicit-any
const nurLesen: any = new Proxy(echt, { get(o, k) {
  if (k === "rpc") return () => { throw new Error("dalga1-dryrun: rpc blocked"); };
  if (k === "from") return (t: string) => t === "exam_unit_progress" && RELABEL.size ? umetikett(o.from(t)) : new Proxy(o.from(t), { get(q, m) { if (SCHREIBEN.has(String(m))) throw new Error(`dalga1-dryrun: ${String(m)} on ${t} blocked`); const v = (q as never)[m]; return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(q) : v; } });
  // deno-lint-ignore no-explicit-any
  const v = (o as any)[k]; return typeof v === "function" ? v.bind(o) : v;
} });
const vorher = (await echt.from("sessions").select("id").order("started_at", { ascending: false }).limit(1)).data?.[0]?.id;
const ziele = Deno.args.filter((a, i) => a.includes(":") && Deno.args[i - 1] !== "--relabel");
const nurNeu = Deno.args.includes("--nur-neu");
const ki = Deno.args.indexOf("--kind"); const KIND = (ki >= 0 ? Deno.args[ki + 1] : "lernen") as "lernen" | "pruefung";
// --tr-scan classification: INHALT blocks are the printed paper (Turkish halves/aids stay by design: counted as «aid», never a hit); everything else a Punkt prints (titles, PRÜFFRAGE, ERWARTET, EINSTIEG, simulation)
// is a hit. System-prompt Turkish outside the Punkte is counted by category (weak-point label, SBFI «Erwartete Punkte», the Turkish rules block C/D, dossier TIPP/FALLE lines).
const ENDE = /^(?:KORREKTUR ZUM INHALT|MUSTER-LANGANTWORT|TR \(KI|PRÜFFRAGE|PRÜFUNGSFRAGE|ERWARTET|KERNPUNKTE|BEGRIFF-DOSSIER|NICHT STELLEN|ERSTE FRAGE|AUF SEINEM BILDSCHIRM|PUNKT \d+ VON|### Punkt)/;
// «nur für dich» notes (dossier Falle/Definition…, KERNPUNKTE, SBFI «Erwartete Punkte» whose only source is the Turkish solution) are material for MAX, not speech
const NOTE = /^(?:Falle|Definition|Musterantwort|Formel|Häufiger Fehler|KERNPUNKTE|ERWARTET|KORREKTUR|Antwort|TIPP|Erwartete Punkte)/;
function trScan(text: string) { let inh = false; const hits: string[] = []; let aid = 0, notes = 0;
  for (const z of text.split("\n")) { if (z.trim() === "INHALT:") { inh = true; continue; } if (inh && ENDE.test(z)) inh = false;
    if (/^TR \(KI-generiert/.test(z) || !istTuerkisch(z)) continue;
    if (inh) aid++; else if (NOTE.test(z.trim())) notes++; else hits.push(z.slice(0, 140)); }
  return { hits, aid, notes }; }
function sysScan(directive: string, own: Set<string>) { const c = { weakLabel: 0, sbfiErwartet: 0, regelnBlock: 0, dossierTipp: 0, sonst: 0 }; let inR = false;
  for (const z of directive.split("\n")) { if (/^## C\. /.test(z)) inR = true; else if (inR && /^## (?!D\.)/.test(z)) inR = false; if (own.has(z) || !istTuerkisch(z)) continue;
    if (/MAX sorusu/i.test(z)) c.weakLabel++; else if (/^\s*Erwartete Punkte:|^ERWARTET \(nur für dich\):/.test(z)) c.sbfiErwartet++; else if (inR) c.regelnBlock++; else if (/^(?:TIPP \(TR\)|DIE FALLE)/.test(z)) c.dossierTipp++; else c.sonst++; }
  return c; }
for (const a of ziele) {
  const [fach, st] = a.split(":");
  for (const [name, regeln] of ([["vor DALGA 1", REGELN_EDGE_VOR_DALGA1], ["DALGA 1", REGELN_EDGE]] as const).filter((x) => !nurNeu || x[1] === REGELN_EDGE)) {
    const d = await buildExamDirective(nurLesen, env.MAX_USER_ID, fach, { subtopicId: st, kind: KIND, regelnEdge: regeln });
    const lp = d?.lernplan ?? [];
    const kurz = (p: (typeof lp)[number]) => `${p.unitId.slice(0, 8)}:${p.art}${p.rolle === "grundlage" ? "*G" : ""}`;
    const block = lp.filter((p) => p.art === "pruefungsblock").map((p) => `${(/PRÜFUNGSFRAGE \(([^)]{0,60})/.exec(p.text)?.[1] ?? "—")}${p.quelleRef ? ` [${p.quelleRef}]` : ""}: ${(/PRÜFUNGSFRAGE \([^)]*\)[^:]*:\s*([^\n]{0,70})/.exec(p.text)?.[1] ?? "")}`);
    console.log(`${st} · ${name}: ${lp.map(kurz).join(" ")}`);
    console.log(`   Grundlage: ${lp.filter((p) => p.rolle === "grundlage").map(kurz).join(" ") || "—"} · langMin: ${lp.filter((p) => p.langMin).map((p) => `${kurz(p)}=${p.langMin}`).join(" ") || "—"} · leiter: ${lp.filter((p) => p.leiter?.length).map((p) => `${kurz(p)}(${p.leiter!.length}, III ${p.leiter!.filter((x) => x.afb === "III").length})`).join(" ") || "—"} · punkte: ${d?.punkte?.length ?? "—"}`);
    for (const b of block) console.log(`   Block: ${b}`);
    // --punkt1: full text of Punkt 1 (the opening with EINSTIEG). --tr-scan: Turkish detector over every line of every Punkt text (hits are printed; 0 expected; the «TR (KI-generiert …)» line is the sanctioned Turkish aid for the second «verstehe nicht» and is skipped).
    if (Deno.args.includes("--punkt1")) console.log(`   ---- PUNKT 1 TEXT ----\n${lp[0]?.text ?? "(none)"}\n   ---- END ----`);
    if (Deno.args.includes("--tr-scan")) {
      const texte = lp.map((p) => `${p.titel}\n${p.text}`); if (d?.pruefungssimulation) texte.push(d.pruefungssimulation);
      if (KIND !== "lernen") texte.push((d?.directive ?? "").split("\n").filter((z) => /^(?:### Punkt|PRÜFFRAGE|PRÜFUNGSFRAGE|ERWARTET|ERSTE FRAGE|PRÜFUNGSSIMULATION —)/.test(z)).join("\n"));
      const r = texte.map(trScan); const treffer = r.flatMap((x) => x.hits);
      console.log(`   TR-HITS (${KIND}): ${treffer.length} · INHALT-TR-Hilfe (by design): ${r.reduce((a, x) => a + x.aid, 0)} · nur-für-dich-Notizen: ${r.reduce((a, x) => a + x.notes, 0)} · Systemprompt: ${JSON.stringify(sysScan(d?.directive ?? "", new Set(lp.flatMap((p) => p.text.split("\n")))))}${treffer.length ? "\n     " + treffer.slice(0, 12).join("\n     ") : ""}`);
    }
    if (RELABEL.size) for (const id of RELABEL) if (id.startsWith(`${st === "" ? "§" : ""}`) || true) { const imPlan = lp.some((p) => p.unitId === id); const eigen = (d?.unitIds ?? []).includes(id); if (imPlan || eigen) console.log(`   relabel ${id.slice(0, 8)}:${id.split(":")[1]} → im Plan heute: ${imPlan ? "ja" : "nein"}`); }
    if (Deno.args.includes("--iii")) {
      // D3 check: packet ladder with an unasked III on a TEACHING Punkt (not vor) — the tp3 line or a FRAGENLEITER in a teaching Punkt
      const lehr = lp.filter((p) => p.art !== "vor" && p.art !== "pruefungsblock" && p.rolle !== "grundlage");
      const iiiLehr = lehr.filter((p) => /PRÜFFRAGE[^\n]*\[[^\]]+:[ct]\d+:[qt]\d+\]|^- \[[^\]]+\] AFB III/m.test(p.text));
      console.log(`   Paket: ${d?.tagespaketKeys?.join(",") || "—"} · III auf Lehr-Punkt: ${iiiLehr.map(kurz).join(" ") || "—"} · leiter-Feld III: ${lp.flatMap((p) => p.leiter ?? []).filter((x) => x.afb === "III").length}`);
    }
  }
}
const nachher = (await echt.from("sessions").select("id").order("started_at", { ascending: false }).limit(1)).data?.[0]?.id;
console.log(`last session id unchanged: ${vorher === nachher} (${String(vorher).slice(0, 8)})`);
