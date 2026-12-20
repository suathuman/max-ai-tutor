// Kullanıcı isteği (2026-09-04): "sana her dersten çalıştığım konuları
// atacağım" — sözlü prova materyalini besleyen araç. Tek seferlik bir
// import değil, TEKRAR TEKRAR çalıştırılacak bir boru hattı olduğu için
// script hâline getirildi (aynı konu tekrar gönderilirse üzerine yazar).
//
// Kullanım:
//   pnpm exam:material <ders-kodu> "<Konu>" <dosya.pdf|dosya.txt> ["Başlık"]
//   pnpm exam:material --list
//
// Örnek:
//   pnpm exam:material geografie "Plattentektonik" ~/Downloads/Platten.pdf
//
// PDF metni pdftotext (poppler) ile çıkarılıyor. Kurulu değilse:
//   brew install poppler
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const USER_ID = process.env.MAX_USER_ID;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!USER_ID || !SUPABASE_URL || !SERVICE_KEY) {
  console.error("MAX_USER_ID, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY gerekli (node --env-file=.env.local ...)");
  process.exit(1);
}

// Diğer scriptlerle aynı konvansiyon (bkz. scripts/rls-leak-test.mjs) —
// yeni bir postgres bağımlılığı eklemiyoruz.
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

function extractText(path) {
  if (!existsSync(path)) {
    console.error(`Dosya bulunamadı: ${path}`);
    process.exit(1);
  }
  if (!path.toLowerCase().endsWith(".pdf")) return readFileSync(path, "utf-8");
  const out = join(tmpdir(), `exam-material-${randomUUID()}.txt`);
  try {
    execFileSync("pdftotext", ["-enc", "UTF-8", path, out], { stdio: "pipe" });
  } catch {
    console.error("pdftotext çalıştırılamadı. Kurulum: brew install poppler");
    process.exit(1);
  }
  return normalizeSpaced(readFileSync(out, "utf-8"));
}

// ARALIKLI BAŞLIK HARFLERİ (2026-10-14, kayıpsızlık denetimi). uzh-prep PDF'lerinin büyük harfli başlık fontu
// harf aralıklı; pdftotext bunu «B E I S P I E L» diye çıkarıyor — arama hiçbir kelimeyi bulamıyordu (29 materyalde
// 2 895 dizi). Yalnız BÜYÜK HARFLİ, en az 3 tek harfli dizi birleştirilir; harf atılmaz.
export function normalizeSpaced(text) {
  return text.replace(/(?<![\p{L}\p{N}])(?:\p{Lu}{1,2} ){3,}\p{Lu}{1,2}(?![\p{L}\p{N}])/gu,
    (m) => (m.split(" ").filter((t) => t.length === 1).length >= 3 ? m.replace(/ /g, "") : m));
}

