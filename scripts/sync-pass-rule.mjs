// § 19 geçme kuralının Deno aynasını üretir.
//
// NEDEN: kural şu an iki yerde çalışıyor — web (@max/core) ve Edge Function
// (gecelik hazırlık anlık görüntüsü). Edge bundle'ı workspace paketlerini
// import edemiyor. Elle kopyalanan bir üçüncü kopya sessizce ayrışır ve
// "kaldın" diyen iki farklı sayı üretir; bu, projedeki en kötü hata sınıfı.
//
// Çözüm sync-prompts.ts'in kanıtlanmış deseni: TEK kaynak
// packages/core/src/util/pass-rule.ts, buradan üretiliyor, CI --check ile
// sapmayı yakalıyor. Dosyanın hiç import'u yok, o yüzden düz kopya yeterli.
//
//   node scripts/sync-pass-rule.mjs           # üret
//   node scripts/sync-pass-rule.mjs --check   # sapma varsa çık kodu 1
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(root, "packages/core/src/util/pass-rule.ts");
const OUT = join(root, "supabase/functions/_shared/pass-rule.ts");

const source = readFileSync(SRC, "utf8");
// Yorum içindeki "import" kelimesi değil, gerçek import DEYİMİ aranıyor.
if (/^\s*import[\s{*]/m.test(source)) {
  console.error("pass-rule.ts artık import içeriyor — düz kopya yetmez, jeneratör güncellenmeli.");
  process.exit(1);
}

const header = `// ⚠ ÜRETİLMİŞ DOSYA — ELLE DÜZENLEME.
// Kaynak: packages/core/src/util/pass-rule.ts
// Üreten: scripts/sync-pass-rule.mjs  (pnpm sync-pass-rule)
// Sapma CI'da \`pnpm sync-pass-rule:check\` ile yakalanır.

`;
const generated = header + source;

if (process.argv.includes("--check")) {
  const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  if (current !== generated) {
    console.error("✗ supabase/functions/_shared/pass-rule.ts güncel değil. `pnpm sync-pass-rule` çalıştır.");
    process.exit(1);
  }
  console.log("✓ pass-rule Deno aynası güncel");
} else {
  writeFileSync(OUT, generated);
  console.log(`✓ ${OUT.replace(root + "/", "")} üretildi (${generated.length} karakter)`);
}
