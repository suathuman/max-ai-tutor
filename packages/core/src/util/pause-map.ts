// TURNS-WHISPER.md §6 (2026-08-03) — duraklama haritasının GERÇEK hesaplama
// mantığı (POS-lite + kategorizasyon) artık `supabase/functions/_shared/
// pos-lite.ts` + `disfluency.ts`'te, transcribe-measure Edge Function'ı
// içinde çalışıyor ve sonucu `pause_profile` tablosuna PERSİSTE ediyor —
// bu dosyada bir kopyası TUTULMUYOR (iki yerde aynı mantığı senkron tutmak
// yerine tek gerçek kaynak). `/progress` ve `/reports/[id]` artık o
// tabloyu okuyor. Yalnız paylaşılan eşik burada kalıyor.
export const MIN_PAUSES_FOR_DISPLAY = 10; // örneklem çok küçükse hiç gösterme (§8.8)
