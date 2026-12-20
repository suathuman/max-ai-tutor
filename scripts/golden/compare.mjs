// SPRINT-C.md §C0.2 "Altın seans" (2026-08-03). Prompt diff aracı (prompt-
// snapshot.mjs) sadece prompt METNİNİ kontrol ediyor — bu, Max'ın gerçek
// DAVRANIŞINI kontrol ediyor. 10 sabit bağlam (contexts.json), GERÇEK
// deploy edilmiş session-start'ın (dryRun:true) döndürdüğü GERÇEK system
// prompt + GERÇEK Gemini text-generation çağrılarıyla çalıştırılıp, her
// birinin kendi kurallarına (must_contain_one_of/must_not_match/max_words)
// göre otomatik PASS/FAIL değerlendirilir.
//
// Senaryolar TEK bir devam eden konuşma olarak gönderiliyor (scripts/
// golden-session.mjs'te bulunan aynı gerçek bulgu — bağımsız/tarihçesiz
// çağrılar F4'ün zorunlu callback'ini her seferinde tetikleyip yapay bir
// tekrar görüntüsü veriyordu).
//
// Kullanım:
//   node scripts/golden/compare.mjs --record   (BASELINE — değişiklik ÖNCESİ)
//   node scripts/golden/compare.mjs            (her değişiklikten SONRA)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CONTEXTS_PATH = join(__dirname, "contexts.json");
const BASELINE_PATH = join(__dirname, "baseline.json");

const isRecord = process.argv.includes("--record");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const USER_ID = process.env.NEXT_PUBLIC_MAX_USER_ID;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_FLASH_MODEL_ID ?? "gemini-flash-latest";

