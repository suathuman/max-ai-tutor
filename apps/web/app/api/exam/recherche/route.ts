// RECHERCHE — Websuche AUSSERHALB von Live (2026-10-17). Ölçüldü: ücretsiz katmanda Live + googleSearch kotası 0 (kurulumda
// 1011), metin generateContent + google_search de 429 («Grounding with Google Search — Free tier: Not available»). Lernen'in
// Live oturumu ücretsiz anahtarda kalabilsin diye arama bir araç (recherche) olur; burada, SUNUCUDA, ÜCRETLİ anahtarla aramalı
// metin çağrısıyla çözülür (ücretli katmanda ayda 5 000 arama bedava). Anahtar istemciye gitmez. Her çağrı loglanır (sıklık ölçümü).
import { NextResponse } from "next/server";
import { ledgerGemini, type GeminiUsageData, geminiTextKey, geminiGenerate } from "@/lib/gemini-usage";

export async function POST(req: Request) {
  const { q, sessionId } = (await req.json().catch(() => ({}))) as { q?: string; sessionId?: string };
  const frage = String(q ?? "").trim().slice(0, 400);
  if (!frage) return NextResponse.json({ ok: false, text: "" }, { status: 400 });
  const key = geminiTextKey(); // 2026-11-23: sıra ücretsiz-1 → ücretsiz-2 → ücretli (geminiGenerate)
  if (!key) return NextResponse.json({ ok: false, text: "Websuche gerade nicht verfügbar." }, { status: 500 });
  const model = process.env.GEMINI_FLASH_MODEL_ID ?? "gemini-flash-latest";
  const t0 = Date.now();
  try {
    const r = await geminiGenerate(model, {
      contents: [{ role: "user", parts: [{ text: `Recherchiere kurz und sachlich (Deutsch, höchstens 6 Sätze, mit konkreten Zahlen/Fakten, keine Floskeln): ${frage}` }] }],
      tools: [{ google_search: {} }],
    });
    if (!r) throw new Error("kein Gemini-Schlüssel");
    const j = (await r.json()) as GeminiUsageData & { candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { groundingChunks?: { web?: { title?: string; uri?: string } }[]; webSearchQueries?: string[] } }[]; error?: { message?: string } };
    if (!r.ok) throw new Error(j.error?.message ?? String(r.status));
    await ledgerGemini({ service: "recherche", requestedModel: model, data: j, sessionId }); // arama istekleri ayda 5 000'e kadar bedava → yalnız token
    const c = j.candidates?.[0];
    const text = (c?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
    const quellen = (c?.groundingMetadata?.groundingChunks ?? []).map((g) => g.web?.title).filter(Boolean).slice(0, 4);
    console.log("[recherche]", JSON.stringify({ session: sessionId, q: frage.slice(0, 120), ms: Date.now() - t0, quellen: quellen.length, suchen: c?.groundingMetadata?.webSearchQueries?.length ?? 0 }));
    return NextResponse.json({ ok: true, text: `${text}${quellen.length ? `\n(Quellen: ${quellen.join("; ")})` : ""}` });
  } catch (e) {
    console.error("[recherche] fehler", sessionId, String(e).slice(0, 200));
    return NextResponse.json({ ok: false, text: "Websuche gerade nicht erreichbar — antworte vorsichtig und sag, dass du es nicht nachschlagen konntest." });
  }
}
