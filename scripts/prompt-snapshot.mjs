// SPRINT-A-B.md §C0 / SPRINT-C.md §C0.1 "Güvenlik ağı — kod yazmadan önce"
// (2026-08-03). session-start'tan dönen GERÇEK systemPrompt'u dosyaya
// kaydeder — herhangi bir prompt/persona/behavior-flag değişikliğinden ÖNCE
// ve SONRA çalıştırıp scripts/prompt-diff.mjs ile karşılaştırmak için.
// Gerçek deploy edilmiş fonksiyonu çağırır (yeniden yazılmış bir "gölge"
// mantık değil) — tek güvenilir kaynak budur.
//
// `dryRun:true` kullanıyor (session-start'a SPRINT-C.md §C0.1'de eklenen
// destek) — HİÇBİR yan etki yok: sessions satırı açılmıyor, quota/
// life-event/day-note/document/content-log "kullanıldı" işaretlenmiyor,
// ephemeral token mint edilmiyor. Önceki sürüm gerçek bir seans açıp
// sonradan temizlemeye çalışıyordu — bir gerçek hayat olayını yanlışlıkla
// "kullanıldı" işaretleyip FK ihlaliyle temizliği bile başarısız kılan bir
// bug'a yol açmıştı (bkz. DESIGN-NOTES.md). dryRun bu sınıfın TÜMÜNÜ
// yapısal olarak imkansız hale getiriyor.
//
// Kullanım:
//   node scripts/prompt-snapshot.mjs <label>
//   → prompt-snapshots/<label>.json yazar
import { writeFileSync, mkdirSync } from "node:fs";

const label = process.argv[2];
if (!label) {
  console.error("Kullanım: node scripts/prompt-snapshot.mjs <label>");
  process.exit(1);
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const USER_ID = process.env.NEXT_PUBLIC_MAX_USER_ID;

if (!SUPABASE_URL || !ANON_KEY || !USER_ID) {
  console.error("Eksik env: NEXT_PUBLIC_SUPABASE_URL/NEXT_PUBLIC_SUPABASE_ANON_KEY/NEXT_PUBLIC_MAX_USER_ID");
  process.exit(1);
}

const res = await fetch(`${SUPABASE_URL}/functions/v1/session-start`, {
  method: "POST",
  headers: { "content-type": "application/json", Authorization: `Bearer ${ANON_KEY}` },
  body: JSON.stringify({ userId: USER_ID, dryRun: true, languageMode: "de-CH" }),
});
if (!res.ok) {
  console.error("session-start failed:", res.status, await res.text());
  process.exit(1);
}
const body = await res.json();
if (body.sessionId) {
  console.error("BEKLENMEDİK: dryRun:true olmasına rağmen bir sessionId döndü — session-start'ı incele, snapshot KAYDEDİLMEDİ.");
  process.exit(1);
}

mkdirSync("prompt-snapshots", { recursive: true });
const outPath = `prompt-snapshots/${label}.json`;
writeFileSync(
  outPath,
  JSON.stringify(
    { capturedAt: new Date().toISOString(), provider: body.provider, systemPrompt: body.systemPrompt },
    null,
    2,
  ),
);
console.log("kaydedildi:", outPath, "(provider:", body.provider + ", yan etki YOK — dryRun)");
