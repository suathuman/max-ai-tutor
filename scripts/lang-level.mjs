// Kullanıcı isteği (2026-09-04): "ben kendimi geliştirdikçe o da sohbet
// seviyesini geliştirsin." Fransızca seviyesi Almancadan BAĞIMSIZ —
// profiles.settings.language_levels içinde tutuluyor ve seans başında
// prompt'a giriyor (bkz. session-start + prompts.ts fr bloğu).
//
// Otomatik seviye tespiti YOK ve bilinçli olarak yok: analiz hattı
// Almancaya göre kurulu, Fransızca için bir ölçüm motoru olmadan
// "otomatik yükseltme" uydurma olurdu. Seviye elle yükseltiliyor.
//
//   pnpm lang:level              — mevcut seviyeleri göster
//   pnpm lang:level fr A2        — Fransızcayı A2'ye çıkar
import { createClient } from "@supabase/supabase-js";

const USER_ID = process.env.MAX_USER_ID;
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const LEVELS = ["A1", "A2", "B1", "B2", "C1"];

// Koç raporunun son seviye sinyali (migration 0045) — "hazır mıyım"
// sorusunun cevabı burada. Otomatik yükseltme bilerek yok: karar
// kullanıcının, sinyal yardımcı.
const { data: signals } = await db
  .from("grammar_reports")
  .select("language, level_ready, level_note, created_at")
  .eq("user_id", USER_ID)
  .not("level_ready", "is", null)
  .order("created_at", { ascending: false })
  .limit(20);

const { data: profile } = await db.from("profiles").select("settings").eq("id", USER_ID).single();
const settings = profile?.settings ?? {};
const levels = settings.language_levels ?? {};

const [lang, level] = process.argv.slice(2);
if (!lang) {
  console.log("\nDİL SEVİYELERİ");
  const sig = (lang) => {
    const rows = (signals ?? []).filter((r) => r.language === lang).slice(0, 3);
    if (rows.length === 0) return "";
    const ready = rows.filter((r) => r.level_ready).length;
    // Tek bir iyi sohbet seviye atlatmaz — son üç raporun en az ikisi
    // "hazır" demeliyse öneri veriliyor.
    if (ready >= 2) return `  ← ${ready}/${rows.length} son rapor HAZIR diyor` ;
    return `  (son ${rows.length} rapor: ${ready} hazır)`;
  };
  const FR_LABELS = ["A1.1", "A1.2", "A1.3", "A1.4", "A2.1", "A2.2", "A2.3", "A2.4"];
  const ladder = settings.french_course?.ladder;
  console.log(`  Fransızca : ${ladder ? `${FR_LABELS[ladder.step]} (bu hafta ${ladder.sessions} seans — haftada 2 seans + anlama → her pazartesi bir basamak)` : `${levels.fr ?? "A1"} (merdiven ilk Fransızca sohbette başlar)`}${sig("fr")}`);
  console.log(`  İngilizce : ${levels.en ?? "A2 (varsayılan)"}${sig("en")}`);
  // Fransızca sıfırdan kurs (2026-09-16) — supabase/functions/_shared/french-course.ts
  const course = settings.french_course;
  if (course?.version === 1) {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" });
    const chunks = Object.values(course.chunks ?? {});
    const known = chunks.filter((c) => c.box >= 4 && c.spontaneous >= 2).length;
    const due = chunks.filter((c) => c.due <= today).length;
    const last = (course.log ?? []).at(-1);
    console.log(`\n  Fransızca kurs: adım ${course.unitIndex + 1}/40 · ${course.sessionsTotal} ders · ${chunks.length} kalıp görüldü, ${known} oturdu · bugün ${due} tekrar`);
    if (last) console.log(`    Son ders (${last.date}, ${last.unit}${last.passed ? " ✓" : ""}): ${last.note}`);
  } else {
    console.log("\n  Fransızca kurs: henüz başlamadı (ilk Fransızca görüşmede ünite 1 başlar)");
  }
  const lastNote = (signals ?? []).find((r) => r.level_note);
  if (lastNote) console.log(`\n  Son değerlendirme (${lastNote.language}): ${lastNote.level_note}`);
  console.log(`  Almanca   : ${levels.de ?? "B1 (varsayılan)"}`);
  console.log("\nYükseltmek için:  pnpm lang:level de B2   ·   pnpm lang:level fr A2   ·   pnpm lang:level en B1\n");
  process.exit(0);
}
if (lang !== "fr" && lang !== "en" && lang !== "de") {
  console.error("Yalnız 'de', 'fr' ve 'en' ayarlanabilir.");
  process.exit(1);
}
if (!LEVELS.includes(level)) {
  console.error(`Geçerli seviyeler: ${LEVELS.join(", ")}`);
  process.exit(1);
}

