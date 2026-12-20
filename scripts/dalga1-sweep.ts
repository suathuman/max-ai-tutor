// DALGA 1 — offline Grundlage sweep (no network, no model, no writes outside --out). Replays the edge's Grundlage selection for every
// subtopic of the FAZ-A dryRun sweep (01.12, 211 subtopics) on a read-only export, twice: the rule before DALGA 1 (calibrated against
// the recorded dryRun openings) and the DALGA 1 rule. Not replayed: the ÇK twin substitution (grundlageOhneAlteZwillinge — it needs the
// twin pairing; reported as the calibration difference) and everything after the Grundlage (own units, blocks).
//   deno run --allow-read --allow-write scripts/dalga1-sweep.ts --export <dir with sessions/progress/units/syllabus.json> --dry <dry-sweep.json> [--out <file>]
import { grundlageGrund, grundlageWahl, grundlageWahlBeleg, REGELN_EDGE, REGELN_EDGE_VOR_DALGA1, type SitzungKurz } from "../supabase/functions/_shared/lern-auswahl.ts";

const arg = (k: string) => { const i = Deno.args.indexOf(k); return i >= 0 ? Deno.args[i + 1] : undefined; };
const EX = arg("--export")!, DRY = arg("--dry")!, OUT = arg("--out");
const lies = <T>(f: string): T => JSON.parse(Deno.readTextFileSync(f));
type S = SitzungKurz & { id: string; started_at: string; duration_sec: number | null; exam_subject: string | null };
const sessions = lies<S[]>(`${EX}/sessions.json`).filter((s) => s.exam_kind === "lernen").sort((a, b) => b.started_at.localeCompare(a.started_at));
const progress = new Map(lies<{ unit_id: string; status: string }[]>(`${EX}/progress.json`).map((p) => [p.unit_id, p.status]));
const units = lies<{ id: string; concept_id: string; idx: number; art: string; phase: string; subtopic_id: string }[]>(`${EX}/units.json`);
const syl = lies<{ subtopic_id: string; subject_code: string; sort_order: number }[]>(`${EX}/syllabus.json`);
const dry = lies<{ st: string; fach: string; acilis?: { rolle: string; concept: string; art: string }; grundlage?: string[] }[]>(DRY);
const unsicher = units.filter((u) => progress.get(u.id) === "unsicher" && u.phase === "lernen");

const letzte = new Set(sessions.filter((s) => (s.duration_sec ?? 0) >= 300)[0]?.exam_units ?? []);
const zeilen: Record<string, unknown>[] = [];
for (const d of dry) {
  const s = syl.find((x) => x.subtopic_id === d.st);
  if (!s) { zeilen.push({ st: d.st, fach: d.fach, fehlt: "syllabus" }); continue; }
  const frueher = new Set(syl.filter((x) => x.subject_code === s.subject_code && x.sort_order < s.sort_order).map((x) => x.subtopic_id));
  const kand = unsicher.filter((u) => frueher.has(u.subtopic_id)).sort((a, b) => a.idx - b.idx || a.id.localeCompare(b.id));
  const fachS = sessions.filter((x) => x.exam_subject === s.subject_code && (x.duration_sec ?? 0) >= 300);
  const alt = grundlageWahl(kand, letzte, REGELN_EDGE_VOR_DALGA1);
  const neu = grundlageWahlBeleg(kand, fachS, REGELN_EDGE);
  const dryG = (d.grundlage ?? []).map((x) => x.split(":")[0]);
  zeilen.push({
    st: d.st, fach: s.subject_code, dryGrundlage: d.grundlage ?? [], altGrundlage: alt.map((u) => `${u.concept_id.slice(0, 8)}:${u.art}`),
    altGleichDry: (alt.length > 0) === (dryG.length > 0) && (alt[0]?.concept_id.slice(0, 8) ?? "") === (dryG[0] ?? ""),
    neuGrundlage: neu.map((u) => `${u.concept_id.slice(0, 8)}:${u.art}`),
    kandidatGruende: kand.map((u) => `${u.concept_id.slice(0, 8)}:${u.art}:${grundlageGrund(u, fachS)}`),
  });
}
const z = zeilen.filter((x) => !x.fehlt) as { st: string; fach: string; dryGrundlage: string[]; altGrundlage: string[]; altGleichDry: boolean; neuGrundlage: string[] }[];
const zaehl = (f: (x: typeof z[number]) => boolean, l = z) => l.filter(f).length;
const proFach = (k: "dryGrundlage" | "altGrundlage" | "neuGrundlage") => Object.fromEntries([...new Set(z.map((x) => x.fach))].map((f) => [f, zaehl((x) => x.fach === f && x[k].length > 0)]));
const konzepte = (k: "dryGrundlage" | "neuGrundlage") => { const m = new Map<string, number>(); for (const x of z) for (const g of x[k]) { const c = g.split(":")[0]; m.set(c, (m.get(c) ?? 0) + 1); } return Object.fromEntries([...m].sort((a, b) => b[1] - a[1])); };
const chem = z.filter((x) => x.fach === "chemie");
const bericht = {
  subtopics: z.length,
  dryRun_0112: { grundlageOeffnungen: zaehl((x) => x.dryGrundlage.length > 0), proFach: proFach("dryGrundlage"), konzepte: konzepte("dryGrundlage"),
    chemie: `${zaehl((x) => x.dryGrundlage.length > 0, chem)}/${chem.length}`, chemieEinstieg: zaehl((x) => x.dryGrundlage.some((g) => g.endsWith(":vor")), chem) },
  alt_replay: { grundlageOeffnungen: zaehl((x) => x.altGrundlage.length > 0), gleichDry: `${zaehl((x) => x.altGleichDry)}/${z.length}`, proFach: proFach("altGrundlage"),
    abweichungen: z.filter((x) => !x.altGleichDry).map((x) => `${x.st}: dry ${x.dryGrundlage.join() || "—"} / replay ${x.altGrundlage.join() || "—"}`) },
  neu_dalga1: { grundlageOeffnungen: zaehl((x) => x.neuGrundlage.length > 0), proFach: proFach("neuGrundlage"), konzepte: konzepte("neuGrundlage"),
    einstiegAlsGrundlage: zaehl((x) => x.neuGrundlage.some((g) => g.endsWith(":vor"))),
    chemie: `${zaehl((x) => x.neuGrundlage.length > 0, chem)}/${chem.length}`, chemieEinstieg: zaehl((x) => x.neuGrundlage.some((g) => g.endsWith(":vor")), chem) },
};
console.log(JSON.stringify(bericht, null, 1));
if (OUT) Deno.writeTextFileSync(OUT, JSON.stringify({ bericht, zeilen }, null, 1));