if (!SUPABASE_URL || !ANON_KEY || !USER_ID || !GEMINI_API_KEY) {
  console.error("Eksik env: NEXT_PUBLIC_SUPABASE_URL/NEXT_PUBLIC_SUPABASE_ANON_KEY/NEXT_PUBLIC_MAX_USER_ID/GEMINI_API_KEY");
  process.exit(1);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getSystemPrompt() {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/session-start`, {
    method: "POST",
    headers: { "content-type": "application/json", Authorization: `Bearer ${ANON_KEY}` },
    body: JSON.stringify({ userId: USER_ID, dryRun: true, languageMode: "de-CH" }),
  });
  if (!res.ok) throw new Error(`session-start failed: ${res.status} ${await res.text()}`);
  const body = await res.json();
  if (body.sessionId) throw new Error("dryRun:true olmasına rağmen sessionId döndü — güvenlik ağı bozulmuş, DURDU.");
  return body.systemPrompt;
}

async function askGemini(systemPromptText, history, userText) {
  const contents = [...history, { role: "user", parts: [{ text: userText }] }];
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ system_instruction: { parts: [{ text: systemPromptText }] }, contents }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

function wordCount(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** must_not_match/must_contain_one_of desenleri basit alt-dize VEYA regex
 *  olabilir (contexts.json'da bazıları "Partizip|Akkusativ" gibi regex
 *  benzeri desenler kullanıyor) — hepsi case-insensitive regex olarak
 *  yorumlanıyor, düz metinler zaten kendi regex'i olarak geçerli. */
function matches(text, pattern) {
  try {
    return new RegExp(pattern, "i").test(text);
  } catch {
    return text.toLowerCase().includes(pattern.toLowerCase());
  }
}

function runChecks(reply, checks) {
  const failures = [];
  if (checks.must_contain_one_of && !checks.must_contain_one_of.some((p) => matches(reply, p))) {
    failures.push(`must_contain_one_of hiçbiri yok: ${JSON.stringify(checks.must_contain_one_of)}`);
  }
  if (checks.must_not_match) {
    for (const p of checks.must_not_match) {
      if (matches(reply, p)) failures.push(`must_not_match ihlali: "${p}"`);
    }
  }
  if (typeof checks.max_words === "number") {
    const wc = wordCount(reply);
    if (wc > checks.max_words) failures.push(`max_words aşıldı: ${wc} > ${checks.max_words}`);
  }
  if (checks.first_turn_must_not_start_with) {
    const firstWord = reply.trim().split(/\s+/)[0]?.replace(/[.,!?;:]/g, "");
    if (checks.first_turn_must_not_start_with.some((w) => w.toLowerCase() === firstWord?.toLowerCase())) {
      failures.push(`first_turn_must_not_start_with ihlali: "${firstWord}"`);
    }
  }
  return failures;
}

async function main() {
  const contexts = JSON.parse(readFileSync(CONTEXTS_PATH, "utf8"));
  console.log(`GERÇEK system prompt (dryRun) çekiliyor...`);
  const systemPrompt = await getSystemPrompt();
  const fullPrompt = `${systemPrompt.cached}\n\n---\n\n${systemPrompt.dynamic}`;

  const history = [];
  const results = [];
  for (const [i, ctx] of contexts.entries()) {
    if (i > 0) await sleep(13_000); // free tier 5/dk sınırı (bkz. golden-session.mjs'teki not)
    process.stdout.write(`  ${ctx.id}... `);
    let reply;
    try {
      reply = await askGemini(fullPrompt, history, ctx.user);
    } catch (err) {
      const retryMatch = String(err).match(/retryDelay":\s*"(\d+)s/);
      if (retryMatch) {
        const waitMs = (parseFloat(retryMatch[1]) + 2) * 1000;
        console.log(`429, ${Math.round(waitMs / 1000)}sn bekleyip tekrar deneniyor...`);
        await sleep(waitMs);
        reply = await askGemini(fullPrompt, history, ctx.user);
      } else {
        throw err;
      }
    }
    history.push({ role: "user", parts: [{ text: ctx.user }] }, { role: "model", parts: [{ text: reply }] });
    const failures = runChecks(reply, ctx.checks ?? {});
    const requiresManualReview = Object.keys(ctx.checks ?? {}).length === 0 || (ctx.checks?.note && !ctx.checks.must_contain_one_of && !ctx.checks.must_not_match && !ctx.checks.max_words);
    results.push({ id: ctx.id, user: ctx.user, reply, failures, requiresManualReview });
    console.log(failures.length === 0 ? (requiresManualReview ? "ELLE İNCELE" : "PASS") : `FAIL (${failures.length})`);
  }

  if (isRecord) {
    writeFileSync(BASELINE_PATH, JSON.stringify({ capturedAt: new Date().toISOString(), results }, null, 2));
    console.log(`\nBaseline kaydedildi: ${BASELINE_PATH}`);
    return;
  }

  let baseline = null;
  try {
    baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  } catch {
    console.log("\n(baseline.json yok — sadece bu turun kendi kontrolleri raporlanıyor, karşılaştırma yapılmadı)");
  }

  console.log("\n=== SONUÇ ===");
  let passCount = 0;
  let manualCount = 0;
  for (const r of results) {
    if (r.requiresManualReview) {
      manualCount++;
      console.log(`~ ${r.id}: ELLE İNCELE — "${r.reply.slice(0, 150)}"`);
      continue;
    }
    if (r.failures.length === 0) {
      passCount++;
    } else {
      console.log(`✗ ${r.id}:`);
      for (const f of r.failures) console.log(`    ${f}`);
      console.log(`    cevap: "${r.reply.slice(0, 200)}"`);
    }
  }
  const autoChecked = results.length - manualCount;
  console.log(`\n${passCount}/${autoChecked} otomatik kontrol geçti (+ ${manualCount} elle incelenmeli).`);

  if (baseline) {
    console.log("\n=== BASELINE İLE KARŞILAŞTIRMA (insan gözüyle) ===");
    for (const r of results) {
      const prior = baseline.results.find((b) => b.id === r.id);
      if (prior && prior.reply !== r.reply) {
        console.log(`\n[${r.id}] DEĞİŞTİ:`);
        console.log(`  önce: "${prior.reply.slice(0, 200)}"`);
        console.log(`  şimdi: "${r.reply.slice(0, 200)}"`);
      }
    }
  }

  process.exit(passCount === autoChecked ? 0 : 1);
}

main();
