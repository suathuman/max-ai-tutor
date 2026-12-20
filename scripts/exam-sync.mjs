// Kullanıcı isteği (2026-09-06): UZH sözlü hazırlığı. uzh-prep'te hazır olan
// müfredat, kavram kartları, gerçek ETH sözlü protokolleri, resmî program
// maddeleri ve Werkliste MAX'a aktarılıyor.
//
// NEDEN KOPYALIYORUZ: MAX'ın Edge Function'ları Supabase'de çalışıyor ve
// kullanıcının diskini göremiyor. Dosyayı çalışma zamanında okumak mümkün
// değil, kopya zorunlu.
//
// KULLANICI HİÇBİR ŞEY YAZMAZ: konu-pdf sidecar'ları `konuId`, `ders`,
// `baslikDe` taşıyor. Yeni bir konu devretmek = PDF'i üret + argümansız
// `pnpm exam:sync`.
//
//   pnpm exam:sync              # değişenleri aktar
//   pnpm exam:sync --dry-run    # sayıları göster, HİÇBİR ŞEY yazma
//   pnpm exam:sync --force      # hash'e bakma, hepsini yeniden aktar
//   pnpm exam:sync --mit-tagespaket  # 4e günlük paketi de yükle (normalde yalnız uzh-prep denetim kapısı yükler)
//
// IDEMPOTENT ve EKLEYİCİ: doğal anahtara upsert eder, MAX'ın kendi ürettiği
// veriyi (notlar, kapsama, soru kullanımı) asla ezmez. uzh-prep'te silinen
// bir kayıt burada silinmez — yarım yazılmış bir JSON soru bankasını
// süpüremesin diye.
import { readFileSync, readdirSync, existsSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { syncTagespaket } from "./tagespaket-sync.mjs";

const USER_ID = process.env.MAX_USER_ID;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const UZH = process.env.UZH_PREP_DIR ?? "~/UZH/uzh-prep";
/** MAX deposunun kökü — kavram eşleme dosyası BURADA durur (uzh-prep salt okunur). */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

if (!USER_ID || !SUPABASE_URL || !SERVICE_KEY) {
  console.error("MAX_USER_ID, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY gerekli");
  process.exit(1);
}
if (!existsSync(UZH)) {
  console.error(`uzh-prep bulunamadı: ${UZH}  (UZH_PREP_DIR ile değiştirilebilir)`);
  process.exit(1);
}

const DRY = process.argv.includes("--dry-run");
const FORCE = process.argv.includes("--force");
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const read = (rel) => JSON.parse(readFileSync(join(UZH, rel), "utf-8"));
const hash = (rel) => createHash("sha256").update(readFileSync(join(UZH, rel))).digest("hex");
const say = (...a) => console.log(...a);

/** Değişmemiş kaynağı atla. --force veya --dry-run bunu devre dışı bırakır. */
async function unchanged(rel) {
  if (FORCE || DRY) return false;
  const { data } = await db.from("exam_sync_state").select("content_hash").eq("source_path", rel).maybeSingle();
  return data?.content_hash === hash(rel);
}
async function mark(rel, counts) {
  if (DRY) return;
  await db.from("exam_sync_state").upsert(
    { source_path: rel, content_hash: hash(rel), imported_at: new Date().toISOString(), row_counts: counts },
    { onConflict: "source_path" },
  );
}
/** Supabase upsert'i büyük dizilerde zaman aşımına uğrayabiliyor. */
async function upsertAll(table, rows, onConflict) {
  if (DRY || rows.length === 0) return;
  // exam_concepts satırları uzun tam metin taşıyor (≤30k karakter) — 400'lük parti zaman aşımına düşüyordu (2026-10-09).
  // exam_materials da tam metin taşıyor — 14.11 gecesi 400'lük partide «statement timeout» ile düştü (2026-11-15).
  // 2026-12-13: kavram başına ortalama ~90k karakter → 40'lık parti yine «statement timeout»; senkron park adımıyla
  // son idx adımı arasında öldü ve 560 kavram idx 200000+'da kaldı (kuru çalıştırma 560 «maddesi bulunamadı» dedi).
  // Parti 6; zaman aşımında parti yarıya bölünüp yeniden denenir (en küçük 1).
  const parti = table === "exam_concepts" || table === "exam_materials" ? 6 : 400;
  const yaz = async (dilim) => {
    const { error } = await db.from(table).upsert(dilim, { onConflict });
    if (!error) return;
    if (/timeout|canceling statement/i.test(error.message) && dilim.length > 1) {
      const y = Math.ceil(dilim.length / 2);
      await yaz(dilim.slice(0, y));
      await yaz(dilim.slice(y));
      return;
    }
    throw new Error(`${table}: ${error.message}`);
  };
  for (let i = 0; i < rows.length; i += parti) await yaz(rows.slice(i, i + parti));
}

/**
 * Soru satırının kimliği: kaynak + alt konu + kaynak dosya + metin (2026-10-11).
 * ÜRETİLEN = bu koşuda diskteki HERHANGİ bir kaynağın (değişmiş ya da değişmemiş
 * bütün kâğıtlar + eth_sozlu.json) ürettiği anahtarlar. Bir satır yalnız hiçbir
 * güncel kaynak onu artık üretmiyorsa silinir — aktarımın sırası ve hangi
 * dosyanın değiştiği sonucu etkilemez (bekçi: math-alg-10 19 → 18; çok konulu
 * kâğıt metinle BÜTÜN alt konulardan siliyordu, 6. adımın satırı gidiyordu).
 */
const qKey = (r) => [r.source, r.subtopic_id ?? "", r.source_ref ?? "", r.question_de].join("\u0001");
const URETILEN = new Set();
/** 2. adım bütün kâğıtları okuyup URETILEN'i doldurmadıysa başka kaynağın satırına dokunulmaz. */
let uretilenTam = false;

/**
 * `rows`u yazar: aynı metinli adaylardan (filter) bu partinin anahtarları ve artık
 * hiçbir kaynağın üretmediği bayat satırlar silinir, başka kaynağın ürettiği satır
 * KALIR (fazla kopyası silinir); sonra parti yeniden yazılır.
 */
async function syncQuestionRows(filter, rows) {
  if (DRY || rows.length === 0) return;
  const mine = new Map(rows.map((r) => [qKey(r), r]));
  const want = new Set(rows.map((r) => r.question_de));
  const data = await fetchAll("exam_questions", "id, source, subtopic_id, source_ref, question_de", (q) => {
    const base = q.eq("subject_code", filter.subject).in("source", filter.sources);
    return filter.subtopic === undefined ? base : base.eq("subtopic_id", filter.subtopic);
  });
  const kept = new Set(); const ids = [];
  for (const r of data.filter((x) => want.has(x.question_de))) {
    const k = qKey(r);
    if (mine.has(k) || (uretilenTam && !URETILEN.has(k)) || kept.has(k)) ids.push(r.id); else kept.add(k);
  }
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await db.from("exam_questions").delete().in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`exam_questions silinemedi: ${error.message}`);
  }
  await upsertAll("exam_questions", [...mine.values()]);
}

/* B4 (KADEME 2, 2026-11-20; uzh-prep documents/max-oneri/exam-sync-cozum-katmani.patch'in KIRPMASIZ hâli — KARAR 3: TAM metin).
   Gerçek sınav sorusunun kâğıttaki çözüm katmanı (Gesucht, Gegeben, Teilaufgaben, adımlar, Ergebnis, mündliche Antwort) MAX'a
   meta.loesung olarak gider; edge YALNIZ odak kavramın Prüfungsblock sorusunda okur (lern-auswahl.loesungZeile) — öteki soru
   listelerine girmez. Yalnız kâğıtta VAR olan Almanca alanlar; çözümü olmayan soruya iskelet yazılmaz (boş dizi → meta yok). */
