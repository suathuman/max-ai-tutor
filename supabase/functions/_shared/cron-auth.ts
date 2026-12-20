// NATIVE.md §10.1 (2026-08-04) — cron ile tetiklenen fonksiyonlar
// `--no-verify-jwt` ile deploy ediliyor (JWT hiç kontrol edilmiyor).
// Tek kullanıcılı Faz 1'de gerekçe "yalnız kendi verisine dokunuyor"du —
// ama bu fonksiyonlar dışarıdan HERKES tarafından tetiklenebiliyor
// (voice-letter-weekly TTS ÜRETİYOR, yani para harcıyor). Bu paylaşılan
// kontrol, `CRON_SECRET` başlığını (yalnız pg_cron'un gönderdiği)
// doğruluyor.
export function requireCronSecret(req: Request): Response | null {
  const expected = Deno.env.get("CRON_SECRET");
  const provided = req.headers.get("x-cron-secret");
  // Bilerek FAIL-CLOSED: `CRON_SECRET` ayarlanmamışsa da reddediyor —
  // "korumasız ama açık" bu güvenlik düzeltmesinin amacını yener. Deploy
  // sırası bu yüzden önemli: secret ÖNCE `supabase secrets set` ile
  // ayarlanmalı, kod SONRA deploy edilmeli (bkz. DESIGN-NOTES.md).
  if (!expected || provided !== expected) {
    return new Response("Unauthorized", { status: 401 });
  }
  return null;
}
