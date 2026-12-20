// SPRINT-A-B.md §C0 "Altın seans" (2026-08-03) — Max'ın şu anki 10 tipik
// repliğini gerçek bir prompt-snapshot + gerçek Gemini text-generation
// çağrısıyla üretip kaydeder. Bir prompt/persona değişikliğinden sonra AYNI
// script AYNI snapshot ile tekrar çalıştırılıp iki `golden-session-*.json`
// dosyası YAN YANA, GÖZLE karşılaştırılır (LLM çıktısı deterministik değil,
// bu yüzden otomatik eşitlik testi değil — insan gözüyle ton/kimlik/üslup
// sapması aranır, tıpkı doc'un istediği gibi).
//
// Gerçek Gemini Live sesli API'si YERİNE metin tabanlı generateContent
// kullanılıyor — ses bağlantısı kurmadan (§0.1'in yasakladığı ses hattına
// hiç dokunmadan) aynı system prompt'un davranışını gözlemlemek için yeterli
// bir vekil (persona/ton/kimlik metinle de görünür).
//
// Kullanım:
//   node scripts/golden-session.mjs <snapshot-label> <output-label>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const [snapshotLabel, outputLabel] = process.argv.slice(2);
if (!snapshotLabel || !outputLabel) {
  console.error("Kullanım: node scripts/golden-session.mjs <snapshot-label> <output-label>");
  process.exit(1);
}

const snapshot = JSON.parse(readFileSync(`prompt-snapshots/${snapshotLabel}.json`, "utf8"));
const systemPrompt = `${snapshot.systemPrompt.cached}\n\n---\n\n${snapshot.systemPrompt.dynamic}`;

const apiKey = process.env.GEMINI_API_KEY;
const model = process.env.GEMINI_FLASH_MODEL_ID ?? "gemini-flash-latest";
if (!apiKey) {
  console.error("GEMINI_API_KEY eksik");
  process.exit(1);
}

// 10 temsili bağlam — MAX-GELISTIRME.md/FUNDAMENT.md'de tekrar eden gerçek
// senaryo türlerinden (açılış tepkisi, hata içeren cümle, konu değişimi,
// duygusal an, kısa cevap, iş/hobi, tartışma daveti, veda).
const SCENARIOS = [
  { label: "acilis_tepkisi", userText: "Hey Max, wie geht's dir?" },
  { label: "hata_icin_recast_firsati", userText: "Ich habe gegangen zu meinem Büro und ich habe gesehen mein Chef." },
  { label: "konu_degisimi", userText: "Apropos, hast du dieses Wochenende was Cooles gemacht?" },
  { label: "duygusal_an", userText: "Ehrlich gesagt, ich bin heute ziemlich gestresst wegen der Arbeit." },
  { label: "kisa_cevap", userText: "Ja." },
  { label: "is_konusu", userText: "Ich habe ein neues Meeting mit einem Kunden aus Berlin gehabt." },
  { label: "tartisma_davet", userText: "Was denkst du eigentlich über Home-Office? Ich finde es super." },
  { label: "veda", userText: "Ich muss jetzt los, wir reden morgen weiter." },
  { label: "kelime_arama", userText: "Ich weiss nicht wie man sagt... äh... wenn man ein Geschäft eröffnet zum ersten Mal?" },
  { label: "kontrol_sorusu", userText: "Erinnerst du dich noch, was ich dir letztes Mal erzählt habe?" },
];

// Gerçek bulgu (2026-08-03, ilk çalıştırmadan sonra fark edildi): her
// senaryoyu BAĞIMSIZ, tarihçesiz bir generateContent çağrısı olarak
// göndermek YANLIŞ bir görüntü veriyordu — F4'ün zorunlu "Einstieg" geri
// dönüş direktifi (mandatoryCallback doluyken) HER çağrıda yeniden
// tetikleniyordu, 10 cevabın 7'si neredeyse birebir aynı "Wie isch euren
// Urlaub z'Athen gsi?" cümlesiyle başlıyordu — gerçek bir sohbette bu SADECE
// ilk cümlede olur. Düzeltme: TEK bir devam eden konuşma geçmişi (`history`)
// tutuluyor, senaryolar sırayla bu geçmişe eklenip gönderiliyor — tıpkı
// gerçek bir görüşmenin akışı gibi.
async function askGemini(history, userText) {
  const contents = [...history, { role: "user", parts: [{ text: userText }] }];
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
      }),
    },
  );
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "(boş yanıt)";
}

// Gerçek bulgu (2026-08-03): free tier gemini-flash-latest için 5 istek/dk
// sınırı var — 10 senaryoyu art arda göndermek 429'a çarpıyor. Her çağrı
// arasına bekleme + 429'da bir kez retry (Gemini'nin kendi retryDelay'i
// kullanılarak) ekleniyor.
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const DELAY_BETWEEN_MS = 13_000; // 5/dk sınırının altında kalmak için ~4.6/dk

const results = [];
const history = []; // tek, devam eden konuşma — gerçek bir seansın akışı gibi
for (const [i, scenario] of SCENARIOS.entries()) {
  if (i > 0) await sleep(DELAY_BETWEEN_MS);
  process.stdout.write(`  ${scenario.label}... `);
  try {
    const reply = await askGemini(history, scenario.userText);
    results.push({ ...scenario, reply });
    history.push({ role: "user", parts: [{ text: scenario.userText }] }, { role: "model", parts: [{ text: reply }] });
    console.log("ok");
  } catch (err) {
    const retryMatch = String(err).match(/retryDelay":\s*"(\d+)s/) ?? String(err).match(/Please retry in ([\d.]+)s/);
    if (retryMatch) {
      const waitMs = (parseFloat(retryMatch[1]) + 2) * 1000;
      console.log(`429, ${Math.round(waitMs / 1000)}sn bekleyip TEK sefer tekrar deneniyor...`);
      await sleep(waitMs);
      try {
        const reply = await askGemini(history, scenario.userText);
        results.push({ ...scenario, reply });
        history.push({ role: "user", parts: [{ text: scenario.userText }] }, { role: "model", parts: [{ text: reply }] });
        console.log("  -> ok (retry)");
        continue;
      } catch (retryErr) {
        results.push({ ...scenario, reply: null, error: String(retryErr) });
        console.log("  -> HATA (retry de başarısız):", retryErr.message);
        continue;
      }
    }
    results.push({ ...scenario, reply: null, error: String(err) });
    console.log("HATA:", err.message);
  }
}

mkdirSync("prompt-snapshots", { recursive: true });
const outPath = `prompt-snapshots/golden-session-${outputLabel}.json`;
writeFileSync(outPath, JSON.stringify({ capturedAt: new Date().toISOString(), snapshotLabel, results }, null, 2));
console.log("\nkaydedildi:", outPath);
console.log("Karşılaştırmak için: iki golden-session-*.json dosyasını yan yana aç, her `reply`yi gözden geçir.");