const tamText = (t) => String(t ?? "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
export function loesungsSkelett(q) {
  const sc = q.soruCozumleme ?? {}, out = [];
  if (sc.neIsteniyorDe) out.push("Gesucht: " + tamText(sc.neIsteniyorDe));
  if ((sc.verilenler ?? []).length) out.push("Gegeben: " + tamText(sc.verilenler.join("; ")));
  if ((sc.aranan ?? []).length) out.push("Teilaufgaben: " + tamText(sc.aranan.join("; ")));
  const ad = Array.isArray(q.adimlar) ? q.adimlar : Array.isArray(q.cozum) ? q.cozum : [];
  ad.forEach((a, k) => {
    if (typeof a === "string") { if (a.trim() && !/[ışğİ]/.test(a)) out.push(`${k + 1}. ${tamText(a)}`); return; }
    const t = [a.basligiDe && !/^Schritt\s*\d+$/i.test(a.basligiDe) ? a.basligiDe + ":" : "", a.neDe ?? a.de ?? "", a.hesap ? "— " + a.hesap : ""].filter(Boolean).join(" ");
    if (t.trim()) out.push(`${k + 1}. ${tamText(t)}`);
  });
  if (typeof q.sonuc === "string" && q.sonuc.trim()) out.push("Ergebnis: " + tamText(q.sonuc));
  const ma = q.muendlicheAntwort; const mt = typeof ma === "string" ? ma : ma?.de;
  if (typeof mt === "string" && mt.trim()) out.push("Mündliche Antwort: " + tamText(mt));
  return out;
}
/** SBFI-Archiv (2f) çözümü (exam_tasks_v2 cozum: soru/adimlar/sonuc/yontem/tuzak) — TAM, soru metni hariç; Türkçe açıklama
 *  kâğıdın kendi dilidir ve korunur (MAX için, «nur für dich»). expected_skeleton'daki JSON (12 000'de kesik) yerine. */
export function aufgabeLoesung(cozum) {
  if (!cozum || typeof cozum !== "object") return [];
  const out = [];
  for (const [k, a] of (Array.isArray(cozum.adimlar) ? cozum.adimlar : []).entries()) {
    const t = [a?.basligiDe ?? a?.baslik ?? "", a?.neDe ?? a?.ne ?? "", a?.neden ? `(${a.neden})` : "", a?.hesap ? `— ${a.hesap}` : ""].filter(Boolean).join(" ");
    if (tamText(t)) out.push(`${k + 1}. ${tamText(t)}`);
  }
  for (const [lab, v] of [["Ergebnis", cozum.sonuc], ["Methode", cozum.yontem], ["Falle", cozum.tuzak]]) {
    const t = typeof v === "string" ? v : v ? JSON.stringify(v) : ""; if (tamText(t)) out.push(`${lab}: ${tamText(t)}`);
  }
  return out;
}

/** Bir kâğıdın ETH/SBFI soru satırları (2. adım). */
function kagitSorulari(f, j, subject, singleTarget) {
  const qTopic = singleTarget;
  const eth = (j.ethSozlu?.konuya ?? []).filter((q) => q?.soru).map((q) => ({
    subject_code: subject, subtopic_id: qTopic, source: "eth_protocol",
    question_de: q.soru, year: q.yil ?? null, source_ref: q.kaynak ?? null,
    meta: {}, // Kademe 2: sbfi satırları artık meta taşıyor; aynı upsert'te (…eth, …sbfi) eksik anahtar NULL olur, sütun NOT NULL
  }));
  const pdfId = f.replace(/\.json$/, "");
  const sbfi = (j.sinavSorulari ?? []).map((q, i) => ({ q, i })).filter(({ q }) => q?.soruMetni).map(({ q, i }) => ({
    subject_code: subject, subtopic_id: qTopic ?? soruKonu(pdfId, i, q.soruMetni), source: "sbfi",
    question_de: q.soruMetni, source_ref: q.id ?? null,
    meta: ((l) => (l.length ? { loesung: l } : {}))(loesungsSkelett(q)), // önceki satırlar meta = {} (2026-11-20 ölçüldü: 408/408)
  }));
  return { eth, sbfi };
}

/** eth_sozlu.json → satırlar (6. adım). known = müfredattaki alt konu kimlikleri. */
function ethSozluSatirlari(j, known) {
  const rows = []; let linked = 0;
  for (const r of j.kayitlar ?? []) {
    const subject = mapSubject(r.ders);
    if (!subject) continue;
    // soruKonulari[i] o sorunun bağlandığı konu id'leri (çoğu boş).
    const topicsFor = Array.isArray(r.soruKonulari) ? r.soruKonulari : [];
    (r.sorular ?? []).forEach((q, i) => {
      if (!q) return;
      const cand = (topicsFor[i] ?? []).find((t) => known.has(t)) ?? null;
      if (cand) linked++;
      rows.push({
        subject_code: subject,
        subtopic_id: cand,
        // Konuya bağlanamayan ETH kaydı DERSE ait genel izlenim sayılır;
        // birebir soru olarak sorulmaz, yalnız jürinin tonunu verir.
        source: cand ? "eth_protocol" : "eth_subject",
        question_de: q,
        year: r.yil ?? null,
        source_ref: r.kaynakDosya ?? r.id ?? null,
      });
    });
  }
  return { rows, linked };
}

/** PostgREST varsayılan olarak 1000 satır döndürüyor — sayfa sayfa oku. */
async function fetchAll(table, select, filter = (q) => q) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(db.from(table).select(select)).range(from, from + 999);
    if (error) throw new Error(`${table} okunamadı: ${error.message}`);
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/**
 * Kavramları KİMLİKLERİNİ KORUYARAK yazar (2026-10-08).
 *
 * exam_concept_coverage (notlar, tekrar tarihi) concept_id'ye bağlı. Eskiden
 * kavramlar (subtopic_id, idx) üzerinden upsert ediliyordu: uzh-prep'e yeni
 * bir kâğıt eklenince idx'ler kayıyor, satır id'si aynı kalıp İÇERİĞİ başka
 * bir kavramla değişiyordu — yani "Enzyme"nin notu "Proteine"ye yapışıyordu.
 * Artık bir kavram (alt konu + terim) ile tanınıyor: aynı kavram aynı satırda
 * kalıyor, yalnız idx'i güncelleniyor. Kaybolan kavram siliniyor (ilerlemesi
 * de — kavram yoksa ilerlemesinin anlamı yok).
 *
 * (subtopic_id, idx) benzersiz; iki satırın idx'ini takas etmek tek adımda
 * çakışır. O yüzden önce bütün yazılacak satırlar PARK idx'ine (≥100000)
 * alınıyor, sonra gerçek idx'lerine.
 */
/** Bir kâğıt maddesinden öğrenme birimleri (2026-10-09). Hiçbir alt başlık/Begriff dışarıda kalmasın diye
 *  kâğıdın her bölümü ayrı birim olur; soru varyasyonları «pruefung» fazında. Yapı değişirse ölçü:
 *  uzh-prep tools/check-max-kopru.js (L — birim kapsamı). */
function buildUnits(c, m, ek = null) {
  const ART_KURZ = { vor: "Einstieg", begriff: "Begriff", schritt: "Erklärung", vergleich: "Vergleich", beispiel: "Beispiel", falle: "Falle" }; // içeride: uzh-prep bu işlevi metinden ayıklayıp çalıştırıyor
  const clean = (t) => String(t ?? "").replace(/\*\*/g, "").replace(/\s+\n/g, "\n").trim();
  const cut = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "") + " …" : t);
  const op = (q) => { const t = String(q).toLowerCase();
    return /vergleich|unterschied|gemeinsam/.test(t) ? "vergleichen" : /warum|weshalb|begründ|wieso/.test(t) ? "begruenden"
      : /berechn|bestimm|geben sie .* an|wie viele|ermittel|rechn/.test(t) ? "anwenden" : /beurteil|bewert|diskutier|stellung/.test(t) ? "beurteilen"
      : /was (ist|versteht|bedeutet)|definier|nennen sie/.test(t) ? "definieren" : "erklaeren"; };
  const units = [], visuals = [];
  let idx = 0;
  // EKSİKSİZLİK (2026-10-10): bir kaynak nesnenin birim metnine girmemiş BÜTÜN Almanca yapraklarını ekler
  // (çözüm adımları, neden, iskelet, not, hesap…). Türkçe yaprak (anahtar …Tr/tr ya da Türkçe harf) ve
  // meta (kaynak, svg, bağlantı, puan) atlanır. Ölçü: scratchpad kapsam/olc.mjs — her Almanca cümle bir birimde mi.
  const ATLA = /^(tr|.*Tr|svg|sema|videolar|alistirmaLinkleri|url|link|kaynak|id|tip|puan|no|sayfa|seviye|kisisel|olcu)$/;
  // cizim (2026-10-18, uzh-cb): {svg, baslik, aciklama} — svg zaten «svg» anahtarı/«<svg» ile atlanır; Almanca baslik ve
  // aciklama (Prüfung'da çizim tekniği: «So skizzierst du…») birime girer. Türkçe aciklama [ışğİ] süzgecinde kalır.
  const yaprak = (o, k = "", out = []) => { if (typeof o === "string") { if (!ATLA.test(k) && o.trim() && !o.startsWith("<svg") && !/[ışğİ]/.test(o) && !/^https?:/.test(o)) out.push(clean(o)); }
    else if (typeof o === "number") { if (!ATLA.test(k)) out.push(String(o)); }
    else if (Array.isArray(o)) o.forEach((x) => yaprak(x, k, out)); else if (o && typeof o === "object") for (const [kk, v] of Object.entries(o)) if (!ATLA.test(kk)) yaprak(v, kk, out); return out; };
  const nrm = (t) => String(t).replace(/[«»"„“”*]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const rest = (o, body) => { const b = nrm(body); const r = []; for (const y of yaprak(o)) { const n = nrm(y); if (n.length < 3 || b.includes(n.slice(0, 60)) || r.some((x) => nrm(x).includes(n.slice(0, 60)))) continue; r.push(y); } return r.length ? `\n${r.join("\n")}` : ""; };
  // KARARLI KİMLİK (2026-10-09, gözden geçirme): kimlik SIRA numarasından değil içerikten (terim, adımın ilk
  // cümlesi, görev no, soru metni) türer — kâğıda adım eklenince öteki birimlerin ilerlemesi başka içeriğe kaymaz.
  // Aynı kavramda çakışırsa «~2» eki.
  const fp = (p, t) => `${p}-${createHash("sha1").update(clean(String(t ?? "")).toLowerCase()).digest("hex").slice(0, 8)}`;
  const kullanilan = new Set();
  const add = (key0, u) => { let key = key0, n = 2; while (kullanilan.has(key)) key = `${key0}~${n++}`; kullanilan.add(key); return units.push({ id: `${c.id}:${key}`, concept_id: c.id, subtopic_id: c.subtopic_id, idx: idx++, phase: "lernen", pruef_frage: null, erwartet: null, operator: null, visual_id: null, ...u, inhalt: cut(clean(u.inhalt), 14000) }); };
  const term = String(m.terimDe ?? c.term_de);
  if (m.sema && String(m.sema).startsWith("<svg")) visuals.push({ id: `${c.id}:sema`, concept_id: c.id, titel: term, svg: m.sema });
  /* DALGA 5 (2026-12-13, 900321ea · K3) — DALGA5_BIRIM=1 (default off; dry-run first): the Einstieg carried the whole topic (median 417 words,
     704/734 ≥ 250) and the definition unit the whole Musterantwort (tanimDe median 229 words = kern 223; 767/767 ≥ 80 words). MAX taught
     everything in Punkt 1–2 and the «Richtig ist» card was 188 words. With the flag: Voraussetzungen = only terms that are NOT this
     concept's own begriffe (those have their own units), EINSTIEG ≤ 2 sentences; tanim = the core definition (≤ 2 sentences, ≤ 60 words),
     the rest of tanimDe becomes a new unit «tanim-vertiefung» (nothing is lost; the ids «vor»/«tanim» stay, progress keeps). */
  const D5 = process.env.DALGA5_BIRIM !== "0"; // 2026-12-13: Standard AN (nächtliche Syncs ohne Flag würden die Vertiefung-Einheiten sonst löschen); Rückweg DALGA5_BIRIM=0
  const eigeneBegriffe = new Set((m.begriffe ?? []).map((x) => String(x?.terim ?? "").toLowerCase().replace(/^(der|die|das)\s+/, "").trim()));
  const saetze = (t) => clean(t).split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ«])/);
  const kopfAnzahl = (z, maxW) => { let k = 0, n = 0; for (const x of z) { const w = x.split(/\s+/).length; if (k && (k >= 2 || n + w > maxW)) break; k++; n += w; } return k; };
  const kopfSaetze = (t, maxW = 60) => { const z = saetze(t); return z.slice(0, kopfAnzahl(z, maxW)).join(" "); };
  const restSaetze = (t, maxW = 60) => { const z = saetze(t); return z.slice(kopfAnzahl(z, maxW)).join(" ").trim(); };
  const istEigen = (x) => eigeneBegriffe.has(String(x.terim).toLowerCase().replace(/^(der|die|das)\s+/, "").trim());
  const vor = (m.onceTerimler ?? []).filter((x) => x?.terim).filter((x) => !D5 || !istEigen(x));
  const vorEigen = D5 ? (m.onceTerimler ?? []).filter((x) => x?.terim && istEigen(x)) : [];
  const einstiegVoll = m.sifirdan ? clean(typeof m.sifirdan === "string" ? m.sifirdan : m.sifirdan.de ?? "") : "";
  const einstiegRest = D5 && einstiegVoll ? [restSaetze(einstiegVoll, 50), ...(m.sifirdan && typeof m.sifirdan === "object" ? [m.sifirdan.tr ? `(TR: ${m.sifirdan.tr})` : "", ...yaprak({ ...m.sifirdan, de: undefined })] : [])].filter(Boolean).join("\n") : "";
  const alltag = (m.gunlukOrnekler ?? []).map((x) => (typeof x === "string" ? x : [x.ad ? `${x.ad}:` : "", x.de ?? x.ne ?? "", x.tr ? `(TR: ${x.tr})` : ""].filter(Boolean).join(" "))).filter(Boolean);
  if (vor.length || m.sifirdan || alltag.length) add("vor", { art: "vor", titel: "Einstieg und Voraussetzungen",
    inhalt: [m.sifirdan ? `EINSTIEG (aus dem Alltag): ${D5 ? kopfSaetze(typeof m.sifirdan === "string" ? m.sifirdan : m.sifirdan.de ?? "", 50) : typeof m.sifirdan === "string" ? m.sifirdan : [m.sifirdan.de, m.sifirdan.tr ? `(TR: ${m.sifirdan.tr})` : "", ...yaprak({ ...m.sifirdan, de: undefined })].filter(Boolean).join("\n")}` : "",
      alltag.length ? `ALLTAGSBEISPIELE: ${alltag.join(" | ")}` : "",
      vor.length ? `VORAUSSETZUNGEN:\n${vor.map((x) => `${x.terim}: ${x.de ?? ""}${x.ne && !/[ışğİ]/.test(x.ne) ? ` (z. B. ${x.ne})` : ""}${x.tr ? ` (TR: ${x.tr})` : ""}`).join("\n")}` : ""].filter(Boolean).join("\n"), operator: "definieren",
    /* KADEME 2 (2026-11-20): Einstieg'de ERWARTET yoktu (527/527) → ekrandaki «Richtig ist» kartı tam bu birimlerde çıkmıyordu.
       YALNIZ kâğıdın kendi Voraussetzungen tanımlarından (onceTerimler[].de), tek satır (web kartı tek satır okur), kırpmadan.
       Tanımı olmayan (yalnız sifirdan/Alltag) Einstieg'e ERWARTET yazılmaz. Kimlik («vor») değişmez. */
    erwartet: (() => { const z = vor.filter((x) => String(x.de ?? "").trim()).map((x) => `${clean(x.terim)}: ${clean(x.de)}`); return z.length ? z.join(" · ") : null; })() });
  // DALGA 5: what the short Einstieg no longer carries goes to one unit after it — nothing is lost
  if (einstiegRest || vorEigen.length) add("vor-vertiefung", { art: "schritt", titel: "Einstieg: genauer",
    inhalt: [einstiegRest, vorEigen.length ? `BEGRIFFE DIESES THEMAS (kommen gleich ausführlich):\n${vorEigen.map((x) => `${x.terim}: ${x.de ?? ""}${x.ne && !/[ışğİ]/.test(x.ne) ? ` (z. B. ${x.ne})` : ""}`).join("\n")}` : ""].filter(Boolean).join("\n"),
    erwartet: null, operator: "erklaeren" });
  (m.begriffe ?? []).filter((x) => x?.terim).forEach((x, i) => {
    const kurz = x.terim.replace(/^(der|die|das)\s+/i, "");
    add(fp("begriff", x.terim), { art: "begriff", titel: x.terim, inhalt: `${x.terim} — ${x.de ?? ""}${x.tr ? `\nTR: ${x.tr}` : ""}`, pruef_frage: `Was versteht man unter «${kurz}»? Erklären Sie mit einem Beispiel.`, erwartet: clean(x.de), operator: "definieren" });
  });
  const steps = (m.aciklama ?? []).filter((x) => x?.de);
  for (let k = 0; k * 5 < steps.length; k++) {
    const g = steps.slice(k * 5, k * 5 + 5);
    add(fp("schritt", g[0].de), { art: "schritt", titel: cut(clean(g[0].de), 70), inhalt: g.map((x) => `${clean(x.de)}${x.tr ? `\n  TR: ${clean(x.tr)}` : ""}`).join("\n"), erwartet: g.map((x) => clean(x.de)).join(" "), operator: "erklaeren", visual_id: k === 0 && m.sema ? `${c.id}:sema` : null });
  }
  const kv = m.karsilastirma;
  if (kv && (kv.satirlar ?? []).length) add("vergleich", { art: "vergleich", titel: `${clean(kv.sol)} ↔ ${clean(kv.sag)}`, inhalt: (kv.satirlar ?? []).map((r) => `${clean(r.olcut)}: ${clean(r.sol)} | ${clean(r.sag)}`).join("\n"), pruef_frage: `Vergleichen Sie: ${clean(kv.sol)} und ${clean(kv.sag)}.`, operator: "vergleichen" });
  (m.ornekler ?? []).forEach((x, i) => {
    const vid = x?.svg && String(x.svg).startsWith("<svg") ? `${c.id}:beispiel-${i + 1}` : null;
    if (vid) visuals.push({ id: vid, concept_id: c.id, titel: clean(x.tip ?? `Beispiel ${i + 1}`), svg: x.svg });
    const body = [x.de, ...(x.adimlar ?? []).map((a) => (typeof a === "string" ? a : `${a.de ?? ""}${a.tr ? ` (TR: ${a.tr})` : ""}`))].filter(Boolean).map(clean).join("\n");
    add(fp("beispiel", `${x.tip ?? ""}|${cut(body || "", 80)}`), { art: "beispiel", titel: clean(x.tip ?? `Beispiel ${i + 1}`), inhalt: (body || clean(JSON.stringify(x))) + rest(x, body + (x.tip ?? "")), operator: "anwenden", visual_id: vid });
  });
  // ABBILDUNG ZUR AUFGABE (2026-11-15, içerik %96,2 → ≥97): görev şekli PDF'e çizildi/betimlendi ama MAX yalnız soruyu
  // görüyordu — «Beschreiben Sie die Abbildung» deyince ne gösterdiğini bilmiyordu. Yalnız içerik alanları (baslik, not =
  // şeklin sözlü betimi, altyazi); kaynak/pdf/atif/emsal/vergleich/durum/oturum/sayfa üretim izi, bilerek alınmaz. Kimliğe
  // (x.no / frage) dokunmaz, yalnız inhalt'a eklenir. Türkçe yarı (« · şekil…») [ışğİ] süzgecinde kalır.
  const abbText = (a) => { if (!a || typeof a !== "object") return ""; const L = [a.baslik, a.not, ...String(a.altyazi ?? "").split(" · ")].filter((t) => typeof t === "string" && t.trim() && !/[ışğİ]/.test(t)).map(clean);
    return L.length ? `\nABBILDUNG (er muss sie beschreiben können):\n${L.join("\n")}` : ""; };
  (m.aufgaben ?? []).forEach((x, i) => {
    const subs = (x.altMaddeler ?? []).map((a) => (typeof a === "string" ? a : a.de ?? "")).filter(Boolean).join(" ");
    const frage = [x.baglam, x.soruDe, subs].filter(Boolean).map(clean).join(" ");
    // Sözlü cevabı olmayan görevde çözüm ham JSON olarak birime giriyordu (559 birim «{"…":», 432'si «null») —
    // 2026-10-10 son kontrolde birim taramasıyla bulundu. Artık çözümün Almanca yaprakları düz satır olarak.
    const antwort = clean(x.muendlicheAntwort?.de ?? (typeof x.cozum === "string" ? x.cozum : yaprak(x.cozum ?? x.sonuc ?? "").join("\n")));
    const ein = `${frage}\nLÖSUNG (mündlich): ${antwort}`;
    add(x.no ? `aufgabe-${String(x.no).replace(/[^\w.-]+/g, "")}` : fp("aufgabe", frage), { art: "aufgabe", titel: clean(x.no ? `Aufgabe ${x.no}` : `Aufgabe ${i + 1}`), inhalt: ein + ((r) => (r ? `\nLÖSUNGSWEG UND HINWEISE:${r}` : ""))(rest({ c: x.cozum, n: x.not, s: x.soruCozumleme, a: x.altMaddeler, e: x.sonuc, z: x.cizim }, ein)) + abbText(x.abbildung), pruef_frage: cut(frage, 900), erwartet: cut(antwort, 1500), operator: op(frage) });
  });
  if (m.tuzak) add("falle", { art: "falle", titel: "Die Falle", inhalt: typeof m.tuzak === "string" ? clean(m.tuzak) : yaprak(m.tuzak).join("\n") || clean(JSON.stringify(m.tuzak)), operator: "beurteilen" });
  const fragen = [
    ...(m.juriSorulari ?? []).map((q) => ({ f: q.de, a: null, abb: abbText(q.abbildung) })),
    ...(m.sikSorulanlar ?? []).map((q) => { /* cevapDe ÖNCE: ikisi varken `cevap` Türkçe olabiliyor */ const a0 = q.cevapDe ?? q.cevap ?? q.kisaCevap ?? null; const a1 = typeof a0 === "string" ? a0 : a0 ? JSON.stringify(a0) : "";
      return { f: q.soru, a: (a1 + rest({ i: q.iskelet, n: q.neden, x: q.not, k: q.kapanis, s: q.sozluCevap }, a1 + q.soru)).trim() || null }; }),
    ...(m.nachfrage ?? []).map((q) => ({ f: q.de, a: q.cevapDe ?? null })),
  ].filter((q) => q.f);
  fragen.forEach((q, i) => add(fp("frage", q.f), { art: "frage", phase: "pruefung", titel: cut(clean(q.f), 90), inhalt: clean(q.f) + (q.abb ?? ""), pruef_frage: clean(q.f), erwartet: q.a ? clean(typeof q.a === "string" ? q.a : JSON.stringify(q.a)) : null, operator: op(q.f) }));
  const redemittel = (m.sozluCumleler ?? []).map((x) => (typeof x === "string" ? x : x.de ? `${x.de}${x.neden ? ` — ${x.neden}` : ""}` : "")).filter(Boolean).map(clean);
  if (m.musterantwort?.de) add("kern", { art: "kern", titel: "Prüfungsantwort am Stück (4–5 Minuten)", inhalt: clean(m.musterantwort.de) + (m.musterantwort.iskelet ? `\nGERÜST: ${(m.musterantwort.iskelet ?? []).map(clean).join(" · ")}` : "") + (redemittel.length ? `\nPRÜFUNGSSÄTZE (er soll sie selbst sagen können):\n${redemittel.map((r) => "- " + r).join("\n")}` : "") + (m.musterantwort.mantik ? `\nAUFBAU-LOGIK:${rest(m.musterantwort.mantik, m.musterantwort.de)}` : ""), pruef_frage: `Erzählen Sie mir alles, was Sie über «${term.replace(/^(der|die|das)\s+/i, "")}» wissen — wie in der Prüfung, 4–5 Minuten am Stück.`, erwartet: clean(m.musterantwort.de), operator: "erklaeren" });
  // OKUNMAYAN ALANLAR (2026-10-10). Suat: «MAX her maddeyi hiçbir bilgi eksik kalmadan anlatıyor mu, %100 emin misin?»
  // Ölçüldü: hayır — sözlü kâğıtların içeriğinin %20,6'sı birime hiç girmiyordu: hoca-v3 `bloklar` (108 maddenin 100'ünde;
  // tablo, süreç, ağaç, sayılar, Achtung, Merksatz…), maddenin kendi tanımı `tanimDe`, `formul`, kural 45 `soruTipleri`
  // (soru tipi + yöntem), `nedenOnemli`/`genelBag`/`abwaegung`, `akilKancasi`, `sayiKarsilastirma`. Birim kapsamı denetimi
  // de yalnız okunan alanları saydığı için bunu göremiyordu. Yeni birimler EN SONA eklenir (mevcut anahtarlar — «falle»,
  // «vergleich»… — kayıp ilerlemeyle başka içeriğe kaymasın), sıralama aşağıda «grup» ile yapılır.
  const grup = new Map(); // unit → sıralama grubu (yalnız yerel)
  const ekle = (g, key, u) => { add(key, u); grup.set(units[units.length - 1], g); };
  const tx = (x) => (x == null ? "" : typeof x === "string" ? clean(x) : clean(x.de ?? x.ad ?? x.metin ?? x.text ?? ""));
  const trz = (x) => (x ? `\nTR: ${clean(x)}` : "");
  const terimSet = new Set((m.begriffe ?? []).map((x) => String(x?.terim ?? "").toLowerCase().replace(/^(der|die|das)\s+/, "").trim()));
  const tanimKern = D5 && m.tanimDe ? kopfSaetze(m.tanimDe) : null;
  const tanimRest = tanimKern ? restSaetze(m.tanimDe) : "";
  if (m.tanimDe) ekle("tanim", "tanim", { art: "begriff", titel: term, inhalt: `${term} — ${tanimKern ?? clean(m.tanimDe)}${m.formul ? `\nFORMEL: ${clean(typeof m.formul === "string" ? m.formul : JSON.stringify(m.formul))}` : ""}${trz(m.tanimTr)}`,
    pruef_frage: `Was versteht man unter «${term.replace(/^(der|die|das)\s+/i, "")}»? Definieren Sie genau.`, erwartet: tanimKern ?? clean(m.tanimDe), operator: "definieren" });
  if (tanimRest) ekle("tanim", "tanim-vertiefung", { art: "schritt", titel: `${term}: genauer`, inhalt: tanimRest, erwartet: tanimRest, operator: "erklaeren" });
  // HOCA-V4 (2026-10-14, uzh-cb bulgusu: cumleKapsami 99.8 → 99.4). v4 kâğıtları üç yeni katman taşıyor — Suat'ın
  // biyoloji/Almanca güçlüğü için: `cekirdek` (begriffe'deki 1–4 ★ terim, öncelik sırası), `kolayDe` (5–6 kısa cümle),
  // `akis` (giren → adımlar → çıkan). Lernen sırası: çekirdek → kolayDe → tanimDe → akış (aşağıda «sira»).
  // Şema: uzh-prep tools/hoca-v4.js.
  const deTr = (x) => (x == null ? [] : Array.isArray(x) ? x.flatMap(deTr) : typeof x === "string" ? [clean(x)] : x.de ? [`${clean(x.de)}${x.tr ? `\n  TR: ${clean(x.tr)}` : ""}`] : []);
  const nurDe = (x) => (x == null ? [] : Array.isArray(x) ? x.flatMap(nurDe) : typeof x === "string" ? [clean(x)] : x.de ? [clean(x.de)] : []);
  const cek = (m.cekirdek ?? []).map(String).filter(Boolean);
  if (cek.length) {
    const ohne = (t) => String(t).toLowerCase().replace(/^(der|die|das)\s+/, "").trim();
    const satir = cek.map((t, i) => { const b = (m.begriffe ?? []).find((x) => ohne(x?.terim) === ohne(t));
      return `★ ${t}${b?.de ? ` — ${clean(b.de)}` : ""}${m.cekirdekTr?.[i] ? `\n  TR: ${clean(m.cekirdekTr[i])}` : b?.tr ? `\n  TR: ${clean(b.tr)}` : ""}`; });
    ekle("cekirdek", "kernbegriffe", { art: "begriff", titel: "Kernbegriffe (zuerst lernen)", inhalt: `DIESE ${cek.length} BEGRIFFE ZUERST — alles andere baut darauf auf:\n${satir.join("\n")}`,
      pruef_frage: `Erklären Sie die Kernbegriffe: ${cek.map((t) => t.replace(/^(der|die|das)\s+/i, "")).join(", ")}.`, erwartet: satir.map((s) => s.split("\n")[0].replace(/^★ /, "")).join(" "), operator: "definieren" });
  }
  const kolay = deTr(m.kolayDe);
  if (kolay.length) ekle("kolay", "einfach", { art: "schritt", titel: "In einfachen Sätzen", inhalt: kolay.join("\n"), erwartet: nurDe(m.kolayDe).join(" "), operator: "erklaeren" });
  const ak = m.akis;
  if (ak && (ak.adimlar ?? []).length) {
    const ad = (ak.adimlar ?? []).flatMap(deTr), adDe = (ak.adimlar ?? []).flatMap(nurDe);
    const body = [deTr(ak.giren).length ? `AUSGANGSLAGE:\n${deTr(ak.giren).join("\n")}` : "", `ABLAUF:\n${ad.map((s, i) => `${i + 1}. ${s}`).join("\n")}`, deTr(ak.cikan).length ? `ERGEBNIS:\n${deTr(ak.cikan).join("\n")}` : ""].filter(Boolean).join("\n");
    const erw = [...nurDe(ak.giren), ...adDe.map((s, i) => `${i + 1}. ${s}`), ...nurDe(ak.cikan)].join(" ");
    const kurz = term.replace(/^(der|die|das)\s+/i, "").split(/\s+—\s+/)[0];
    ekle("akis", "ablauf", { art: "schritt", titel: "Der Ablauf Schritt für Schritt", inhalt: body, erwartet: erw, operator: "erklaeren" });
    ekle("akisFrage", "ablauf-frage", { art: "frage", phase: "pruefung", titel: cut(`Erklären Sie den Ablauf: ${kurz}`, 90), inhalt: `Erklären Sie den Ablauf: ${kurz}. Was passiert Schritt für Schritt — vom Ausgangspunkt bis zum Ergebnis?`,
      pruef_frage: `Erklären Sie den Ablauf: ${kurz}. Was passiert Schritt für Schritt — vom Ausgangspunkt bis zum Ergebnis?`, erwartet: erw, operator: "erklaeren" });
  }
  // musterantwort.ipucu: eski kâğıtlarda Türkçe, v4'te Almanca — dil ne olursa olsun kern birimine (kayıp olmasın).
  const ipucu = m.musterantwort?.ipucu, kernIp = units.find((u) => u.art === "kern");
  if (ipucu && kernIp) { const t = typeof ipucu === "string" ? clean(ipucu) : deTr(ipucu).join("\n"); if (t && !kernIp.inhalt.includes(t)) kernIp.inhalt = `${kernIp.inhalt}\nTIPP${/[ışğİ]/.test(t) ? " (TR)" : ""}: ${t}`; }
  // PRÜFUNGSSIMULATION + «TESTE DICH SELBST» (2026-10-15, uzh-cb, kural 63). Suat: «sondaki simülasyonlar güzel olmuş,
  // MAX'la çalışmak için yapısı çok iyi; Teste dich selbst de MAX için güzel — tüm dersler için.» İkisi de MAX'a hiç
  // gitmiyordu. Madde düzeyi simülasyon bu maddenin; belge düzeyi simülasyon ve «Teste dich selbst» kâğıt düzeyinde —
  // hangi maddeye düştükleri kagitEkleri() ile (aşağıda) belirlenir ve `ek` ile gelir. Prüfung fazında; Lernen'e girmez.
  const sims = [...(m.pruefungSimulasyonu ?? []).map((s) => ({ s, bagli: null })), ...(ek?.sims ?? [])].filter((x) => x.s?.sachverhalt || (x.s?.fragen ?? []).length);
  sims.forEach(({ s, bagli }) => {
    const sv = s.sachverhalt;
    const vorb = s.hazirlikDk ?? s.zeitplan?.[0]?.dk ?? null;
    const fragen = (s.fragen ?? []).map((f, i) => `${i + 1}. ${f.stufe ? `(${clean(f.stufe)}) ` : ""}${deTr(f).join("")}`);
    const nach = (s.nachfragen ?? []).map((n) => `- ${deTr(n).join("")}${n.cevapDe ? `\n  Antwort: ${clean(n.cevapDe)}` : ""}${n.cevapTr ? `\n  TR: ${clean(n.cevapTr)}` : ""}`);
    const verb = (bagli ?? s.bagliMaddeler ?? []).map((x) => (typeof x === "string" ? clean(x) : tx(x))).filter(Boolean);
    const body = [`FALLSIMULATION: ${clean(s.titelDe ?? "")}`,
      sv ? `SACHVERHALT (er hört/liest ihn zuerst):\n${deTr(sv).join("")}` : "",
      vorb ? `VORBEREITUNG: ${vorb} Minuten` : "",
      (s.zeitplan ?? []).length ? `ZEITPLAN (TR):\n${s.zeitplan.map((z) => `- ${z.dk ?? "?"} min: ${clean(z.ne ?? z.de ?? "")}`).join("\n")}` : "",
      fragen.length ? `FRAGEN (der Reihe nach):\n${fragen.join("\n")}` : "",
      s.kriterien ? `KRITERIEN:\n${yaprak(s.kriterien).join("\n")}` : "",
      nach.length ? `NACHFRAGEN (danach, mündlich):\n${nach.join("\n")}` : "",
      verb.length ? `VERBUNDENE THEMEN: ${verb.join(" · ")}` : ""].filter(Boolean).join("\n");
    const erw = [s.erwarteteAntwort ? deTr(s.erwarteteAntwort).join("") : ""].filter(Boolean).join("\n");
    ekle("fall", fp("fall", s.titelDe ?? sv?.de ?? ""), { art: "fall", phase: "pruefung", titel: cut(clean(s.titelDe ?? "Fallsimulation"), 90),
      inhalt: body + rest({ ...s, titelDe: undefined, sachverhalt: undefined, fragen: undefined, nachfragen: undefined, bagliMaddeler: undefined, erwarteteAntwort: undefined, zeitplan: undefined, kriterien: undefined }, body),
      pruef_frage: s.fragen?.[0]?.de ? clean(s.fragen[0].de) : null, erwartet: erw || null, operator: "fall" });
  });
  (ek?.aufgaben ?? []).forEach((x) => {
    const frage = [x.baglam, x.soruDe].filter(Boolean).map(clean).join(" ");
    const subs = (x.altMaddeler ?? []).map((a) => (typeof a === "string" ? a : [a.harf ?? a.no ?? "", a.de ?? a.soruDe ?? ""].filter(Boolean).join(") "))).filter(Boolean).map(clean);
    const inhalt = [`TESTE DICH SELBST${x.no ? ` ${clean(String(x.no))}` : ""}: ${frage}`, subs.length ? subs.map((a) => `- ${a}`).join("\n") : "",
      x.soruTr ? `TR: ${clean(x.soruTr)}` : "", x.ipucu ? `HINWEIS (nur wenn er stockt): ${typeof x.ipucu === "string" ? clean(x.ipucu) : deTr(x.ipucu).join("")}` : ""].filter(Boolean).join("\n");
    const loes = (x.cozum ?? []).map((z) => (typeof z === "string" ? clean(z) : `${z.etiket ? `${clean(z.etiket)}: ` : ""}${clean(z.de ?? "")}${z.hesap ? ` [${clean(String(z.hesap))}]` : ""}${z.ne ? `\n  TR: ${clean(z.ne)}` : ""}`));
    const erw0 = [x.muendlicheAntwort?.de ? clean(x.muendlicheAntwort.de) : "", ...loes].filter(Boolean).join("\n");
    // 2026-10-26 (uzh-a4 kapsam: alıştırma çözümü %73): yalnız sonuc/altMaddeler/muendlicheAntwort değil, nesnenin BÜTÜN Almanca yaprakları
    // (cozum[].neden, neDe, basligiDe, hesap …) — rest() zaten metinde olanı atlar, Türkçe/meta anahtarları (ATLA) girmez.
    const erw = erw0 + rest(x, erw0 + inhalt);
    ekle("teste", fp("teste", `${x.no ?? ""}|${frage}`), { art: "frage", phase: "pruefung", titel: cut(`Teste dich selbst: ${clean(x.soruDe ?? "")}`, 90), inhalt,
      pruef_frage: cut(frage, 900), erwartet: erw || null, operator: op(frage) });
  });
  // BELGE DÜZEYİ ÇÖZÜMLÜ ÖRNEKLER (2026-10-26, uzh-a4 kapsam ölçümü: bio-p03 «Durchgerechnet» %2 — `j.ornekler` hiç okunmuyordu).
  // kagitEkleri() hangi maddeye düştüğünü belirler. Prüfung fazı + «teste» grubu: Lernen planına girmez (plan uzamasın), ama
  // material_abrufen (phase <> 'lernen') ve Prüfungsblock bulur. Bütün Almanca yapraklar (etiket, de, neDe, hesap, neden …) taşınır.
  (ek?.ornekler ?? []).forEach((x, i) => {
    const kopf = clean(x.baslik ?? x.tip ?? `Durchgerechnet ${i + 1}`);
    const adim = (x.adimlar ?? []).map((a, k) => (typeof a === "string" ? `${k + 1}. ${clean(a)}`
      : `${k + 1}. ${[a.etiket ? `${clean(a.etiket)}:` : "", clean(a.de ?? "")].filter(Boolean).join(" ")}${a.hesap ? ` [${clean(String(a.hesap))}]` : ""}${a.neden ? `\n   Warum: ${clean(a.neden)}` : ""}`));
    const kopfText = [`DURCHGERECHNETES BEISPIEL: ${kopf}`, x.de ? clean(x.de) : "", adim.length ? `LÖSUNGSSCHRITTE:\n${adim.join("\n")}` : ""].filter(Boolean).join("\n");
    ekle("teste", fp("durchgerechnet", `${kopf}|${cut(clean(x.de ?? ""), 80)}`), { art: "beispiel", phase: "pruefung", titel: cut(`Durchgerechnet: ${kopf}`, 90), inhalt: kopfText + rest(x, kopfText), operator: "anwenden" });
  });
  let sonBlok = null;
  const blokMetin = (b) => {
    switch (b.tip) {
      case "tabelle": return (b.satirlar ?? []).map((r) => Array.isArray(r) ? r.map(tx).join(" | ") : `${tx(r.olcut)}: ${b.solBaslik ? clean(b.solBaslik) + " = " : ""}${tx(r.sol)} | ${b.sagBaslik ? clean(b.sagBaslik) + " = " : ""}${tx(r.sag)}`).join("\n")
        || (b.sutunlar ? JSON.stringify(b.sutunlar) : "");
      case "zahlen": return [(b.degerler ?? []).map((v) => `${tx(v.ad)}: ${v.deger ?? ""}${v.birim ?? b.birim ?? ""}`).join(" · "), b.neden ? `WARUM: ${clean(b.neden)}` : "", b.gerekce ? clean(b.gerekce) : ""].filter(Boolean).join("\n");
      case "prozess": return [(b.girdiler ?? []).map(tx).join(" + ") + (b.ileri ? ` —${tx(b.ileri)}→ ` : " → ") + [tx(b.urun), ...(b.urunler ?? []).map(tx)].filter(Boolean).join(" + "),
        b.yanUrun ? `Nebenprodukt: ${tx(b.yanUrun)}` : "", b.geri ? `Rückweg: ${tx(b.geri)}` : "", ...(b.adimlar ?? []).map((a, i) => `${i + 1}. ${tx(a)}`), ...(b.notlar ?? []).map(tx)].filter(Boolean).join("\n");
      case "baum": { const dal = (d, t) => [`${t}- ${tx(d.ad ?? d)}${d.islev ? `: ${tx(d.islev)}` : ""}`, ...(d.cocuklar ?? []).map((c) => dal(c, t + "  "))].join("\n");
        return `${tx(b.kok)}\n${[...(b.dallar ?? []), ...(b.cocuklar ?? [])].map((d) => dal(d, "")).join("\n")}`; }
      case "spiegel": return (b.paneller ?? []).map((pa) => `${tx(pa.baslik)}: ${tx(pa.de)}`).join("\n") + (b.ozet ? `\nFAZIT: ${tx(b.ozet)}` : "");
      case "karten": return (b.kartlar ?? []).map((k) => `${tx(k.baslik)}: ${tx(k.de)}`).join("\n");
      case "merke": return (b.maddeler ?? []).map((x) => `- ${tx(x)}`).join("\n");
      case "achtung": return `FALSCH: «${tx(b.yanlis).replace(/^«(.*)»$/, "$1")}»\nRICHTIG: ${tx(b.de)}`;
      case "definition": return `${tx(b.terim)} — ${tx(b.de)}${b.ornek ? `\nBeispiel: ${tx(b.ornek)}` : ""}`;
      case "bau": return (b.etiketler ?? []).map((e) => typeof e === "string" ? e : [tx(e.ad ?? e.etiket ?? e), e.islev ? tx(e.islev) : ""].filter(Boolean).join(": ")).join("\n");
      case "merksatz": return tx(b.de);
      default: return "";
    }
  };
  const BLOK_ART = { tabelle: "vergleich", zahlen: "beispiel", achtung: "falle", definition: "begriff" };
  (m.bloklar ?? []).forEach((b, i) => {
    const body0 = blokMetin(b);
    let body = body0 + rest({ ...b, tip: undefined }, body0 + (b.baslik ?? ""));
    // Yalnız başlık + çizimden oluşan «bau» bloğu (etiketsiz) eskiden tamamen düşüyordu — çizim de başlık da (2026-10-18,
    // uzh-cb: bio-p01c «Wie ist ein Lichtmikroskop gebaut?»). Önceki bloğa SKIZZE satırı + görsel olarak eklenir; önceki blok
    // yoksa kendi birimi olur.
    if (!body.trim() && b.tip === "bau" && String(b.svg ?? "").startsWith("<svg")) {
      const kopf = clean(b.baslik ?? "Aufbau"), vid0 = `${c.id}:bau-${i + 1}`;
      if (sonBlok) { visuals.push({ id: vid0, concept_id: c.id, titel: kopf, svg: b.svg }); sonBlok.inhalt = `${sonBlok.inhalt}\nSKIZZE: ${kopf}`; if (!sonBlok.visual_id) sonBlok.visual_id = vid0; return; }
      body = `SKIZZE: ${kopf}`;
    }
    if (!body.trim()) return;
    // Merksatz kendi başına birim olmaz — önceki bloğa eklenir (213 tek cümlelik birim derinlik kapısıyla şişerdi).
    if (b.tip === "merksatz" && sonBlok) { sonBlok.inhalt = `${sonBlok.inhalt}\nMERKSATZ: ${body}`; /* kırpma yok (2026-10-11) */ return; }
    if (b.tip === "definition" && terimSet.has(tx(b.terim).toLowerCase().replace(/^(der|die|das)\s+/, "").trim())) {
      // begriffe'de zaten birim — tanım bloğunun (çoğu kez daha ayrıntılı) metni O birime eklenir, kaybolmaz
      const k = tx(b.terim).toLowerCase().replace(/^(der|die|das)\s+/, "").trim();
      const u = units.find((x) => x.art === "begriff" && x.titel.toLowerCase().replace(/^(der|die|das)\s+/, "").trim() === k);
      if (u) { const ek = rest({ h: b.baslik, d: b.de, o: b.ornek }, u.inhalt); if (ek) u.inhalt = `${u.inhalt}\nAUSFÜHRLICH:${ek}`; /* kırpma yok (2026-10-11) */ }
      return;
    }
    let vid = null;
    if (b.tip === "bau" && String(b.svg ?? "").startsWith("<svg")) { vid = `${c.id}:bau-${i + 1}`; visuals.push({ id: vid, concept_id: c.id, titel: clean(b.baslik ?? "Aufbau"), svg: b.svg }); }
    const titel = clean(b.baslik ?? b.terim ?? (b.tip === "achtung" ? "Achtung" : b.tip === "merksatz" ? "Merksatz" : b.tip));
    ekle("blok", fp(`blok-${b.tip}`, `${titel}|${body.slice(0, 120)}`), { art: BLOK_ART[b.tip] ?? "schritt", titel: cut(titel, 90), inhalt: `${body}${trz(b.tr ?? b.nedenTr)}`,
      pruef_frage: b.tip === "definition" ? `Was versteht man unter «${tx(b.terim).replace(/^(der|die|das)\s+/i, "")}»?` : null, erwartet: b.tip === "definition" ? tx(b.de) : null,
      operator: b.tip === "tabelle" ? "vergleichen" : b.tip === "zahlen" ? "anwenden" : b.tip === "achtung" ? "beurteilen" : b.tip === "definition" ? "definieren" : "erklaeren", visual_id: vid });
    sonBlok = units[units.length - 1];
  });
  const sk = m.sayiKarsilastirma;
  if (sk) { const body = Array.isArray(sk) ? sk.map((x) => typeof x === "string" ? x : Object.values(x).filter((v) => typeof v !== "object").join(" · ")).join("\n") : typeof sk === "string" ? sk : [tx(sk.baslik), ...(sk.satirlar ?? sk.degerler ?? []).map((x) => typeof x === "string" ? x : Object.entries(x).filter(([k]) => !/tr$/i.test(k)).map(([, v]) => v).join(" · "))].filter(Boolean).join("\n");
    const body2 = clean(body) + rest(sk, body);
    if (body2.trim()) ekle("sayi", "zahlenvergleich", { art: "beispiel", titel: "Zahlen im Vergleich", inhalt: body2, operator: "anwenden" }); }
  (m.soruTipleri ?? []).forEach((q) => {
    if (!q?.soru) return;
    const tb = `FRAGE: ${clean(q.soru)}\nMETHODE:\n${(q.yontem ?? []).map((x) => tx(x)).join("\n")}${q.nedenZor ? `\nWARUM SCHWER (TR): ${clean(q.nedenZor)}` : ""}${q.ornekCevap || q.cevap ? `\nMUSTERANTWORT: ${tx(q.ornekCevap ?? q.cevap)}` : ""}`;
    ekle("tip", fp("aufgabentyp", q.soru), { art: "aufgabe", titel: cut(`Aufgabentyp: ${clean(q.soru)}`, 90), inhalt: tb + rest({ ...q, soru: undefined, tip: undefined }, tb),
      pruef_frage: clean(q.soru), erwartet: q.ornekCevap || q.cevap ? tx(q.ornekCevap ?? q.cevap) : null, operator: op(q.soru) });
  });
  if (m.akilKancasi) ekle("falle", "merkhilfe", { art: "falle", titel: "Merkhilfe", inhalt: `${tx(m.akilKancasi)}${trz(m.akilKancasi?.tr)}`, operator: "beurteilen" });
  // DİL DERSLERİ: kelime, sözlü bölüm, eser bağlantısı sözlüye ait → birim. essayYapisi/schreibtraining/textkommentar
  // YAZILI beceri; onları essay ve antrenman ekranları çalıştırıyor, sözlü MAX'a bilerek alınmaz.
  if ((m.kelimeler ?? []).length) ekle("blok", "wortschatz", { art: "begriff", titel: "Wortschatz des Kapitels", inhalt: m.kelimeler.map((k) => [k.de, k.en ?? k.fr ?? k.hedef ?? "", k.ornek ? `«${k.ornek}»` : ""].filter(Boolean).join(" — ")).join("\n"),
    pruef_frage: "Benutze die Wörter des Kapitels in eigenen Sätzen.", operator: "anwenden" });
  if (m.muendlich) ekle("blok", "muendlich", { art: "aufgabe", titel: "Mündlicher Teil", inhalt: yaprak(m.muendlich).join("\n"), operator: "erklaeren" });
  if ((m.werkBaglantisi ?? []).length) ekle("blok", "werkbezug", { art: "beispiel", titel: "Bezug zur Werkliste", inhalt: m.werkBaglantisi.map((w) => `${w.eser ?? ""}: ${w.cumle ?? ""}${w.neden && !/[ışğİ]/.test(w.neden) ? ` — ${w.neden}` : ""}`).join("\n"), operator: "anwenden" });
  const bedeutung = [...(Array.isArray(m.nedenOnemli) ? m.nedenOnemli : m.nedenOnemli ? [m.nedenOnemli] : []).map(tx), m.genelBag ? `ZUSAMMENHANG: ${tx(m.genelBag)}` : "",
    m.abwaegung ? `ABWÄGUNG: ${typeof m.abwaegung === "string" ? clean(m.abwaegung) : Object.values(m.abwaegung).filter((v) => typeof v === "string").map(clean).join(" | ")}` : ""].filter(Boolean);
  if (bedeutung.length) ekle("bedeutung", "bedeutung", { art: "schritt", titel: "Warum das wichtig ist", inhalt: bedeutung.join("\n"), operator: "begruenden" });
  // ABBILDUNGEN + ZEICHENSCHRITTE (2026-11-15, check-max-kopru içerik %96,2 < %97). Kâğıdın `gorseller`i (Commons şekli + Almanca
  // betim: ne gösteriyor, kendin nasıl çizersin, çizimde sık hata, sözlü soru + örnek cevap) ve `cizimAdimlari` (Grafik adım adım)
  // MAX'a hiç gitmiyordu — sözlüde «Skizzieren/beschreiben Sie…» denince MAX şeklin içeriğini bilmiyordu. Yalnız AÇIK LİSTEDEKİ
  // içerik alanları alınır; dosya/kontrol (model hakem kayıtları)/etiket ölçüsü/lisans/yazar/commons_baslik üretim izidir, rest()
  // bilerek ÇAĞRILMAZ. Görsel PNG (svg değil) → visuals'a girmez. Şekil başına bir Lernen birimi, «gorsel» grubu (bloklardan sonra).
  (m.gorseller ?? []).forEach((g0, i) => {
    if (!g0 || typeof g0 !== "object") return;
    const kopf = clean(g0.baslik_de ?? g0.yapi ?? `Abbildung ${i + 1}`);
    const satz = (L) => (L ?? []).map((x) => (typeof x === "string" ? { de: x } : x)).filter((x) => x?.de);
    const besch = (Array.isArray(g0.beschreibung_de) ? g0.beschreibung_de : g0.beschreibung_de ? [g0.beschreibung_de] : []).map(clean).filter(Boolean);
    const kes = (g0.kesitler ?? []).filter((k) => k?.ad_de || k?.satz_de).map((k) => `- ${[k.ad_de ? clean(k.ad_de) : "", k.satz_de ? clean(k.satz_de) : ""].filter(Boolean).join(": ")}${k.satz_tr ? `\n  TR: ${clean(k.satz_tr)}` : ""}`);
    const zs = satz(g0.zeichne_selbst), zf = satz(g0.zeichne_fehler);
    const body = [`ABBILDUNG: ${kopf}${g0.yapi && clean(g0.yapi) !== kopf ? ` (${clean(g0.yapi)})` : ""}${g0.baslik_tr ? `\nTR: ${clean(g0.baslik_tr)}` : ""}`,
      besch.length ? `WAS DAS BILD ZEIGT:\n${besch.join("\n")}` : "",
      kes.length ? `TEILBILDER:\n${kes.join("\n")}` : "",
      g0.aciklama_tr ? `TR: ${clean(g0.aciklama_tr)}` : "",
      zs.length ? `SELBST SKIZZIEREN (Schritt für Schritt):\n${zs.map((x, k) => `${k + 1}. ${clean(x.de)}${x.tr ? `\n   TR: ${clean(x.tr)}` : ""}`).join("\n")}` : "",
      zf.length ? `HÄUFIGE FEHLER BEIM ZEICHNEN:\n${zf.map((x) => `- ${clean(x.de)}${x.tr ? `\n  TR: ${clean(x.tr)}` : ""}`).join("\n")}` : "",
      g0.muendlich_de ? `PRÜFUNGSFRAGE ZUM BILD: ${clean(g0.muendlich_de)}` : ""].filter(Boolean).join("\n");
    const antw = g0.muendlich_cevap_de ? clean(g0.muendlich_cevap_de) : besch.join(" ");
    ekle("gorsel", fp("abbildung", kopf), { art: "beispiel", titel: cut(`Abbildung: ${kopf}`, 90), inhalt: `${body}${antw ? `\nMUSTERANTWORT (mündlich): ${antw}` : ""}${g0.muendlich_cevap_tr ? `\nTR: ${clean(g0.muendlich_cevap_tr)}` : ""}`,
      pruef_frage: g0.muendlich_de ? clean(g0.muendlich_de) : `Beschreiben Sie, was die Abbildung «${kopf}» zeigt.`, erwartet: antw || null, operator: "erklaeren" });
  });
  const cz = (m.cizimAdimlari ?? []).filter((x) => x?.de || x?.baslik);
  if (cz.length) {
    const L = cz.map((x, k) => `${k + 1}. ${x.baslik ? `${clean(x.baslik)}: ` : ""}${clean(x.de ?? "")}${x.neden ? `\n   Warum: ${clean(x.neden)}` : ""}${x.tr ? `\n   TR: ${clean(x.tr)}` : ""}`);
    ekle("gorsel", "zeichenschritte", { art: "schritt", titel: "Die Grafik Schritt für Schritt zeichnen", inhalt: `ZEICHENSCHRITTE (er soll die Grafik selbst skizzieren und dabei erklären):\n${L.join("\n")}`,
      erwartet: cz.map((x) => [x.baslik, x.de].filter(Boolean).map(clean).join(": ")).join(" "), operator: "erklaeren" });
  }
  // DİDAKTİK SIRA (2026-10-09): Begriffe art arda değil — her açıklama parçasının ARDINDAN o parçaya düşen
  // terimler (giriş → açıklama 1 → terimler → açıklama 2 → terimler …), sonra karşılaştırma, örnekler,
  // Aufgaben, tuzak, Prüfungsantwort; soru varyasyonları en sonda. Kimlikler değişmez, yalnız idx.
  {
    const by = (a) => units.filter((u) => u.art === a && !grup.has(u));
    const g = (k) => units.filter((u) => grup.get(u) === k);
    const sch = by("schritt"), beg = by("begriff");
    const per = sch.length ? Math.ceil(beg.length / sch.length) : beg.length;
    // Terim, metninde İLK geçtiği açıklama parçasının ardına; hiçbir parçada geçmiyorsa konum kuralı.
    const kok = (t) => (String(t).replace(/^(der|die|das)\s+/i, "").split(/[\s(—–-]+/).find((w) => w.length >= 4) ?? "").toLowerCase().slice(0, 7);
    const yer = beg.map((u, j) => { const k = kok(u.titel); const f = k ? sch.findIndex((x) => x.inhalt.toLowerCase().includes(k)) : -1; return f >= 0 ? f : Math.min(sch.length - 1, Math.floor(j / Math.max(1, per))); });
    const sira = [...by("vor"), ...g("cekirdek"), ...g("kolay"), ...g("tanim"), ...g("akis")]; // v4: çekirdek → kolayDe → tanimDe → akış
    sch.forEach((u, k) => { sira.push(u, ...beg.filter((_, j) => yer[j] === k)); });
    if (!sch.length) sira.push(...beg);
    sira.push(...g("blok"), ...g("gorsel"), ...by("vergleich"), ...g("sayi"), ...by("beispiel"), ...g("tip"), ...by("aufgabe"), ...by("falle"), ...g("falle"), ...g("bedeutung"), ...by("kern"), ...by("frage"), ...g("akisFrage"), ...g("teste"), ...g("fall"));
    // REDEPLAN (2026-10-10). Suat: «kısa cevap ver bitti mantığı değil — sözlüde bir sorudan 4–5 dk kazanmaya
    // çalışmalıyız.» Kern birimi artık 4–5 dakikalık Langantwort; plan bu kavramın bütün birimlerinden kurulur,
    // her nokta ~1 dakika taşır (Satz → Begründung → Beispiel → Überleitung).
    const kernU = units.find((u) => u.art === "kern");
    if (kernU) {
      const kisa = (t) => cut(clean(t), 80);
      const plan = sira.filter((u) => u !== kernU && u.phase !== "pruefung" && ["vor", "begriff", "schritt", "vergleich", "beispiel", "falle"].includes(u.art)).map((u) => `${ART_KURZ[u.art] ?? u.art}: ${kisa(u.titel)}`);
      kernU.inhalt = `${kernU.inhalt}\nREDEPLAN FÜR 4–5 MINUTEN (Stoff dieses Themas — er wählt 5–7 Punkte, jeder trägt ~1 Minute; Reihenfolge: Gliederung ansagen → Definition → Mechanismus → Beispiele → Vergleich/Abgrenzung → Brücke → Bedeutung → Fazit):\n${plan.map((x) => "- " + x).join("\n")}`; // kırpma yok (2026-10-11)
      kernU.erwartet = `4–5 Minuten zusammenhängend (≈ 550+ Wörter am Stück, ohne Unterbrechung), gegliedert. Inhaltlich: ${kernU.erwartet ?? ""}`;
    }
    if (sira.length !== units.length) throw new Error(`buildUnits sıralama ${sira.length} ≠ ${units.length} (${c.id})`);
    sira.forEach((u, n) => { u.idx = n; });
    units.sort((a, b) => a.idx - b.idx);
  }
  // DERİNLİK ÜST VERİSİ (2026-10-18, uzh-cb/K5): derinlik/derinlikNeden/derinlikKural/derinlikEski uzh-prep'in iç etiketi
  // («opsiyonel», «kern»…) — MAX için gürültü. Kimlikler (fp) yukarıda içerikten ZATEN hesaplandı; satırlar ancak şimdi
  // atılır, böylece hiçbir birimin kimliği ve ilerlemesi değişmez.
  const META = new Set();
  const topla = (o) => { if (Array.isArray(o)) o.forEach(topla); else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) { if (/^derinlik/.test(k)) yaprak(v).forEach((x) => META.add(x.trim())); else topla(v); } };
  topla(m); topla(ek);
  if (META.size) for (const u of units) for (const f of ["inhalt", "erwartet"]) if (typeof u[f] === "string") u[f] = u[f].split("\n").filter((l) => !META.has(l.trim())).join("\n");
  return { units, visuals };
}

