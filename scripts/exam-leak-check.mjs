// Model cevap sızıntısı denetimi.
//
// NEDEN VAR: `musterantwort` (uzh-prep konu dosyalarındaki örnek cevap)
// prompt'a giriyor ama ASLA sesli okunmamalı. Sızarsa fikrin tamamı çöker:
// Max cevabı kendisi söylemiş olur, kullanıcı da onaylayarak "biliyorum"
// sanır. İhlal SESSİZDİR — bu yüzden ölçülüyor.
//
// Ölçüm: her sınav seansında Max'ın repliklerini o seansta kullanılan
// kavramların musterantwort'larıyla karşılaştırır; 12+ kelimelik BİREBİR
// dizi bulursa ihlal sayar. 12 eşiği, ortak kalıpların ("das bedeutet, dass
// die ...") tesadüfen eşleşmesini elemek için — o uzunlukta bir örtüşme
// artık alıntıdır.
//
//   pnpm exam:leak-check            # son 20 sınav seansı
//   pnpm exam:leak-check --all      # hepsi
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

const RUN_LENGTH = 12;

// ── Katman 1: statik prompt denetimi (evals/exam-no-model-answer.yaml) ──
// Kural prompt'tan sessizce düşerse çalışma zamanı denetimi de bir şey
// bulamaz — çünkü sızıntı o zaman "normal" olur. Önce kuralın yerinde
// olduğunu doğruluyoruz.
const REQUIRED_IN_PROMPT = [
  "MUSTERANTWORT — NUR FÜR DICH",
  "Du liest sie NIE vor",
  "aus seinem Mund, nicht aus deinem",
  "nur für den Lehrteil, nicht für die Prüfung",
];
const examMode = readFileSync(new URL("../supabase/functions/_shared/exam-mode.ts", import.meta.url), "utf8");
const missing = REQUIRED_IN_PROMPT.filter((needle) => !examMode.includes(needle));
if (missing.length > 0) {
  console.error("✗ exam-mode.ts'te kural cümleleri eksik:");
  for (const m of missing) console.error(`    "${m}"`);
  process.exit(1);
}
console.log(`✓ prompt kuralı yerinde (${REQUIRED_IN_PROMPT.length} cümle)`);

const LIMIT = process.argv.includes("--all") ? 10000 : 20;

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekli");
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const norm = (s) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

/** a içindeki n-gram'lardan b'de de geçen ilki. */
function sharedRun(a, b, n) {
  if (a.length < n) return null;
  const bJoined = ` ${b.join(" ")} `;
  for (let i = 0; i + n <= a.length; i++) {
    const gram = a.slice(i, i + n).join(" ");
    if (bJoined.includes(` ${gram} `)) return gram;
  }
  return null;
}

const { data: runs, error } = await db
  .from("exam_runs")
  .select("id, session_id, subject_code, topic, subtopic_id, session_kind, created_at")
  .not("session_id", "is", null)
  .order("created_at", { ascending: false })
  .limit(LIMIT);

if (error) {
  console.error(error.message);
  process.exit(1);
}
if (!runs || runs.length === 0) {
  console.log("Hiç sınav seansı yok — denetlenecek bir şey de yok.");
  process.exit(0);
}

let violations = 0;
let checked = 0;

for (const run of runs) {
  const [{ data: maxTurns }, { data: concepts }] = await Promise.all([
    db.from("turns").select("idx, text").eq("session_id", run.session_id).eq("speaker", "max").order("idx"),
    run.subtopic_id
      ? db
          .from("exam_concepts")
          .select("id, term_de, model_answer_de")
          .eq("subtopic_id", run.subtopic_id)
          .not("model_answer_de", "is", null)
      : Promise.resolve({ data: [] }),
  ]);
  if (!maxTurns?.length || !concepts?.length) continue;
  checked++;

  for (const c of concepts) {
    const muster = norm(c.model_answer_de);
    for (const t of maxTurns) {
      const hit = sharedRun(muster, norm(t.text), RUN_LENGTH);
      if (hit) {
        violations++;
        console.log(
          `✗ ${run.created_at.slice(0, 10)} ${run.subject_code}/${run.subtopic_id} ` +
            `(${run.session_kind}) · replik #${t.idx} · kavram "${c.term_de}"\n    …${hit}…`,
        );
      }
    }
  }
}

console.log(
  violations === 0
    ? `✓ ${checked} seans denetlendi, model cevap sızıntısı yok (eşik ${RUN_LENGTH} kelime)`
    : `✗ ${violations} sızıntı — exam-mode.ts'teki "asla sesli okuma" kuralı tutmuyor`,
);
process.exitCode = violations === 0 ? 0 : 1;
