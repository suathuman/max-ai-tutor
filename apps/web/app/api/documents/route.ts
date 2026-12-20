// MAX-GELISTIRME.md §7.1 "Belge modu" — ZORUNLU KURALLAR:
// 1) Fotoğraf ASLA saklanmaz — bu route hiçbir yere yazmıyor, base64'e
//    çevirip Gemini'ye gönderiyor, response dönünce buffer/base64 hiçbir
//    değişkende kalmıyor (fonksiyon return edince GC'ye gidiyor).
// 2) Eğitime KAPALI ücretli kademe zorunlu — DOCUMENT_MODE_API_KEY, asla
//    GEMINI_API_KEY (free tier, eğitimde kullanılıyor) DEĞİL.
// 3) documents.expires_at = 24 saat, purge cron siliyor (bkz. migration
//    0019 + supabase/functions/purge-documents).
import { NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { ledgerGemini, type GeminiUsageData } from "@/lib/gemini-usage";

const ALLOWED_KINDS = ["amt", "versicherung", "schule", "sonstiges"];

interface ExtractResult {
  extractedText: string;
  summaryDe: string;
  sensitive: boolean;
}

async function extractDocument(base64: string, mimeType: string): Promise<ExtractResult | null> {
  const apiKey = process.env.DOCUMENT_MODE_API_KEY;
  if (!apiKey) return null;
  const model = process.env.DOCUMENT_MODE_MODEL_ID ?? "gemini-flash-latest";
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { inline_data: { mime_type: mimeType, data: base64 } },
                {
                  text: `Das ist ein Foto eines offiziellen Briefs/Dokuments (Amt, Versicherung, Schule o.ä.), das ein Deutschlerner (B1, Muttersprache Türkisch) erhalten hat. Extrahiere den vollständigen Text (OCR) und fasse in 2-3 einfachen deutschen Sätzen zusammen, worum es geht. Markiere als "sensitive": true wenn es um Gesundheit, Schulden oder sehr persönliche Themen geht.\n\nAntworte NUR als JSON: {"extracted_text": "...", "summary_de": "...", "sensitive": true|false}`,
                },
              ],
            },
          ],
          generationConfig: { responseMimeType: "application/json" },
        }),
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as GeminiUsageData & { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    await ledgerGemini({ service: "documents", requestedModel: model, data }); // DOCUMENT_MODE_API_KEY — ayrı anahtar, ledger'da provider aynı
    const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { extracted_text?: string; summary_de?: string; sensitive?: boolean };
    if (!parsed.extracted_text) return null;
    return {
      extractedText: parsed.extracted_text,
      summaryDe: parsed.summary_de ?? "",
      sensitive: Boolean(parsed.sensitive),
    };
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const userId = process.env.MAX_USER_ID;
  if (!userId) return NextResponse.json({ error: "MAX_USER_ID not configured" }, { status: 500 });
  if (!process.env.DOCUMENT_MODE_API_KEY) {
    return NextResponse.json({ error: "Belge modu henüz açık değil" }, { status: 503 });
  }

  const form = await req.formData();
  const file = form.get("image");
  const kind = String(form.get("kind") ?? "sonstiges");
  if (!(file instanceof File)) return NextResponse.json({ error: "image required" }, { status: 400 });
  if (!ALLOWED_KINDS.includes(kind)) return NextResponse.json({ error: "invalid kind" }, { status: 400 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const base64 = Buffer.from(bytes).toString("base64");
  // Fotoğraf yalnızca bu isteğin ömrü boyunca bellekte var — hiçbir yere
  // yazılmıyor. `bytes`/`base64` fonksiyon dönünce serbest kalır.
  const result = await extractDocument(base64, file.type || "image/jpeg");
  if (!result) return NextResponse.json({ error: "Belge okunamadı, tekrar dene" }, { status: 502 });

  const db = getDb();
  const [row] = await db
    .insert(schema.documents)
    .values({
      userId,
      kind,
      extractedText: result.extractedText,
      summaryDe: result.summaryDe,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    })
    .returning({ id: schema.documents.id });

  return NextResponse.json({ ok: true, id: row.id, summaryDe: result.summaryDe, sensitive: result.sensitive });
}

// Bekleyen (henüz bir seansa bağlanmamış, süresi dolmamış) belge var mı.
export async function GET() {
  const userId = process.env.MAX_USER_ID;
  if (!userId || !process.env.DOCUMENT_MODE_API_KEY) return NextResponse.json({ enabled: false, pending: false });

  const db = getDb();
  const [row] = await db
    .select({ id: schema.documents.id })
    .from(schema.documents)
    .where(and(eq(schema.documents.userId, userId), isNull(schema.documents.sessionId)))
    .limit(1);

  return NextResponse.json({ enabled: true, pending: Boolean(row) });
}
