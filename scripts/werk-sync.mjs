// WERK-DOSSIER → MAX (2026-10-24, biçim wd-1 — uzh-prep ile kararlaştırıldı). Etkileşimsiz, cron/launchd için.
//   data/werk-dossier/<slug>.json        → exam_knowledge 'werk-dossier:<slug>'
//   data/werk-metin/<slug>.chunks.json   → exam_knowledge 'werk-text:<slug>:<abschnitt_id>:<teil>' (yalnız urheberrecht = "frei";
//                                          >12k bölüm birden çok parça: teil 1..teile. Senkronda olmayan eski werk-text satırları silinir)
//   data/werk-lesestand.json (varsa) ya da data/werkliste-sayfa-imi.json (son im) → exam_knowledge 'werk-lesestand'
//
//   cd ~/max && /usr/local/bin/node --env-file=.env.local scripts/werk-sync.mjs [--dry-run] [--nur-lesestand]
//
// «_» ile başlayan dosyalar (_durum.json) dossier değil. İdempotent (upsert), yalnız bu anahtarlar. Silinen dossier MAX'ta kalır.
// ÇIKIŞ KODU (sessiz hata yok): 0 = hepsi yazıldı · 1 = en az bir dosya reddedildi/yazılamadı (sebep stderr) · 2 = ortam/klasör yok.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const zaman = new Date().toISOString();
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const UZH = process.env.UZH_PREP_DIR ?? "~/UZH/uzh-prep";
const DRY = process.argv.includes("--dry-run"), NUR_LESE = process.argv.includes("--nur-lesestand");
const hata = (kod, m) => { console.error(`${zaman} werk-sync: HATA — ${m}`); process.exit(kod); };
if (!url || !key) hata(2, "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY yok (--env-file=.env.local?)");
const db = createClient(url, key, { auth: { persistSession: false } });
const lies = (p) => JSON.parse(readFileSync(p, "utf8"));
const rows = [], red = [], textSlugs = new Set();

/** wd-1 doğrulaması — MAX'ın okuduğu alanlar ve sayfa sıralaması (spoiler sınırı buna dayanıyor). */
function pruefe(d, f) {
  const e = [];
  if (d.version !== "wd-1") e.push("version ≠ wd-1");
  for (const k of ["slug", "eser", "dil"]) if (!d[k]) e.push(`${k} yok`);
  if (!["frei", "geschuetzt"].includes(d.urheberrecht)) e.push("urheberrecht frei|geschuetzt değil");
  if (!d.kurz || typeof d.kurz !== "object") e.push("kurz yok");
  if (!Array.isArray(d.abschnitte) || !d.abschnitte.length) e.push("abschnitte yok");
  let vor = -Infinity;
  for (const a of d.abschnitte ?? []) {
    if (!a.id || !Number.isFinite(a.von_seite) || !Number.isFinite(a.bis_seite)) { e.push(`abschnitt ${a.id ?? "?"}: id/von_seite/bis_seite`); continue; }
    if (a.von_seite > a.bis_seite || a.von_seite < vor) e.push(`abschnitt ${a.id}: Seiten nicht aufsteigend`);
    vor = a.von_seite;
  }
  for (const q of d.kurz?.pruefungsfragen ?? []) if (!q.id || !q.frage || !Number.isFinite(q.bis_seite)) e.push(`kurz.pruefungsfragen ${q.id ?? "?"}: id/frage/bis_seite`);
  if (JSON.stringify(d.kurz ?? {}).length > 9000) e.push(`kurz zu lang (${JSON.stringify(d.kurz).length} > 9000)`);
  return e.length ? `${f}: ${e.slice(0, 4).join("; ")}` : null;
}

