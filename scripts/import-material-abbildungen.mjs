// MATERIAL-ABBILDUNGEN-IMPORT (2026-11-16) — NUR EINFÜGEN, nie löschen, nie ändern (kein upsert).
// Quelle: uzh-prep data/max-materyal-sorular/stumm/import-abbildungen.json (tools/max-materyal-stumm.js --birlestir):
// stumme Abbildungen für Materialfragen (SBFI-Ausschnitte als PNG-in-SVG, stumme SVG-Varianten).
// Regeln: id muss /^[0-9a-f-]{36}:[a-z0-9-]+$/ sein (sonst liefert apps/web /api/exam/visual 400); eine schon vorhandene id → Abbruch
// (nichts überschreiben); concept_id null (kein Cascade-Löschen, wenn exam-sync einen Begriff entfernt); svg ≤ 300 KB.
// exam-sync.mjs schreibt exam_visuals nur per upsert eigener Kennungen (':bau-n', ':beispiel-n') — ':sbfi-…'/':stumm-…' bleiben unberührt.
// Prüfsumme aller ANDEREN exam_visuals-Zeilen vor/nach dem Schreiben: muss gleich bleiben (sonst Rollback).
//   cd ~/max && node --env-file=apps/web/.env.local scripts/import-material-abbildungen.mjs <datei.json>          (Probelauf)
//   … --write                                                                                                    (schreiben)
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
const pruef = async (tx, neu) => (await tx`select count(*)::int n, md5(coalesce(string_agg(id || titel || md5(svg) || coalesce(concept_id::text,''), ',' order by id), '')) h from exam_visuals where not (id = any(${neu}))`)[0];
try {
  const arr = JSON.parse(readFileSync(file, "utf8"));
  const ids = arr.map((r) => r.id);
  const da = new Set((await sql`select id from exam_visuals where id = any(${ids})`).map((r) => r.id));
  const rows = [], fehler = [];
  arr.forEach((r, i) => {
    const wo = `#${i} ${r.id}`;
    if (!/^[0-9a-f-]{36}:[a-z0-9-]+$/.test(r.id ?? "")) return fehler.push(`${wo}: Kennung passt nicht zur Web-Route`);
    if (da.has(r.id)) return fehler.push(`${wo}: schon vorhanden — wird NICHT überschrieben`);
    if (ids.indexOf(r.id) !== i) return fehler.push(`${wo}: doppelt in der Datei`);
    if (!r.titel?.trim() || !r.svg?.startsWith("<svg")) return fehler.push(`${wo}: titel/svg fehlt`);
    if (Buffer.byteLength(r.svg) > 300 * 1024) return fehler.push(`${wo}: svg > 300 KB`);
    if (r.concept_id != null) return fehler.push(`${wo}: concept_id muss null sein`);
    rows.push({ id: r.id, concept_id: null, titel: r.titel.trim(), svg: r.svg });
  });
  const vor = await pruef(sql, ids);
  console.log(`Gültig: ${rows.length} neu · Fehler: ${fehler.length} · andere Abbildungen: ${vor.n} (${vor.h})`);
  for (const e of fehler) console.log("  ✗", e);
  if (!write) { console.log("PROBELAUF — nichts geschrieben. Zum Schreiben: --write."); process.exit(0); }
  if (fehler.length) { console.log("Abbruch: zuerst Fehler beheben (nichts halb geschrieben)."); process.exit(1); }
  await sql.begin(async (tx) => {
    if (rows.length) await tx`insert into exam_visuals ${tx(rows, "id", "concept_id", "titel", "svg")}`;
    const nach = await pruef(tx, ids);
    if (nach.n !== vor.n || nach.h !== vor.h) throw new Error(`andere Abbildungen verändert (${vor.n}/${vor.h} → ${nach.n}/${nach.h}) — Rollback`);
  });
  console.log(`OK — ${rows.length} eingefügt · andere Abbildungen unverändert (${vor.n}, ${vor.h}).`);
} finally { await sql.end(); }
