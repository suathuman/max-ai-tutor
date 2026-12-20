// DALGA 1 — evidence-free «unsicher» rows of exam_unit_progress: EXPORT, then (only with --apply) RELABEL to «offen». Never deletes.
// Suat 2026-12-01: «the 15 evidence-free unsicher rows will be exported (to the SSD) and then relabelled (never deleted)».
//
//   deno run --allow-net --allow-read --allow-write --allow-env scripts/dalga1-relabel.ts [--seit 2026-11-20] [--out <dir on the SSD>]
//        → DRY RUN (default): GET only. Writes the export + the relabel set + a rollback file into --out. Nothing is written to Supabase.
//   … --apply --bestaetigt <n>   → after the export, PATCH exactly those n rows (status unsicher → offen, notiz appended) — each PATCH
//        is guarded by «status = unsicher» so a row that changed meanwhile is left alone. Refuses when n ≠ the size of the set.
//
// Definition (FAZ-A 2026-12-01 §0.3, «içerik kanıtı yok»): an «unsicher» row touched since --seit whose unit has, across all Lernen
// sessions, NO content evidence — neither in the rows (lern-auswahl.inhaltBeleg: mit_hilfe, nicht_verstanden, Prüfer) nor in the
// screen markers of its Punkt (exam-assess.punktNummern for the numbers: «… abgeschlossen — unsicher … mit Hilfe», «Prüfer-…
// Punkt n — teilweise|falsch», «er versteht es nicht» inside the Punkt) — AND no content close: either no closing row at all, or
// closing rows that are only the Einstieg clock («spaeter» / «zeit»). Rows with a real closing «unsicher» are kept (they are a verdict).
import { inhaltBeleg, type ErgebnisZeile } from "../supabase/functions/_shared/lern-auswahl.ts";
import { punktNummern } from "../supabase/functions/_shared/exam-assess.ts";

const arg = (k: string) => { const i = Deno.args.indexOf(k); return i >= 0 ? Deno.args[i + 1] : undefined; };
const SEIT = arg("--seit") ?? "2026-11-20";
const APPLY = Deno.args.includes("--apply");
// --nur-kategorie: FAZ-A's count exactly (no closing row, or Einstieg-clock closes only) WITHOUT the evidence check — 15 on 01.12;
// default is with the evidence check (rows + screen markers), which keeps 4 of FAZ-A's 5 «spaeter only» rows (they show mit Hilfe /
// Prüfer teilweise / «versteht nicht»).
const NUR_KATEGORIE = Deno.args.includes("--nur-kategorie");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const OUT = arg("--out") ?? `/path/to/projects/uzh-prep-uretim/scratch/max-dalga1/relabel/${stamp}`;
const home = Deno.env.get("HOME")!;
const env: Record<string, string> = {};
for (const l of Deno.readTextFileSync(`${home}/max/.env.local`).split("\n")) { const m = /^([A-Z0-9_]+)=(.*)$/.exec(l.trim()); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }
const URL0 = env.SUPABASE_URL, KEY = env.SUPABASE_SERVICE_ROLE_KEY, USER = env.MAX_USER_ID;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const get = async <T>(q: string): Promise<T> => { const r = await fetch(`${URL0}/rest/v1/${q}`, { headers: H }); if (!r.ok) throw new Error(`${q}: ${r.status} ${await r.text()}`); return r.json(); };

type Sitzung = { id: string; started_at: string; exam_units: string[] | null; exam_punkte: string[] | null; exam_unit_results: ErgebnisZeile[] | null; realtime_transcript: string | null };
const progress = await get<{ unit_id: string; status: string; sitzt_am: string | null; gefestigt_am: string | null; versuche: number; zuletzt: string; notiz: string | null }[]>(
  `exam_unit_progress?select=unit_id,status,sitzt_am,gefestigt_am,versuche,zuletzt,notiz&user_id=eq.${USER}`);
const sessions = await get<Sitzung[]>(`sessions?select=id,started_at,exam_units:metrics->exam_units,exam_punkte:metrics->exam_punkte,exam_unit_results:metrics->exam_unit_results,realtime_transcript&user_id=eq.${USER}&metrics->>exam_kind=eq.lernen&order=started_at.desc`);
const unitIds = [...new Set(sessions.flatMap((s) => s.exam_units ?? []))];
const titel = new Map<string, string>();
for (let i = 0; i < unitIds.length; i += 150) {
  const part = unitIds.slice(i, i + 150).map((x) => `"${x}"`).join(",");
  for (const u of await get<{ id: string; titel: string }[]>(`exam_units?select=id,titel&id=in.(${encodeURIComponent(part)})`)) titel.set(u.id, u.titel);
}

