// MAX-GELISTIRME.md §7.6 "Gün içi kurtarma". audio_url kullanılmıyor — not
// doğrudan tarayıcının Web Speech API'siyle metne çevriliyor (tier0-chain.ts
// ile aynı mekanizma), R2 gerekmiyor. Kısa bir Gemini Flash çağrısı hedef
// Almanca ifadeyi çıkarır — gerçek bir çıkarım, uydurma değil (§8.8);
// çıkaramazsa target_de null kalır, akşamki sohbette Max yalnız transcript'i
// kullanır.
import { NextResponse } from "next/server";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { claudeText } from "@/lib/claude-text";
import { ledgerClaude, ledgerGemini, type GeminiUsageData, geminiTextKey, geminiGenerate } from "@/lib/gemini-usage";

const targetPrompt = (transcript: string) =>
  `Ein Deutschlerner (B1, Muttersprache Türkisch) hat sich tagsüber eine kurze Sprachnotiz gemacht — meistens etwas, das er auf Deutsch nicht sagen konnte. Transkript: "${transcript}"\n\nWelcher deutsche Ausdruck/Satz fehlte ihm wahrscheinlich? Antworte NUR mit dem deutschen Ausdruck (kurz, 2-8 Wörter), oder mit "unklar" wenn es sich nicht erkennen lässt.`;

async function extractTargetDe(transcript: string): Promise<string | null> {
  // 2026-10-14: önce Claude (Anthropic kredisi), her hatada eski Gemini çağrısı — bkz. lib/claude-text.ts.
  const claude = await claudeText(targetPrompt(transcript), { caller: "day-notes", maxTokens: 200 });
  if (claude) {
    await ledgerClaude({ service: "day-notes", model: claude.model, inputTokens: claude.inputTokens, outputTokens: claude.outputTokens });
    return /^unklar/i.test(claude.text) ? null : claude.text;
  }
  const apiKey = geminiTextKey(); // 2026-11-23: sıra ücretsiz-1 → ücretsiz-2 → ücretli (geminiGenerate)
  if (!apiKey) return null;
  const model = process.env.GEMINI_FLASH_MODEL_ID ?? "gemini-flash-latest";
  try {
    const res = await geminiGenerate(model, { contents: [{ role: "user", parts: [{ text: targetPrompt(transcript) }] }] });
    if (!res || !res.ok) return null;
    const data = (await res.json()) as GeminiUsageData & { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    await ledgerGemini({ service: "day-notes", requestedModel: model, data });
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
    if (!text || /^unklar/i.test(text)) return null;
    return text;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const body = (await req.json()) as { transcript?: string; language?: string };
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });
  if (!body.transcript?.trim()) return NextResponse.json({ error: "transcript required" }, { status: 400 });

  const targetDe = await extractTargetDe(body.transcript);

  const db = getDb();
  const [row] = await db
    .insert(schema.dayNotes)
    .values({
      userId,
      transcript: body.transcript.trim(),
      language: body.language ?? null,
      targetDe,
      expiresAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
    })
    .returning({ id: schema.dayNotes.id });

  return NextResponse.json({ ok: true, id: row.id, targetDe });
}

// Bekleyen (henüz bir seansta kullanılmamış, süresi dolmamış) not var mı —
// ana ekranın ListRow'u için.
export async function GET() {
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ pending: false });

  const db = getDb();
  const [row] = await db
    .select({ id: schema.dayNotes.id })
    .from(schema.dayNotes)
    .where(and(eq(schema.dayNotes.userId, userId), isNull(schema.dayNotes.usedInSession), gt(schema.dayNotes.expiresAt, new Date())))
    .orderBy(desc(schema.dayNotes.createdAt))
    .limit(1);

  return NextResponse.json({ pending: Boolean(row) });
}
