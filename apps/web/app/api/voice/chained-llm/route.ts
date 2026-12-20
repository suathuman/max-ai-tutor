// Örtük karar 3 (DECISIONS.md / plan): Tier 0 chained fallback's LLM step
// (MAX-LEAN.md §L10) proxies through here instead of calling Gemini directly
// from the browser — GEMINI_API_KEY must never reach client code.
//
// Also the natural place for MAX-LEAN §L12's "usage_ledger her çağrıda
// yazıyor — free tier'da bile" rule for this call path.
import { NextResponse } from "next/server";
import { getDb, schema } from "@max/db";
import { sql } from "drizzle-orm";
import { ledgerGemini, type GeminiUsageData, geminiTextKey, geminiGenerate } from "@/lib/gemini-usage";

interface RequestBody {
  userId: string;
  sessionId: string;
  systemPromptCached: string; // L0+L1+L2
  systemPromptDynamic: string; // L3+L4
  userText: string;
}

export async function POST(req: Request) {
  const body = (await req.json()) as RequestBody;
  if (!body.userId || !body.sessionId || !body.userText) {
    return NextResponse.json({ error: "userId, sessionId, userText required" }, { status: 400 });
  }

  const apiKey = geminiTextKey(); // 2026-11-23: sıra ücretsiz-1 → ücretsiz-2 → ücretli (geminiGenerate)
  if (!apiKey) {
    return NextResponse.json({ error: "GEMINI_API_KEY not configured" }, { status: 500 });
  }
  // Kök neden bulundu (2026-07-30): "gemini-2.0-flash" bu projede ücretsiz
  // kotadan tamamen kaldırılmış (429, limit:0) — "-latest" alias'ı güncel
  // desteklenen modele işaret ediyor, model id'leri değiştikçe kırılmasın.
  const model = process.env.GEMINI_FLASH_MODEL_ID ?? "gemini-flash-latest";

  // Doğrulandı (2026-07-29) — ai.google.dev/api/generate-content: request/
  // response şekli (systemInstruction.parts, contents[].role/parts,
  // candidates[].content.parts) güncel.
  // Kök neden (2026-09-03, kullanıcı bildirdi — "Max çalışmıyor"): Gemini
  // Flash şu sıralar ARALIKLI 503 ("high demand") / 429 dönüyor. Ölçtük:
  // aynı model aynı istekle 6 denemede karışık 200/503/429 veriyor — yani
  // bu bir model seçimi sorunu DEĞİL, geçici yük. Retry yoktu, tek bir
  // 503 kullanıcının o repliğini komple düşürüyordu (ekonomik modda Max
  // cevap vermiyor). Sohbet turu içinde olduğumuz için bekleme kısa
  // tutuldu: 400ms, 900ms. Kalıcı hatalarda (400/403) beklenmiyor.
  const res = await geminiGenerate(model, {
    systemInstruction: { parts: [{ text: `${body.systemPromptCached}\n\n---\n\n${body.systemPromptDynamic}` }] },
    contents: [{ role: "user", parts: [{ text: body.userText }] }],
  }, { turlar: 3, beklemeMs: 400, sureMs: 15_000 });

  if (!res || !res.ok) {
    return NextResponse.json(
      { error: "gemini_flash_failed", detail: res ? await res.text() : "no response" },
      { status: 502 },
    );
  }

  const data = (await res.json()) as GeminiUsageData & { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

  // usage_ledger — free tier'da bile ölç (MAX-LEAN §L12). 2026-10-20: gerçek tutar (önce 0 yazılıyordu).
  await ledgerGemini({ service: "llm", requestedModel: model, data, userId: body.userId, sessionId: body.sessionId });
  const db = getDb();

  // Kota sayacı — §L9 CAPS['gemini-flash'] karşısında ölçülebilsin diye.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" });
  await db
    .insert(schema.quotaCounters)
    .values({ day: today, metric: "gemini-flash", value: "1" })
    .onConflictDoUpdate({
      target: [schema.quotaCounters.day, schema.quotaCounters.metric],
      set: { value: sql`${schema.quotaCounters.value} + 1`, updatedAt: new Date() },
    });

  return NextResponse.json({ text });
}
