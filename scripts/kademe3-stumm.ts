// KADEME 3 item 7 — silent-figure CANDIDATES from exam_visuals «<concept>:sema» (GET only; nothing is written to the DB, nothing
// is released: `freigegeben` is NEVER written — every figure is approved one by one by the main session).
//   deno run -A --env-file=~/max/.env.local scripts/kademe3-stumm.ts [--konu a,b] [--out <dir>]
// Scope (default): the calendar's next subtopics (uzh-prep data/ders-pdf-takvimi.json) — per oral subject the latest produced paper
// (konu-pdf file exists) and the next planned one. Writes into uzh-prep data/max-stumm-kandidaten/ (new directory):
//   <name>.svg, <name>.svg.png (qlmanage -t), <name>.anahtar.json (the Lösung), _index.json (made / skipped with reason).
import { stumm } from "./kademe3-stumm-lib.ts";

const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const UZH = Deno.env.get("UZH_PREP_DIR") ?? "~/UZH/uzh-prep";
const arg = (n: string) => (Deno.args.includes(n) ? Deno.args[Deno.args.indexOf(n) + 1] : null);
const OUT = arg("--out") ?? `${UZH}/data/max-stumm-kandidaten`;
const get = async <T>(q: string): Promise<T[]> => { const r = await fetch(`${U}/rest/v1/${q}`, { method: "GET", headers: { apikey: K, Authorization: `Bearer ${K}` } }); if (!r.ok) throw new Error(`${q.slice(0, 80)} ${r.status}`); return r.json(); };

const heute = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" });
const plan = JSON.parse(Deno.readTextFileSync(`${UZH}/data/ders-pdf-takvimi.json`)).plan as { tarih: string; pdfId: string; ders: string; durum: string; konular?: string[] }[];
const kagit = (id: string) => { try { Deno.statSync(`${UZH}/data/konu-pdf/${id}.json`); return true; } catch { return false; } };
const ORAL = ["biologie", "chemie", "geographie", "geschichte", "wirtschaft"];
const auswahl: { ders: string; pdfId: string; tarih: string; rolle: string; konular: string[] }[] = [];
for (const d of ORAL) {
  const p = plan.filter((x) => x.ders === d && (x.konular ?? []).length).sort((a, b) => a.tarih.localeCompare(b.tarih));
  const offen = p.filter((x) => kagit(x.pdfId)).pop();
  const naechst = p.find((x) => !kagit(x.pdfId) && x.tarih >= (offen?.tarih ?? "0000"));
  if (offen) auswahl.push({ ders: d, pdfId: offen.pdfId, tarih: offen.tarih, rolle: "offener Kâğıt", konular: offen.konular! });
  if (naechst) auswahl.push({ ders: d, pdfId: naechst.pdfId, tarih: naechst.tarih, rolle: "nächster Kâğıt", konular: naechst.konular! });
}
const konuArg = arg("--konu");
const subs = konuArg ? konuArg.split(",") : [...new Set(auswahl.flatMap((a) => a.konular))];
const C = await get<{ id: string; subtopic_id: string; term_de: string }>(`exam_concepts?select=id,subtopic_id,term_de&subtopic_id=in.(${subs.map((s) => `"${s}"`).join(",")})&limit=2000`);
const V: { id: string; concept_id: string; titel: string; svg: string }[] = [];
for (let i = 0; i < C.length; i += 60) {
  const ids = C.slice(i, i + 60).map((c) => `"${c.id}:sema"`).join(",");
  V.push(...await get<{ id: string; concept_id: string; titel: string; svg: string }>(`exam_visuals?select=id,concept_id,titel,svg&id=in.(${ids})`));
}
Deno.mkdirSync(OUT, { recursive: true });
const cOf = new Map(C.map((c) => [c.id, c]));
const index = { _not: "KADEME 3 stumme Abbildung ADAYLARI — deterministik (scripts/kademe3-stumm-lib.ts): yalnız ilk tam genişlik ayırıcının üstü, başlık ve >4 kelimelik cümleler çıkarıldı, ≤4 kelimelik etiketler ①②③; anahtar ayrı dosyada (Lösung). freigegeben YAZILMADI — her şekil tek tek onaylanır. DB'ye yazılmadı.", _uretildi: new Date().toISOString(), heute, kapsam: auswahl, yapildi: [] as unknown[], atlandi: [] as unknown[], sekilYok: [] as string[] };
const hatSema = new Set(V.map((v) => v.concept_id));
for (const c of C) if (!hatSema.has(c.id)) index.sekilYok.push(`${c.subtopic_id} · ${c.term_de}`);
for (const v of V.sort((a, b) => a.id.localeCompare(b.id))) {
  const c = cOf.get(v.concept_id);
  const r = stumm(v.svg);
  const meta = { id: v.id, subtopic: c?.subtopic_id ?? null, term_de: c?.term_de ?? null, titel: v.titel };
  if (!r.ok) { index.atlandi.push({ ...meta, grund: r.grund }); continue; }
  const name = `${c?.subtopic_id ?? "x"}__${v.id.replace(/[^a-z0-9-]/gi, "_")}`;
  Deno.writeTextFileSync(`${OUT}/${name}.svg`, r.svg!);
  Deno.writeTextFileSync(`${OUT}/${name}.anahtar.json`, JSON.stringify({ ...meta, schluessel: r.schluessel, entfernt: r.entfernt, trennerY: r.trennerY, formen: r.formen, datenBleiben: r.daten, freigabe: "OFFEN — nur nach Einzelprüfung (ana oturum)" }, null, 1));
  const ql = await new Deno.Command("qlmanage", { args: ["-t", "-s", "900", "-o", OUT, `${OUT}/${name}.svg`], stdout: "null", stderr: "null" }).output();
  let png = false; try { Deno.statSync(`${OUT}/${name}.svg.png`); png = true; } catch { /* qlmanage failed */ }
  index.yapildi.push({ ...meta, datei: `${name}.svg`, png: png ? `${name}.svg.png` : null, qlmanage: ql.code, nummern: r.schluessel!.length, entferntSaetze: r.entfernt!.filter((e) => e.grund === "satz").length });
}
// files of an earlier run that this run did not make again (rule changed): NOT deleted (no file is ever removed) — listed so they are
// never approved by mistake
const aktuell = new Set((index.yapildi as { datei: string }[]).flatMap((x) => [x.datei, `${x.datei}.png`, x.datei.replace(/\.svg$/, ".anahtar.json")]));
(index as Record<string, unknown>).veraltet = [...Deno.readDirSync(OUT)].map((f) => f.name).filter((f) => f !== "_index.json" && !aktuell.has(f)).sort();
Deno.writeTextFileSync(`${OUT}/_index.json`, JSON.stringify(index, null, 1));
console.log(JSON.stringify({ konular: subs.length, kavram: C.length, sema: V.length, yapildi: index.yapildi.length, atlandi: index.atlandi.length, sekilYok: index.sekilYok.length, veraltet: ((index as Record<string, unknown>).veraltet as string[]).length, gruende: Object.entries((index.atlandi as { grund: string }[]).reduce((m: Record<string, number>, x) => { const k = x.grund.replace(/:.*$/, "").replace(/nur \d+/, "nur N"); m[k] = (m[k] ?? 0) + 1; return m; }, {})) }, null, 1));
