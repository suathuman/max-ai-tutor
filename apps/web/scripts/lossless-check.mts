// KAYIPSIZLIK DENETİMİ (2026-10-11). Suat'ın kuralı: bütçe için hiçbir madde / PDF / Begriff / soru / kural
// kaybolamaz. MAX'ın masasında olmayan her şey material_abrufen (apps/web/lib/exam-material-search.ts) ile
// birebir ulaşılabilir olmalı. Bu script dört kaynak tablodan katmanlı rastgele paragraf örnekler, her biri için
// o paragrafın en ayırt edici 3 kelimesiyle arama yapar ve paragrafın sonuç sayfalarında birebir geçip
// geçmediğini ölçer. Bütçe değişikliği yalnız «ulaşılamayan: 0» iken yayına girer.
//
// Kullanım (apps/web içinden, DB adresi için):
//   cd apps/web && npx tsx --env-file=.env.local scripts/lossless-check.mts [örnek_sayısı=240] [seed=1]
import { sql } from "drizzle-orm";
import { getDb } from "@max/db";
import { searchMaterial, searchTokens } from "../lib/exam-material-search.ts";

const N = Number(process.argv[2] ?? 240);
let seed = Number(process.argv[3] ?? 1);
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const db = getDb();
// deno-lint-ignore no-explicit-any
const q = async (x: ReturnType<typeof sql>): Promise<any[]> => { const r = await db.execute(x); return ((r as { rows?: unknown[] }).rows ?? (r as unknown[])) as any[]; };
const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const SH = 5;
const shingles = (w: string[]) => { const o: string[] = []; for (let i = 0; i + SH <= w.length; i++) o.push(w.slice(i, i + SH).join(" ")); return o; };

const FACH = new Map((await q(sql`select subtopic_id, subject_code from exam_syllabus_topics`)).map((r) => [r.subtopic_id, r.subject_code]));
const fachOf = (sub: string) => FACH.get(sub) ?? "";

type Para = { src: string; fach: string; text: string; ctx?: string };
const paras: Para[] = [];
// Her paragraf komşularıyla birlikte tutulur: yalnız formülden oluşan paragrafı (matematik) bir insan da
// çevresindeki kelimelerle arar.
const split = (t: string | null) => {
  const all = String(t ?? "").split(/\n\s*\n/);
  return all.map((text, i) => ({ text, ctx: [all[i - 1], all[i + 1]].filter(Boolean).join(" ") })).filter((x) => words(x.text).length >= 12);
};

for (const u of await q(sql`select subtopic_id, inhalt, pruef_frage, erwartet from exam_units`))
  for (const t of [u.inhalt, u.pruef_frage, u.erwartet]) for (const p of split(t)) paras.push({ src: "exam_units", fach: fachOf(u.subtopic_id), text: p.text, ctx: p.ctx });
for (const c of await q(sql`select subtopic_id, full_content_de, definition_de, model_answer_de, trap from exam_concepts`))
  for (const t of [c.full_content_de, c.definition_de, c.model_answer_de, c.trap]) for (const p of split(t)) paras.push({ src: "exam_concepts", fach: fachOf(c.subtopic_id), text: p.text, ctx: p.ctx });
for (const m of await q(sql`select subject_code, content from exam_materials`))
  for (const p of split(m.content)) paras.push({ src: "exam_materials", fach: m.subject_code, text: p.text, ctx: p.ctx });
for (const qq of await q(sql`select subject_code, question_de, common_error from exam_questions`))
  for (const t of [qq.question_de, qq.common_error]) for (const p of split(t)) paras.push({ src: "exam_questions", fach: qq.subject_code, text: p.text, ctx: p.ctx });

// Belge sıklığı: en nadir kelimeler = bir insanın / MAX'ın o paragrafı arayacağı terimler.
const df = new Map<string, number>();
for (const p of paras) for (const w of new Set(words(p.text))) df.set(w, (df.get(w) ?? 0) + 1);

const bySrc = new Map<string, Para[]>();
for (const p of paras) (bySrc.get(p.src) ?? bySrc.set(p.src, []).get(p.src)!).push(p);
const sample: Para[] = [];
for (const list of bySrc.values()) for (let i = 0; i < Math.ceil(N / bySrc.size); i++) sample.push(list[Math.floor(rnd() * list.length)]);

let ok = 0, okEski = 0, kendiMetin = 0;
const miss: string[] = [];
const stat = new Map<string, { ok: number; n: number }>();
// Bir sorgunun bütün sayfalarında paragrafın ne kadarı birebir geçiyor.
const kapsam = async (query: string, p: Para) => {
  const target = shingles(words(p.text));
  // Bütün sayfalara bakılır — model sayfaları teil=2,3… ile isteyebiliyor.
  const first = await searchMaterial(query, p.fach, 1);
  const pages = [first.text];
  for (let t = 2; t <= Math.min(first.teile, 12); t++) pages.push((await searchMaterial(query, p.fach, t)).text);
  const have = new Set(shingles(words(pages.join("\n"))));
  return target.length ? target.filter((s) => have.has(s)).length / target.length : 1;
};
for (const p of sample) {
  const pick = (t: string) => [...new Set(words(t))].filter((w) => w.length >= 5 && /\p{L}/u.test(w) && searchTokens(w).length).sort((a, b) => ((df.get(a) ?? 1) - (df.get(b) ?? 1)));
  let cand = pick(p.text);
  const azKelime = cand.length < 3;
  if (azKelime) cand = [...cand, ...pick(p.ctx ?? "").filter((w) => !cand.includes(w))];
  const eskiSorgu = cand.slice(0, 3).join(" ");
  const eski = await kapsam(eskiSorgu, p);
  if (eski >= 0.9) okEski++;
  // KENDİ-METİN SORGUSU (2026-10-14, uzh-cb ile): ayırt edici ≥5 harfli kelimesi 3'ten az olan paragraf (çoğu formül)
  // komşu paragrafların YAYGIN kelimeleriyle aranıyordu — belirsiz sorgu, hedef sayfa 20'ye düşüyordu. Bir insan/MAX böyle
  // bir paragrafı kendi metniyle (formülüyle) arar: ilk ~40 karakter, ifade araması. Bu dal ayrı sayılır; eski sonuç da yazılır.
  let query = eskiSorgu, best = eski;
  if (azKelime && eski < 0.9) {
    const kendi = p.text.replace(/\s+/g, " ").trim().slice(0, 40).replace(/\s+\S*$/, "");
    if (kendi.length >= 12) { kendiMetin++; query = `«${kendi}» (kendi metni)`; best = await kapsam(kendi, p); }
  }
  const s = stat.get(p.src) ?? { ok: 0, n: 0 };
  s.n++;
  if (best >= 0.9) { ok++; s.ok++; } else if (miss.length < 25) miss.push(`${(best * 100).toFixed(0)}% [${p.src}/${p.fach}] q=«${query}» ${p.text.replace(/\s+/g, " ").slice(0, 110)}`);
  stat.set(p.src, s);
}
console.log(`Paragraf havuzu: ${paras.length}. Örnek: ${sample.length}. Ulaşılabilir (≥90% birebir): ${ok} — ULAŞILAMAYAN: ${sample.length - ok}`);
console.log(`  (eski ölçü, kendi-metin sorgusu olmadan: ULAŞILAMAYAN ${sample.length - okEski} · kendi-metin sorgusu kullanılan: ${kendiMetin})`);
for (const [k, v] of stat) console.log(`  ${k}: ${v.ok}/${v.n}`);
for (const m of miss) console.log("  ✗", m);
process.exit(sample.length - ok === 0 ? 0 : 1);