/** buildUnits içindeki yaprak()/rest() ile aynı süzgeç (Türkçe ve meta anahtarlar atlanır) — modül düzeyinde, exam_materials yedeği için. */
function almancaRest(o, body) {
  const ATLA = /^(tr|.*Tr|svg|sema|videolar|alistirmaLinkleri|url|link|kaynak|id|tip|puan|no|sayfa|seviye|kisisel|olcu)$/;
  const nrm = (t) => String(t).replace(/[«»"„“”*]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const out = [], walk = (v, k = "") => {
    if (typeof v === "string") { if (!ATLA.test(k) && v.trim() && !v.startsWith("<svg") && !/[ışğİ]/.test(v) && !/^https?:/.test(v)) out.push(v.replace(/\*\*/g, "").trim()); }
    else if (Array.isArray(v)) v.forEach((y) => walk(y, k)); else if (v && typeof v === "object") for (const [kk, y] of Object.entries(v)) if (!ATLA.test(kk)) walk(y, kk);
  };
  walk(o);
  const b = nrm(body), r = [];
  for (const y of out) { const n = nrm(y); if (n.length < 3 || b.includes(n.slice(0, 60)) || r.some((x) => nrm(x).includes(n.slice(0, 60)))) continue; r.push(y); }
  return r.length ? `\n${r.join("\n")}` : "";
}

/** Kâğıt düzeyi simülasyon ve «Teste dich selbst» hangi maddenin birimlerine girer (2026-10-15).
 *  `uygun[i]`: madde i bir alt konuya bağlı mı (konusuz maddenin kavramı, dolayısıyla birimi yok).
 *  Simülasyon: bagliMaddeler'in ilki («Madde N — …» ya da maddenin terimi). Alıştırma: `maddeler: [N]` varsa o,
 *  yoksa metinde en çok terimi geçen madde; hiçbiri değilse kâğıdın ilk uygun maddesi. Ölçü: check-max-kopru. */
function kagitEkleri(j, uygun) {
  const M = j.maddeler ?? [];
  const ek = M.map(() => ({ sims: [], aufgaben: [], ornekler: [] }));
  const ilk = uygun.findIndex(Boolean);
  if (ilk < 0) return { ek, yersiz: (j.pruefungSimulasyonu ?? []).length + (j.alistirmalar ?? []).length + (j.ornekler ?? []).length };
  const yakin = (i) => (i >= 0 && i < M.length && uygun[i] ? i : ilk);
  const n = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const bas = (t) => n(t).split(/\s[—–-]\s/)[0].replace(/^(der|die|das)\s+/, "");
  const cozMadde = (r) => {
    if (typeof r === "number") return r - 1;
    const t = String(r ?? ""); const no = t.match(/^\s*Madde\s+(\d+)/i); if (no) return Number(no[1]) - 1;
    const i = M.findIndex((m) => n(m.terimDe) === n(t)); if (i >= 0) return i;
    return M.findIndex((m) => bas(m.terimDe) && (bas(m.terimDe) === bas(t) || n(t).includes(bas(m.terimDe))));
  };
  for (const s of j.pruefungSimulasyonu ?? []) {
    const bagli = s.bagliMaddeler ?? [];
    ek[yakin(bagli.length ? cozMadde(bagli[0]) : -1)].sims.push({ s, bagli });
  }
  const terimler = M.map((m) => [bas(m.terimDe), ...(m.cekirdek ?? []).map(bas), ...(m.begriffe ?? []).map((b) => bas(b?.terim))].filter((t) => t.length >= 5));
  for (const x of j.alistirmalar ?? []) {
    let i = (x.maddeler ?? []).length ? cozMadde(x.maddeler[0]) : -1;
    if (i < 0) {
      const metin = n(JSON.stringify([x.soruDe, x.baglam, x.altMaddeler, (x.cozum ?? []).map((z) => z?.de ?? z)]));
      let en = 0;
      terimler.forEach((ts, k) => { const p = ts.filter((t) => metin.includes(t)).length; if (p > en) { en = p; i = k; } });
    }
    ek[yakin(i)].aufgaben.push(x);
  }
  // Belge düzeyi «Durchgerechnet» örnekleri: maddeler: [N] varsa o, yoksa metinde en çok terimi geçen madde, hiçbiri değilse ilk uygun madde.
  for (const x of j.ornekler ?? []) {
    let i = (x.maddeler ?? []).length ? cozMadde(x.maddeler[0]) : -1;
    if (i < 0) {
      const metin = n(JSON.stringify([x.baslik, x.de, (x.adimlar ?? []).map((a) => (typeof a === "string" ? a : [a.etiket, a.de, a.neden]))]));
      let en = 0;
      terimler.forEach((ts, k) => { const p = ts.filter((t) => metin.includes(t)).length; if (p > en) { en = p; i = k; } });
    }
    ek[yakin(i)].ornekler.push(x);
  }
  return { ek, yersiz: 0 };
}

async function writeConceptsStable(rows, { pruneAll }) {
  const PARK = 100000;
  const keyOf = (sub, term) => `${sub}|${String(term ?? "").toLowerCase().replace(/\s+/g, " ").trim()}`;
  const existing = await fetchAll("exam_concepts", "id, subtopic_id, idx, term_de");
  const pool = new Map();
  for (const e of [...existing].sort((a, b) => a.idx - b.idx)) {
    const k = keyOf(e.subtopic_id, e.term_de);
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(e);
  }
  const matched = [];
  const fresh = [];
  for (const r of rows) {
    const hit = pool.get(keyOf(r.subtopic_id, r.term_de))?.shift();
    if (hit) matched.push({ ...r, id: hit.id });
    else fresh.push(r);
  }
  // Eşleşmeyen eski satırlar: kavram artık hiçbir kâğıtta yok. Kâğıtların
  // HEPSİ okunamadıysa yalnız yazılan alt konularda temizlik yapılıyor.
  const touched = new Set(rows.map((r) => r.subtopic_id));
  const leftovers = [...pool.values()].flat().filter((e) => pruneAll || touched.has(e.subtopic_id));
  if (DRY) return { matched: matched.length, fresh: fresh.length, removed: leftovers.length };

  for (let i = 0; i < leftovers.length; i += 200) {
    const { error } = await db.from("exam_concepts").delete().in("id", leftovers.slice(i, i + 200).map((e) => e.id));
    if (error) throw new Error(`exam_concepts silinemedi: ${error.message}`);
  }
  // 1) park
  // 2026-11-09: park konumu satırın kendi idx'inden DEĞİL alt konu içi sıradan türetilir. Önceki hâlinde yarım kalmış
  // bir senkron tüm satırları idx+PARK'ta bırakınca yeni sıra aynı numaraları hedefliyor ve unique(subtopic_id, idx)
  // her çalıştırmada ihlal ediliyordu. 200000+ aralığı hem normal (<PARK) hem eski park (PARK+) aralığından ayrıdır.
  const sira = new Map();
  await upsertAll("exam_concepts", matched.map((r) => {
    const k = sira.get(r.subtopic_id) ?? 0;
    sira.set(r.subtopic_id, k + 1);
    return { ...r, idx: 200000 + k };
  }), "id");
  const inserted = [];
  for (let i = 0; i < fresh.length; i += 400) {
    const chunk = fresh.slice(i, i + 400).map((r) => ({ ...r, idx: r.idx + PARK }));
    const { data, error } = await db.from("exam_concepts").insert(chunk).select("id, subtopic_id, idx");
    if (error) throw new Error(`exam_concepts eklenemedi: ${error.message}`);
    inserted.push(...data);
  }
  const freshId = new Map(inserted.map((d) => [`${d.subtopic_id}|${d.idx}`, d.id]));
  // 2) gerçek idx
  const final = [
    ...matched,
    ...fresh.map((r) => ({ ...r, id: freshId.get(`${r.subtopic_id}|${r.idx + PARK}`) })),
  ];
  await upsertAll("exam_concepts", final, "id");
  return { matched: matched.length, fresh: fresh.length, removed: leftovers.length };
}

// uzh-prep ders kodu → MAX ders kodu. Eşleme DB'de duruyor (migration 0046).
const { data: subjectRows, error: subjErr } = await db
  .from("exam_subjects")
  .select("code, source_code, name_de");
if (subjErr) { console.error("exam_subjects okunamadı:", subjErr.message); process.exit(1); }
const BY_SOURCE = new Map(subjectRows.map((r) => [r.source_code ?? r.code, r.code]));
const mapSubject = (src) => BY_SOURCE.get(src) ?? null;

// ── Köprü dosyası (uzh-prep documents/max-kopru.md, 2026-09-30) ──────
// uzh-prep kâğıt başına ders ve kavram → alt konu bağını ANLAMLA inceleyip
// data/max-kopru.json'a yazıyor (tools/max-kopru-uret.js). Neden gerekli:
// kâğıtların `ders` alanı kimi zaman Türkçe ("Biyoloji", "Kimya") — MAX'ın
// kod eşlemesi bunları tanımıyor ve kâğıdı bütünüyle atlıyordu; başlık
// benzerliği de 274 kavramın 153'ünü hiçbir alt konuya bağlayamıyordu.
const KOPRU_REL = "data/max-kopru.json";
// 2026-10-08: kâğıt düzeyindeki gerçek sınav görevlerinin (sinavSorulari) alt konusu,
// anlamla atanmış (uzh-prep). Çok konulu kâğıtta bu dosya yoksa soru konusuz kalır —
// konusuz soru hiçbir oturuma girmiyordu.
const SORU_KONU_REL = "data/max-soru-konu.json";
const SORU_KONU = existsSync(join(UZH, SORU_KONU_REL)) ? JSON.parse(readFileSync(join(UZH, SORU_KONU_REL), "utf-8")).kagitlar ?? {} : {};
const soruKonu = (pdfId, i, metin) => {
  const k = SORU_KONU[pdfId]?.[i];
  if (!k?.id) return null;
  return String(metin).replace(/\s+/g, " ").trim().startsWith(k.soruBas) ? k.id : null;
};
const kopru = existsSync(join(UZH, KOPRU_REL)) ? read(KOPRU_REL) : { dosyalar: {} };
const kopruOf = (konuId) => kopru.dosyalar?.[konuId] ?? null;

const report = {};
/** 1. adımın ürettiği müfredat satırları. Kuru çalıştırmada DB'ye yazılmadığı
 *  için 2. adım yeni alt konuları (ör. Vertiefung) göremiyordu. */
let plannedSyllabus = [];

// ── 1) Müfredat ───────────────────────────────────────────────────────
// modules/<ders>/content.json → exam_syllabus_topics
{
  const rel = "modules";
  // Vertiefung modülü (modules/vertiefung, subject "vertiefung") ayrı bir
  // sınav dersi DEĞİL: RAP §20 — Wirtschaft und Recht'in derinleştirilmiş
  // hâli. O yüzden wirtschaft_recht'e AYRI KATEGORİLER olarak giriyor ve
  // dersin kendi konularından SONRA sıralanıyor (klasör adı alfabede
  // önce geldiği için sona alınıyor).
  // Tespit klasör/ders adıyla: modules/wirtschaft/content.json da
  // `vertiefung: true` taşıyor (dersin Vertiefung dersi OLDUĞUNU söylüyor),
  // o bayrağa bakınca W&R'in bütün kategorileri Vertiefung sanılıyordu.
  const isVertiefungModule = (c, d) => d === "vertiefung" || c.subject === "vertiefung";
  const dirs = readdirSync(join(UZH, rel))
    .filter((d) => existsSync(join(UZH, rel, d, "content.json")))
    .sort((a, b) => (a === "vertiefung") - (b === "vertiefung") || a.localeCompare(b));
  const rows = [];
  let outOfScope = 0;
  const categories = new Set();
  const orderBySubject = new Map();
  for (const d of dirs) {
    const c = read(join(rel, d, "content.json"));
    const vertiefung = isVertiefungModule(c, d);
    const subject = vertiefung ? mapSubject("wirtschaft") : mapSubject(c.subject ?? d);
    if (!subject) { say(`  ⚠ bilinmeyen ders atlandı: ${d}`); continue; }
    let order = orderBySubject.get(subject) ?? 0;
    for (const t of c.topics ?? []) {
      categories.add(subject + "/" + (t.id ?? t.category));
      const categoryDe = t.germanCategory ?? t.category ?? "";
      for (const s of t.subtopics ?? []) {
        if (s.kapsamDisi) outOfScope++;
        rows.push({
          subtopic_id: s.id,
          subject_code: subject,
          category_id: t.id ?? t.category,
          category_de: vertiefung ? `Vertiefung · ${categoryDe}` : categoryDe,
          title_tr: s.title ?? s.id,
          title_de: s.germanTerm ?? null,
          in_scope: !s.kapsamDisi,
          sort_order: order++,
        });
      }
    }
    orderBySubject.set(subject, order);
  }
  await upsertAll("exam_syllabus_topics", rows, "subtopic_id");
  plannedSyllabus = rows;
  report.syllabus = { konu: rows.length, kapsamIci: rows.length - outOfScope, kategori: categories.size };
  say(`1) müfredat        : ${rows.length} alt konu (${rows.length - outOfScope} kapsam içi) · ${categories.size} kategori`);
}

// ── 2) Konu dosyaları (sidecar) — sözlünün asıl yakıtı ────────────────
// data/konu-pdf/<konuId>.json → exam_concepts (+ ETH/SBFI soruları,
// + dosya mtime'ı ÇALIŞMA SİNYALİ olarak exam_study_log'a)
//
// İKİ BİÇİM (2026-09-07):
//  a) konuId'nin kendisi bir alt konu (math-geo-07) → bütün kavramlar oraya.
//  b) konuId bir alt konu DEĞİL (math-p01) → dosya bir KATEGORİYİ kapsıyor,
//     her kavram ayrı alt konuya gidiyor. Kullanıcı kararı (2026-09-07):
//     matematik PDF'leri bundan sonra böyle gelecek, yani bu kalıcı yol.
//     Eşleme: önce data/exam-concept-map.json, sonra TEK ve AÇIK başlık
//     eşleşmesi. İkisi de yoksa kavram aktarılmıyor ve yüksek sesle
//     bildiriliyor — yanlış alt konuya yazmak, hiç yazmamaktan kötü.
{
  const dir = "data/konu-pdf";
  const files = existsSync(join(UZH, dir)) ? readdirSync(join(UZH, dir)).filter((f) => f.endsWith(".json")) : [];

  // Müfredat başlıkları (ders → [{id, baslik}]) — otomatik eşleme için.
  const { data: dbSyllabus } = await db
    .from("exam_syllabus_topics")
    .select("subtopic_id, subject_code, title_de");
  const known = new Set((dbSyllabus ?? []).map((r) => r.subtopic_id));
  const syllabusRows = [
    ...(dbSyllabus ?? []),
    ...plannedSyllabus
      .filter((r) => !known.has(r.subtopic_id))
      .map((r) => ({ subtopic_id: r.subtopic_id, subject_code: r.subject_code, title_de: r.title_de })),
  ];
  const syllabusIds = new Set((syllabusRows ?? []).map((r) => r.subtopic_id));
  const bySubject = new Map();
  for (const r of syllabusRows ?? []) {
    if (!bySubject.has(r.subject_code)) bySubject.set(r.subject_code, []);
    bySubject.get(r.subject_code).push(r);
  }

  const conceptMapPath = join(ROOT, "data/exam-concept-map.json");
  const conceptMap = existsSync(conceptMapPath)
    ? JSON.parse(readFileSync(conceptMapPath, "utf8"))
    : {};

  const norm = (x) =>
    (x ?? "")
      .toLowerCase()
      .replace(/[ä]/g, "a").replace(/[ö]/g, "o").replace(/[ü]/g, "u").replace(/ß/g, "ss")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  /**
   * Kavram terimi ile alt konu başlığı arasında açık eşleşme.
   *
   * Başlık, terimde bir KELİME BAŞINDA geçmeli. Düz `includes` Almanca
   * bileşik sözcüklerde yanlış eşleşiyor: "Zehnerpotenzen" içinde "Potenzen"
   * var ama konu "Wissenschaftliche Notation" (ölçüldü, 2026-09-07).
   * Birden çok başlık eşleşirse EN UZUN olan kazanıyor — daha uzun başlık
   * daha belirgin kanıt. Yine de berabere kalırsa elle bağlanmalı.
   */
  function autoMatch(term, candidates) {
    const t = norm(term);
    if (!t) return null;
    const hits = candidates.filter((c) => {
      const title = norm(c.title_de);
      if (title.length < 4) return false;
      const at = t.indexOf(title);
      return at === 0 || (at > 0 && t[at - 1] === " ");
    });
    if (hits.length === 0) return null;
    const sorted = [...hits].sort((a, b) => norm(b.title_de).length - norm(a.title_de).length);
    const top = norm(sorted[0].title_de).length;
    if (sorted.length > 1 && norm(sorted[1].title_de).length === top) return null; // berabere
    return sorted[0].subtopic_id;
  }

  // Köprü değiştiyse kâğıt değişmemiş olsa bile yeniden aktarılıyor —
  // yoksa yeni bağlar, kâğıdın hash'i aynı kaldığı için hiç gitmezdi.
  const kopruChanged = (existsSync(join(UZH, KOPRU_REL)) && !(await unchanged(KOPRU_REL)))
    || (existsSync(join(UZH, SORU_KONU_REL)) && !(await unchanged(SORU_KONU_REL)));
  if (kopruChanged) say(`   köprü (${KOPRU_REL}) değişmiş — bütün kâğıtlar yeniden aktarılıyor`);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  let concepts = 0, ethQ = 0, sbfiQ = 0, studied = 0, skipped = 0, unresolved = 0, multi = 0, viaKopru = 0, badTarget = 0, unreadable = 0;

  // ── Geçiş 1: her kâğıdın kavram → alt konu hedefleri ────────────────
  // Değişmemiş kâğıtlar da okunuyor: idx numarası alt konu başına BÜTÜN
  // kâğıtlar üzerinden veriliyor (aşağıya bak), o yüzden hepsinin hedefi
  // bilinmeli. Okumak yerel ve ucuz; pahalı olan DB yazımı.
  const entries = [];
  const dusurulen = [], dusurulenTerim = new Set();
  for (const f of files) {
    const rel = join(dir, f);
    const changed = kopruChanged || !(await unchanged(rel));
    if (!changed) skipped++;
    const j = read(rel);
    if (!j.konuId) { unreadable++; say(`  ⚠ ${f}: konuId yok, atlandı`); continue; }
    // DÜŞÜRÜLMÜŞ KÂĞIT (2026-10-18, Werkliste v3: werk-en-01 «Of Mice and Men»): uzh-prep dosyayı işaretleyip saklıyor; MAX'a
    // GİRMEZ. Okunamayan sayılmaz → kavramları bir sonraki temizlikte (pruneAll) MAX'tan kalkar, kaynak uzh-prep'te durur.
    if (j._dusuruldu) { dusurulen.push(`${f} (${j._dusuruldu})`); for (const m of j.maddeler ?? []) if (m?.terimDe) dusurulenTerim.add(String(m.terimDe).trim()); continue; }
    const k = kopruOf(j.konuId);
    const subject = mapSubject(k?.dersKaynak ?? j.ders);
    if (!subject) { unreadable++; say(`  ⚠ ${f}: bilinmeyen ders "${k?.dersKaynak ?? j.ders}"`); continue; }

    const maddeler = j.maddeler ?? [];
    const singleTarget = syllabusIds.has(j.konuId) ? j.konuId : null;
    const explicit = conceptMap[j.konuId]?.kavramlar ?? {};
    const bridged = k?.kavramlar ?? {};
    const candidates = bySubject.get(subject) ?? [];

    // Kavram → alt konu. undefined = çözülemedi, null = bilerek boş.
    // Sıra: MAX'ın elle eşlemesi → köprü (anahtar VARSA, null dahil —
    // incelenmemiş öneri köprüde null gidiyor, yanlış bağ boştan kötü)
    // → başlık eşleşmesi.
    const targets = maddeler.map((m, i) => {
      if (singleTarget) return singleTarget;
      if (has(explicit, String(i))) return explicit[String(i)];
      if (has(bridged, String(i))) {
        const t = bridged[String(i)];
        if (t === null) return null;
        if (syllabusIds.has(t)) { viaKopru++; return t; }
        badTarget++;
        say(`  ⚠ ${f}: kavram ${i} köprüde "${t}" alt konusuna bağlı ama o alt konu müfredatta yok`);
        return undefined;
      }
      const auto = autoMatch(m.terimDe, candidates);
      return auto ?? undefined;
    });

    if (!singleTarget) {
      multi++;
      const bad = targets.map((t, i) => (t === undefined ? i : -1)).filter((i) => i >= 0);
      if (bad.length > 0) {
        unresolved += bad.length;
        say(`  ⚠ ${f}: ${bad.length} kavram hiçbir alt konuya bağlanamadı — uzh-prep köprüsüne ya da data/exam-concept-map.json'a yaz:`);
        for (const i of bad) say(`      ${i}. "${maddeler[i]?.terimDe ?? "?"}"`);
      }
    }
    entries.push({ f, rel, j, subject, singleTarget, maddeler, targets, changed, ek: k?.ek ?? {} });
  }

  // ── Kavramlar — alt konu başına, BÜTÜN kâğıtlar üzerinden ────────────
  // Bug (2026-09-30): idx her kâğıtta 0'dan başlıyordu. Köprüyle birden çok
  // kâğıt aynı alt konuya bağlanınca (Biyoloji'de 4 alt konunun 4'ü) sonraki
  // kâğıt öncekinin kavramlarını (subtopic_id, idx) üzerinden EZİYORDU:
  // 19 Biyoloji kavramından 6'sı kalmıştı. Artık sıra kararlı: kâğıt adı,
  // sonra kâğıt içindeki sıra. Bir kâğıt değişince idx'ler kayabileceği
  // için kavram tablosu o zaman bütünüyle yeniden yazılıyor (~250 satır).
  // ── Tuzak = tuzak + «Achtung» blokları + akıl kancası (2026-10-08) ────
  // Suat'ın isteği: kâğıtlardaki «Achtung/Dikkat» kısımları MAX'a ulaşsın.
  // Önceden yalnız `tuzak` gidiyordu; oral derslerde maddelerin ~yarısında
  // `tuzak` yok ama `bloklar[tip=achtung]` (yanlis = yanlış iddia, de =
  // düzeltme) ve `akilKancasi.de` var. Hepsi DIE FALLE olarak render ediliyor,
  // o yüzden tekrarlar ayıklanıyor ve toplam kısa tutuluyor.
  const TRAP_MAX = 600;
  const plain = (t) => String(t ?? "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const words = (t) => new Set(plain(t).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ").split(" ").filter((w) => w.length > 3));
  const overlaps = (a, b) => {
    const A = words(a), B = words(b);
    if (A.size === 0) return true;
    let hit = 0;
    for (const w of A) if (B.has(w)) hit++;
    return hit / A.size >= 0.6; // A'nın büyük kısmı zaten B'de → tekrar
  };
  // tuzak düz metin ya da {de,tr} / [{de,tr}] olabiliyor (math-p08…: 39 kavramda trap «[object Object]» yazılmıştı,
  // asıl tuzak metni MAX'ın Falle alanına hiç girmiyordu — kayıpsızlık denetimi 2026-10-14).
  const tuzakDe = (t) => (t == null ? "" : typeof t === "string" ? t : Array.isArray(t) ? t.map(tuzakDe).filter(Boolean).join(" ") : t.de ?? t.metin ?? "");
  const buildTrap = (m) => {
    const parts = [];
    const add = (t) => {
      const x = plain(t);
      if (!x) return;
      if (parts.some((p) => overlaps(x, p))) return;
      parts.push(x);
    };
    add(tuzakDe(m.tuzak));
    for (const b of (m.bloklar ?? []).filter((b) => b?.tip === "achtung")) {
      const fix = plain(b.de).replace(/^(Falsch|Nein)[.!:,]?\s*/i, "");
      add(b.yanlis ? `Typischer Irrtum: «${plain(b.yanlis)}» — richtig: ${fix}` : fix);
    }
    const hook = typeof m.akilKancasi === "string" ? m.akilKancasi : m.akilKancasi?.de;
    if (hook) add(`Merksatz: ${plain(hook).replace(/^(Achtung|Merke)[:!]?\s*/i, "")}`);
    if (parts.length === 0) return null;
    // Bütçe: kavram bloğu 24k'yı aşınca exam-mode.ts SON KAVRAMI düşürüyor.
    // Bu yüzden mevcut `tuzak` hiç kırpılmıyor, ekler yalnız TRAP_MAX'a kadar
    // (ya da tuzak zaten uzunsa hiç) giriyor; parça yarıda kesilmiyor.
    const limit = Math.max(plain(tuzakDe(m.tuzak)).length, TRAP_MAX);
    let out = parts[0];
    for (const p of parts.slice(1)) {
      if (out.length + 3 + p.length <= limit) out += " | " + p;
    }
    if (out.length > limit) out = out.slice(0, out.lastIndexOf(" ", limit)) + " …";
    return out;
  };
  // Sık sorulanlar (jüri tipi soru) jury_questions'a karışıyor: render ilk 6'yı
  // gösteriyor ve juriSorulari çoğunlukla ≥6, sona eklense hiç görünmezdi.
  // İlk 4 jüri sorusu + sık sorulanlar + kalan jüri soruları. Blitz/Kurzfragen
  // ilk 3'ü aldığı için onlar değişmiyor.
  const buildQuestions = (m) => {
    const juri = m.juriSorulari ?? [];
    const sik = (m.sikSorulanlar ?? []).filter((q) => q?.soru).map((q) => ({ de: q.soru, tr: q.soruTr ?? null }));
    return [...juri.slice(0, 4), ...sik, ...juri.slice(4)];
  };
  let trapBefore = 0, trapAfter = 0, trapConcepts = 0;

  // ── Tam içerik (2026-10-08, Suat: «tüm bilgi kâğıt her şeyin eksiksiz
  // gideceği»). Maddenin BÜTÜN metni — Almanca alanlar + Türkçe açıklamalar —
  // tek düz metin olarak exam_concepts.full_content_de'ye yazılır. SVG, URL,
  // video ve alıştırma bağlantıları çıkarılır (ses seansında anlamsız).
  // Sütun migration 0049 ile geliyor; yoksa alan sessizce DÜŞÜRÜLÜR ve
  // aktarım eskisi gibi sürer (aşağıda hasFullContent).
  const SKIP_KEY = /^(svg|sema|videolar|alistirmaLinkleri|url|href|link|renk|_.*)$/i;
  const flat = (v, k = "") => {
    if (v == null || typeof v === "boolean") return [];
    if (typeof v === "number") return [String(v)];
    if (typeof v === "string") {
      const t = v.trim();
      if (!t || t.startsWith("<svg") || /^https?:\/\//.test(t)) return [];
      return [t.replace(/\*\*/g, "")];
    }
    if (Array.isArray(v)) return v.flatMap((x) => flat(x, k));
    const parts = [];
    for (const [kk, vv] of Object.entries(v)) {
      if (SKIP_KEY.test(kk)) continue;
      const inner = flat(vv, kk);
      if (inner.length === 0) continue;
      // Kısa etiketli alanlar tek satırda: "yanlis: …", "tr: …"
      parts.push(inner.length === 1 ? `${kk}: ${inner[0]}` : `${kk}:\n${inner.join("\n")}`);
    }
    return parts.length ? [parts.join(" · ")] : [];
  };
  const buildFullContent = (m) => {
    const out = [];
    for (const [k, v] of Object.entries(m)) {
      if (SKIP_KEY.test(k)) continue;
      const lines = flat(v, k);
      if (lines.length) out.push(`[${k}]\n${lines.join("\n")}`);
    }
    return out.length ? out.join("\n\n") : null;
  };
  let fullChars = 0, fullMax = 0;

  let anyChanged = entries.some((e) => e.changed);
  const writtenTargets = new Set();
  const perTopicIdx = new Map();
  const conceptRows = [];
  const maddeByKey = new Map(); // 2026-10-09: birim üretimi için kavram → kâğıt maddesi
  const kaynakBy = new Map(); // 2026-10-14: kavram (alt konu|idx) → «bio-p01 m3» — MAX paneli madde satırı (exam_knowledge 'kavram-kaynak')
  // 2026-10-11 (uzh-cb, fr-p03 8/9): alt konusu OLMAYAN madde (null = bilerek boş, ör. Textkommentar sınav
  // tekniği; undefined = çözülemedi) eskiden hiçbir yere yazılmıyordu — ~100k karakter içerik MAX'a hiç
  // ulaşmıyordu. Artık exam_materials'a (konusuz, derse bağlı) TAM içeriğiyle yazılıyor; material_abrufen
  // onu tam terimle bütün olarak, kelimeyle paragraf paragraf buluyor.
  const konusuzMaddeler = [];
  const ekByKey = new Map(); // 2026-10-15: kâğıt düzeyi simülasyon / Teste dich selbst → madde (kagitEkleri)
  let ekYersiz = 0;
  for (const e of entries) {
    const kek = kagitEkleri(e.j, e.maddeler.map((_, i) => Boolean(e.targets[i])));
    ekYersiz += kek.yersiz;
    if (kek.yersiz) {
      // Birime giremeyen simülasyon/alıştırma kaybolmasın: konusuz madde gibi exam_materials'a TAM metniyle (material_abrufen bulur).
      const satir = (x) => [x.titelDe, x.no, x.baglam, x.soruDe, x.sachverhalt?.de, ...(x.fragen ?? []).map((f) => f.de), ...(x.altMaddeler ?? []).map((a) => (typeof a === "string" ? a : a.de)),
        x.ipucu && `Hinweis: ${typeof x.ipucu === "string" ? x.ipucu : x.ipucu.de}`, ...(x.cozum ?? []).map((z) => (typeof z === "string" ? z : `${z.etiket ? z.etiket + ": " : ""}${z.de ?? ""}`)),
        x.erwarteteAntwort?.de, ...(x.nachfragen ?? []).map((q) => `${q.de}${q.cevapDe ? ` — ${q.cevapDe}` : ""}`)].filter(Boolean).join("\n");
      const content = [...(e.j.pruefungSimulasyonu ?? []).map((x) => `PRÜFUNGSSIMULATION\n${satir(x)}`), ...(e.j.alistirmalar ?? []).map((x) => `TESTE DICH SELBST\n${satir(x)}${almancaRest(x, satir(x))}`),
        ...(e.j.ornekler ?? []).map((x) => `DURCHGERECHNETES BEISPIEL\n${[x.baslik, x.de].filter(Boolean).join("\n")}${almancaRest(x, [x.baslik, x.de].filter(Boolean).join("\n"))}`)].join("\n\n");
      konusuzMaddeler.push({ user_id: USER_ID, subject_code: e.subject, topic: `kagit:${e.j.konuId}:teste`, title: `Teste dich selbst — ${String(e.j.baslikDe ?? e.j.konuId).trim()}`, source_file: e.rel, subtopic_id: null, content });
      say(`   ${e.rel}: ${kek.yersiz} simülasyon/alıştırma — kâğıdın hiçbir maddesi bir konuya bağlı değil → exam_materials (tam metin)`);
    }
    e.maddeler.forEach((m, i) => {
      // 2026-11-09 ÇOK HEDEFLİ KÖPRÜ: kavram birden çok alt konuyu kapsıyorsa (köprüde ek:{i:[…]}) aynı içerik ek alt konulara da yazılır.
      const target0 = e.targets[i];
      const ekHedef = (e.ek?.[String(i)] ?? []).filter((t) => syllabusIds.has(t) && t !== target0);
      for (const target of target0 ? [target0, ...ekHedef] : [target0]) {
      if (!target) {
        const content = buildFullContent(m);
        if (content) konusuzMaddeler.push({
          user_id: USER_ID, subject_code: e.subject, topic: `kagit:${e.j.konuId}:${i}`,
          title: String(m.terimDe ?? `${e.j.konuId} Begriff ${i + 1}`).trim(), source_file: e.rel, subtopic_id: null, content,
        });
        return;
      }
      const idx = perTopicIdx.get(target) ?? 0;
      perTopicIdx.set(target, idx + 1);
      const trap = buildTrap(m);
      const fullContent = buildFullContent(m);
      if (fullContent) { fullChars += fullContent.length; fullMax = Math.max(fullMax, fullContent.length); }
      trapConcepts++;
      if (m.tuzak) trapBefore++;
      if (trap) trapAfter++;
      const body = [m.tanimDe, m.musterantwort?.de, trap].filter(Boolean).join(" ");
      // Alanlar dosyadan dosyaya değişebiliyor (geo-phys-01'de hiç `tuzak` yok).
      // Anahtar alt konu + idx (TEKİL). Terim adı DEĞİL: aynı ad iki kâğıtta aynı alt konuda olabiliyor
      // (bio-p01 / bio-p01b «Proteine …») — ad anahtarında ikinci madde birincinin üzerine yazılıyordu (2026-10-09).
      maddeByKey.set(`${target}|${idx}`, m);
      kaynakBy.set(`${target}|${idx}`, `${e.j.konuId ?? e.rel.replace(/^.*\/|\.json$/g, "")} m${i + 1}`);
      ekByKey.set(`${target}|${idx}`, kek.ek[i]);
      conceptRows.push({
        subtopic_id: target,
        idx,
        term_de: m.terimDe ?? `Begriff ${i + 1}`,
        formula: m.formul ?? null,
        definition_de: m.tanimDe ?? null,
        model_answer_de: m.musterantwort?.de ?? null,
        model_answer_hint: m.musterantwort?.ipucu ?? null,
        trap,
        full_content_de: fullContent,
        oral_sentences: m.sozluCumleler ?? [],
        jury_questions: buildQuestions(m),
        followups: m.nachfrage ?? [],
        glossary: m.begriffe ?? [],
        char_len: body.length,
      });
      }
    });
  }
  for (const t of perTopicIdx.keys()) writtenTargets.add(t);
  // Sütun var mı? (migration 0049). Yoksa alan satırlardan çıkarılır —
  // eski şemaya karşı aktarım bozulmasın.
  {
    const { error: colErr } = await db.from("exam_concepts").select("full_content_de").limit(1);
    const hasFullContent = !colErr;
    if (!hasFullContent) for (const r of conceptRows) delete r.full_content_de;
    say(`   tam içerik: ${conceptRows.length} kavram, ortalama ${Math.round(fullChars / Math.max(1, trapConcepts))} / en çok ${fullMax} karakter${hasFullContent ? "" : " — exam_concepts.full_content_de YOK (migration 0049 uygulanmadı), yazılmıyor"}`);
    report.fullContent = { kavram: trapConcepts, ortalama: Math.round(fullChars / Math.max(1, trapConcepts)), enCok: fullMax, sutunVar: hasFullContent };
  }
  say(`   tuzak (DIE FALLE): ${trapBefore}/${trapConcepts} kavram yalnız tuzak ile → ${trapAfter}/${trapConcepts} Achtung + akıl kancası ile`);
  // uzh-prep yolu yanlışsa ya da konu-pdf boşsa `files` boş gelir — o zaman
  // hiçbir şey silinmemeli (yoksa bütün kavramlar ve ilerleme giderdi).
  const fullPicture = files.length > 0 && unreadable === 0;
  // Düşürülmüş kâğıdın kavramları MAX'ta hâlâ duruyorsa temizlik koşmalı — dosya değişmemiş görünse bile.
  if (!anyChanged && dusurulenTerim.size && fullPicture) {
    const kalan = (await fetchAll("exam_concepts", "id, term_de")).filter((r) => dusurulenTerim.has(String(r.term_de).trim()));
    if (kalan.length) { anyChanged = true; say(`   düşürülmüş kâğıttan ${kalan.length} kavram MAX'ta duruyor → temizlik`); }
  }
  if (files.length === 0) say(`  ⚠ ${dir} boş ya da yok — kavramlara dokunulmadı`);
  if (anyChanged && files.length > 0) {
    const w = await writeConceptsStable(conceptRows, { pruneAll: fullPicture });
    concepts = conceptRows.length;
    say(`   kavram kimlikleri: ${w.matched} korundu · ${w.fresh} yeni · ${w.removed} kaldırıldı${fullPicture ? "" : " (okunamayan kâğıt var — yalnız yazılan alt konularda temizlendi)"}`);
  }
  if (!DRY && files.length > 0) {
    await upsertAll("exam_materials", konusuzMaddeler, "user_id,subject_code,topic");
    // Artık bir alt konuya bağlanan (ya da kâğıttan kalkan) maddenin eski konusuz kopyası — yalnız tam resimde.
    if (fullPicture) {
      const simdi = new Set(konusuzMaddeler.map((r) => `${r.subject_code}|${r.topic}`));
      const eski = await fetchAll("exam_materials", "id, subject_code, topic", (q) => q.eq("user_id", USER_ID).like("topic", "kagit:%"));
      const bayat = eski.filter((r) => !simdi.has(`${r.subject_code}|${r.topic}`)).map((r) => r.id);
      for (let i = 0; i < bayat.length; i += 200) await db.from("exam_materials").delete().in("id", bayat.slice(i, i + 200));
    }
  }
  // KAVRAM KAYNAĞI (2026-10-14, Suat: «takvimdeki maddeyi MAX panelinde de göreyim»). exam_concepts'te kâğıt/madde no yok;
  // panel bunu buradan okur. Anahtar «alt konu|idx» (kavramın kararlı yeri), değer «bio-p01 m3».
  if (!DRY && files.length > 0 && fullPicture) {
    const { error } = await db.from("exam_knowledge").upsert({ key: "kavram-kaynak", content: JSON.stringify(Object.fromEntries(kaynakBy)), updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) say(`   ⚠ kavram-kaynak yazılamadı: ${error.message.slice(0, 80)}`);
  }
  say(`   konusuz madde: ${konusuzMaddeler.length} → exam_materials (tam içerik)${konusuzMaddeler.length ? ": " + konusuzMaddeler.map((r) => r.topic).join(", ") : ""}`);
  // ── 2-bis) ÖĞRENME BİRİMLERİ + ŞEMALAR (2026-10-09, migration 0050) ────────
  // Suat: «hiçbir madde, alt başlık, Begriff eksik kalmasın; öğrettikten sonra sözlü seviyesinde
  // test etsin, eksiksem yine anlatsın; görsel çıksın.» Her kavram → birimler (buildUnits) ve
  // kâğıttaki SVG şemalar. Kimlik kararlı: '<concept_id>:<art>-<n>' (ilerleme silinmesin).
  {
    const { error: tErr } = await db.from("exam_units").select("id").limit(1);
    if (tErr) say(`   birimler: exam_units yok (migration 0050 uygulanmadı) — atlandı`);
    else {
      const ids = await fetchAll("exam_concepts", "id, subtopic_id, term_de, idx");
      const units = [], visuals = [];
      let eslesmeyen = 0;
      const eslesmeyenIds = new Set(); // bu kavramların ESKİ birimleri başka maddenin içeriği olabilir → silinir
      // YALNIZ bu koşuda maddesi okunan alt konular. Kâğıt değişmediyse maddeByKey boş gelir — o zaman birimlere
      // DOKUNULMAZ (2026-10-09: bu koruma yokken boş tablo «hepsi eşleşmiyor» okundu ve 9657 birim silindi).
      const okunan = new Set([...maddeByKey.keys()].map((k) => k.slice(0, k.lastIndexOf("|"))));
      for (const c of ids) {
        if (!okunan.has(c.subtopic_id)) continue;
        const m = maddeByKey.get(`${c.subtopic_id}|${c.idx}`);
        if (m && String(m.terimDe ?? "").trim() && String(m.terimDe).trim() !== String(c.term_de).trim()) { eslesmeyen++; eslesmeyenIds.add(c.id); continue; } // idx kaydı: eski birim başka maddenin → silinir
        if (!m) { eslesmeyen++; continue; } // madde yok (kâğıt kısaldı?) — mevcut birimler kalır, uyarı yazılır
        const b = buildUnits(c, m, ekByKey.get(`${c.subtopic_id}|${c.idx}`));
        units.push(...b.units); visuals.push(...b.visuals);
      }
      // Doğrulama dökümü (yazmaz): MAX_SYNC_DUMP=<dosya> → birim kimlikleri + metinleri (önce/sonra karşılaştırması için).
      if (process.env.MAX_SYNC_DUMP) writeFileSync(process.env.MAX_SYNC_DUMP, JSON.stringify(units.map((u) => [u.id, u.inhalt, u.erwartet])));
      if (!DRY) {
        await upsertAll("exam_visuals", visuals, "id");
        await upsertAll("exam_units", units, "id");
        // Artık üretilmeyen birimler (içerik kısaldı) silinir — yalnız bu koşuda kavramı görülenlerde.
        const keep = new Set(units.map((u) => u.id));
        const seen = new Set(units.map((u) => u.concept_id));
        // Eşleşmeyen kavramın birimleri SİLİNMEZ (inceleme 2026-10-10: idx kayınca geçerli birimler ve ilerlemesi
        // gidiyordu) — yalnız uyarı. Kaldırılacak birimin ilerlemesi önce yeni birime TAŞINIR: aynı kavram + tür + başlık,
        // yoksa aynı kavram + tür + sıra. Taşınamayan ilerleme sayılır ve yazılır.
        const old = (await fetchAll("exam_units", "id, concept_id, art, titel, idx")).filter((u) => seen.has(u.concept_id) && !keep.has(u.id));
        if (old.length) {
          const byTitel = new Map(units.map((u) => [`${u.concept_id}|${u.art}|${u.titel}`, u.id]));
          const byIdx = new Map(units.map((u) => [`${u.concept_id}|${u.art}|${u.idx}`, u.id]));
          const ziel = new Map(old.map((o) => [o.id, byTitel.get(`${o.concept_id}|${o.art}|${o.titel}`) ?? byIdx.get(`${o.concept_id}|${o.art}|${o.idx}`) ?? null]));
          const prog = [];
          for (let i = 0; i < old.length; i += 200) {
            const { data, error } = await db.from("exam_unit_progress").select("*").in("unit_id", old.slice(i, i + 200).map((u) => u.id));
            if (error) throw new Error(`exam_unit_progress okunamadı — silme durduruldu: ${error.message}`);
            prog.push(...(data ?? []));
          }
          const tasinan = prog.filter((p) => ziel.get(p.unit_id)).map((p) => ({ ...p, unit_id: ziel.get(p.unit_id), notiz: `${p.notiz ?? ""} · taşındı ${p.unit_id}`.trim() }));
          if (tasinan.length) {
            const { error } = await db.from("exam_unit_progress").upsert(tasinan, { onConflict: "user_id,unit_id", ignoreDuplicates: true });
            if (error) throw new Error(`ilerleme taşınamadı — silme durduruldu: ${error.message}`);
          }
          const kayip = prog.length - tasinan.length;
          if (prog.length) say(`   birimler: ilerleme ${tasinan.length} taşındı${kayip ? ` · ⚠ ${kayip} karşılıksız (birim içeriği kalktı)` : ""}`);
        }
        if (eslesmeyenIds.size) say(`   birimler: ⚠ ${eslesmeyenIds.size} kavramın maddesi kaymış — birimleri SİLİNMEDİ, kâğıt/köprü kontrol edilmeli`);
        for (let i = 0; i < old.length; i += 200) {
          const { error } = await db.from("exam_units").delete().in("id", old.slice(i, i + 200).map((u) => u.id));
          if (error) throw new Error(`exam_units eski birim silinemedi: ${error.message}`);
        }
        if (old.length) say(`   birimler: ${old.length} eski kimlik kaldırıldı`);
      }
      const byArt = {}; for (const u of units) byArt[u.art] = (byArt[u.art] ?? 0) + 1;
      report.units = { birim: units.length, sema: visuals.length, eslesmeyen, byArt, ekYersiz };
      if (ekYersiz) say(`   birimler: ${ekYersiz} simülasyon/alıştırma konusuz kâğıtta — birim değil, exam_materials'ta`);
      say(`   birimler: ${units.length} (${Object.entries(byArt).map(([k, v]) => k + " " + v).join(" · ")}) · şema ${visuals.length}${eslesmeyen ? ` · ⚠ ${eslesmeyen} kavramın maddesi bulunamadı` : ""}`);
    }
  }

  // ── 2-ter) KÂĞIT DENETİMİ DÜZELTMELERİ (2026-10-16, uzh-cb: 453 doğrulanmış hata; kâğıtlar yeniden basılmıyor) ──
  // exam_knowledge 'birim-korrektur' = {unit_id | "c:"+concept_id | "m:"+materyal topic: not}. Birim kimlikleri senkronda
  // değişebildiği için harita HER senkronda yeniden kurulur (yoksa notlar sessizce bayatlardı). Elle yazılan notlar
  // 'birim-korrektur-elle'de durur ve birleştirilir. Kaynak: uzh-prep data/kagit-denetim.json — yalnız dogrulama.urteil
  // «echt», uygulandi/kabul/geriAlindi OLMAYAN bulgular (kabul/geri alınan düzeltme bilgi silerdi). Birim metni değişmez.
  if (existsSync(join(UZH, "data/kagit-denetim.json")) && files.length > 0 && fullPicture) {
    const D = read("data/kagit-denetim.json");
    const nrm = (t) => String(t ?? "").replace(/\*\*/g, "").replace(/[«»"„“”]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    const cRows = await fetchAll("exam_concepts", "id, subtopic_id, idx");
    const cByKey = new Map(cRows.map((c) => [`${c.subtopic_id}|${c.idx}`, c]));
    const refToKey = new Map([...kaynakBy].map(([k, v]) => [v, k]));
    const uRows = await fetchAll("exam_units", "id, concept_id, subtopic_id, inhalt, erwartet, pruef_frage");
    const uText = new Map(uRows.map((u) => [u.id, nrm([u.inhalt, u.erwartet, u.pruef_frage].join(" "))]));
    const uByC = new Map(); for (const u of uRows) (uByC.get(u.concept_id) ?? uByC.set(u.concept_id, []).get(u.concept_id)).push(u.id);
    const mRows = (await fetchAll("exam_materials", "topic, content")).map((m) => ({ topic: m.topic, t: nrm(m.content) }));
    const notes = {}; const addN = (k, t) => { notes[k] = notes[k] ? (notes[k].includes(t) ? notes[k] : `${notes[k]} | ${t}`) : t; };
    let toplam = 0, eslesen = 0; const eksik = [];
    for (const [pdf, k] of Object.entries(D.kagitlar ?? {})) for (const [no, m] of Object.entries(k.maddeler ?? {})) for (const b of m.bulgular ?? []) {
      if (b.dogrulama?.urteil !== "echt" || b.uygulandi || b.kabul || b.geriAlindi) continue;
      toplam++;
      const not = `${String(b.zitat).replace(/\*\*/g, "")} → ${String(b.korrektur).replace(/\*\*/g, "")} (${b.problem})`;
      const z = nrm(b.zitat).slice(0, 60); if (z.length < 15) { eksik.push(`${pdf} m${no}`); continue; }
      const c = cByKey.get(refToKey.get(`${pdf} m${no}`));
      let hit = false;
      for (const id of c ? (uByC.get(c.id) ?? []) : uRows.map((u) => u.id)) if (uText.get(id).includes(z)) { addN(id, not); hit = true; }
      for (const mm of mRows) if (mm.t.includes(z)) { addN("m:" + mm.topic, not); hit = true; }
      if (c) addN("c:" + c.id, not);
      if (hit || c) eslesen++; else eksik.push(`${pdf} m${no}: ${String(b.zitat).slice(0, 60)}`);
    }
    const elle = await db.from("exam_knowledge").select("content").eq("key", "birim-korrektur-elle").maybeSingle();
    for (const [kk, v] of Object.entries(JSON.parse(elle.data?.content ?? "{}"))) addN(kk, v);
    if (!DRY) {
      const { error } = await db.from("exam_knowledge").upsert({ key: "birim-korrektur", content: JSON.stringify(notes), updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (error) say(`   ⚠ birim-korrektur yazılamadı: ${error.message.slice(0, 80)}`);
      // EGRESS (2026-10-18): session-start bütün haritayı (≈420 KB) her başlangıçta okuyordu, oysa yalnız o oturumun
      // konularının notlarına bakar. Konu başına 'birim-korrektur:<subtopic>' (birim + "c:" anahtarları) — HER konu için
      // satır yazılır (boşsa {}), ki okuyan taraf «satır yok = bilinmiyor → bütün haritaya dön» diyebilsin. Bütün harita
      // ('birim-korrektur') material_abrufen ("m:" anahtarları) ve geri dönüş için aynen durur.
      const subOfU = new Map(uRows.map((u) => [u.id, u.subtopic_id])), subOfC = new Map(cRows.map((c) => [c.id, c.subtopic_id]));
      const proSub = new Map([...new Set(cRows.map((c) => c.subtopic_id).filter(Boolean))].map((x) => [x, {}]));
      for (const [kk, v] of Object.entries(notes)) { const sub = kk.startsWith("c:") ? subOfC.get(kk.slice(2)) : subOfU.get(kk); if (sub && proSub.has(sub)) proSub.get(sub)[kk] = v; }
      const now = new Date().toISOString();
      const rows = [...proSub].map(([sub, m]) => ({ key: "birim-korrektur:" + sub, content: JSON.stringify(m), updated_at: now }));
      for (let i = 0; i < rows.length; i += 200) {
        const { error: e2 } = await db.from("exam_knowledge").upsert(rows.slice(i, i + 200), { onConflict: "key" });
        if (e2) say(`   ⚠ birim-korrektur:<konu> yazılamadı: ${e2.message.slice(0, 80)}`);
      }
    }
    report.korrektur = { bulgu: toplam, eslesen, eksik: eksik.length, anahtar: Object.keys(notes).length };
    say(`2h) kâğıt düzeltmeleri: ${eslesen}/${toplam} bulgu MAX'ta not olarak · ${Object.keys(notes).length} anahtar${eksik.length ? ` · ⚠ ${eksik.length} EŞLEŞMEDİ: ${eksik.slice(0, 3).join("; ")}` : ""}${DRY ? " · kuru — yazılmadı" : ""}`);
  }

  // ── Geçiş 2: kâğıt başına sorular, çalışma kaydı, durum ───────────────
  for (const e of entries) {
    const { eth, sbfi } = kagitSorulari(e.f, e.j, e.subject, e.singleTarget);
    for (const r of [...eth, ...sbfi]) URETILEN.add(qKey(r));
  }
  if (existsSync(join(UZH, "data/eth_sozlu.json"))) {
    for (const r of ethSozluSatirlari(read("data/eth_sozlu.json"), syllabusIds).rows) URETILEN.add(qKey(r));
  }
  uretilenTam = unreadable === 0;
  for (const { f, rel, j, subject, singleTarget, targets, changed } of entries) {
    if (!changed) continue;

    // ETH/SBFI soruları dosyanın tamamına ait; çok konulu dosyada hangi alt
    // konuya düştükleri bilinmiyor, o yüzden subtopic_id boş bırakılıyor
    // (derse bağlı kalıyorlar). Tahmin etmek uydurma olurdu.
    const { eth, sbfi } = kagitSorulari(f, j, subject, singleTarget);
    // Konudan bağımsız (subtopic undefined): eşleme değişince eski alt konudaki kopya da
    // bulunur. Ama yalnız hiçbir güncel kaynağın üretmediği satır silinir (syncQuestionRows).
    await syncQuestionRows({ subject, subtopic: undefined, sources: ["eth_protocol", "sbfi"] }, [...eth, ...sbfi]);
    ethQ += eth.length; sbfiQ += sbfi.length;

    // ÇALIŞMA SİNYALİ: konuyu çalıştığı gün PDF'ini üretiyor. En riskli
    // varsayım "dün ne çalıştın bilinmiyor"du; bu onu bedavaya çözüyor.
    // Çok konulu dosyada o gün YEDİ alt konuyu birden çalışmış oluyor.
    const mtime = statSync(join(UZH, dir, f)).mtime;
    const studiedOn = mtime.toISOString().slice(0, 10);
    const logged = [...new Set(targets.filter(Boolean))];
    if (!DRY && logged.length > 0) {
      await db.from("exam_study_log").upsert(
        logged.map((t) => ({ user_id: USER_ID, subtopic_id: t, studied_on: studiedOn, source: "sidecar_mtime" })),
        { onConflict: "user_id,subtopic_id,studied_on" },
      );
    }
    studied += logged.length;
    await mark(rel, { concepts: targets.filter(Boolean).length, eth: eth.length, sbfi: sbfi.length, topics: logged.length });
  }
  // 2026-10-12: kâğıttan ÇIKARILAN görev (math-p10 → p25) dosya durduğu için
  // öksüz temizliğine girmiyor, syncQuestionRows da yalnız güncel metinlere
  // bakıyor — satır sonsuza dek kalıyordu. Değişen kâğıtların derslerinde,
  // hiçbir güncel kaynağın (kâğıtlar + eth_sozlu) üretmediği satır siliniyor.
  // Fazlası çıkarsa bir şey ters gidiyor demektir: silinmez, uyarılır.
  const degisenDers = [...new Set(entries.filter((e) => e.changed).map((e) => e.subject))];
  if (uretilenTam && files.length > 0 && degisenDers.length > 0) {
    const kaynak = existsSync(join(UZH, "data/eth_sozlu.json")) ? ["sbfi", "eth_protocol"] : ["sbfi"];
    const satir = await fetchAll("exam_questions", "id, source, subtopic_id, source_ref, question_de, subject_code", (q) => q.in("subject_code", degisenDers).in("source", kaynak));
    const bayat = satir.filter((r) => !URETILEN.has(qKey(r)));
    if (bayat.length > 25) {
      say(`   ⚠ ${bayat.length} kaynaksız soru — çok fazla, SİLİNMEDİ (kontrol et)`);
    } else if (bayat.length > 0) {
      if (!DRY) {
        const { error } = await db.from("exam_questions").delete().in("id", bayat.map((r) => r.id));
        if (error) throw new Error(`kaynaksız soru silinemedi: ${error.message}`);
      }
      say(`   kâğıttan çıkarılan soru: ${bayat.length} ${DRY ? "(dry-run, silinmedi)" : "kaldırıldı"} — ${bayat.map((r) => `${r.subject_code}/${r.subtopic_id ?? "-"}: ${r.question_de.slice(0, 40).replace(/\s+/g, " ")}`).join(" | ")}`);
    }
  }
  // Köprü ancak bütün kâğıtlar onunla aktarıldıktan SONRA işleniyor: yarıda
  // patlayan bir koşu köprüyü "aktarıldı" saymasın.
  if (existsSync(join(UZH, KOPRU_REL))) {
    await mark(KOPRU_REL, { dosyalar: Object.keys(kopru.dosyalar ?? {}).length, kopruyle: viaKopru });
  }
  if (existsSync(join(UZH, SORU_KONU_REL))) await mark(SORU_KONU_REL, { kagit: Object.keys(SORU_KONU).length });

  // ── Öksüz kâğıtlar ──────────────────────────────────────────────────
  // uzh-prep'te yeniden adlandırılan eski kâğıt (chem-atom-01 → chem-p01)
  // MAX'ta kalıyor ve sonsuza dek eski kavramlardan soru üretiyordu. Yalnız
  // bu koşuda BÜTÜN kâğıtlar aktarıldıysa temizleniyor — atlanan bir kâğıt
  // aynı alt konuya yazıyor olabilir ve o zaman silinen kavram geri gelmez.
  // Yeni bir kâğıdın yazdığı alt konu silinmiyor: fazlalığı zaten yukarıda
  // (idx >= count) temizlendi.
  const onDisk = new Set(files.map((f) => join(dir, f)));
  const { data: stateRows } = await db.from("exam_sync_state").select("source_path").like("source_path", `${dir}/%`);
  const orphans = (stateRows ?? []).map((r) => r.source_path).filter((p) => !onDisk.has(p));
  let orphanCleaned = 0;
  for (const p of files.length === 0 ? [] : orphans) {
    const konuId = p.slice(dir.length + 1).replace(/\.json$/, "");
    if (!syllabusIds.has(konuId)) { say(`  ⚠ öksüz ${konuId}: çok konulu eski kâğıt — hangi alt konulara yazdığı bilinmiyor, elle bakılmalı`); continue; }
    if (!DRY) {
      // Kavramları writeConceptsStable zaten temizledi (artık hiçbir kâğıtta
      // yoklar); burada yalnız sorular ve durum satırı kalıyor.
      // Eski tek-konulu kâğıdın ETH/SBFI soruları bu alt konuya bağlıydı;
      // yeni kâğıt aynı soruları derse bağlı olarak zaten getirdi.
      // Yalnız hiçbir güncel kaynağın üretmediği satırlar (6. adımın aynı alt konuya bağladığı ETH sorusu kalır).
      const eski = await fetchAll("exam_questions", "id, source, subtopic_id, source_ref, question_de", (q) => q.eq("subtopic_id", konuId).in("source", ["eth_protocol", "sbfi"]));
      const bayat = uretilenTam ? eski.filter((r) => !URETILEN.has(qKey(r))).map((r) => r.id) : [];
      for (let i = 0; i < bayat.length; i += 200) await db.from("exam_questions").delete().in("id", bayat.slice(i, i + 200));
      await db.from("exam_sync_state").delete().eq("source_path", p);
    }
    orphanCleaned++;
    say(`   öksüz ${konuId}: ${writtenTargets.has(konuId) ? "kavramları yeni kâğıttan geldi, eski sorular" : "kavramları ve soruları"} temizlendi`);
  }

  report.sidecar = { dosya: files.length, kavram: concepts, kopruyle: viaKopru, ethSoru: ethQ, sbfiSoru: sbfiQ, degismeyen: skipped, cokKonulu: multi, baglanamayan: unresolved, kopruHedefiYok: badTarget, oksuzTemizlenen: orphanCleaned };
  if (dusurulen.length) say(`   düşürülmüş kâğıt (MAX'a girmez): ${dusurulen.join("; ")}`);
  say(`2) konu dosyaları  : ${files.length} dosya (${skipped} değişmemiş) · ${concepts} kavram (${viaKopru} köprüyle) · ${ethQ} ETH + ${sbfiQ} SBFI soru · ${studied} çalışma kaydı${multi ? ` · ${multi} çok konulu` : ""}${unresolved ? ` · ⚠ ${unresolved} bağlanamayan kavram` : ""}${orphanCleaned ? ` · ${orphanCleaned} öksüz temizlendi` : ""}`);
}

// ── 2b) Kural/yapı özeti (2026-10-08) ─────────────────────────────────
// uzh-prep tools/max-kural-ozeti.js → data/max-kural-ozeti.md (max-aktar.js
// her aktarımdan önce yeniden derler). exam_knowledge tablosu migration
// 0049 ile geliyor; yoksa yalnız bildirilir, aktarım sürer.
{
  const rel = "data/max-kural-ozeti.md";
  if (existsSync(join(UZH, rel))) {
    const content = readFileSync(join(UZH, rel), "utf-8");
    let durum = "kuru çalıştırma — yazılmadı";
    if (!DRY) {
      const { error } = await db.from("exam_knowledge").upsert(
        { key: "kural-ozeti", content, updated_at: new Date().toISOString() },
        { onConflict: "key" },
      );
      durum = error ? `YAZILAMADI (${error.message.slice(0, 80)}) — migration 0049 uygulanmış mı?` : "yüklendi";
    }
    report.kuralOzeti = { karakter: content.length, durum };
    say(`2b) kural özeti   : ${content.length} karakter · ${durum}`);
  } else {
    say(`2b) kural özeti   : ${rel} yok — uzh-prep'te node tools/max-kural-ozeti.js`);
  }
}

// ── 2c) Werkliste sınav notları + okuma durumu (2026-10-08) ───────────
// uzh-prep'te seçili her eser için doğrulanmış sınav notu var (açılış anlatımı,
// yapı, izlekler, kilit sahneler, sık sorular + cevap iskeleti, tuzaklar) ve
// Suat'ın bildirdiği sayfa imi. MAX'ın werk oturumu bunların hiçbirini görmüyor,
// eserin metni de olmadığından "Lass IHN die Stelle nennen" diyordu.
// exam_knowledge 'werk-notlar:<ders>' = JSON {eserler:[{eser,yazar,not,okuma}]}.
{
  const slug = (t) => String(t).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const notFiles = ["data/werkliste-sinav-notlari.json", "data/werkliste-sinav-notlari-fr-en.json"].filter((r) => existsSync(join(UZH, r)));
  const notlar = notFiles.flatMap((r) => { const j = read(r).eserler; return Array.isArray(j) ? j : Object.values(j); });
  const secimRel = "data/werkliste-secim.json";
  const imRel = "data/werkliste-sayfa-imi.json";
  const secim = existsSync(join(UZH, secimRel)) ? read(secimRel).secim ?? [] : [];
  const imler = existsSync(join(UZH, imRel)) ? read(imRel).kitaplar ?? {} : {};
  const out = {};
  const eksik = [];
  for (const w of secim) {
    const n = notlar.find((x) => slug(x.eser) === slug(w.eser)) ?? null;
    if (!n) eksik.push(w.eser);
    const im = (imler[slug(w.eser)]?.imler ?? []).slice(-1)[0] ?? null;
    (out[w.dil] = out[w.dil] ?? []).push({ eser: w.eser, yazar: w.yazar, tur: w.tur ?? null, sayfa: w.sayfa ?? null, not: n, okuma: im ? { sayfa: im.sayfa, tarih: im.tarih } : null });
  }
  let durum = "kuru çalıştırma — yazılmadı";
  if (!DRY) {
    const rows = Object.entries(out).map(([dil, eserler]) => ({ key: `werk-notlar:${dil}`, content: JSON.stringify({ eserler }), updated_at: new Date().toISOString() }));
    const { error } = rows.length ? await db.from("exam_knowledge").upsert(rows, { onConflict: "key" }) : { error: null };
    durum = error ? `YAZILAMADI (${error.message.slice(0, 80)})` : "yüklendi";
  }
  report.werkNotlar = { eser: secim.length, notlu: secim.length - eksik.length, notuYok: eksik, durum };
  say(`2c) werk notları : ${secim.length - eksik.length}/${secim.length} eserin sınav notu${eksik.length ? ` · notu YOK: ${eksik.join(", ")}` : ""} · ${durum}`);
}

// ── 2d) Zayıf noktalar (2026-10-08) ─────────────────────────────────
// uzh-prep data/zayif-noktalar.json: Suat'ın «anlamadım» dediği yerler, alt konu kimliğiyle.
// MAX o konuda oturum açınca önce bunları ele alsın. Yalnız açık olanlar.
{
  const rel = "data/zayif-noktalar.json";
  if (existsSync(join(UZH, rel))) {
    const acik = (read(rel).noktalar ?? []).filter((n) => !/^(kapandi|kapalı|kapali|tamam)/i.test(String(n.durum ?? "")))
      .map((n) => ({ id: n.id, konular: n.konular ?? [], baslikDe: n.baslikDe ?? null, neAnlasilmadi: n.neAnlasilmadi ?? null, dogruAnlatim: n.dogruAnlatim ?? null, genelKural: n.genelKural ?? null }));
    let durum = "kuru çalıştırma — yazılmadı";
    if (!DRY) {
      const { error } = await db.from("exam_knowledge").upsert({ key: "zayif-noktalar", content: JSON.stringify(acik), updated_at: new Date().toISOString() }, { onConflict: "key" });
      durum = error ? `YAZILAMADI (${error.message.slice(0, 80)})` : "yüklendi";
    }
    report.zayifNokta = { acik: acik.length, durum };
    say(`2d) zayıf nokta  : ${acik.length} açık kayıt · ${durum}`);
  }
}

// ── 2e) uzh-prep ölçümleri: gerçek okuma + yazılı kısım (2026-10-08) ───────
// UZH-Prognose için. exam_study_log «çalışıldı»yı kâğıdın ÜRETİLDİĞİ güne göre yazıyordu;
// gerçek okuma ve yazılı notlar uzh-prep tools/max-olcum-uret.js'ten gelir.
{
  const rel = "data/max-olcum.json";
  if (existsSync(join(UZH, rel))) {
    const content = readFileSync(join(UZH, rel), "utf-8");
    let durum = "kuru çalıştırma — yazılmadı";
    // KORUMA (2026-10-20, uzh-cb): okuması tamamen 0 olan girdi, önceki satırda okunan>0 varken YAZILMAZ — boş bir üretim
    // prognose'u «hepsi okunmamış = 2.0»a, Gesamtprüfung'u okunmamış konulara düşürüyordu. Eski satır korunur.
    const okunanVar = (txt) => { try { return Object.values(JSON.parse(txt)?.okuma ?? {}).some((v) => Number(v?.okunan) > 0); } catch { return false; } };
    let atla = false;
    if (!okunanVar(content)) {
      const { data: alt } = await db.from("exam_knowledge").select("content").eq("key", "uzh-prep-olcum").maybeSingle();
      if (alt?.content && okunanVar(alt.content)) { atla = true; durum = "ATLANDI — yeni girdide okuma hep 0, önceki satırda >0 (eski satır korundu)"; }
    }
    if (!DRY && !atla) {
      const { error } = await db.from("exam_knowledge").upsert({ key: "uzh-prep-olcum", content, updated_at: new Date().toISOString() }, { onConflict: "key" });
      durum = error ? `YAZILAMADI (${error.message.slice(0, 80)})` : "yüklendi";
    }
    report.olcum = { durum };
    say(`2e) ölçüm girdisi: okuma + yazılı · ${durum}`);
  } else say(`2e) ölçüm girdisi: ${rel} yok — uzh-prep'te node tools/max-olcum-uret.js`);
}

// ── 2f) GERÇEK SINAV GÖREVLERİ — sorular/ + sorular_metin/ (2026-10-09) ─────
// Suat: «MAX'ın sorular, sorular_metin tüm sorularına + ETH sözlü sorularına erişimi olsun, aynı soruları
// sorabilsin ya da UZH seviyesinde benzerini üretebilsin.» uzh-prep data/exam_tasks_v2.json = bu iki
// klasörden ayrıştırılmış 1265 SBFI görevi. Hepsi exam_questions 'sbfi_aufgabe'; konusu varsa bağlı, yoksa
// derse — oturumda terim eşleşmesiyle seçilir (exam-mode). Dosya değişmediyse atlanır.
{
  const rel = "data/exam_tasks_v2.json", relEk = "data/exam_tasks_ek.json"; // ek: ayrıştırıcının bölemediği kâğıtlar
  // 2026-10-11: konusuz görevlerin anlamla atanmış konusu (uzh-prep data/sbfi-gorev-konu.json; 665'in 480'i bağlandı)
  const relKonu = "data/sbfi-gorev-konu.json", konuVar = existsSync(join(UZH, relKonu));
  const KONU = konuVar ? (read(relKonu).eslesme ?? {}) : {};
  const ekVar = existsSync(join(UZH, relEk));
  // 2026-11-21: çözümü olmayan gerçek görevlere doğrulanmış çözüm (uzh-prep data/sbfi-cozum-ek.json: resmî Korrekturschlüssel ya da
  // iki kez bağımsız çözülüp uyuşan). YALNIZ g.cozum yoksa kullanılır (kaynağın kendi çözümü önce gelir). Soru + çözüm blok sınırını
  // (edge lern-auswahl blockZeichenMax 6000) aşarsa eklenmez — yoksa soru bloktan düşerdi (2025a-wirtschaft-19sf-aiv3).
  // 2026-11-21: SBFI MATEMATİK görevlerinin PDF metni formülü bozuyor («2 f ( x ) a x e  a» — MAX bunu sesli okuyordu). uzh-prep
  // data/matura-havuz.json = aynı görevler PDF sayfaları GÖRÜLEREK yazılmış (f_a(x) = a²·x·e^(−a·x)). Havuzda olan görevin soru metni
  // oradan kurulur; ham PDF metni exam_tasks_v2.json'da kalır (kayıp yok). Havuz yoksa davranış aynı.
  const relHavuz = "data/matura-havuz.json", havuzVar = existsSync(join(UZH, relHavuz));
  const HAVUZ = new Map(havuzVar ? (read(relHavuz).gorevler ?? []).map((h) => [h.id, h]) : []);
  const havuzMetin = (h) => [`${h.no} ${h.konu ?? ""}${h.puan ? ` (${h.puan} Punkte)` : ""}`.trim(), h.soruMetni ?? "",
    ...(h.altMaddeler ?? []).map((m) => `${m.harf}) ${m.metin}${m.puan ? ` (${m.puan} P)` : ""}`)].filter((x) => String(x).trim()).join("\n");
  const relCozum = "data/sbfi-cozum-ek.json", cozumVar = existsSync(join(UZH, relCozum));
  const COZUM_EK = cozumVar ? read(relCozum) : {};
  // 2026-11-21: bazı SBFI PDF'leri Korrekturschlüssel'i metin katmanında GÖRÜNMEZ (beyaz) yazı olarak taşıyor; PDF metni onu soruya
  // katmıştı (2025a-chemie-23gf-a4 «Temperatur senken (0.5P) …» — MAX cevabı soruyla birlikte okuyordu). uzh-prep data/sbfi-soru-temiz.json
  // = {gorevler: {id: {soru, anahtar[]}}}: soru sayfada GÖRÜNEN metin, anahtar gizli metin. Soru metni oradan kurulur; anahtar meta.loesung'a
  // gider — YALNIZ g.cozum ve sbfi-cozum-ek yoksa (sıra: kaynak çözüm → ek çözüm → bu anahtar). Ham metin exam_tasks_v2.json'da kalır.
  const relTemiz = "data/sbfi-soru-temiz.json", temizVar = existsSync(join(UZH, relTemiz));
  const TEMIZ = new Map(temizVar ? Object.entries(read(relTemiz).gorevler ?? {}).filter(([, v]) => typeof v?.soru === "string" && v.soru.trim()) : []);
  if (existsSync(join(UZH, rel)) && (!(await unchanged(rel)) || (ekVar && !(await unchanged(relEk))) || (konuVar && !(await unchanged(relKonu))) || (cozumVar && !(await unchanged(relCozum))) || (havuzVar && !(await unchanged(relHavuz))) || (temizVar && !(await unchanged(relTemiz))))) {
    const DERS = { biologie: "biologie", chemie: "chemie", geschichte: "geschichte", geographie: "geografie", wirtschaft: "wirtschaft_recht",
      deutsch: "deutsch", englisch: "englisch", franzoesisch: "franzoesisch", mathematik: "mathematik" };
    // 2026-12-04: alt konu satırın DERSİNE ait olmalı. SF Bio+Chem «Teil_CH» görevleri chemie olarak yazılıyor (dersAsil) ama
    // exam_tasks_v2 `konular`ı v1'in otomatik eşlemesinden bio-* taşıyordu (2024b-biologie-16sf-a2 Phosphatpuffer → bio-mol-02):
    // satır subject chemie + subtopic bio-mol-02 oluyordu — biyoloji oturumu dersle süzdüğü için göremiyor, kimya oturumu konuyla
    // süzdüğü için göremiyordu. Ders uyuşmayan aday atlanır; sıradaki aday (sbfi-gorev-konu.json, anlamla) devreye girer.
    const fachVon = new Map((await fetchAll("exam_syllabus_topics", "subtopic_id, subject_code")).map((t) => [t.subtopic_id, t.subject_code]));
    const gueltig = new Set(fachVon.keys());
    const G = [...(read(rel).gorevler ?? []), ...(ekVar ? read(relEk).gorevler ?? [] : [])].filter((g) => !g.gorevDegil && DERS[g.ders] && g.metin);
    // PDF metninde NUL ve kontrol karakterleri var — Postgres «unsupported Unicode escape» ile reddediyordu
    // (2026-10-09: aktarım bu adımda çöküp sonraki adımları da koşturmuyordu).
    const temiz = (t) => String(t ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").replace(/[\uD800-\uDFFF]/g, "");
    let ekKullanilan = 0, ekSinir = 0, temizAnahtar = 0, temizSinir = 0;
    // blok sınırı soru metninin KULLANILAN hâliyle ölçülür (temiz soru varsa o; yoksa eskisi gibi ham metin)
    const soruMetni = (g) => (TEMIZ.has(g.id) ? TEMIZ.get(g.id).soru : g.metin);
    const ekLoesung = (g) => { const e = COZUM_EK[g.id]; const l = Array.isArray(e?.loesung) ? e.loesung.filter((x) => typeof x === "string" && x.trim()) : [];
      if (!l.length) return []; if (temiz(soruMetni(g)).length + l.join(" · ").length > 6000) { ekSinir++; return []; } ekKullanilan++; return l; };
    const anahtarLoesung = (g) => { const t = TEMIZ.get(g.id); const l = Array.isArray(t?.anahtar) ? t.anahtar.filter((x) => typeof x === "string" && x.trim()) : [];
      if (!l.length) return []; if (temiz(t.soru).length + l.join(" · ").length > 6000) { temizSinir++; return []; } temizAnahtar++; return l; };
    const rows = G.map((g) => ({
      // 2026-11-20 B2: SF Bio+Chem «Teil_CH» görevleri kimyadır (uzh-prep dersAsil); ders=biologie geriye uyum için kalır
      subject_code: DERS[g.dersAsil ?? g.ders] ?? DERS[g.ders], subtopic_id: ((fach) => (g.konular ?? []).find((k) => fachVon.get(k) === fach) ?? (KONU[g.id] ?? []).find((k) => fachVon.get(k) === fach) ?? null)(DERS[g.dersAsil ?? g.ders] ?? DERS[g.ders]), source: "sbfi_aufgabe",
      // TAM METİN (2026-10-11, Suat: «her soru tam metniyle ve beklenen cevabın tamamıyla»): eskiden 3000 / 1500'de kesiliyordu
      question_de: (HAVUZ.has(g.id) ? temiz(havuzMetin(HAVUZ.get(g.id))) : temiz(soruMetni(g))).slice(0, 20000), year: Number(String(g.oturum ?? "").slice(0, 4)) || null, source_ref: g.id,
      expected_skeleton: g.cozum ? [temiz(typeof g.cozum === "string" ? g.cozum : JSON.stringify(g.cozum)).slice(0, 12000)] : [],
      // B4 (Kademe 2): tam çözüm satırları — yalnız Prüfungsblock okur (edge lern-auswahl.loesungZeile); expected_skeleton aynen kalır.
      meta: ((l) => (l.length ? { loesung: l.map(temiz) } : {}))(((k) => (k.length ? k : ((e) => (e.length ? e : anahtarLoesung(g)))(ekLoesung(g))))(g.cozum && typeof g.cozum === "object" ? aufgabeLoesung(g.cozum) : typeof g.cozum === "string" && g.cozum.trim() ? [temiz(g.cozum)] : [])), // önceki: {} (1272/1272)
    }));
    if (!DRY) {
      await db.from("exam_questions").delete().eq("source", "sbfi_aufgabe");
      await upsertAll("exam_questions", rows);
      await mark(rel, { aufgaben: rows.length });
      if (ekVar) await mark(relEk, { aufgaben: rows.length });
      if (konuVar) await mark(relKonu, { aufgaben: rows.length });
      if (cozumVar) await mark(relCozum, { ek: ekKullanilan });
      if (havuzVar) await mark(relHavuz, { metin: rows.filter((r) => HAVUZ.has(r.source_ref)).length });
      if (temizVar) await mark(relTemiz, { metin: rows.filter((r) => TEMIZ.has(r.source_ref) && !HAVUZ.has(r.source_ref)).length, anahtar: temizAnahtar });
    }
    const temizMetin = rows.filter((r) => TEMIZ.has(r.source_ref) && !HAVUZ.has(r.source_ref)).length;
    report.aufgaben = { gorev: rows.length, konulu: rows.filter((r) => r.subtopic_id).length, cozumlu: rows.filter((r) => r.meta?.loesung?.length).length, ekCozum: ekKullanilan, ekSinirAsan: ekSinir, temizMetin, temizAnahtar, temizSinirAsan: temizSinir };
    say(`2f) SBFI görevleri: ${rows.length} (${rows.filter((r) => r.subtopic_id).length} konulu · ${rows.filter((r) => r.meta?.loesung?.length).length} çözümlü, ${ekKullanilan} ek çözüm${ekSinir ? `, ${ekSinir} sınırı aştığı için eklenmedi` : ""} · ${temizMetin} soru metni anahtarsız (sbfi-soru-temiz), ${temizAnahtar} anahtar çözüm${temizSinir ? `, ${temizSinir} sınırı aştı` : ""}) · ${DRY ? "kuru" : "yüklendi"}`);
  } else say(`2f) SBFI görevleri: değişmedi`);
}

// ── 2g) ETH YAZILI SINAVLARI — Matematik (2026-10-09) ──────────────────────
// Suat: «ETH'nin de tüm sınav sorularına erişsin, kullanabilsin.» Sözlü ETH soruları (eth_sozlu.json, 234 UZH
// dersi sorusu) zaten 6) adımında. Burada eth-entrance-exam/metin_written: 41 Matematik kâğıdı «Aufgabe n»
// başlıklarından bölünür → exam_questions 'eth_written' (konusuz; oturumda terim eşleşmesiyle). Fizik UZH'de
// yok → alınmaz. ETH ≠ UZH: etiket ve talimat bunu söyler (hafıza: eth-sinav-kaynagi).
{
  const dir = join(UZH, "..", "eth-entrance-exam", "metin_written");
  const COZUM_EK_ETH = existsSync(join(UZH, "data/sbfi-cozum-ek.json")) ? read("data/sbfi-cozum-ek.json") : {};
  // 2026-11-22: metin katmanında üs/kesir/kök bozuk görevler PDF sayfasına bakılarak yeniden yazıldı (uzh-prep data/eth-yazili-temiz.json,
  // anahtar = source_ref). Varsa soru metni oradan; ham metin eth-entrance-exam'da aynen kalır. Dosya yoksa davranış değişmez.
  const ETH_TEMIZ = existsSync(join(UZH, "data/eth-yazili-temiz.json")) ? (read("data/eth-yazili-temiz.json").gorevler ?? {}) : {};
  let ethTemizKullanilan = 0;
  if (existsSync(dir)) {
    const temiz = (t) => String(t ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "").replace(/[\uD800-\uDFFF]/g, "");
    const files = readdirSync(dir).filter((f) => /^mathe/i.test(f) && f.endsWith(".txt") && !/ohne_loesung/.test(f));
    const rows = []; let ethCozumBolum = 0, ethIcCozum = 0;
    for (const f of files) {
      // Taranmış PDF'lerin metni boş — uzh-prep data/eth-yazili-ocr (Gemini belge okuma, tools/eth-yazili-ocr.mjs).
      let t = temiz(readFileSync(join(dir, f), "utf-8"));
      const ocr = join(UZH, "data", "eth-yazili-ocr", f);
      // OCR dosyası VARSA o geçer (2026-10-10: mathe_ii_2012 metin katmanı 1979 karakter ama yalnız formül parçası — soru cümlesi
      // yoktu, 0 görev çıkıyordu; macOS Vision ile okundu, kesirler metin katmanından).
      if (existsSync(ocr)) t = temiz(readFileSync(ocr, "utf-8"));
      // 2026-11-22 (canlı denetim): LaTeX PDF metin katmanı umlautu ayrı yazıyor («L¨osungen», «m¨ussen») → birleştir.
      t = t.replace(/¨\s?([aouAOU])/g, (_, v) => ({ a: "ä", o: "ö", u: "ü", A: "Ä", O: "Ö", U: "Ü" })[v]);
      // 2026-11-22: bazı kâğıtlarda resmî ÇÖZÜM bölümü («Lösungen» başlığı) sonda — son görevin metnine yapışıyordu (cevap sızıntısı).
      // Soru metninden ayrılır; kaybolmaz: aynı numarayla bölünüp görevin meta.loesungRoh alanına gider (DOĞRULANMAMIŞ ham resmî çözüm —
      // meta.loesung DEĞİL; edge okumaz). Ham dosya eth-entrance-exam'da aynen durur.
      let cozumTeil = "";
      { const m = /\n\s*L(?:ö|oe)sung(?:en)?(?:\s+Mathematik\b[^\n]*)?\s*\n/.exec(t); const sonra = m ? t.slice(m.index + m[0].length) : "";
        // kes: başlıktan sonra görev numarası 1'den yeniden başlıyor (çözümlü kopya) — eşik yok (mathe_i_2024'te başlık metnin %24'ündeydi)
        if (m && /^\s*(?:Aufgabe\s+1\b|L(?:ö|oe)sung\s+1\b|1[.)]\s)/m.test(sonra) && /^\s*(?:Aufgabe\s+1\b|1[.)]\s)/m.test(t.slice(0, m.index))) { cozumTeil = sonra; t = t.slice(0, m.index); } }
      const yil = Number((/(\d{4})/.exec(f) ?? [])[1]) || null;
      // Başlık iki kalıpta: «Aufgabe 3» (yeni kâğıtlar) ya da satır başında «3.» (eski). Yalnız SIRAYLA artan
      // numara yeni görev açar — alt maddeler («1.1», «a)») ve rastgele sayılar bölmez.
      const teile = []; let cur = null, beklenen = 1;
      for (const line of t.split("\n")) {
        const m = /^\s*(?:Aufgabe\s+(\d+)|(\d{1,2})[.)]\s)/.exec(line);
        const n = m ? Number(m[1] ?? m[2]) : null;
        if (n !== null && n === beklenen) { if (cur) teile.push(cur); cur = line + "\n"; beklenen = n + 1; }
        else if (cur !== null) cur += line + "\n";
      }
      if (cur) teile.push(cur);
      const cozumler = [];
      if (cozumTeil) { let c = null, bek = 1;
        for (const line of cozumTeil.split("\n")) { const m = /^\s*(?:(?:Aufgabe|L(?:ö|oe)sung)\s+(\d+)|(\d{1,2})[.)]\s)/.exec(line); const n = m ? Number(m[1] ?? m[2]) : null;
          if (n !== null && n === bek) { if (c) cozumler.push(c); c = line + "\n"; bek = n + 1; } else if (c !== null) c += line + "\n"; }
        if (c) cozumler.push(c); }
      ethCozumBolum += cozumTeil ? 1 : 0;
      // 2026-11-22: çözümlü alıştırma kâğıdında (mathe_beispiel_2021) her alt maddenin ardında tek satırlık «Lösung:» + çözüm — soru metninden
      // ayrılır (bir sonraki «(b)» alt maddesine ya da görev sonuna kadar), ham çözüm olarak saklanır.
      const icCozum = (x) => { const L = x.split("\n"), soru = [], coz = []; let icinde = false;
        for (const line of L) { if (/^\s*L(?:ö|oe)sung:\s*$/.test(line)) { icinde = true; coz.push(line); continue; }
          if (icinde && /^\s*\([a-z]\)\s/.test(line)) icinde = false;
          (icinde ? coz : soru).push(line); }
        return { soru: soru.join("\n"), coz: coz.join("\n").trim() }; };
      teile.forEach((x0, i) => { const ic = icCozum(x0); const x = ic.soru; if (ic.coz) ethIcCozum++; const q = x.trim().replace(/\n{3,}/g, "\n\n"); if (q.length >= 40) { const ref = `${f}#${i + 1}`; const e = COZUM_EK_ETH[ref]; const l = Array.isArray(e?.loesung) ? e.loesung.filter((x) => typeof x === "string" && x.trim()).map(temiz) : [];
        // 2026-11-21: meta HER satırda (karışık upsert'te NOT NULL); çözüm yalnız data/sbfi-cozum-ek.json'da doğrulanmışsa
        const qT = typeof ETH_TEMIZ[ref]?.soru === "string" && ETH_TEMIZ[ref].soru.trim() ? (ethTemizKullanilan++, temiz(ETH_TEMIZ[ref].soru).trim()) : q;
        rows.push({ subject_code: "mathematik", subtopic_id: null, source: "eth_written", question_de: qT.slice(0, 20000), year: yil, source_ref: ref, meta: { ...(l.length && q.length + l.join(" · ").length <= 6000 ? { loesung: l } : {}), ...(cozumler.length === teile.length && cozumler[i] ? { loesungRoh: temiz(cozumler[i]).trim().slice(0, 6000), loesungRohQuelle: "offizielle ETH-Lösung (Text-Layer, ungeprüft)" } : {}), ...(ic.coz ? { loesungRoh: temiz(ic.coz).slice(0, 6000), loesungRohQuelle: "ETH-Übungsblatt mit Lösungen (Text-Layer, ungeprüft)" } : {}) } }); } });
    }
    if (!DRY) { await db.from("exam_questions").delete().eq("source", "eth_written"); await upsertAll("exam_questions", rows); }
    report.ethWritten = { kagit: files.length, aufgabe: rows.length, cozumlu: rows.filter((r) => r.meta?.loesung?.length).length, cozumBolumuAyrilan: ethCozumBolum, hamCozumlu: rows.filter((r) => r.meta?.loesungRoh).length, umlautBozuk: rows.filter((r) => /¨/.test(r.question_de)).length, cozumSizinti: rows.filter((r) => /\n\s*L(?:ö|oe)sungen(?:\s+Mathematik\b[^\n]*)?\s*\n|\n\s*L(?:ö|oe)sung:\s*\n/.test(r.question_de)).length };
    say(`2g) ETH yazılı   : ${files.length} Matematik kâğıdı · ${rows.length} Aufgabe · sayfadan yeniden yazılan ${ethTemizKullanilan} · çözüm bölümü ayrılan ${ethCozumBolum} kâğıt · iç «Lösung:» ayrılan ${ethIcCozum} görev · ham çözümlü ${report.ethWritten.hamCozumlu} · kalan «Lösungen» ${report.ethWritten.cozumSizinti} · kalan ¨ ${report.ethWritten.umlautBozuk} · ${DRY ? "kuru" : "yüklendi"}`);
  } else say(`2g) ETH yazılı   : ${dir} yok`);
}

// ── 3) Werkliste + Vertiefung ─────────────────────────────────────────
// Bu adım en yüksek değerli: Deutsch/Französisch/Englisch sözlüleri metin
// parçasıyla başlıyor ve MAX'ın elinde eser listesi olmadığı için üçü de
// "listen yok" deyip duruyordu.
{
  // 2026-10-08: KESİN seçim data/werkliste-secim.json'da (2026-09-27 kararı,
  // 6 DE + 3 FR + 3 EN). werkliste.json'un `secim` alanı `_DEVRILDI` ile
  // geçersiz ilan edilmişti ama burası hâlâ onu okuyordu → MAX eski listeyle
  // (Werther, Judenbuche, Keller …) prova ettiriyordu. Yeni dosya varsa o
  // okunur; yoksa eski davranış.
  const relSecim = "data/werkliste-secim.json";
  const useSecim = existsSync(join(UZH, relSecim));
  const rel = useSecim ? relSecim : "data/werkliste.json";
  if (existsSync(join(UZH, rel))) {
    const j = read(rel);
    const LANG = { deutsch: "deutsch", franzoesisch: "franzoesisch", englisch: "englisch" };
    let works = 0;
    for (const [src, code] of Object.entries(LANG)) {
      const list = useSecim
        ? (Array.isArray(j.secim) ? j.secim : []).filter((w) => w?.dil === src)
        : j.secim?.[src] ?? [];
      if (list.length === 0) continue;
      const mapped = list.map((w) => ({ autor: w.yazar ?? "", titel: w.eser ?? "", gattung: w.tur ?? "" }));
      if (!DRY) {
        const { error } = await db.from("exam_user_config").upsert(
          { user_id: USER_ID, subject_code: code, works: mapped, updated_at: new Date().toISOString() },
          { onConflict: "user_id,subject_code" },
        );
        if (error) throw new Error(`werkliste ${code}: ${error.message}`);
      }
      works += mapped.length;
    }
    report.werkliste = works;
    say(`3) Werkliste       : ${works} eser (Deutsch/Französisch/Englisch sözlüleri artık mümkün)`);
    await mark(rel, { works });
  }

  // Vertiefung — official_sources.json'daki gerçek seçimden.
  const relOS = "data/official_sources.json";
  if (existsSync(join(UZH, relOS))) {
    const os = read(relOS);
    // vertiefung, seçmeli dörtlü girdisinin içinde duruyor.
    const vSrc =
      (os.dersSecimKurali?.yalnizSozlu ?? []).find((e) => e?.vertiefung)?.vertiefung ??
      os.dersSecimKurali?.vertiefung;
    const v = vSrc ? mapSubject(vSrc) : null;
    if (v && !DRY) {
      await db.from("exam_user_config").update({ is_vertiefung: false }).eq("user_id", USER_ID).eq("is_vertiefung", true);
      await db.from("exam_user_config").upsert(
        { user_id: USER_ID, subject_code: v, is_vertiefung: true, updated_at: new Date().toISOString() },
        { onConflict: "user_id,subject_code" },
      );
    }
    report.vertiefung = v;
    // 2026-10-09: uyarı koşulsuzdu — temalar girilmiş olsa da «elle bildirilmeli» diyordu.
    const { data: vt } = v ? await db.from("exam_user_config").select("vertiefung_themes").eq("user_id", USER_ID).eq("subject_code", v).maybeSingle() : { data: null };
    const temalar = (vt?.vertiefung_themes ?? []).length;
    say(`   Vertiefung      : ${v ?? "(bulunamadı)"}${temalar >= 2 ? ` · ${temalar} tema kayıtlı` : "  ⚠ iki konusu hâlâ elle bildirilmeli (pnpm exam:config)"}`);
  }
}

// ── 4) Resmî program maddeleri — kapsama denetiminin ölçütü ───────────
// 2026-10-16: (a) VERTIEFUNG maddeleri hiç alınmıyordu (mapSubject("vertiefung") → null). Artık yalnız SEÇİLEN `bloklar`
// (RAP §20: dörtten ikisi) wirtschaft_recht altında «Vertiefung — <blok>» olarak; `secilmeyenBloklar` ASLA. Tek sözlü sınav
// (W&R vertieft) — Prognose W&R içinde sayar. (b) BUDAMA: dosyadan çıkan madde DB'de kalıyordu (yalnız upsert). Korumalar
// («boş kaynak ≠ hepsi eşleşmiyor», 9657 birim olayı): yalnız bu koşuda başarıyla okunan ve maddesi BOŞ OLMAYAN derste;
// dosya okunamazsa ya da ders anahtarı yoksa budama yok; bir derste >%20 silinecekse DURUR; silinen her kimlik metniyle rapora.
{
  const rel = "data/resmi_program.json";
  if (existsSync(join(UZH, rel)) && !(await unchanged(rel))) {
    let j = null;
    try { j = read(rel); } catch (e) { say(`4) resmî program   : ⚠ okunamadı (${String(e).slice(0, 60)}) — dokunulmadı`); }
    if (j) {
      const rows = [];
      const okunanDers = new Map(); // subject → okunan madde kimlikleri (bu koşu)
      for (const [src, val] of Object.entries(j.dersler ?? j)) {
        if (src.startsWith("_")) continue;
        const vert = src === "vertiefung";
        const subject = vert ? mapSubject("wirtschaft") : mapSubject(src);
        if (!subject) continue;
        const blocks = val?.bloklar ?? val?.blocks ?? []; // secilmeyenBloklar bilerek OKUNMAZ
        const ids = okunanDers.get(subject) ?? new Set();
        for (const b of blocks) {
          for (const m of b?.maddeler ?? b?.items ?? []) {
            if (!m?.id || !m?.metin) continue;
            ids.add(m.id);
            rows.push({
              id: m.id, subject_code: subject,
              block_de: vert ? `Vertiefung — ${b.ad ?? b.baslik ?? ""}` : b.ad ?? b.baslik ?? null,
              text_de: m.metin,
              covers: Array.isArray(m.kapsayan) ? m.kapsayan : [],
            });
          }
        }
        okunanDers.set(subject, ids);
      }
      const once = await fetchAll("exam_official_items", "id, subject_code, text_de");
      const onceIds = new Set(once.map((r) => r.id));
      const ekle = rows.filter((r) => !onceIds.has(r.id));
      const sil = []; const durdur = [];
      for (const [subject, ids] of okunanDers) {
        if (!ids.size) continue; // boş liste → budama YOK
        const mevcut = once.filter((r) => r.subject_code === subject);
        const gidecek = mevcut.filter((r) => !ids.has(r.id));
        if (mevcut.length && gidecek.length / mevcut.length > 0.2) { durdur.push(`${subject}: ${gidecek.length}/${mevcut.length}`); continue; }
        sil.push(...gidecek);
      }
      if (!DRY) {
        await upsertAll("exam_official_items", rows, "id");
        for (let i = 0; i < sil.length; i += 200) { const { error } = await db.from("exam_official_items").delete().in("id", sil.slice(i, i + 200).map((r) => r.id)); if (error) throw new Error(`exam_official_items silinemedi: ${error.message}`); }
      }
      const uncovered = rows.filter((r) => r.covers.length === 0).length;
      report.official = { madde: rows.length, kapsanmayan: uncovered, yeni: ekle.map((r) => r.id), silinen: sil.map((r) => ({ id: r.id, ders: r.subject_code, metin: r.text_de })), durduruldu: durdur };
      say(`4) resmî program   : ${rows.length} madde (${uncovered} tanesi hiçbir konuya bağlı değil) · +${ekle.length} yeni · −${sil.length} kaldırıldı${durdur.length ? ` · ⚠ BUDAMA DURDU (>%20): ${durdur.join(", ")}` : ""}${DRY ? " · kuru" : ""}`);
      for (const r of sil) say(`     − ${r.id} [${r.subject_code}] ${String(r.text_de).slice(0, 90)}`);
      if (!DRY) await mark(rel, { items: rows.length });
    }
  } else say(`4) resmî program   : değişmemiş, atlandı`);
}

// ── 4b) BEGRIFF-RECHT KARTLARI (2026-10-17, uzh-prep tools/begriff-recht.js — yalnız OKUNUR) ─────────────
// Suat: W&R/Vertiefung hukuk Begriff'leri zor geliyor. Prüfung'da o maddenin Begriff'ini kendi sözüyle tanımlasın ve kartın
// Fall'ına uygulasın; kâğıt tanımı (`de`) ölçü. Sıra aracın secim()'inden (hukuk önce, kutu 1/«baktim» önce); seçilmeyen
// Geld/Staat blokları araçta zaten dışlanmış. exam_knowledge 'begriff-karten:<alt konu>' = [{id, terim, de, tr, fall, ornek, tur, rang}].
if (existsSync(join(UZH, "tools/begriff-recht.js"))) {
  try {
    const req = (await import("node:module")).createRequire(import.meta.url);
    const br = req(join(UZH, "tools/begriff-recht.js"));
    const alle = br.kartlar()?.kartlar ?? [];
    const sira = new Map((br.secim(10000)?.liste ?? []).map((k, i) => [k.id, i]));
    const bySub = new Map();
    for (const k of alle) {
      if (!k.kavram || !k.de) continue;
      (bySub.get(k.kavram) ?? bySub.set(k.kavram, []).get(k.kavram)).push({ id: k.id, terim: k.terim, de: k.de, tr: k.tr ?? null, fall: k.fall?.de ?? null,
        ornek: k.ornek?.de ?? null, tur: k.tur, cekirdek: Boolean(k.cekirdek), rang: sira.get(k.id) ?? 99999, quelle: `${k.pdf} m${k.madde}` });
    }
    if (!DRY && bySub.size) {
      const rows = [...bySub].map(([sub, ks]) => ({ key: `begriff-karten:${sub}`, content: JSON.stringify(ks.sort((a, b) => a.rang - b.rang)), updated_at: new Date().toISOString() }));
      for (let i = 0; i < rows.length; i += 100) { const { error } = await db.from("exam_knowledge").upsert(rows.slice(i, i + 100), { onConflict: "key" }); if (error) throw new Error(error.message); }
    }
    report.begriffKarten = { karte: alle.length, unterthemen: bySub.size };
    say(`4b) Begriff-Karten : ${alle.length} Karte · ${bySub.size} Unterthemen${DRY ? " · kuru" : " · yüklendi"}`);
  } catch (e) { say(`4b) Begriff-Karten : ⚠ ${String(e).slice(0, 100)}`); }
}

// ── 4c) GÜN TÜRLERİ (2026-10-17, uzh-prep tools/gun-turu.js — yalnız OKUNUR) ─────────────────────────────
// uzh-prep takvimi haftada 5 kâğıt + 2 yoğun gün (elle değişiklik, otomatik öne çekme, dondurulmuş gün aracın içinde).
// MAX /exam/plan aynı türleri kullansın: exam_knowledge 'gun-turu' = { "YYYY-MM-DD": "kagit"|"agir"|"karma" } (bugün + 60 gün).
if (existsSync(join(UZH, "tools/gun-turu.js"))) {
  try {
    const req = (await import("node:module")).createRequire(import.meta.url);
    const gt = req(join(UZH, "tools/gun-turu.js"));
    const map = {};
    for (let i = -1; i <= 60; i++) { const d = new Date(Date.now() + i * 86400000).toISOString().slice(0, 10); const t = gt.tur(d); if (t) map[d] = t; }
    if (!DRY) { const { error } = await db.from("exam_knowledge").upsert({ key: "gun-turu", content: JSON.stringify(map), updated_at: new Date().toISOString() }, { onConflict: "key" }); if (error) throw new Error(error.message); }
    const sayi = Object.values(map).reduce((a, t) => ((a[t] = (a[t] ?? 0) + 1), a), {});
    say(`4c) gün türleri    : ${Object.keys(map).length} gün ${JSON.stringify(sayi)}${DRY ? " · kuru" : " · yüklendi"}`);
  } catch (e) { say(`4c) gün türleri    : ⚠ ${String(e).slice(0, 100)}`); }
}

// ── 4d) GÜNÜN MAX LİSTESİ (2026-10-17, uzh-prep tools/max-gunluk.js — yalnız OKUNUR, kaydetme:true = dosyaya yazmaz) ──
// Suat (kesin): «10 Şubat'tan önce her maddenin her konusu 1'er kere MAX'ta; vakit olursa 2.'ler». Günün adedine
// max-gunluk karar verir: tavan = kâğıt 3 / yoğun 10 (Suat 2026-10-17; GEREK = kalan Lernen oturumu ÷ kalan gün yalnız bilgi);
// Lernen önce, Prüfung yalnız boş yere. /exam/plan bugün bu listeyi aynen, ileri günlerde tavanı gösterir.
if (existsSync(join(UZH, "tools/max-gunluk.js"))) {
  try {
    const req = (await import("node:module")).createRequire(import.meta.url);
    const mg = req(join(UZH, "tools/max-gunluk.js"));
    const gt = existsSync(join(UZH, "tools/gun-turu.js")) ? req(join(UZH, "tools/gun-turu.js")) : null;
    const bugun = req(join(UZH, "tools/bugun.js")).bugun();
    const B = mg.birimler(), Y = mg.yapilanlar();
    const tavan = {};
    for (let i = 0; i <= 14; i++) {
      const d = new Date(Date.parse(bugun + "T12:00:00Z") + i * 86400000).toISOString().slice(0, 10);
      const tur = gt ? gt.tur(d) : "karma";
      const gerek = mg.gunlukAdet(d, B, Y).adet;
      // 2026-10-17 (Suat): kâğıt günü 3, ağır gün 10 MAX — max-gunluk GUN_EN_COK ile aynı; GEREK yalnız bilgi (uygulanamıyor)
      tavan[d] = { tur, gerek, tavan: tur === "kagit" ? +(process.env.MAX_KAGIT || 3) : tur === "agir" ? +(process.env.MAX_GUN || 10) : gerek };
    }
    const liste = mg.gun(bugun, { kaydetme: true }).map((m) => ({
      kind: m.kind, ad: m.ad, pdfId: m.pdfId, borc: m.borc || null,
      maddeler: m.maddeler.map((x) => x.no), terim: m.maddeler.map((x) => x.terim).filter(Boolean).slice(0, 3),
      href: String(m.url).replace(/^https?:\/\/[^/]+/, ""),
    }));
    const kalan = mg.kalanOturum(bugun);
    const content = JSON.stringify({ tarih: bugun, liste, tavan, kalan: { lernOturum: kalan.lernOturum, gun: kalan.gun, adet: kalan.adet } });
    if (!DRY) { const { error } = await db.from("exam_knowledge").upsert({ key: "max-gunluk", content, updated_at: new Date().toISOString() }, { onConflict: "key" }); if (error) throw new Error(error.message); }
    say(`4d) MAX günlüğü    : bugün ${liste.length} oturum (${liste.filter((x) => x.kind === "lernen").length} Lernen) · GEREK ${kalan.adet}/gün · kalan ${kalan.lernOturum} Lernen oturumu${DRY ? " · kuru" : " · yüklendi"}`);
  } catch (e) { say(`4d) MAX günlüğü    : ⚠ ${String(e).slice(0, 100)}`); }
}

// ── 4e) TAGESPAKET — scripts/tagespaket-sync.mjs (2026-10-24: uzh-prep 06:10 launchd işi yalnız bu adımı ayrıca çağırır) ──
// 2026-10-24 (uzh-prep): paket YALNIZ uzh-prep'in denetim kapısından yüklenir (max-kural-denetimi --yukle → tagespaket-sync).
// exam-sync varsayılan olarak ATLAR; elle gerekirse --mit-tagespaket.
if (process.argv.includes("--mit-tagespaket")) {
  const r = await syncTagespaket({ db, uzh: UZH, dry: DRY });
  say(`4e) Tagespaket     : ${r.yuklenen} paket${r.red.length ? ` · ⚠ reddedildi: ${r.red.join(", ")}` : ""}${DRY ? " · kuru" : " · yüklendi"}`);
} else say("4e) Tagespaket     : atlandı (yalnız uzh-prep kapısından — gerekirse --mit-tagespaket)");

// ── 5) Sözlü kartlar ──────────────────────────────────────────────────
{
  const rel = "data/oral_cards.json";
  if (existsSync(join(UZH, rel)) && !(await unchanged(rel))) {
    const j = read(rel);
    const { data: topics } = await db.from("exam_syllabus_topics").select("subtopic_id, subject_code");
    const subjOf = new Map((topics ?? []).map((t) => [t.subtopic_id, t.subject_code]));
    const rows = []; let orphan = 0;
    for (const [subtopicId, entry] of Object.entries(j.kartlar ?? {})) {
      const subject = subjOf.get(subtopicId) ?? mapSubject(entry.ders);
      if (!subject) { orphan++; continue; }
      for (const k of entry.kartlar ?? []) {
        if (!k?.soru) continue;
        rows.push({
          subject_code: subject,
          subtopic_id: subjOf.has(subtopicId) ? subtopicId : null,
          source: "oral_card",
          question_de: k.soru,
          expected_skeleton: k.beklenenIskelet ?? [],
          followups: k.takipSorulari ?? [],
          common_error: k.yayginHata ?? null,
          difficulty: typeof k.zorluk === "number" ? k.zorluk : null,
        });
      }
    }
    if (!DRY) {
      await db.from("exam_questions").delete().eq("source", "oral_card");
      await upsertAll("exam_questions", rows);
    }
    report.cards = { konu: Object.keys(j.kartlar ?? {}).length, kart: rows.length, eslesmeyen: orphan };
    say(`5) sözlü kartlar   : ${Object.keys(j.kartlar ?? {}).length} konu · ${rows.length} kart${orphan ? ` (${orphan} eşleşmeyen)` : ""}`);
    await mark(rel, { cards: rows.length });
  } else say(`5) sözlü kartlar   : değişmemiş, atlandı`);
}

// ── 6) ETH sözlü protokolleri ─────────────────────────────────────────
{
  const rel = "data/eth_sozlu.json";
  if (existsSync(join(UZH, rel)) && !(await unchanged(rel))) {
    const j = read(rel);
    const { data: topics } = await db.from("exam_syllabus_topics").select("subtopic_id");
    const known = new Set((topics ?? []).map((t) => t.subtopic_id));
    const { rows, linked } = ethSozluSatirlari(j, known);
    for (const r of rows) URETILEN.add(qKey(r));
    if (!DRY) {
      await db.from("exam_questions").delete().in("source", ["eth_subject"]);
      // Konuya bağlı satırlar (eth_protocol) aynı metinli kâğıt satırlarını SİLMEDEN tazelenir
      // (syncQuestionRows; 2026-09-30 kopya hatası + 2026-10-11 sıra bağımlılığı).
      const bySub = new Map();
      for (const r of rows.filter((x) => x.source === "eth_protocol")) {
        const key = `${r.subject_code}|${r.subtopic_id}`;
        if (!bySub.has(key)) bySub.set(key, { subject: r.subject_code, subtopic: r.subtopic_id, rows: [] });
        bySub.get(key).rows.push(r);
      }
      for (const { subject, subtopic, rows: part } of bySub.values()) {
        await syncQuestionRows({ subject, subtopic, sources: ["eth_protocol"] }, part);
      }
      await upsertAll("exam_questions", rows.filter((x) => x.source === "eth_subject"));
    }
    report.eth = { kayit: (j.kayitlar ?? []).length, soru: rows.length, konuyaBagli: linked };
    say(`6) ETH protokolleri: ${(j.kayitlar ?? []).length} kayıt · ${rows.length} soru (${linked} tanesi konuya bağlı)`);
    await mark(rel, { questions: rows.length });
  } else say(`6) ETH protokolleri: değişmemiş, atlandı`);
}

// ── 7) Soru tipi (KADEME 3, 2026-11-21) ─────────────────────────────────
// uzh-prep data/max-soru-tipi-etiket-genel.json (max scripts/kademe3-kapsam.ts — yalnız GET ile üretilir):
//  a) generiert / realitaetsnah / material / oral_card / sidecar_jury satırlarına meta.frage_typ (taksonomi kimliği; kural
//     edge'deki lern-auswahl.frageTyp; emin değilse null). Anahtar metin (oral_card 5. adımda yeniden yaratılıyor) — yalnız
//     DEĞİŞEN satır PATCH edilir, meta'nın öteki alanları korunur, satır silinmez.
//  b) alt konu başına hedef tipler → exam_knowledge «typhedef:<subtopic>» (edge blok seçimi: önce sorulmamış hedef tip).
// Dosya yoksa adım atlanır (edge o zaman Kademe 2 davranışında kalır). --dry-run: yalnız sayar.
{
  // 3b (2026-11-21): new file name — the first tag file is never overwritten; this one carries real + paket labels too
  // 3c (2026-11-21): genel-3 = rule version 2 (edge REGELN_EDGE.typRegel 2) + concept assignment v2. The label map / meta.frage_typ
  // and the live rule must be the SAME version → genel-3 is read when present (it is written only by kademe3-kapsam.ts --regel 2);
  // rollback to REGELN_EDGE_K3B needs genel-2 again (MAX_TYP_ETIKETT=data/max-soru-tipi-etiket-genel-2.json).
  // 3c review: genel-4 (narrower text guard, rule-1 fallback) supersedes genel-3; the newest present file is read.
  // Kademe 5 (2026-11-21): genel-5 = genel-4's generator (kademe3-kapsam --regel 2) re-run after the 82 empty-block questions were
  // inserted and 52 of them rewritten (v2/v3 PATCH) — genel-4 is keyed by the OLD texts (85 rows unlabelled). Newest present wins.
  // genel-6 (2026-11-21 evening): same generator re-run after the v4 rewrite of 10 block questions (18:16) — genel-5 keyed the old texts.
  // genel-7 (2026-11-22): same generator after the v5/v1 PATCH of 4 block questions and yesterday's SBFI text fixes (havuz, answer-key split) — genel-6 keyed the old texts.
  // genel-8 (2026-11-22 afternoon): after the v6 block questions (3 empty blocks filled, 5 inserted, 4 re-worded).
  // genel-9 (2026-11-22 night): after the form-artifact clean texts and the new SBFI task 2020a-biologie-15sf-a3.
  const rel = process.env.MAX_TYP_ETIKETT ?? (["data/max-soru-tipi-etiket-genel-9.json", "data/max-soru-tipi-etiket-genel-8.json", "data/max-soru-tipi-etiket-genel-7.json", "data/max-soru-tipi-etiket-genel-6.json", "data/max-soru-tipi-etiket-genel-5.json", "data/max-soru-tipi-etiket-genel-4.json", "data/max-soru-tipi-etiket-genel-3.json"].find((f) => existsSync(join(UZH, f))) ?? "data/max-soru-tipi-etiket-genel-2.json");
  if (existsSync(join(UZH, rel)) && !(await unchanged(rel))) {
    const j = read(rel);
    const fnv8 = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
    const schluessel = (r) => r.source === "material" && r.source_ref ? `material#${r.source_ref}` : `${r.source}#${fnv8(String(r.question_de ?? "").replace(/\s+/g, " ").trim())}`;
    const tags = j.etiketler ?? {};
    const rows = await fetchAll("exam_questions", "id, source, source_ref, question_de, meta", (q) => q.in("source", ["generiert", "realitaetsnah", "material", "oral_card", "sidecar_jury"]));
    const patch = []; let ohneEtikett = 0;
    for (const r of rows) {
      const t = tags[schluessel(r)];
      if (!t) { ohneEtikett++; continue; }
      const soll = t.frageTyp ?? null;
      if ((r.meta?.frage_typ ?? null) !== soll) patch.push({ id: r.id, meta: { ...(r.meta ?? {}), frage_typ: soll } });
    }
    if (!DRY) for (let i = 0; i < patch.length; i += 20) {
      const res = await Promise.all(patch.slice(i, i + 20).map((p) => db.from("exam_questions").update({ meta: p.meta }).eq("id", p.id)));
      const e = res.find((x) => x.error); if (e) throw new Error(`frage_typ PATCH: ${e.error.message}`);
    }
    const hedef = Object.entries(j.hedef ?? {}).filter(([, h]) => Array.isArray(h) && h.length);
    const alt = new Map((await fetchAll("exam_knowledge", "key, content", (q) => q.like("key", "typhedef:%"))).map((r) => [r.key, r.content]));
    const kRows = hedef.map(([st, h]) => ({ key: `typhedef:${st}`, content: JSON.stringify({ hedef: h.map((x) => x.typ), quelle: `uzh-prep ${rel} ${j._uretildi ?? ""}`.trim() }), updated_at: new Date().toISOString() }))
      .filter((r) => { const a = alt.get(r.key); try { return !a || JSON.stringify(JSON.parse(a).hedef) !== JSON.stringify(JSON.parse(r.content).hedef); } catch { return true; } });
    // 3b: label map per subtopic (stable question id → type) — the edge derives the history's types from it at READ time
    const karten = new Map();
    for (const [k, t] of Object.entries(tags)) if (t.subtopic) { const m = karten.get(t.subtopic) ?? {}; m[k] = t.frageTyp ?? null; karten.set(t.subtopic, m); }
    const altK = new Map((await fetchAll("exam_knowledge", "key, content", (q) => q.like("key", "typetikett:%"))).map((r) => [r.key, r.content]));
    const eRows = [...karten].map(([st, m]) => ({ key: `typetikett:${st}`, content: JSON.stringify(m), updated_at: new Date().toISOString() })).filter((r) => altK.get(r.key) !== r.content);
    if (!DRY && eRows.length) await upsertAll("exam_knowledge", eRows, "key");
    if (!DRY && kRows.length) await upsertAll("exam_knowledge", kRows, "key");
    report.fragetyp = { zeilen: rows.length, patch: patch.length, ohneEtikett, hedefThemen: hedef.length, hedefNeu: kRows.length, etikettKarten: karten.size, etikettKartenNeu: eRows.length };
    say(`7) soru tipi       : ${rows.length} satır · ${patch.length} meta.frage_typ PATCH · ${ohneEtikett} etiketsiz · hedef ${hedef.length} alt konu (${kRows.length} yeni/değişen) · etiket haritası ${karten.size} alt konu (${eRows.length} yeni/değişen)`);
    await mark(rel, { patch: patch.length, hedef: kRows.length });
  } else say(`7) soru tipi       : değişmemiş ya da dosya yok, atlandı`);
}

say();
say(DRY ? "— KURU ÇALIŞTIRMA: hiçbir şey yazılmadı —" : "— aktarım tamam —");
say(JSON.stringify(report, null, 1));
