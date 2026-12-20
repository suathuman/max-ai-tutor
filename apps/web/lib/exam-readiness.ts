// § 19 hazırlık projeksiyonu — SORGU katmanı.
//
// Kural ve türetme burada DEĞİL: @max/core'daki pass-rule (uzh-prep/js/
// pass-rule.js'in birebir portu) hem burayı hem Edge Function'daki gecelik
// anlık görüntüyü besliyor. Burada yalnız "hangi satırlar" var.
import { asc, count, eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { hesaplaHazirlik, type ExamReadiness, type SubjectInput } from "@max/core";

export { PESSIMISTIC_GRADE, PROJECTION_MIN_COVERAGE } from "@max/core";
export type { ExamReadiness, SubjectReadiness } from "@max/core";

export async function computeReadiness(userId: string): Promise<ExamReadiness> {
  const db = getDb();

  const [subjects, syllabus, coverage] = await Promise.all([
    db
      .select({
        code: schema.examSubjects.code,
        nameDe: schema.examSubjects.nameDe,
        examFormat: schema.examSubjects.examFormat,
        examLanguage: schema.examSubjects.examLanguage,
        priority: schema.examSubjects.priority,
        targetGrade: schema.examSubjects.targetGrade,
      })
      .from(schema.examSubjects)
      .where(eq(schema.examSubjects.active, true))
      .orderBy(asc(schema.examSubjects.sortOrder)),
    db
      .select({ subjectCode: schema.examSyllabusTopics.subjectCode, n: count() })
      .from(schema.examSyllabusTopics)
      .where(eq(schema.examSyllabusTopics.inScope, true))
      .groupBy(schema.examSyllabusTopics.subjectCode),
    db
      .select({
        subjectCode: schema.examTopicCoverage.subjectCode,
        subtopicId: schema.examTopicCoverage.subtopicId,
        lastGrade: schema.examTopicCoverage.lastGrade,
      })
      .from(schema.examTopicCoverage)
      .where(eq(schema.examTopicCoverage.userId, userId)),
  ]);

  const totalBy = new Map(syllabus.map((s) => [s.subjectCode, Number(s.n)]));

  const input: SubjectInput[] = subjects.map((s) => {
    const cov = coverage.filter((c) => c.subjectCode === s.code);
    return {
      code: s.code,
      nameDe: s.nameDe,
      examFormat: s.examFormat,
      examLanguage: s.examLanguage,
      priority: s.priority,
      targetGrade: Number(s.targetGrade),
      total: totalBy.get(s.code) ?? 0,
      // Aynı konu birden çok kez yoklanmış olabilir — kapsama TEKİL sayılır.
      examined: new Set(cov.map((c) => c.subtopicId).filter(Boolean)).size,
      grades: cov.filter((c) => c.lastGrade != null).map((c) => Number(c.lastGrade)),
    };
  });

  return hesaplaHazirlik(input);
}
