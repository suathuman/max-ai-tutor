// MATERIALFRAGEN-IMPORT (2026-11-15, Pilot Biologie) — NUR EINFÜGEN, nie löschen, nie ändern.
// Quelle: uzh-prep data/max-materyal-sorular/max-materyal-import.json (tools/max-materyal-soru.js: Codex-Entwurf → Gemini-Blindrichter
// → Claude-Sprach-/Faktenprüfung → von Hand gelesen). Bewusst NICHT ~/.config/max/max-import-fragen.mjs: das löscht alte Zeilen derselben
// Quelle in den Themen. Hier: source muss 'material' sein; source_ref muss eine vorhandene exam_visuals-id sein (sonst kann MAX das Bild
// nicht zeigen → keine Materialfrage); gleiche (source_ref, question_de) schon vorhanden → übersprungen (Wiederholung sicher).
// exam-sync.mjs löscht nur eth_protocol/sbfi/sbfi_aufgabe/eth_written/oral_card/eth_subject — 'material' bleibt nachts unberührt.
// Prüfsumme aller ANDEREN Zeilen vor/nach dem Schreiben: muss gleich bleiben.
//   cd ~/max && node --env-file=apps/web/.env.local scripts/import-material-fragen.mjs <datei.json>            (Probelauf)
//   … --write                                                                                                  (schreiben)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
const require = createRequire(`${homedir()}/max/packages/db/package.json`);
const postgres = require("postgres");

const args = process.argv.slice(2);
const write = args.includes("--write");
const file = args.find((a) => !a.startsWith("--"));
if (!file) { console.error("Datei angeben."); process.exit(1); }
const sql = postgres(process.env.SUPABASE_DB_URL, { max: 1, prepare: false });
const pruef = async (tx) => (await tx`select count(*)::int n, md5(coalesce(string_agg(id::text || question_de || source || coalesce(subtopic_id,'') || expected_skeleton::text || followups::text || coalesce(meta::text,''), ',' order by id), '')) h from exam_questions where source <> 'material'`)[0];
try {
  const arr = JSON.parse(readFileSync(file, "utf8"));
  const subs = new Map((await sql`select subtopic_id, subject_code from exam_syllabus_topics`).map((r) => [r.subtopic_id, r.subject_code]));
  const vis = new Set((await sql`select id from exam_visuals where id = any(${arr.map((r) => r.source_ref ?? "")})`).map((r) => r.id));
  const vorhanden = new Set((await sql`select source_ref, question_de from exam_questions where source = 'material'`).map((r) => r.source_ref + "\u0001" + r.question_de));
  const rows = [], fehler = [], doppelt = [];
  arr.forEach((r, i) => {
    const wo = `#${i} ${r.subtopic_id}`;
    if (r.source !== "material") return fehler.push(`${wo}: source «${r.source}» (nur material)`);
    if (!r.question_de?.trim()) return fehler.push(`${wo}: question_de leer`);
    if (!subs.has(r.subtopic_id) || subs.get(r.subtopic_id) !== r.subject_code) return fehler.push(`${wo}: subtopic/subject passt nicht`);
    if (!vis.has(r.source_ref)) return fehler.push(`${wo}: Abbildung ${r.source_ref} fehlt in exam_visuals`);
    if (r.meta?.visual !== r.source_ref) return fehler.push(`${wo}: meta.visual ≠ source_ref`);
    if (!Array.isArray(r.expected_skeleton) || r.expected_skeleton.length < 3 || !Array.isArray(r.followups) || r.followups.length < 2) return fehler.push(`${wo}: Skelett/Nachfragen zu kurz`);
    if (vorhanden.has(r.source_ref + "\u0001" + r.question_de.trim())) return doppelt.push(wo);
    rows.push({ subject_code: r.subject_code, subtopic_id: r.subtopic_id, source: "material", question_de: r.question_de.trim(),
      expected_skeleton: sql.json(r.expected_skeleton), followups: sql.json(r.followups.slice(0, 3)), common_error: r.common_error ?? null,
      difficulty: [1, 2, 3].includes(r.difficulty) ? r.difficulty : null, year: null, source_ref: r.source_ref, meta: sql.json(r.meta) });
  });
  const vor = await pruef(sql);
  const matVor = (await sql`select count(*)::int n from exam_questions where source = 'material'`)[0].n;
  console.log(`Gültig: ${rows.length} neu · schon vorhanden: ${doppelt.length} · Fehler: ${fehler.length} · andere Zeilen: ${vor.n} (${vor.h}) · material bisher: ${matVor}`);
  for (const e of fehler) console.log("  ✗", e);
  if (!write) { console.log("PROBELAUF — nichts geschrieben. Zum Schreiben: --write."); process.exit(0); }
  if (fehler.length) { console.log("Abbruch: zuerst Fehler beheben (nichts halb geschrieben)."); process.exit(1); }
  await sql.begin(async (tx) => {
    if (rows.length) await tx`insert into exam_questions ${tx(rows, "subject_code", "subtopic_id", "source", "question_de", "expected_skeleton", "followups", "common_error", "difficulty", "year", "source_ref", "meta")}`;
    const nach = await pruef(tx);
    if (nach.n !== vor.n || nach.h !== vor.h) throw new Error(`andere Zeilen verändert (${vor.n}/${vor.h} → ${nach.n}/${nach.h}) — Rollback`);
  });
  const matNach = (await sql`select count(*)::int n from exam_questions where source = 'material'`)[0].n;
  console.log(`OK — ${rows.length} eingefügt · material ${matVor} → ${matNach} · andere Zeilen unverändert (${vor.n}, ${vor.h}).`);
} finally { await sql.end(); }
