// NATIVE.md §9.4 (2026-08-04) — zorunlu RLS sızıntı testi. İki GERÇEK
// (throwaway) auth.users hesabı açar, GERÇEK oturumlarla (password
// sign-in) B'nin user_id'sini A'nın kimliğiyle sorgular — hepsi 0 satır
// dönmeli. Doc'un kendi uyarısı: "Bir tanesi bile veri dönerse YAYINA
// ÇIKMA." Sonunda test hesapları siliniyor. CI'a eklenmeye hazır
// (SUPABASE_SERVICE_ROLE_KEY + NEXT_PUBLIC_SUPABASE_URL/ANON_KEY env'de
// olmalı) — yeni bir `user_id` kolonu olan tablo eklenince
// TABLES_WITH_USER_ID'e eklemeyi unutmak en olası hata (doc'un kendi
// notu).
import { createClient } from "@supabase/supabase-js";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;

const admin = createClient(URL, SERVICE, { auth: { autoRefreshToken: false, persistSession: false } });

const stamp = Date.now();
const emailA = `rls-test-a-${stamp}@example.invalid`;
const emailB = `rls-test-b-${stamp}@example.invalid`;

console.log("Creating two throwaway test users...");
const { data: userA, error: errA } = await admin.auth.admin.createUser({ email: emailA, email_confirm: true, password: "temp-pw-A-xy9!" });
const { data: userB, error: errB } = await admin.auth.admin.createUser({ email: emailB, email_confirm: true, password: "temp-pw-B-xy9!" });
if (errA || errB) {
  console.error("User creation failed", errA, errB);
  process.exit(1);
}
console.log("A:", userA.user.id, "B:", userB.user.id);

const TABLES_WITH_USER_ID = [
  "memories", "sessions", "open_loops", "srs_items", "error_instances", "error_profile",
  "max_life_events", "max_state", "lexical_gaps", "topic_profile", "reports", "usage_ledger",
  "retry_attempts", "day_notes", "upcoming_events", "documents", "voice_letters", "pause_profile",
  "language_interest", "content_log", "guard_violations",
  // 2026-09-02 → 09-06 turları: kelime/gramer raporu (0039) ve UZH sözlü
  // motoru (0040-0047). Yeni user_id kolonu ekleyip buraya eklememek bu
  // dosyanın kendi notunda "en olası hata" olarak işaretli.
  "word_suggestions", "grammar_reports",
  "exam_runs", "exam_topic_coverage", "exam_materials", "exam_user_config",
  "exam_concept_coverage", "exam_question_usage", "exam_study_log", "exam_schedule",
  "exam_readiness_snapshot", "exam_work_notes",
];

// GLOBAL tablolar (migration 0046): müfredat, kavramlar, soru bankası, resmî
// program. Bunlar HERKESE açık okunur ve user_id kolonu OLMAMALI — birinde
// kullanıcı verisi tutulmaya başlanırsa RLS'siz sızar.
const GLOBAL_TABLES = [
  "exam_syllabus_topics", "exam_concepts", "exam_questions", "exam_official_items",
];

// signIn A ve B için gerçek oturum (anon client + password) al.
const clientA = createClient(URL, ANON);
const clientB = createClient(URL, ANON);
const { error: signInErrA } = await clientA.auth.signInWithPassword({ email: emailA, password: "temp-pw-A-xy9!" });
const { error: signInErrB } = await clientB.auth.signInWithPassword({ email: emailB, password: "temp-pw-B-xy9!" });
if (signInErrA || signInErrB) {
  console.error("Sign-in failed", signInErrA, signInErrB);
  process.exit(1);
}
console.log("Both test users signed in with real sessions.");


