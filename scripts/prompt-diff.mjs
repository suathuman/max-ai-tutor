// SPRINT-A-B.md §C0 (2026-08-03) — iki prompt-snapshot.mjs çıktısını
// karşılaştırır. Kabul kriteri hep aynı: BOŞ diff = davranış değişmedi.
import { readFileSync } from "node:fs";

const [labelA, labelB] = process.argv.slice(2);
if (!labelA || !labelB) {
  console.error("Kullanım: node scripts/prompt-diff.mjs <label-a> <label-b>");
  process.exit(1);
}

const a = JSON.parse(readFileSync(`prompt-snapshots/${labelA}.json`, "utf8"));
const b = JSON.parse(readFileSync(`prompt-snapshots/${labelB}.json`, "utf8"));

function diffLines(textA, textB, name) {
  const linesA = textA.split("\n");
  const linesB = textB.split("\n");
  const max = Math.max(linesA.length, linesB.length);
  let diffCount = 0;
  for (let i = 0; i < max; i++) {
    if (linesA[i] !== linesB[i]) {
      diffCount++;
      if (diffCount <= 20) {
        console.log(`  [${name} satır ${i}]`);
        console.log(`  - ${JSON.stringify(linesA[i] ?? "(yok)")}`);
        console.log(`  + ${JSON.stringify(linesB[i] ?? "(yok)")}`);
      }
    }
  }
  return diffCount;
}

console.log(`${labelA} (${a.capturedAt}) vs ${labelB} (${b.capturedAt})`);
const cachedDiff = diffLines(a.systemPrompt.cached, b.systemPrompt.cached, "cached/L0-L2");
const dynamicDiff = diffLines(a.systemPrompt.dynamic, b.systemPrompt.dynamic, "dynamic/L3-L4");

if (cachedDiff === 0 && dynamicDiff === 0) {
  console.log("\nBİREBİR AYNI — davranış değişmedi.");
  process.exit(0);
} else {
  console.log(`\n${cachedDiff} cached + ${dynamicDiff} dynamic satır farklı.`);
  console.log("dynamic (L3-L4, session-context) farkı BEKLENİR — her seansta değişir (openLoops, mood, vb.).");
  console.log("cached (L0-L2, identity+rules+behavior+profileFacts) farkı BEKLENMEZ — fark varsa incele.");
  console.log(
    "⚠ Bilinen GERÇEK istisna (SPRINT-C.md ile 2026-08-03'te bulundu): CLOSING_NOTE davranış\n" +
      "  uzantısı her session-start çağrısında BAĞIMSIZ bir zar atıyor (~1/3 ihtimal) — bu, cached'de\n" +
      "  büyük bir blok fark olarak görünebilir ve GERÇEK bir prompt değişikliği DEĞİLDİR. İki snapshot\n" +
      "  arasında SADECE bu blok farklıysa (IDENTITY_DE/CONVERSATION_RULES_DE/profileFacts aynıysa)\n" +
      "  endişelenme — aynı anda birkaç kez daha snapshot alıp doğrula.",
  );
  process.exit(1);
}
