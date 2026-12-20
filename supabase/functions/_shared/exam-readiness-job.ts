// Gecelik hazırlık anlık görüntüsü (job_type: 'exam_readiness').
//
// NEDEN ANLIK GÖRÜNTÜ: /exam her açılışta ANLIK durumu hesaplıyor ama
// "geçen aya göre daha mı hazırım?" sorusunu cevaplayamıyor — geçmiş hiçbir
// yerde tutulmuyordu. Bu iş günde bir kez o günün ölçülen notlarını ve
// kapsamasını donduruyor.
//
// Kural KOPYALANMADI: pass-rule.ts, packages/core'daki tek kaynaktan
// scripts/sync-pass-rule.mjs ile üretiliyor (CI --check ile denetleniyor).
import { hesaplaHazirlik, type SubjectInput } from "./pass-rule.ts";

// deno-lint-ignore no-explicit-any
export async function runExamReadinessSnapshot(supabase: any, userId: string) {
  const [{ data: subjects }, { data: topics }, { data: coverage }] = await Promise.all([
    supabase
      .from("exam_subjects")
      .select("code, name_de, exam_format, exam_language, priority, target_grade")
      .eq("active", true)
      .order("sort_order"),
    supabase.from("exam_syllabus_topics").select("subject_code").eq("in_scope", true),
    supabase
      .from("exam_topic_coverage")
      .select("subject_code, subtopic_id, last_grade")
      .eq("user_id", userId),
  ]);

  if (!subjects || subjects.length === 0) return { ok: false, reason: "no_subjects" };

  const totalBy = new Map<string, number>();
  for (const t of topics ?? []) totalBy.set(t.subject_code, (totalBy.get(t.subject_code) ?? 0) + 1);

  const input: SubjectInput[] = subjects.map(
    (s: {
      code: string;
      name_de: string;
      exam_format: string;
      exam_language: string;
      priority: number;
      target_grade: string | number;
    }) => {
      const cov = (coverage ?? []).filter(
        (c: { subject_code: string }) => c.subject_code === s.code,
      );
      return {
        code: s.code,
        nameDe: s.name_de,
        examFormat: s.exam_format,
        examLanguage: s.exam_language,
        priority: s.priority,
        targetGrade: Number(s.target_grade),
        total: totalBy.get(s.code) ?? 0,
        examined: new Set(
          cov.map((c: { subtopic_id: string | null }) => c.subtopic_id).filter(Boolean),
        ).size,
        grades: cov
          .filter((c: { last_grade: number | null }) => c.last_grade != null)
          .map((c: { last_grade: number }) => Number(c.last_grade)),
      };
    },
  );

  const r = hesaplaHazirlik(input);

  // Hiçbir derste yeterli kapsama yoksa satır YAZILMIYOR. Boş bir "ölçülmedi"
  // satırı eğilim grafiğinde gerçek bir düşüş gibi görünür.
  if (r.projectable === 0) return { ok: true, skipped: "not_projectable" };

  const takenOn = new Date().toISOString().slice(0, 10);
  const { error } = await supabase.from("exam_readiness_snapshot").upsert(
    {
      user_id: userId,
      taken_on: takenOn,
      per_subject: Object.fromEntries(
        r.subjects.map((s) => [
          s.code,
          {
            measured: s.measured,
            optimistic: s.optimistic,
            pessimistic: s.pessimistic,
            examined: s.examined,
            total: s.total,
          },
        ]),
      ),
      // Kötümser ortalama kaydediliyor: eğilimi izlerken abartmamak,
      // olduğundan iyi görünmekten iyidir.
      avg_grade: r.worst?.ortalama ?? null,
      passes: r.worst?.gecer ?? null,
      conditions: {
        best: r.best?.kosullar ?? [],
        worst: r.worst?.kosullar ?? [],
        sacrifice: r.sacrifice,
      },
      coverage: Object.fromEntries(r.subjects.map((s) => [s.code, Math.round(s.coverage * 100)])),
    },
    { onConflict: "user_id,taken_on" },
  );
  if (error) return { ok: false, reason: error.message };

  return { ok: true, takenOn, projectable: r.projectable, passes: r.worst?.gecer ?? null };
}
