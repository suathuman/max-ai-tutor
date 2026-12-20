// Kullanıcı isteği (2026-09-16): Fransızca seansta altyazının altında
// Türkçesi de yazsın. Canlı altyazı satırlarını Gemini Flash ile çeviriyor —
// GEMINI_API_KEY tarayıcıya çıkmasın diye chained-llm gibi sunucudan geçiyor.
import { NextResponse } from "next/server";
import { claudeText } from "@/lib/claude-text";
import { ledgerClaude, ledgerGemini, type GeminiUsageData, geminiTextKey, geminiGenerate } from "@/lib/gemini-usage";

interface RequestBody {
  userId?: string;
  sessionId?: string;
  text: string;
  from?: string; // "fr"
  to?: string; // "tr"
}

const LANG_NAMES: Record<string, string> = { fr: "French", tr: "Turkish", de: "German", en: "English" };

export async function POST(req: Request) {
  const body = (await req.json()) as RequestBody;
  const text = body.text?.trim();
  if (!text) return NextResponse.json({ error: "text required" }, { status: 400 });
  if (text.length > 2000) return NextResponse.json({ error: "text too long" }, { status: 400 });

  const from = LANG_NAMES[body.from ?? "fr"] ?? "French";
  const to = LANG_NAMES[body.to ?? "tr"] ?? "Turkish";

  // Sohbet satırı: kelimesi kelimesine değil, doğal ve kısa. Almanca geçen
  // kısımlar (A1 "Deutsch-Brücke") da Türkçeye çevrilsin.
  const instruction =
    `Translate this spoken line from a ${from} conversation into natural, simple ${to}. ` +
    `Parts in other languages (e.g. German) are translated too. ` +
    `If the same sentence is repeated (e.g. French — German — French), translate it only once. ` +
    `Output ONLY the translation, no quotes, no notes.`;

  // 2026-10-14: önce Claude (Anthropic kredisi), her hatada eski Gemini çağrısı — bkz. lib/claude-text.ts.
  const claude = await claudeText(text, { caller: "translate", maxTokens: 1500, system: instruction });
  if (claude) {
    await ledgerClaude({ service: "translate", model: claude.model, inputTokens: claude.inputTokens, outputTokens: claude.outputTokens, userId: body.userId, sessionId: body.sessionId });
    return NextResponse.json({ translation: claude.text });
  }

  const apiKey = geminiTextKey(); // 2026-11-23: sıra ücretsiz-1 → ücretsiz-2 → ücretli (geminiGenerate)
  if (!apiKey) return NextResponse.json({ error: "GEMINI_API_KEY not configured" }, { status: 500 });
  const model = process.env.GEMINI_FLASH_MODEL_ID ?? "gemini-flash-latest";
  const res = await geminiGenerate(model, {
    systemInstruction: { parts: [{ text: instruction }] },
    contents: [{ role: "user", parts: [{ text }] }],
    generationConfig: { temperature: 0.2, thinkingConfig: { thinkingBudget: 0 } },
  }, { turlar: 2 });
  if (!res || !res.ok) {
    return NextResponse.json({ error: "translate_failed", detail: res ? await res.text() : "no response" }, { status: 502 });
  }

  const data = (await res.json()) as GeminiUsageData & { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const translation = (data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "").trim();

  await ledgerGemini({ service: "translate", requestedModel: model, data, userId: body.userId, sessionId: body.sessionId }); // 2026-10-20: gerçek tutar (önce 0 yazılıyordu)

  return NextResponse.json({ translation });
}