// Materyalin kendi bölüm başlıkları. Kullanıcının PDF'leri "1. WAS IST
// PLATTENTEKTONIK? — ..." / "3. AUFBAU DER ERDE ..." kalıbını kullanıyor;
// bunlar sözlüde alt konu seçimi için kullanılıyor (Max hangi bölümden
// soracağını buradan seçiyor). Bulunamazsa boş liste — sorun değil, o
// zaman Max tüm metinden seçer.
function detectSections(text) {
  const seen = new Set();
  const sections = [];

  // Kullanıcının PDF şablonu (chem-atom-01, math-geo-07) başlıkları
  // numarasız yazıp sıra numarasını AYRI BİR SATIRA koyuyor:
  //     Kern-Hülle-Modell (Rutherford)
  //     1
  //     Çekirdek–kabuk modeli
  // Bu kalıp yakalanmazsa bu dokümanlarda hiç bölüm çıkmıyordu (ve
  // alıştırma soruları yanlışlıkla başlık sanılıyordu).
  // pdftotext bu blokların arasına boş satır koyuyor, o yüzden komşu
  // satır değil "önceki/sonraki DOLU satır" aranıyor.
  const lines = text.split("\n").map((l) => l.trim());
  const prevNonEmpty = (i) => { for (let k = i - 1; k >= 0 && i - k < 4; k--) if (lines[k]) return lines[k]; return ""; };
  const nextNonEmpty = (i) => { for (let k = i + 1; k < lines.length && k - i < 4; k++) if (lines[k]) return lines[k]; return ""; };
  for (let i = 1; i < lines.length - 1; i++) {
    if (!/^\d{1,2}$/.test(lines[i])) continue;
    const title = prevNonEmpty(i);
    if (!title || title.length < 6 || title.length > 90) continue;
    if (/[?.:]$/.test(title) || /^\d/.test(title)) continue;
    if (!/^[A-ZÄÖÜ]/.test(title)) continue;
    if (!nextNonEmpty(i)) continue; // numaradan sonra içerik gelmeli
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    sections.push({ n: Number(lines[i]), title });
  }
  if (sections.length >= 3) return sections.slice(0, 30);

  // Kalıp bulunamadıysa klasik "1. Başlık" biçimine düş.
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const m = line.match(/^(\d{1,2})\.\s+([A-ZÄÖÜ][^\n]{6,90})$/);
    if (!m) continue;
    // Alıştırma soruları da "1. Wie viele Protonen …?" kalıbına uyuyor ve
    // bölüm başlığı sanılıyordu (kullanıcının kimya/matematik PDF'lerinde
    // tam bu oldu). Gerçek başlık soru işaretiyle ya da noktayla bitmez ve
    // tırnak/iki nokta içermez.
    if (/[?.:]$/.test(m[2]) || /["'«»]/.test(m[2])) continue;
    const title = m[2].replace(/\s+/g, " ").trim();
    // İçindekiler ile gövde başlığı aynı bölümü farklı yazıyor ("Antrieb der
    // Plattenbewegung (Konvektion…)" vs "ANTRIEB DER PLATTENBEWEGUNG") —
    // ilk üç kelimeyle tekilleştir, aksi halde liste ikişer ikişer çıkıyor.
    const key = title.toLowerCase().split(/[\s(:—-]+/).filter(Boolean).slice(0, 3).join(" ");
    if (seen.has(key)) continue;
    seen.add(key);
    sections.push({ n: Number(m[1]), title });
  }
  return sections.slice(0, 30);
}

// pdftotext sayfa altbilgilerini ve sayfa numaralarını da döküyor —
// tekrar eden altbilgi satırları prompt'ta boşuna yer kaplıyor.
function cleanup(text) {
  // Google Dokümanlar'dan gelen PDF'ler her satıra sıfır-genişlikli boşluk
  // (U+200B) serpiştiriyor — temizlenmezse başlık tespiti hiçbir şey
  // bulamıyor (Menschenrechte PDF'inde 0 bölüm çıkmasının sebebi buydu).
  text = text.replace(/[\u200B-\u200D\uFEFF]/g, "");
  const lines = text.split("\n");
  const freq = new Map();
  for (const l of lines) {
    const t = l.trim();
    if (t.length > 12 && t.length < 120) freq.set(t, (freq.get(t) ?? 0) + 1);
  }
  const boilerplate = new Set([...freq].filter(([, n]) => n >= 4).map(([t]) => t));
  return lines
    .filter((l) => {
      const t = l.trim();
      if (!t) return true;
      if (boilerplate.has(t)) return false;
      if (/^—\s*\d+\s*—$/.test(t)) return false; // "— 3 —" sayfa numarası
      return true;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function list() {
  const { data: subjects } = await db
    .from("exam_subjects")
    .select("code, name_de, exam_format, priority")
    .order("sort_order");
  const { data: rows } = await db
    .from("exam_materials")
    .select("subject_code, topic, content, sections")
    .eq("user_id", USER_ID);
  const materials = (rows ?? []).map((m) => ({
    subject_code: m.subject_code,
    topic: m.topic,
    chars: m.content.length,
    secs: (m.sections ?? []).length,
  }));
  console.log("\nDERSLER:");
  for (const s of subjects ?? []) {
    const mine = materials.filter((m) => m.subject_code === s.code);
    console.log(
      `  ${s.code.padEnd(18)} ${s.name_de.padEnd(22)} ${s.exam_format.padEnd(13)} öncelik ${s.priority}  ` +
        `${mine.length} materyal`,
    );
    for (const m of mine) console.log(`      · ${m.topic}  (${m.chars} krkt, ${m.secs} bölüm)`);
  }
  console.log();
}

const args = process.argv.slice(2);
if (args[0] === "--list" || args.length === 0) {
  await list();
  process.exit(0);
}

const [subjectCode, topic, filePath, titleArg] = args;
if (!subjectCode || !topic || !filePath) {
  console.error('Kullanım: pnpm exam:material <ders-kodu> "<Konu>" <dosya> ["Başlık"]');
  process.exit(1);
}

const { data: subject } = await db
  .from("exam_subjects")
  .select("code, name_de")
  .eq("code", subjectCode)
  .maybeSingle();
if (!subject) {
  const { data: all } = await db.from("exam_subjects").select("code").order("sort_order");
  console.error(`Bilinmeyen ders: ${subjectCode}\nGeçerli kodlar: ${(all ?? []).map((r) => r.code).join(", ")}`);
  process.exit(1);
}

const content = cleanup(extractText(filePath));
if (content.length < 200) {
  console.error(`Çıkarılan metin çok kısa (${content.length} krkt) — PDF taranmış görüntü olabilir.`);
  process.exit(1);
}
const sections = detectSections(content);

const { error } = await db.from("exam_materials").upsert(
  {
    user_id: USER_ID,
    subject_code: subjectCode,
    topic,
    title: titleArg ?? topic,
    source_file: filePath.split("/").pop() ?? null,
    content,
    sections,
    created_at: new Date().toISOString(),
  },
  { onConflict: "user_id,subject_code,topic" },
);
if (error) {
  console.error("Kaydedilemedi:", error.message);
  process.exit(1);
}

console.log(`✓ ${subject.name_de} / ${topic}`);
console.log(`  ${content.length} karakter, ${sections.length} bölüm`);
for (const s of sections.slice(0, 12)) console.log(`    ${String(s.n).padStart(2)}. ${s.title}`);
if (sections.length > 12) console.log(`    … +${sections.length - 12} bölüm daha`);
