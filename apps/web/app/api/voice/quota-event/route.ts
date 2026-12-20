// Kök neden (2026-09-03, kullanıcı bildirdi — "Max çalışmıyor, sohbet
// edemiyorum"): Gemini Live'ın ücretsiz kotası dolduğunda WebSocket
// setup'tan SONRA code=1011 ("You exceeded your current quota") ile
// kapanıyor. Yedek sağlayıcı mekanizması zaten VARDI (quota.ts'in
// preflightSession'ı son 60 dakikada bir quota_events satırı görürse
// 'browser-chained'e düşüyor) — ama o satırı YAZAN KİMSE YOKTU:
// recordQuotaEvent yalnız Edge Function tarafında çağrılabiliyordu, kota
// hatası ise İSTEMCİNİN soketinde patlıyordu. Sonuç: güvenlik ağı hiç
// kurulmadı, kullanıcı "Max konuşmuyor" diye sessizlik yaşadı.
//
// Bu route o boşluğu kapatıyor: istemci 1011/kota kapanışını görünce
// buraya haber veriyor, satır yazılıyor, BİR SONRAKİ session-start
// otomatik olarak browser-chained döndürüyor (Max robotik ama ÇALIŞIYOR).
// Satır 60 dakika sonra kendiliğinden "eskiyor", kota yenilenince normale
// dönülüyor — ayrıca bir temizlik gerekmiyor.
import { NextResponse } from "next/server";
import { getDb, schema } from "@max/db";
import { and, eq } from "drizzle-orm";

// 2026-10-20 (uzh-cb): her olaya bugünkü Live dakikası + hata metninden limit türü (RPM/TPM/RPD) eklenir.
function limitTuru(t: string): string {
  if (/per ?day|daily|requests? per day|RPD/i.test(t)) return "RPD";
  if (/tokens? per minute|TPM|token/i.test(t)) return "TPM";
  if (/per ?minute|RPM|rate/i.test(t)) return "RPM";
  return "?";
}

export async function POST(req: Request) {
  let body: { provider?: string; detail?: string };
  try {
    body = (await req.json()) as { provider?: string; detail?: string };
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  try {
    const db = getDb();
    let ek = "";
    try {
      const day = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" });
      const [row] = await db.select({ value: schema.quotaCounters.value }).from(schema.quotaCounters)
        .where(and(eq(schema.quotaCounters.day, day), eq(schema.quotaCounters.metric, "live_minutes")));
      ek = ` | live_min_today=${Number(row?.value ?? 0).toFixed(1)} | limit=${limitTuru(body.detail ?? "")}`;
    } catch { /* ek bilgi isteğe bağlı */ }
    await db
      .insert(schema.quotaEvents)
      .values({
        provider: body.provider?.slice(0, 64) ?? "gemini-live",
        detail: ((body.detail ?? "").slice(0, 460) + ek) || null,
      });
    return NextResponse.json({ ok: true });
  } catch (err) {
    // Kaydedememek aramayı bozmamalı — istemci zaten hata durumunda.
    console.error("quota-event insert failed:", err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
