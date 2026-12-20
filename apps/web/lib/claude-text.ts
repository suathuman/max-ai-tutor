// CLAUDE ÖNDE, GEMINI YEDEK (2026-10-14) — oturum DIŞI kısa metin işleri (çeviri, gün notu).
// Ayrıntı ve ölçülen tuzaklar: supabase/functions/_shared/claude-text.ts. Her hata `null` döner, çağıran
// eski Gemini çağrısına düşer. Canlı ses hattı (voice/chained-llm) bilerek buraya gelmez.
// Varsayılan model küçük ve hızlı (Haiku): çeviri canlı altyazının altında çıkıyor, gecikme önemli.

export interface ClaudeText {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export async function claudeText(
  prompt: string,
  opts: { caller: string; maxTokens: number; system?: string; model?: string },
): Promise<ClaudeText | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key || process.env.MODEL_SAGLAYICI === "gemini") return null;
  const model = opts.model ?? process.env.CLAUDE_FAST_MODEL ?? "claude-haiku-5-5";
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model,
        max_tokens: opts.maxTokens,
        // 2026-10-20: claude-haiku-5-5 uzun/zor istemde kendiliğinden DÜŞÜNÜYOR (8k karakterlik hata çıkarımında bütçenin
        // tamamı düşünmeye gitti, metin boş). Kısa çeviride ölçülen: düşünmüyor — burada önlem, «disabled» çalışıyor.
        ...(model.includes("haiku-5") ? { thinking: { type: "disabled" } } : {}),
        ...(opts.system ? { system: opts.system } : {}),
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) {
      console.error(`${opts.caller}: claude failed`, res.status);
      return null;
    }
    const data = (await res.json()) as {
      content?: { type: string; text?: string }[];
      stop_reason?: string;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = (data.content ?? []).filter((p) => p.type === "text").map((p) => p.text ?? "").join("").trim();
    if (!text || data.stop_reason === "max_tokens") return null;
    return { text, model, inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0 };
  } catch (err) {
    console.error(`${opts.caller}: claude network`, String(err).slice(0, 200));
    return null;
  }
}
