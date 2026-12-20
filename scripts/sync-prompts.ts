// FUNDAMENT.md §2.5 (2026-08-03) — "İki kopya sorunu — şimdi çöz". Deno edge
// function bundling izole (workspace paketleri import edilemiyor, bkz.
// supabase/functions/_shared/prompts.ts başlık yorumu), o yüzden
// CONVERSATION_RULES_DE / DOCUMENT_MODE_DE metinleri hem `packages/prompts/
// *.md` (insan tarafından düzenlenen kaynak) hem `_shared/prompts.ts`
// (Deno'nun gerçekten çalıştırdığı sabit) içinde iki ayrı kopya olarak
// duruyor. Bu script onları TEK yönde senkron tutuyor: .md dosyası kaynak,
// .ts sabiti üretilen taraf.
//
// NOT — IDENTITY_DE bu senkronun DIŞINDA: FUNDAMENT.md §2 ile persona
// içeriği veritabanına (`persona_templates`) taşındı, `identity.de.md` artık
// çalışma zamanında hiç okunmuyor (bkz. dosyanın kendi üstündeki not) — onu
// da bu script'e dahil etmek yanlış bir "kaynak" iddiası yaratırdı.
//
// Kullanım:
//   pnpm tsx scripts/sync-prompts.ts          — .md'den .ts'i günceller
//   pnpm tsx scripts/sync-prompts.ts --check  — sadece karşılaştırır,
//                                               eşleşmiyorsa exit(1)
//                                               (pre-commit/CI için)
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

interface SyncTarget {
  constName: string;
  mdFile: string;
  /** Sabitin yaşadığı Deno dosyası (repo köküne göre). Sınav modu prompt'u
   *  kendi dosyasında duruyor, o yüzden hedef başına ayrı. */
  tsFile: string;
  /** conversation-rules.de.md bir HTML yorum başlığıyla başlıyor — kaynak
   *  metne dahil değil, sadece belge notu. */
  stripLeadingComment: boolean;
}

const PROMPTS_TS = "supabase/functions/_shared/prompts.ts";
const EXAM_TS = "supabase/functions/_shared/exam-mode.ts";
const BEHAVIOR_TS = "supabase/functions/_shared/behavior-extensions.ts";

const TARGETS: SyncTarget[] = [
  { constName: "CONVERSATION_RULES_DE", mdFile: "packages/prompts/conversation-rules.de.md", tsFile: PROMPTS_TS, stripLeadingComment: true },
  { constName: "DOCUMENT_MODE_DE", mdFile: "packages/prompts/document-mode.de.md", tsFile: PROMPTS_TS, stripLeadingComment: false },
  { constName: "EXAM_CORE_DE", mdFile: "packages/prompts/exam-core.de.md", tsFile: PROMPTS_TS, stripLeadingComment: false },
  { constName: "EXAM_MODE_DE", mdFile: "packages/prompts/exam-mode.de.md", tsFile: EXAM_TS, stripLeadingComment: false },
  { constName: "EXAM_SPOT_CHECK", mdFile: "packages/prompts/behavior/exam-spot-check.de.md", tsFile: BEHAVIOR_TS, stripLeadingComment: false },
  { constName: "ACADEMIC_LIFT_DE", mdFile: "packages/prompts/academic-lift.de.md", tsFile: PROMPTS_TS, stripLeadingComment: false },
  { constName: "BEGINNER_CLIMB_DE", mdFile: "packages/prompts/beginner-climb.de.md", tsFile: PROMPTS_TS, stripLeadingComment: false },
  { constName: "EXAM_LERNPROBE_DE", mdFile: "packages/prompts/exam-lernprobe.de.md", tsFile: EXAM_TS, stripLeadingComment: false },
  { constName: "EXAM_PRUEFUNG_DE", mdFile: "packages/prompts/exam-pruefung.de.md", tsFile: EXAM_TS, stripLeadingComment: false },
  { constName: "EXAM_BLITZ_DE", mdFile: "packages/prompts/exam-blitz.de.md", tsFile: EXAM_TS, stripLeadingComment: false },
  { constName: "EXAM_WERK_DE", mdFile: "packages/prompts/exam-werk.de.md", tsFile: EXAM_TS, stripLeadingComment: false },
  { constName: "EXAM_LERNEN_DE", mdFile: "packages/prompts/exam-lernen.de.md", tsFile: EXAM_TS, stripLeadingComment: false },
];

function readMdSource(target: SyncTarget): string {
  let text = readFileSync(join(ROOT, target.mdFile), "utf-8");
  if (target.stripLeadingComment) {
    text = text.replace(/^<!--[\s\S]*?-->\n+/, "");
  }
  return text.trimEnd();
}

function extractCurrentConst(tsSource: string, constName: string): { value: string; start: number; end: number } {
  // `export const NAME = \`...content...\`;` — backtick template literal,
  // tek satırda başlıyor, `\`;` ile bitiyor. İçerikte backtick/`${` yok
  // (ikisi de bu iki sabitte hiç kullanılmıyor, doğrulanmış).
  const marker = `export const ${constName} = \``;
  const start = tsSource.indexOf(marker);
  if (start === -1) throw new Error(`${constName} not found in target file`);
  const contentStart = start + marker.length;
  const end = tsSource.indexOf("`;", contentStart);
  if (end === -1) throw new Error(`${constName}: closing backtick not found`);
  return { value: tsSource.slice(contentStart, end), start: contentStart, end };
}

function main() {
  const checkOnly = process.argv.includes("--check");

  // Hedefler artık birden fazla .ts dosyasına dağılabiliyor — dosya başına
  // grupla, her dosyayı kendi içinde sondan başa doğru güncelle (bir önceki
  // değişiklik sonraki offset'leri kaydırmasın).
  const byFile = new Map<string, SyncTarget[]>();
  for (const target of TARGETS) {
    const list = byFile.get(target.tsFile) ?? [];
    list.push(target);
    byFile.set(target.tsFile, list);
  }

  let mismatches = 0;
  const writes: { path: string; content: string }[] = [];

  for (const [tsFile, targets] of byFile) {
    const path = join(ROOT, tsFile);
    const tsSource = readFileSync(path, "utf-8");
    let updated = tsSource;

    const results = targets
      .map((target) => {
        const mdValue = readMdSource(target);
        const current = extractCurrentConst(updated, target.constName);
        const matches = current.value === mdValue;
        if (!matches) mismatches++;
        return { target, mdValue, current, matches };
      })
      .sort((a, b) => b.current.start - a.current.start);

    for (const { target, mdValue, current, matches } of results) {
      if (matches) {
        console.log(`OK      ${target.constName} (${target.mdFile})`);
        continue;
      }
      console.log(`DRIFTED ${target.constName} (${target.mdFile})`);
      if (!checkOnly) {
        updated = updated.slice(0, current.start) + mdValue + updated.slice(current.end);
      }
    }
    if (updated !== tsSource) writes.push({ path, content: updated });
  }

  if (checkOnly) {
    if (mismatches > 0) {
      console.error(`\n${mismatches} sabit .md kaynağından sapmış — \`pnpm tsx scripts/sync-prompts.ts\` çalıştır.`);
      process.exit(1);
    }
    console.log("\nHepsi senkron.");
    return;
  }

  if (writes.length > 0) {
    for (const w of writes) writeFileSync(w.path, w.content, "utf-8");
    console.log(`\n${mismatches} sabit güncellendi: ${writes.map((w) => w.path).join(", ")}`);
  } else {
    console.log("\nZaten senkron, değişiklik yok.");
  }
}

main();
