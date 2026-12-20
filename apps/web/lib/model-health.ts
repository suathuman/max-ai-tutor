// MODEL SAĞLIĞI (2026-10-24, Suat: «bidaha sakın hata olmasın böyle bir konuda»). Kök neden: web'de
// GEMINI_FLASH_MODEL_ID=gemini-3.7-flash emekliye ayrılmıştı (iki anahtarda da 404); çeviri, gün notları ve web araması
// haftalarca SESSİZCE çalışmadı — eski /api/health/models vardı ama hiçbir yer çağırmıyordu ve yalnız listeye bakıyordu.
// Artık MAX'ın gerçekten çağırdığı HER model × HER anahtar ücretsiz bir uç noktayla (countTokens / count_tokens) denenir;
// model adı ya da anahtar bozuksa sonuç «ok: false» döner ve layout'taki şerit kırmızı yanar.
// Yeni bir model adı koda girerse BURAYA da eklenir.

export interface ModelCheck { name: string; ok: boolean; detail?: string; uses: string }

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";

/** Live modelleri: session-start LIVE_MODELS ile aynı (supabase/functions/session-start/index.ts). */
const LIVE_MODELS = ["gemini-3.1-flash-live-preview", "gemini-3.8-live"];
/** Claude: web hızlı model, sitzt-richter, edge metin modeli (CLAUDE_TEXT_MODEL varsayılanı). */
const CLAUDE_MODELS: { id: string; uses: string }[] = [
  { id: process.env.CLAUDE_FAST_MODEL ?? "claude-haiku-5-5", uses: "çeviri, gün notları, ASR düzeltme" },
  { id: process.env.MAX_RICHTER_MODEL || "claude-haiku-4-5-20251001", uses: "sitzt-pruefen (Prüfer-Check)" },
  { id: "claude-sonnet-5-5", uses: "oturum raporu, analiz, Lernen değerlendirmesi (edge)" },
];

async function geminiTextOk(key: string, model: string): Promise<string | null> {
  const r = await fetch(`${GEMINI}/models/${model}:countTokens`, {
    method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "ok" }] }] }), signal: AbortSignal.timeout(8000),
  });
  return r.ok ? null : `${r.status} ${(await r.text()).slice(0, 120)}`;
}

async function liveModels(key: string): Promise<Set<string> | string> {
  const live = new Set<string>();
  let pageToken: string | undefined;
  do {
    const url = new URL(`${GEMINI}/models`);
    url.searchParams.set("pageSize", "200");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const r = await fetch(url, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return `${r.status} ${(await r.text()).slice(0, 120)}`;
    const page = (await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
    for (const m of page.models ?? []) if ((m.supportedGenerationMethods ?? []).includes("bidiGenerateContent")) live.add(m.name.replace(/^models\//, ""));
    pageToken = page.nextPageToken;
  } while (pageToken);
  return live;
}

async function claudeOk(key: string, model: string): Promise<string | null> {
  const r = await fetch("https://api.anthropic.com/v1/messages/count_tokens", {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: "ok" }] }), signal: AbortSignal.timeout(8000),
  });
  return r.ok ? null : `${r.status} ${(await r.text()).slice(0, 120)}`;
}

export async function runModelChecks(): Promise<ModelCheck[]> {
  const out: ModelCheck[] = [];
  const add = (name: string, uses: string, err: string | null) => out.push({ name, uses, ok: !err, ...(err ? { detail: err } : {}) });
  const safe = async (fn: () => Promise<string | null>) => { try { return await fn(); } catch (e) { return String(e).slice(0, 120); } };

  const textModel = process.env.GEMINI_FLASH_MODEL_ID ?? "gemini-flash-latest";
  const freeKeys = [
    ["ücretsiz-1", process.env.MAX_FREE_KEY || process.env.GEMINI_API_KEY_FREE],
    ["ücretsiz-2", process.env.MAX_FREE_KEY_2],
    ["ücretsiz-3", process.env.MAX_FREE_KEY_3],
    ["ücretsiz-4", process.env.MAX_FREE_KEY_4],
  ].filter((x): x is [string, string] => Boolean(x[1]));
  if (!freeKeys.length) add("Gemini ücretsiz anahtar", "bütün Gemini metin işleri", "anahtar tanımlı değil (MAX_FREE_KEY / GEMINI_API_KEY_FREE)");
  // 2026-11-20: the second free key always has its own row — a missing MAX_FREE_KEY_2 is visible, not silently skipped
  // (edge secret MAX_FREE_KEY_2 is set; web reads it from apps/web/.env.local).
  if (!process.env.MAX_FREE_KEY_2) add("Gemini ücretsiz-2 anahtar", "ücretsiz-1 dolunca metin işleri (web)", "MAX_FREE_KEY_2 tanımlı değil (apps/web/.env.local)");

  await Promise.all(freeKeys.map(async ([tier, key]) => {
    add(`Gemini metin ${textModel} (${tier})`, "çeviri, gün notları, web araması", await safe(() => geminiTextOk(key, textModel)));
    let live: Set<string> | string;
    try { live = await liveModels(key); } catch (e) { live = String(e).slice(0, 120); }
    for (const m of LIVE_MODELS) add(`Gemini Live ${m} (${tier})`, "sesli oturum", typeof live === "string" ? live : live.has(m) ? null : "listede yok / bidiGenerateContent desteklemiyor");
  }));

  const paid = process.env.GEMINI_API_KEY;
  if (paid) {
    let live: Set<string> | string;
    try { live = await liveModels(paid); } catch (e) { live = String(e).slice(0, 120); }
    add(`Gemini Live ${LIVE_MODELS[0]} (ücretli yedek)`, "Live yedeği (ücretsiz kotalar dolunca)", typeof live === "string" ? live : live.has(LIVE_MODELS[0]) ? null : "listede yok");
  }

  const ak = process.env.ANTHROPIC_API_KEY;
  if (!ak) add("Claude anahtar", "raporlar, Prüfer-Check", "ANTHROPIC_API_KEY tanımlı değil");
  else await Promise.all(CLAUDE_MODELS.map(async (c) => add(`Claude ${c.id}`, c.uses, await safe(() => claudeOk(ak, c.id)))));

  return out;
}
