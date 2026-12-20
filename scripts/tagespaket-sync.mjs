// TAGESPAKET → MAX (2026-10-23 exam-sync 4e; 2026-10-24 ayrı betik). uzh-prep tools/max-tagespaket.js, biçim tp-1
// (MAX-LERNEN-PRUEFUNGSBLOCK.md): data/max-gunluk-paket/<YYYY-MM-DD>/<subtopic_id>.json → exam_knowledge
// 'tagespaket:<subtopic_id>:<tarih>'. «_» ile başlayan dosyalar (_rapor.json) paket değil. Reddedilen (concept_id yok /
// AFB III yok / sürüm yanlış) yüklenmez — session-start bir önceki günün paketini alır (≤3 gün). Yalnız son 4 gün.
//
// İKİ KULLANIM:
//   1) exam-sync.mjs adım 4e: syncTagespaket({ db, uzh, dry }) içe aktarılır.
//   2) Tek başına (uzh-prep 06:10 launchd, etkileşimsiz):
//        cd ~/max && node --env-file=.env.local scripts/tagespaket-sync.mjs
//      Yalnız bu adım; idempotent (aynı anahtara upsert), başka tabloya dokunmaz.
//      ÇIKIŞ KODU (Suat 2026-10-24: «bidaha sakın hata olmasın» — cron'da sessiz hata yok):
//        0 = her paket yüklendi · 1 = en az bir paket reddedildi/yazılamadı · 2 = ortam eksik / klasör yok.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export async function syncTagespaket({ db, uzh, dry = false }) {
  const kok = join(uzh, "data/max-gunluk-paket");
  if (!existsSync(kok)) return { yuklenen: 0, red: [], klasorYok: true };
  let yuklenen = 0;
  const red = [];
  const sinir = new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 10);
  for (const gun of readdirSync(kok).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= sinir)) {
    for (const f of readdirSync(join(kok, gun)).filter((x) => x.endsWith(".json") && !x.startsWith("_"))) {
      try {
        const p = JSON.parse(readFileSync(join(kok, gun, f), "utf8"));
        const ok = p.version === "tp-1" && p.subtopic_id && Array.isArray(p.konzepte) && p.konzepte.length
          && p.konzepte.every((k) => k.concept_id && (k.fragenleiter ?? []).some((q) => q.afb === "III"));
        if (!ok) { red.push(`${gun}/${f}`); continue; }
        if (!dry) {
          const { error } = await db.from("exam_knowledge").upsert({ key: `tagespaket:${p.subtopic_id}:${gun}`, content: JSON.stringify(p), updated_at: new Date().toISOString() }, { onConflict: "key" });
          if (error) throw new Error(error.message);
        }
        yuklenen += 1;
      } catch (e) { red.push(`${gun}/${f}: ${String(e).slice(0, 60)}`); }
    }
  }
  return { yuklenen, red, klasorYok: false };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const uzh = process.env.UZH_PREP_DIR ?? "~/UZH/uzh-prep";
  const dry = process.argv.includes("--dry-run");
  const zaman = new Date().toISOString();
  if (!url || !key) { console.error(`${zaman} tagespaket-sync: HATA — SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY yok (--env-file=.env.local?)`); process.exit(2); }
  const { createClient } = await import("@supabase/supabase-js");
  const db = createClient(url, key, { auth: { persistSession: false } });
  const r = await syncTagespaket({ db, uzh, dry });
  if (r.klasorYok) { console.error(`${zaman} tagespaket-sync: HATA — klasör yok: ${join(uzh, "data/max-gunluk-paket")}`); process.exit(2); }
  const satir = `${zaman} tagespaket-sync: ${r.yuklenen} paket ${dry ? "(kuru)" : "yüklendi"}${r.red.length ? ` · REDDEDİLDİ: ${r.red.join(", ")}` : ""}`;
  if (r.red.length) { console.error(satir); process.exit(1); }
  console.log(satir);
}
