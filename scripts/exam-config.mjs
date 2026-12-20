// Kullanıcı isteği (2026-09-04) — UZH Aufnahmeprüfung'a KAYITTA bildirilen
// seçimler. Bunlar sınavın gidişatını doğrudan belirliyor (Reglement § 3):
//
//   § 3b  Erst-/Zweitsprache ve Englisch için "Werkliste": farklı
//         yazarlardan, en az iki türden ÜÇ eser.
//   § 3c  Vertiefung dersinde "Themenliste": İKİ konu.
//
// Max bunları bilmeden dil sözlülerini regülasyona uygun canlandıramaz —
// sınav bir metin parçasıyla başlıyor ve o metin adayın kendi listesinden
// geliyor.
//
// Kullanım:
//   pnpm exam:config --show
//   pnpm exam:config werke <ders> "Yazar|Eser|Tür" "Yazar|Eser|Tür" "Yazar|Eser|Tür"
//   pnpm exam:config vertiefung <ders> "Konu 1" "Konu 2"
//
// Örnek:
//   pnpm exam:config werke franzoesisch "Albert Camus|L'Étranger|Roman" \
//     "Molière|Le Misanthrope|Drama" "Baudelaire|Les Fleurs du Mal|Lyrik"
//   pnpm exam:config vertiefung geografie "Klimawandel" "Globalisierung"
import { createClient } from "@supabase/supabase-js";

const USER_ID = process.env.MAX_USER_ID;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!USER_ID || !SUPABASE_URL || !SERVICE_KEY) {
  console.error("MAX_USER_ID, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY gerekli");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

async function show() {
  const { data: subjects } = await db
    .from("exam_subjects")
    // works_required: Almanca 6, Zweitsprache/Englisch 3 (werkliste.json'daki
    // gerçek kural — önceden hepsi için 3 varsayılıyordu, hataydı).
    .select("code, name_de, oral_procedure, prep_minutes, works_required")
    .order("sort_order");
  const { data: cfg } = await db
    .from("exam_user_config")
    .select("subject_code, works, is_vertiefung, vertiefung_themes")
    .eq("user_id", USER_ID);
  const byCode = new Map((cfg ?? []).map((c) => [c.subject_code, c]));

  console.log("\nKAYITTA BİLDİRİLECEK SEÇİMLER\n");
  for (const s of subjects ?? []) {
    const c = byCode.get(s.code);
    if (s.oral_procedure === "text_excerpt") {
      const works = c?.works ?? [];
      const need = s.works_required ?? 3;
      const ok = works.length >= need ? "✓" : "✗";
      console.log(`${ok} ${s.name_de.padEnd(14)} Werkliste (${need} eser gerekli) — ${works.length} girili`);
      for (const w of works) console.log(`      · ${w.autor} — ${w.titel}${w.gattung ? ` (${w.gattung})` : ""}`);
    } else if (s.oral_procedure === "direct_or_vertiefung") {
      if (c?.is_vertiefung) {
        const t = c.vertiefung_themes ?? [];
        console.log(`${t.length >= 2 ? "✓" : "✗"} ${s.name_de.padEnd(14)} VERTIEFUNG — ${t.length}/2 konu`);
        for (const x of t) console.log(`      · ${x}`);
      } else {
        console.log(`  ${s.name_de.padEnd(14)} (seçmeli, Vertiefung değil)`);
      }
    } else {
      console.log(`  ${s.name_de.padEnd(14)} doğrudan sözlü — seçim gerekmiyor`);
    }
  }
  const vert = (cfg ?? []).filter((c) => c.is_vertiefung);
  console.log(
    vert.length === 1
      ? `\nVertiefung dersi: ${vert[0].subject_code}`
      : "\n⚠ Vertiefung dersi seçilmedi — dört seçmeliden TAM BİRİNDE zorunlu (§ 20).",
  );
  console.log();
}

const [cmd, subjectCode, ...rest] = process.argv.slice(2);

if (!cmd || cmd === "--show") {
  await show();
  process.exit(0);
}

if (!subjectCode) {
  console.error("Ders kodu gerekli. `pnpm exam:config --show` ile listeyi gör.");
  process.exit(1);
}
const { data: subject } = await db
  .from("exam_subjects")
  .select("code, name_de, oral_procedure, works_required")
  .eq("code", subjectCode)
  .maybeSingle();
if (!subject) {
  console.error(`Bilinmeyen ders: ${subjectCode}`);
  process.exit(1);
}

if (cmd === "werke") {
  if (subject.oral_procedure !== "text_excerpt") {
    console.error(`${subject.name_de} bir dil dersi değil — Werkliste gerekmiyor.`);
    process.exit(1);
  }
  const works = rest.map((raw) => {
    const [autor, titel, gattung] = raw.split("|").map((x) => x?.trim());
    return { autor: autor ?? "", titel: titel ?? "", gattung: gattung ?? "" };
  });
  const need = subject.works_required ?? 3;
  if (works.length !== need) {
    console.error(`Bu derste tam ${need} eser gerekiyor, ${works.length} verildi.`);
    process.exit(1);
  }
  const gattungen = new Set(works.map((w) => w.gattung.toLowerCase()).filter(Boolean));
  if (gattungen.size < 2) {
    console.warn("⚠ § 10 en az İKİ farklı tür istiyor — girdiğin türler:", [...gattungen].join(", ") || "(boş)");
  }
  const { error } = await db
    .from("exam_user_config")
    .upsert({ user_id: USER_ID, subject_code: subjectCode, works, updated_at: new Date().toISOString() },
            { onConflict: "user_id,subject_code" });
  if (error) { console.error(error.message); process.exit(1); }
  console.log(`✓ ${subject.name_de} Werkliste kaydedildi (${works.length} eser)`);
} else if (cmd === "vertiefung") {
  if (subject.oral_procedure !== "direct_or_vertiefung") {
    console.error(`§ 20: Vertiefung yalnız Biologie/Chemie/Physik/Geografie/Wirtschaft und Recht içinde olur.`);
    process.exit(1);
  }
  if (rest.length !== 2) {
    console.error(`§ 20: tam 2 konu gerekiyor, ${rest.length} verildi.`);
    process.exit(1);
  }
  // § 20: Vertiefung TAM BİR derste. Öncekini temizle, yoksa kısmi unique
  // index zaten reddeder ama hata mesajı kullanıcıya bir şey anlatmaz.
  await db.from("exam_user_config").update({ is_vertiefung: false }).eq("user_id", USER_ID).eq("is_vertiefung", true);
  const { error } = await db
    .from("exam_user_config")
    .upsert({ user_id: USER_ID, subject_code: subjectCode, is_vertiefung: true,
              vertiefung_themes: rest, updated_at: new Date().toISOString() },
            { onConflict: "user_id,subject_code" });
  if (error) { console.error(error.message); process.exit(1); }
  console.log(`✓ Vertiefung: ${subject.name_de} — ${rest.join(", ")}`);
} else {
  console.error(`Bilinmeyen komut: ${cmd}\nKullan: --show | werke | vertiefung`);
  process.exit(1);
}
await show();