/** Screen-marker evidence of a unit in one session (its Punkt numbers via punktNummern, as the report reads them). */
function markerBeleg(s: Sitzung, unitId: string): string[] {
  const units = (s.exam_units ?? []).map((id) => ({ id, titel: titel.get(id) ?? "" }));
  const i = units.findIndex((u) => u.id === unitId); if (i < 0) return [];
  const tr = String(s.realtime_transcript ?? "").replace(/\s+/g, " ");
  const nrs = punktNummern(units, { kind: "lernen", punkte: s.exam_punkte, results: s.exam_unit_results ?? [], transcript: tr })?.[i] ?? [i + 1];
  const out: string[] = [];
  for (const n of nrs) {
    if (new RegExp(`\\[Bildschirm: Punkt ${n} abgeschlossen — (?:unsicher|offen)[^\\]]*mit Hilfe`).test(tr)) out.push(`${s.id.slice(0, 8)} P${n}: abgeschlossen … mit Hilfe`);
    const p = new RegExp(`\\[Bildschirm: Prüfer-(?:Check|Kontrolle beim Abschluss) Punkt ${n} — (teilweise|falsch)`).exec(tr); if (p) out.push(`${s.id.slice(0, 8)} P${n}: Prüfer ${p[1]}`);
    // «er versteht es nicht» inside this Punkt's segment(s)
    for (const m of tr.matchAll(new RegExp(`\\[Bildschirm: Punkt ${n} von \\d+ — [^\\]]*\\]`, "g"))) {
      const ab = m.index! + m[0].length; const bis = tr.indexOf("[Bildschirm: Punkt ", ab + 1);
      const seg = tr.slice(ab, bis < 0 ? undefined : bis);
      if (/\[Bildschirm: er versteht es nicht/.test(seg)) { out.push(`${s.id.slice(0, 8)} P${n}: er versteht es nicht`); break; }
    }
  }
  return out;
}

const set: Record<string, unknown>[] = [], behalten: Record<string, unknown>[] = [];
for (const p of progress.filter((x) => x.status === "unsicher" && x.zuletzt >= SEIT)) {
  const rows = sessions.flatMap((s) => (s.exam_unit_results ?? []).filter((r) => r?.unitId === p.unit_id).map((r) => ({ ...r, sitzung: s.id.slice(0, 8) })));
  const zu = rows.filter((r) => r.status === "sitzt" || r.status === "unsicher" || r.status === "offen");
  const nurUhr = zu.length > 0 && zu.every((r) => r.grund === "spaeter" || r.grund === "zeit" || r.zeit === true);
  const art = zu.length === 0 ? "kein_abschluss" : nurUhr ? "nur_spaeter" : "abschluss";
  const zeilenBeleg = inhaltBeleg(rows);
  const marken = sessions.flatMap((s) => markerBeleg(s, p.unit_id));
  const eintrag = { unit_id: p.unit_id, titel: titel.get(p.unit_id) ?? null, zuletzt: p.zuletzt, versuche: p.versuche, notiz: p.notiz, art, zeilenBeleg, markerBeleg: marken,
    zeilen: rows.map((r) => `${r.sitzung} nr${r.nr ?? "?"} ${r.status}${r.grund ? ` ${r.grund}` : ""}`) };
  if (art !== "abschluss" && (NUR_KATEGORIE || (!zeilenBeleg && !marken.length))) set.push(eintrag); else behalten.push(eintrag);
}

Deno.mkdirSync(OUT, { recursive: true });
Deno.writeTextFileSync(`${OUT}/exam_unit_progress-alle.json`, JSON.stringify(progress, null, 1)); // every row, before anything
Deno.writeTextFileSync(`${OUT}/relabel-set.json`, JSON.stringify({ seit: SEIT, modus: NUR_KATEGORIE ? "nur-kategorie (FAZ-A)" : "mit Beleg-Prüfung", anzahl: set.length, set, behalten }, null, 1));
// rollback: the exact old values of the set (status + notiz) — restore with PATCH …&status=eq.offen
Deno.writeTextFileSync(`${OUT}/rueckgaengig.json`, JSON.stringify(set.map((x) => ({ unit_id: x.unit_id, status: "unsicher", notiz: x.notiz })), null, 1));
const notizNeu = (alt: unknown) => `${alt ? `${alt} | ` : ""}dalga1-relabel ${new Date().toISOString().slice(0, 10)}: unsicher→offen (kein Inhaltsbeleg)`;
Deno.writeTextFileSync(`${OUT}/plan.sql`, set.map((x) => `update exam_unit_progress set status = 'offen', notiz = ${JSON.stringify(notizNeu(x.notiz)).replace(/'/g, "''").replace(/^"|"$/g, "'")} where user_id = '${USER}' and unit_id = '${x.unit_id}' and status = 'unsicher';`).join("\n") + "\n");

const kurz = (x: Record<string, unknown>) => `${String(x.unit_id).slice(0, 8)}:${String(x.unit_id).split(":")[1]} [${x.art}] ${x.titel ?? ""} — ${(x.zeilen as string[]).join("; ") || "keine Zeile"}`;
console.log(`unsicher seit ${SEIT}: ${set.length + behalten.length} · relabel-Satz (kein Beleg): ${set.length} · behalten: ${behalten.length}`);
for (const x of set) console.log("  RELABEL", kurz(x));
for (const x of behalten.filter((b) => b.art !== "abschluss")) console.log("  BEHALTEN (Beleg)", kurz(x), "·", (x.markerBeleg as string[]).join(" | ") || "Zeilen-Beleg");
console.log(`export: ${OUT}`);

if (APPLY) {
  const n = Number(arg("--bestaetigt"));
  if (n !== set.length) { console.error(`--apply verweigert: --bestaetigt ${arg("--bestaetigt")} ≠ ${set.length}`); Deno.exit(2); }
  for (const x of set) {
    const r = await fetch(`${URL0}/rest/v1/exam_unit_progress?user_id=eq.${USER}&unit_id=eq.${encodeURIComponent(String(x.unit_id))}&status=eq.unsicher`, {
      method: "PATCH", headers: { ...H, "content-type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ status: "offen", notiz: notizNeu(x.notiz) }) });
    console.log("PATCH", String(x.unit_id).slice(0, 20), r.status, (await r.json() as unknown[]).length);
  }
} else console.log("DRY RUN — nichts geschrieben (Supabase unverändert). --apply --bestaetigt <n> schreibt.");