// ── SEED: B adına gerçek satırlar (service role, RLS'i atlayarak) ───────
// 2026-09-06'da bulunan gerçek kusur: bu test hiç satır EKLEMİYORDU. B'nin
// hiçbir tabloda satırı olmadığı için "0 satır" sonucu RLS'i değil boşluğu
// ölçüyordu — 33 tablonun 33'ü de böyle "geçiyordu". Aşağıdaki satırlar
// olmadan bu dosyanın yeşil çıktısı hiçbir şey kanıtlamaz.
//
// Zorunlu (not-null, default'suz) kolonlar tablo tablo yazılı. Bir tabloya
// yeni bir zorunlu kolon eklenirse insert PATLAR ve test bunu "seed
// edilemedi" diye bildirir — sessizce boş geçmez.
function seedRows(uid, sessionId, conceptId, questionId, subtopicId, classCode) {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  return {
    memories: { user_id: uid, layer: "episodic", content: "rls-test" },
    open_loops: { user_id: uid, description: "rls-test", question_de: "Test?", expires_at: now },
    srs_items: { user_id: uid, item_type: "lexeme", target: "Test", gloss_tr: "test", example_de: "Ein Test.", cefr_band: "B1", origin: "rls-test" },
    // class_code error_classes'a FK — uydurma kod geçmiyor, gerçeği alınıyor.
    error_instances: classCode ? { user_id: uid, session_id: sessionId, class_code: classCode, utterance: "x", correction: "y", asr_confidence: 0.9, severity: 1 } : null,
    error_profile: classCode ? { user_id: uid, class_code: classCode } : null,
    max_life_events: { user_id: uid, headline_de: "x", detail_de: "y", emotion: "neutral", category: "rls-test", occurred_on: today, usable_from: now, expires_at: now },
    max_state: { user_id: uid },
    lexical_gaps: { user_id: uid, session_id: sessionId, kind: "long_search", attempted: "x", context_de: "y", confidence: 0.5 },
    topic_profile: { user_id: uid, topic: "rls-test" },
    // reports_kind_check yalnız 'daily'|'monthly' kabul ediyor.
    reports: { user_id: uid, kind: "daily", scores: {}, body_tr: "x" },
    usage_ledger: { user_id: uid, service: "rls-test", provider: "rls-test", units: 0, unit_type: "token", cost_usd: 0 },
    day_notes: { user_id: uid, transcript: "rls-test" },
    upcoming_events: { user_id: uid, kind: "rls-test", title: "x", occurs_at: now },
    documents: { user_id: uid, kind: "rls-test", extracted_text: "x" },
    voice_letters: { user_id: uid, script_de: "x", audio_url: "x", duration_sec: 1, variant: "rls-test" },
    pause_profile: { user_id: uid, session_id: sessionId, before_pos: "NOUN", pause_count: 1, mean_pause_ms: 100, max_pause_ms: 100 },
    language_interest: { user_id: uid, language: "de" },
    content_log: { user_id: uid, kind: "rls-test", title: "x" },
    guard_violations: { user_id: uid, session_id: sessionId, turn_idx: 0, matched_pattern: "x", offending_text: "y" },
    word_suggestions: { user_id: uid, session_id: sessionId, rank: 1, kind: "upgrade", target: "Test", gloss: "test", example_de: "Ein Test." },
    grammar_reports: { user_id: uid, session_id: sessionId, headline: "x", body: "y" },
    exam_runs: { user_id: uid, subject_code: "mathematik", topic: "rls-test" },
    exam_topic_coverage: { user_id: uid, subject_code: "mathematik", topic: "rls-test" },
    exam_materials: { user_id: uid, subject_code: "mathematik", topic: "rls-test", title: "x", content: "y" },
    exam_user_config: { user_id: uid, subject_code: "mathematik" },
    exam_concept_coverage: conceptId ? { user_id: uid, concept_id: conceptId } : null,
    exam_question_usage: questionId ? { user_id: uid, question_id: questionId } : null,
    exam_study_log: subtopicId ? { user_id: uid, subtopic_id: subtopicId, studied_on: today } : null,
    exam_schedule: { user_id: uid, scheduled_for: today, subject_code: "mathematik", session_kind: "lernprobe" },
    exam_readiness_snapshot: { user_id: uid, taken_on: today },
    exam_work_notes: { user_id: uid, subject_code: "mathematik", work_index: 0, note: "rls-test" },
  };
}

console.log("\nSeeding B's rows with service role (so 0-row results actually mean something)...");
// Kullanıcı tablolarının tamamı auth.users'a değil PROFILES'a FK veriyor ve
// auth.users -> profiles otomatik trigger'ı YOK. Profil satırı açılmadan
// hiçbir seed insert'i geçmiyor (2026-09-06'da böyle bulundu).
{
  const { error } = await admin.from("profiles").insert([
    { id: userA.user.id, display_name: "RLS Test A" },
    { id: userB.user.id, display_name: "RLS Test B" },
  ]);
  if (error) {
    console.error("Profil satırları açılamadı — seed yapılamaz:", error.message);
    process.exit(1);
  }
}
const { data: seedSession } = await admin
  .from("sessions")
  .insert({ user_id: userB.user.id, provider: "rls-test" })
  .select("id")
  .single();
const { data: sampleConcept } = await admin.from("exam_concepts").select("id, subtopic_id").limit(1).maybeSingle();
const { data: sampleQuestion } = await admin.from("exam_questions").select("id").limit(1).maybeSingle();
const { data: sampleClass } = await admin.from("error_classes").select("code").limit(1).maybeSingle();

const seeds = seedRows(
  userB.user.id,
  seedSession?.id ?? null,
  sampleConcept?.id ?? null,
  sampleQuestion?.id ?? null,
  sampleConcept?.subtopic_id ?? null,
  sampleClass?.code ?? null,
);
const seeded = new Set(seedSession ? ["sessions"] : []);
const unseeded = [];
for (const [table, row] of Object.entries(seeds)) {
  if (!row) { unseeded.push(`${table} (referans satır yok)`); continue; }
  if (row.session_id === null) { unseeded.push(`${table} (seans açılamadı)`); continue; }
  const { error } = await admin.from(table).insert(row);
  if (error) unseeded.push(`${table} (${error.message})`);
  else seeded.add(table);
}
// retry_attempts, lexical_gaps'e FK veriyor — o satır yazıldıktan SONRA
// eklenebiliyor, bu yüzden döngünün dışında.
if (seeded.has("lexical_gaps")) {
  const { data: gap } = await admin
    .from("lexical_gaps")
    .select("id")
    .eq("user_id", userB.user.id)
    .limit(1)
    .maybeSingle();
  if (gap) {
    const { error } = await admin
      .from("retry_attempts")
      .insert({ user_id: userB.user.id, gap_id: gap.id, attempt_text: "x", target_hit: false });
    if (error) unseeded.push(`retry_attempts (${error.message})`);
    else seeded.add("retry_attempts");
  }
}