if (!NUR_LESE) {
  const dir = join(UZH, "data/werk-dossier");
  if (!existsSync(dir)) hata(2, `klasör yok: ${dir}`);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json") && !x.startsWith("_"))) {
    try {
      const d = lies(join(dir, f));
      const p = pruefe(d, f);
      if (p) { red.push(p); continue; }
      rows.push({ key: `werk-dossier:${d.slug}`, content: JSON.stringify(d) });
      const tf = join(UZH, "data/werk-metin", `${d.slug}.chunks.json`);
      if (d.urheberrecht === "frei" && existsSync(tf)) {
        const ids = new Set(d.abschnitte.map((a) => a.id)), gesehen = new Set();
        textSlugs.add(d.slug);
        for (const c of lies(tf)) {
          const teil = c.teil ?? 1, teile = c.teile ?? 1, k = `werk-text:${d.slug}:${c.abschnitt_id}:${teil}`;
          if (!ids.has(c.abschnitt_id) || typeof c.text !== "string" || c.text.length > 12000) { red.push(`${d.slug}.chunks: ${c.abschnitt_id} unbekannt oder >12k`); continue; }
          if (!Number.isInteger(teil) || !Number.isInteger(teile) || teil < 1 || teil > teile || gesehen.has(k)) { red.push(`${d.slug}.chunks: ${c.abschnitt_id} teil ${teil}/${teile} ungültig oder doppelt`); continue; }
          gesehen.add(k);
          rows.push({ key: k, content: JSON.stringify({ teil, teile, text: c.text }) });
        }
      } else if (d.urheberrecht !== "frei" && existsSync(tf)) red.push(`${d.slug}: geschützt, aber Volltext vorhanden — NICHT hochgeladen`);
    } catch (e) { red.push(`${f}: ${String(e).slice(0, 80)}`); }
  }
}

// Lesestand: uzh-prep'in hazırladığı dosya önce, yoksa sayfa imlerinin sonuncusu.
{
  const lp = join(UZH, "data/werk-lesestand.json"), ip = join(UZH, "data/werkliste-sayfa-imi.json");
  let ls = null;
  if (existsSync(lp)) ls = lies(lp);
  else if (existsSync(ip)) {
    ls = {};
    for (const [slug, v] of Object.entries(lies(ip).kitaplar ?? {})) {
      const im = (v.imler ?? []).slice(-1)[0], fertig = v.fertig === true || im?.fertig === true;
      if (im?.sayfa || fertig) ls[slug] = { seite: im?.sayfa ?? null, datum: im?.tarih, ...(fertig ? { fertig: true } : {}) };
    }
  }
  if (ls) rows.push({ key: "werk-lesestand", content: JSON.stringify(ls) });
  else red.push("Lesestand: weder werk-lesestand.json noch werkliste-sayfa-imi.json");
}

let yazildi = 0, geloescht = 0;
if (!DRY && rows.length) {
  const now = new Date().toISOString();
  for (let i = 0; i < rows.length; i += 50) {
    const { error } = await db.from("exam_knowledge").upsert(rows.slice(i, i + 50).map((r) => ({ ...r, updated_at: now })), { onConflict: "key" });
    if (error) { red.push(`upsert: ${error.message.slice(0, 80)}`); break; }
    yazildi += Math.min(50, rows.length - i);
  }
  // Eski biçim ('werk-text:<slug>:<id>' parçasız) ve artık olmayan parçalar: yalnız upsert hatasızsa, yalnız bu senkrondaki frei eserler.
  if (!red.some((r) => r.startsWith("upsert:"))) {
    const neu = new Set(rows.map((r) => r.key));
    for (const slug of textSlugs) {
      const { data, error } = await db.from("exam_knowledge").select("key").like("key", `werk-text:${slug}:%`);
      if (error) { red.push(`aufräumen ${slug}: ${error.message.slice(0, 60)}`); continue; }
      const alt = (data ?? []).map((r) => r.key).filter((k) => !neu.has(k));
      if (alt.length) { const { error: e2 } = await db.from("exam_knowledge").delete().in("key", alt); if (e2) red.push(`aufräumen ${slug}: ${e2.message.slice(0, 60)}`); else geloescht += alt.length; }
    }
  }
}
const n = (p) => rows.filter((r) => r.key.startsWith(p)).length;
const satir = `${zaman} werk-sync: ${n("werk-dossier:")} Dossier · ${n("werk-text:")} Textteile · Lesestand ${rows.some((r) => r.key === "werk-lesestand") ? "ja" : "nein"} · ${DRY ? "kuru" : `${yazildi} Zeilen geschrieben${geloescht ? `, ${geloescht} alte Textteile gelöscht` : ""}`}${red.length ? ` · REDDEDİLDİ: ${red.join(" | ")}` : ""}`;
if (red.length) { console.error(satir); process.exit(1); }
console.log(satir);
