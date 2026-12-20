#!/usr/bin/env node
// MAX GECE DIŞA AKTARIMI (2026-10-17, Suat: «Google hesabımızı kapatırsa diye elinde hemen her şeyi tekrar kurabileceğimiz
// veri hep sende de MAX terminalinde de olsun»). Supabase'in BÜTÜN tabloları (birimler, ilerleme, oturumlar + dökümler,
// prognoz, zayıf noktalar, exam_knowledge: korrektur/langantwort/Begriff kartları …) + depolama dizini + repo (talimatlar,
// edge functions, şema, betikler) → ~/max-yedek/<tarih>/. Anahtar ve .env ASLA girmez. Son 7 gün tutulur.
// Geri kurulum: REBUILD.md. Çalıştır: node scripts/max-export.mjs   (launchd ch.max.export her gece 03:00)
import { mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, statSync, existsSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { gzipSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
// .env.local'dan yalnız URL + service role okunur (yazdırılmaz)
const env = Object.fromEntries(readFileSync(join(REPO, "apps/web/.env.local"), "utf8").split("\n")
  .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^["']|["']$/g, "")]));
const U = env.NEXT_PUBLIC_SUPABASE_URL, K = env.SUPABASE_SERVICE_ROLE_KEY;
if (!U || !K) { console.error("Supabase URL/service key yok"); process.exit(1); }
const h = { apikey: K, Authorization: `Bearer ${K}` };
const KOK = process.env.MAX_YEDEK_DIR ?? join(homedir(), "max-yedek");
const tarih = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
const OUT = join(KOK, tarih);
mkdirSync(join(OUT, "db"), { recursive: true });

const manifest = { tarih, olusturuldu: new Date().toISOString(), supabase: U.replace(/^https:\/\//, ""), tablolar: {}, hatalar: [] };
const tables = Object.keys((await (await fetch(`${U}/rest/v1/`, { headers: h })).json()).paths)
  .filter((p) => p !== "/" && !p.startsWith("/rpc")).map((p) => p.slice(1)).sort();
for (const t of tables) {
  try {
    const rows = [];
    /* exam_concepts satırları ≤30k karakter tam metin taşıyor: 1000'lik sayfa «statement timeout» (11-04, 11-15) → 100'lük sayfa, kimliğe göre sıralı (2026-11-15) */
    const SAYFA = t === "exam_concepts" || t === "exam_materials" ? 100 : 1000, sira = t === "exam_concepts" || t === "exam_materials" ? "&order=id.asc" : "";
    for (let o = 0; ; o += SAYFA) {
      const r = await fetch(`${U}/rest/v1/${t}?select=*${sira}&offset=${o}&limit=${SAYFA}`, { headers: h });
      if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 120)}`);
      const b = await r.json(); rows.push(...b); if (b.length < SAYFA) break;
    }
    writeFileSync(join(OUT, "db", `${t}.json.gz`), gzipSync(JSON.stringify(rows)));
    manifest.tablolar[t] = rows.length;
  } catch (e) { manifest.hatalar.push(`${t}: ${String(e).slice(0, 160)}`); }
}
// depolama: dizin (ad, boyut) — ses kayıtları büyük; dökümler sessions'ta. MAX_YEDEK_SES=1 ile dosyalar da iner.
const storage = {};
for (const b of (await (await fetch(`${U}/storage/v1/bucket`, { headers: h })).json()).map((x) => x.id)) {
  const list = async (prefix) => {
    const r = await (await fetch(`${U}/storage/v1/object/list/${b}`, { method: "POST", headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({ prefix, limit: 1000 }) })).json();
    const out = [];
    for (const o of r ?? []) { const p = prefix ? `${prefix}/${o.name}` : o.name; if (o.id === null) out.push(...await list(p)); else out.push({ p, size: o.metadata?.size ?? 0 }); }
    return out;
  };
  try { storage[b] = await list(""); } catch (e) { manifest.hatalar.push(`storage ${b}: ${String(e).slice(0, 120)}`); }
  if (process.env.MAX_YEDEK_SES === "1") for (const f of storage[b] ?? []) {
    const r = await fetch(`${U}/storage/v1/object/${b}/${f.p}`, { headers: h }); if (!r.ok) continue;
    const dst = join(OUT, "storage", b, f.p); mkdirSync(dirname(dst), { recursive: true }); writeFileSync(dst, Buffer.from(await r.arrayBuffer()));
  }
}
writeFileSync(join(OUT, "storage-index.json"), JSON.stringify(storage, null, 1));
// repo: talimatlar, edge functions, şema, betikler, uygulama — .env*, anahtarlar, node_modules, derleme çıktısı HARİÇ
execFileSync("tar", ["-czf", join(OUT, "repo.tar.gz"), "--exclude=node_modules", "--exclude=.next", "--exclude=.env*", "--exclude=*.key",
  "--exclude=.backups", "--exclude=.git", "--exclude=.turbo", "--exclude=dist", "-C", dirname(REPO), REPO.split("/").pop()]);
if (existsSync(join(REPO, "REBUILD.md"))) copyFileSync(join(REPO, "REBUILD.md"), join(OUT, "REBUILD.md"));
const boyut = (p) => statSync(p).isDirectory() ? readdirSync(p).reduce((a, x) => a + boyut(join(p, x)), 0) : statSync(p).size;
manifest.boyutMB = +(boyut(OUT) / 1e6).toFixed(1);
writeFileSync(join(OUT, "MANIFEST.json"), JSON.stringify(manifest, null, 1));
// son 7 gün
for (const d of readdirSync(KOK).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().slice(0, -7)) rmSync(join(KOK, d), { recursive: true, force: true });
console.log(`MAX dışa aktarım: ${OUT} · ${Object.keys(manifest.tablolar).length} tablo · ${Object.values(manifest.tablolar).reduce((a, b) => a + b, 0)} satır · ${manifest.boyutMB} MB${manifest.hatalar.length ? ` · HATA ${manifest.hatalar.length}: ${manifest.hatalar.join(" | ")}` : ""}`);