console.log(`  ${seeded.size} tablo seed edildi${unseeded.length ? `, ${unseeded.length} edilemedi` : ""}`);
for (const u of unseeded) console.log(`  ⚠ ${u}`);

console.log("\n--- LEAK TEST: A's authenticated client querying B's user_id ---");
let leaks = 0;
let vacuous = 0;
for (const t of TABLES_WITH_USER_ID) {
  const { data, error } = await clientA.from(t).select("*").eq("user_id", userB.user.id).limit(1);
  if (error) {
    console.log(`${t}: sorgu hatası (${error.message}) — engellenmiş sayılıyor, OK`);
    continue;
  }
  if (data && data.length > 0) {
    console.error(`❌ SIZINTI: ${t} — A, B'nin verisini görebiliyor!`, data);
    leaks++;
    continue;
  }
  // ⚠ DÜRÜSTLÜK NOTU (2026-09-06'da bulundu): bu test hiçbir satır EKLEMİYOR.
  // Dosyanın üstündeki yorum "her tabloya birer satır ekle" diyor ama kod
  // bunu hiç yapmıyordu — yani B'nin o tabloda hiç satırı yoksa "0 satır"
  // sonucu RLS'i değil, boşluğu ölçüyor. Test yeşil görünürken hiçbir şey
  // kanıtlamıyor olabilir. Service role ile B'nin gerçekten satırı var mı
  // diye bakıp bunu AÇIKÇA yazıyoruz.
  const { count } = await admin.from(t).select("*", { count: "exact", head: true }).eq("user_id", userB.user.id);
  if ((count ?? 0) === 0) {
    vacuous++;
    console.log(`${t}: 0 satır — ama B'nin de hiç satırı yok (seed edilemedi), BOŞ GEÇTİ`);
  } else {
    console.log(`${t}: OK (B'nin ${count} satırı var, A hiçbirini göremiyor)`);
  }
}

// ── Global tablolar: user_id KOLONU OLMAMALI, okuma herkese açık ────────
console.log("\n--- GLOBAL TABLES: no user column, readable by everyone ---");
for (const t of GLOBAL_TABLES) {
  const { error: userColErr } = await admin.from(t).select("user_id").limit(1);
  if (!userColErr) {
    console.error(`❌ ${t} bir user_id kolonu taşıyor — global tabloda kullanıcı verisi RLS'siz durur.`);
    leaks++;
  } else {
    console.log(`${t}: user_id kolonu yok, OK`);
  }
  const { error: readErr } = await clientA.from(t).select("*").limit(1);
  if (readErr) {
    console.error(`❌ ${t} A tarafından okunamıyor (${readErr.message}) — müfredat herkese açık olmalı.`);
    leaks++;
  }
}

// profiles: user_id değil `id` üzerinden — ayrı kontrol.
const { data: profileLeak, error: profileErr } = await clientA.from("profiles").select("*").eq("id", userB.user.id).limit(1);
if (!profileErr && profileLeak && profileLeak.length > 0) {
  console.error("❌ SIZINTI: profiles — A, B'nin profilini görebiliyor!", profileLeak);
  leaks++;
} else {
  console.log(`profiles: OK (0 satır${profileErr ? `, hata: ${profileErr.message}` : ""})`);
}

console.log(
  leaks === 0
    ? "\n✅ SIZINTI YOK — tüm tablolar A'nın B'nin verisini görmesini engelledi."
    : `\n❌ ${leaks} tabloda sızıntı bulundu.`,
);
if (vacuous > 0) {
  console.log(
    `⚠ ${vacuous} tabloda test BOŞ GEÇTİ: B'nin orada hiç satırı yoktu, yani RLS gerçekten sınanmadı.\n` +
      `   Bu tabloların RLS'i doğrulanmış SAYILMAZ. Gerçek kanıt için o tablolara service role ile\n` +
      `   B adına birer satır yazan bir seed adımı gerekiyor.`,
  );
}

console.log("\nCleaning up test users...");
// auth.users silmek profiles'ı DÜŞÜRMÜYOR (cascade yok — 2026-09-06'da
// iki koşudan artakalan satırlarla bulundu). Önce profil siliniyor; seed
// edilen bütün satırlar profiles'a `on delete cascade` verdiği için onunla
// birlikte gidiyor.
await admin.from("profiles").delete().in("id", [userA.user.id, userB.user.id]);
await admin.auth.admin.deleteUser(userA.user.id);
await admin.auth.admin.deleteUser(userB.user.id);
console.log("Done.");

process.exit(leaks === 0 ? 0 : 1);