// Almanca seviyesi tek başına yetmiyor: Max'ın konuşma ayarı (tempo, cümle
// uzunluğu, yan cümle oranı, kelime bandı) profiles.adaptation'da duruyor ve
// prompt'a sayı olarak giriyor. Seviye B2 olup ayar B1'de kalsaydı Max
// "B2'nin %15 üstünde konuş" derken 18 kelimelik cümlelere kilitli kalırdı.
// Kullanıcı isteği (2026-10-08): "Max B2-C1 konuşsun".
const DE_ADAPTATION = {
  B1: { target_wpm: 130, max_sentence_len: 18, subclause_density: 0.35, vocab_band_ceiling: "B2", idiom_rate: 0.05 },
  B2: { target_wpm: 145, max_sentence_len: 22, subclause_density: 0.45, vocab_band_ceiling: "C1", idiom_rate: 0.08 },
  C1: { target_wpm: 160, max_sentence_len: 26, subclause_density: 0.55, vocab_band_ceiling: "C2", idiom_rate: 0.12 },
};
const patch = { settings: { ...settings, language_levels: { ...levels, [lang]: level } } };
// Fransızca seviyesi haftalık merdivenden geliyor (french-course.ts FR_LADDER);
// elle ayar merdiveni o seviyenin ilk basamağına koyuyor, oradan haftalık
// devam ediyor.
if (lang === "fr") {
  if (level !== "A1" && level !== "A2") {
    console.error("Fransızca için A1 ya da A2.");
    process.exit(1);
  }
  const course = settings.french_course ?? { version: 1, unitIndex: 0, unitSessions: 0, provisional: [], chunks: {}, focusErrors: {}, sessionsTotal: 0, log: [] };
  const monday = (() => {
    const d = new Date(new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" }) + "T12:00:00Z");
    const dow = d.getUTCDay();
    d.setUTCDate(d.getUTCDate() - (dow === 0 ? 6 : dow - 1));
    return d.toISOString().slice(0, 10);
  })();
  patch.settings.french_course = { ...course, ladder: { step: level === "A2" ? 4 : 0, weekKey: monday, sessions: 0, lowComprehension: 0 } };
}
if (lang === "de") {
  if (!DE_ADAPTATION[level]) {
    console.error("Almanca için B1, B2 ya da C1.");
    process.exit(1);
  }
  const { data: cur } = await db.from("profiles").select("adaptation").eq("id", USER_ID).single();
  patch.adaptation = { ...(cur?.adaptation ?? {}), ...DE_ADAPTATION[level] };
}
const { error } = await db
  .from("profiles")
  .update(patch)
  .eq("id", USER_ID);
if (error) { console.error(error.message); process.exit(1); }
const NAME = { de: "Almanca", fr: "Fransızca", en: "İngilizce" }[lang];
console.log(`✓ ${NAME} seviyesi: ${levels[lang] ?? (lang === "fr" ? "A1" : lang === "en" ? "A2" : "B1")} → ${level}`);
if (lang === "de") {
  const a = DE_ADAPTATION[level];
  console.log(`  Max: ~${a.target_wpm} kelime/dk, cümle ≤${a.max_sentence_len} kelime, kelime bandı ${a.vocab_band_ceiling}'e kadar.`);
  process.exit(0);
}
console.log(level === "A1"
  ? "  Max tanışma düzeyinde, çok kısa cümlelerle konuşacak."
  : level === "A2"
    ? "  Max artık geçmiş/gelecek zaman ve plan-deneyim konularını da açabilir."
    : "  Max artık senin gerçek hayatındaki konuları da Fransızca konuşabilir.");
