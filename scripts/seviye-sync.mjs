// UZH-PREP NOT TAHMİNİ → MAX (2026-10-24). uzh-prep tools/max-seviye.js her oturumdan ~5 dk sonra
// data/max-seviye-ozet.json'u yeniden yazar: {"stand","subtopics":{"<st>":{tahmin, aralik:[a,b], guven,
// fuer6:{lernen,pruefung,dk}, eksik:[K..], yapilacak:[TR], maddeler:[...]}}}. Bu betik dosyayı OLDUĞU GİBİ
// exam_knowledge 'uzh-prep-seviye' satırına yükler; MAX /exam/[subject] konu satırında gösterir.
//
//   cd ~/max && /usr/local/bin/node --env-file=.env.local scripts/seviye-sync.mjs [--dry-run]
//
// İdempotent (tek anahtara upsert), başka tabloya dokunmaz. Etkileşimsiz, cron/launchd için.
// ÇIKIŞ KODU (sessiz hata yok): 0 = yüklendi/aynıydı · 1 = dosya bozuk / biçim yanlış / yazılamadı · 2 = ortam ya da dosya yok.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const zaman = new Date().toISOString();
const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dosya = join(process.env.UZH_PREP_DIR ?? "~/UZH/uzh-prep", "data/max-seviye-ozet.json");
const dry = process.argv.includes("--dry-run");
const hata = (kod, m) => { console.error(`${zaman} seviye-sync: HATA — ${m}`); process.exit(kod); };

if (!url || !key) hata(2, "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY yok (--env-file=.env.local?)");
if (!existsSync(dosya)) hata(2, `dosya yok: ${dosya}`);

let content, j;
try { content = readFileSync(dosya, "utf8"); j = JSON.parse(content); } catch (e) { hata(1, `JSON okunamadı: ${String(e).slice(0, 80)}`); }
const subs = j?.subtopics && typeof j.subtopics === "object" ? Object.entries(j.subtopics) : null;
if (!j?.stand || !subs) hata(1, "biçim yanlış: stand ve subtopics gerekli");
const bozuk = subs.filter(([, v]) => !(typeof v?.tahmin === "number" && Array.isArray(v?.aralik) && v.aralik.length === 2)).map(([k]) => k);
if (bozuk.length) hata(1, `tahmin/aralik eksik: ${bozuk.slice(0, 5).join(", ")}`);

const db = createClient(url, key, { auth: { persistSession: false } });
const { data: alt } = await db.from("exam_knowledge").select("content").eq("key", "uzh-prep-seviye").maybeSingle();
if (alt?.content === content) { console.log(`${zaman} seviye-sync: değişmedi (${subs.length} konu, stand ${j.stand})`); process.exit(0); }
if (!dry) {
  const { error } = await db.from("exam_knowledge").upsert({ key: "uzh-prep-seviye", content, updated_at: zaman }, { onConflict: "key" });
  if (error) hata(1, `yazılamadı: ${error.message}`);
}
console.log(`${zaman} seviye-sync: ${subs.length} konu ${dry ? "(kuru)" : "yüklendi"} · stand ${j.stand}`);
