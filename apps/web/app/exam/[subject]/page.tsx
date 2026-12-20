// Kullanıcı kararı (2026-09-06): "konuyu ekrandan ben seçeyim." Kipi de (2026-09-30): Lernen / Prüfung.
// PANEL v2 (2026-10-20, Suat: «çok daha kaliteli, işlevsel, kullanıcı dostu, profesyonel — profesyonel bir site gibi»;
// febe2bef'in 3.5'i HER konunun yanında görünsün). Bu dosya yalnız VERİYİ hazırlar (sunucu); gösterim, filtre, arama ve
// açılır satırlar panel.tsx'te (istemci). Kaynaklar:
//  - not rozeti: exam_runs (konu = subtopic_id; madde = oturumun metrics.exam_concepts'i) — son ölçüm + bir öncekine göre eğilim
//  - tahmini sınav notu: lib/prognose.ts (aynı hesap /exam/prognose'ta — ikinci bir hesap YOK)
//  - birim ilerlemesi: exam_units + exam_unit_progress (aynı içerikli birim çifti birlikte sayılır, ladeEinheitenplan gibi)
//  - dakika: bir oturum birden çok maddeye dokunduysa süresi o maddelere BÖLÜNÜR (önce her maddeye tam yazılıyordu: 4× fazla)
import { and, asc, eq, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getDb, schema } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";
import { ladePrognose } from "../../../lib/prognose";
import { ladeFachEinheiten } from "../../../lib/fach-einheiten.ts";
import { WorkNotes, type WorkRow } from "./work-notes";
import { SubjectPanel, type PanelData, type RunVM, type TopicVM, type MaddeVM, type SeviyeVM } from "./panel";

export const dynamic = "force-dynamic";

type Row<T> = T[];
const rowsOf = <T,>(r: unknown) => ((r as { rows?: T[] }).rows ?? (r as T[])) as Row<T>;

export default async function ExamSubjectPage({ params }: { params: Promise<{ subject: string }> }) {
  const { subject: subjectCode } = await params;
  const userId = process.env.MAX_USER_ID;
  const db = getDb();

  const [subject] = await db
    .select({ code: schema.examSubjects.code, nameDe: schema.examSubjects.nameDe, oralProcedure: schema.examSubjects.oralProcedure, targetGrade: schema.examSubjects.targetGrade })
    .from(schema.examSubjects).where(eq(schema.examSubjects.code, subjectCode)).limit(1);
  if (!subject) notFound();

  // ⚠ Dış kolon ELLE nitelenmiş (drizzle alt sorguda niteliksiz basıyordu → her konu TOPLAM kavram sayısını gösteriyordu, 2026-09-06).
  const topics = await db
    .select({
      subtopicId: schema.examSyllabusTopics.subtopicId, categoryDe: schema.examSyllabusTopics.categoryDe,
      titleDe: schema.examSyllabusTopics.titleDe, titleTr: schema.examSyllabusTopics.titleTr,
      concepts: sql<number>`(select count(*) from exam_concepts c where c.subtopic_id = exam_syllabus_topics.subtopic_id)`.as("concepts"),
      cards: sql<number>`(select count(*) from exam_questions q where q.subtopic_id = exam_syllabus_topics.subtopic_id)`.as("cards"),
      official: sql<number>`(select count(*) from exam_official_items o where exam_syllabus_topics.subtopic_id = any(o.covers))`.as("official"),
    })
    .from(schema.examSyllabusTopics)
    .where(and(eq(schema.examSyllabusTopics.subjectCode, subjectCode), eq(schema.examSyllabusTopics.inScope, true)))
    .orderBy(asc(schema.examSyllabusTopics.sortOrder));

  // ── Ölçümler (exam_runs) — konu ve madde rozetleri ───────────────────────
  type RunRow = { sid: string | null; sub: string | null; kind: string; grade: string | null; at: string; feedback: Record<string, unknown> | null; sec: number | null; cids: string[] | null; ures: { unitId?: string; status?: string }[] | null };
  const runs: RunRow[] = userId ? rowsOf<RunRow>(await db.execute(sql`
    select r.session_id as sid, r.subtopic_id as sub, r.session_kind as kind, r.grade, r.created_at as at, r.feedback,
      s.duration_sec as sec, (select array_agg(x) from jsonb_array_elements_text(coalesce(s.metrics->'exam_concepts', '[]'::jsonb)) x) as cids,
      s.metrics->'exam_unit_results' as ures
    from exam_runs r left join sessions s on s.id = r.session_id
    where r.user_id = ${userId} and r.subject_code = ${subjectCode} and r.grade is not null
    order by r.created_at desc`)) : [];
  const toRunVM = (r: RunRow): RunVM => {
    const f = (r.feedback ?? {}) as { dims?: Record<string, number | null>; strengths?: string[]; gaps?: string[]; bestehen?: string };
    return { grade: Number(r.grade), kind: r.kind, at: new Date(r.at).toISOString(), sessionId: r.sid, minutes: r.sec ? Math.round(r.sec / 60) : null,
      dims: f.dims ?? null, strengths: (f.strengths ?? []).slice(0, 3), gaps: (f.gaps ?? []).slice(0, 3), bestehen: typeof f.bestehen === "string" ? f.bestehen : null };
  };
  const runsBySub = new Map<string, RunRow[]>();
  for (const r of runs) if (r.sub) (runsBySub.get(r.sub) ?? runsBySub.set(r.sub, []).get(r.sub)!).push(r);

  // ── Oturumlar: konu başına sayı, son oturum ─────────────────────────────
  type SessRow = { sid: string; sub: string | null; kind: string | null; sec: number; at: string; cids: string[] | null };
  const sessions: SessRow[] = userId ? rowsOf<SessRow>(await db.execute(sql`
    select s.id as sid, s.metrics->>'exam_subtopic' as sub, s.metrics->>'exam_kind' as kind, coalesce(s.duration_sec, 0)::int as sec, s.started_at as at,
      (select array_agg(x) from jsonb_array_elements_text(coalesce(s.metrics->'exam_concepts', '[]'::jsonb)) x) as cids
    from sessions s
    where s.user_id = ${userId} and s.mode = 'assessment' and s.status = 'ended' and coalesce(s.duration_sec, 0) >= 60
      and s.metrics->>'exam_subject' = ${subjectCode}
    order by s.started_at desc`)) : [];

  // ── Maddeler (kâğıt kavramları) + birimler ──────────────────────────────
  // BİRLEŞİK SATIR (2026-10-14): aynı alt konu + BİREBİR aynı term_de → tek satır; veride iki kavram durur.
  const { kaynak, concepts, keyOf, unitConcept, unitsOf } = await ladeFachEinheiten(db, userId, subjectCode, topics.some((t) => Number(t.concepts) > 0)); // 2026-11-21: lib/fach-einheiten.ts (ÇK)
  // uzh-prep konu tahmini (2026-10-24, scripts/seviye-sync.mjs). Yoksa/bozuksa satır görünmez.
  let seviyeAll: { stand?: string; subtopics?: Record<string, Omit<SeviyeVM, "stand">> } = {};
  try { seviyeAll = JSON.parse(rowsOf<{ content: string }>(await db.execute(sql`select content from exam_knowledge where key = 'uzh-prep-seviye'`))[0]?.content ?? "{}"); } catch { seviyeAll = {}; }
  const seviyeOf = (sub: string): SeviyeVM | null => {
    const v = seviyeAll.subtopics?.[sub];
    return v && typeof v.tahmin === "number" && Array.isArray(v.aralik) ? { ...v, stand: seviyeAll.stand ?? "" } : null;
  };
  // Oturum → dokunduğu satırlar (dakika bölüşümü)
  const sessRows = new Map<string, Set<string>>();
  for (const s of sessions) { const ks = new Set((s.cids ?? []).map((c) => keyOf.get(c)).filter((x): x is string => Boolean(x))); sessRows.set(s.sid, ks); }

  const fmtRef = (r: string) => { const m = /^(\S+)\s+m(\d+)$/.exec(r.trim()); return m ? `PDF ${m[1]} · Madde ${m[2]}` : r; };
  const maddeBySub = new Map<string, MaddeVM[]>();
  const seen = new Set<string>();
  for (const c of concepts) {
    const k = `${c.sub}|${c.term}`;
    const ref = kaynak[`${c.sub}|${c.idx}`];
    if (seen.has(k)) { const m = maddeBySub.get(c.sub)!.find((x) => x.key === k)!; if (typeof ref === "string") m.refs.push(fmtRef(ref)); continue; }
    seen.add(k);
    const cids = new Set(concepts.filter((x) => `${x.sub}|${x.term}` === k).map((x) => x.id));
    let lSess = 0, pSess = 0, minutes = 0; let last: MaddeVM["last"] = null;
    for (const s of sessions) {
      const ks = sessRows.get(s.sid); if (!ks?.has(k)) continue;
      if (s.kind === "lernen") lSess++; else pSess++;
      minutes += s.sec / 60 / Math.max(1, ks.size);
      if (!last) last = { sessionId: s.sid, at: new Date(s.at).toISOString(), minutes: Math.round(s.sec / 60) };
    }
    /* 2026-10-20 (uzh-cb): madde notu yalnız o oturumda maddenin en az bir birimi GERÇEKTEN işlendiyse (sitzt/unsicher) —
       yoksa oturumun notu, hiç işlenmemiş maddeye de yapışıyordu («Proteine» 3.5, açıklaması «neredeyse hiç anlatılmadı»). */
    const islendi = (r: RunRow) => (r.ures ?? []).some((x) => (x.status === "sitzt" || x.status === "unsicher") && x.unitId && cids.has(unitConcept.get(x.unitId) ?? ""));
    const mRuns = runs.filter((r) => (r.cids ?? []).some((x) => cids.has(x)) && islendi(r));
    const beruehrt = runs.some((r) => (r.cids ?? []).some((x) => cids.has(x)));
    const vm: MaddeVM = { key: k, term: c.term, refs: typeof ref === "string" ? [fmtRef(ref)] : [], lSess, pSess, minutes: Math.round(minutes),
      units: unitsOf(k), run: mRuns[0] ? toRunVM(mRuns[0]) : null, prevGrade: mRuns[1] ? Number(mRuns[1].grade) : null, last, beruehrtOhneNote: !mRuns.length && beruehrt };
    (maddeBySub.get(c.sub) ?? maddeBySub.set(c.sub, []).get(c.sub)!).push(vm);
  }

  // ── Konular ─────────────────────────────────────────────────────────────
  const topicVMs: TopicVM[] = topics.map((t) => {
    const madde = maddeBySub.get(t.subtopicId) ?? [];
    const units = madde.reduce((a, m) => ({ sitzt: a.sitzt + m.units.sitzt, unsicher: a.unsicher + m.units.unsicher, offen: a.offen + m.units.offen }), { sitzt: 0, unsicher: 0, offen: 0 });
    const ts = sessions.filter((s) => s.sub === t.subtopicId);
    const tr = runsBySub.get(t.subtopicId) ?? [];
    const total = units.sitzt + units.unsicher + units.offen;
    const status: TopicVM["status"] = total > 0 && units.sitzt === total ? "oturdu" : ts.length || units.sitzt + units.unsicher > 0 ? "devam" : "neu";
    return {
      id: t.subtopicId, category: t.categoryDe, title: t.titleDe ?? t.titleTr ?? t.subtopicId, conceptsN: Number(t.concepts), cardsN: Number(t.cards), official: Number(t.official) > 0,
      lernen: ts.filter((s) => s.kind === "lernen").length, pruefung: ts.filter((s) => s.kind !== "lernen").length,
      minutes: Math.round(ts.reduce((a, s) => a + s.sec, 0) / 60), units, status,
      run: tr[0] ? toRunVM(tr[0]) : null, prevGrade: tr[1] ? Number(tr[1].grade) : null,
      last: ts[0] ? { sessionId: ts[0].sid, at: new Date(ts[0].at).toISOString(), minutes: Math.round(ts[0].sec / 60) } : null,
      madde, seviye: seviyeOf(t.subtopicId),
    };
  });

  // ── Ders başlığı: tahmin (prognose), son ölçüm, sıradaki konu ──────────────
  let prog: PanelData["prog"] = null;
  if (userId) {
    try {
      const p = await ladePrognose(db, userId);
      const s = p.subjects.find((x) => x.code === subjectCode);
      if (s) prog = { erwartet: s.erwartet, p10: s.p10, p90: s.p90, pAb4: s.pAb4, muendlich: s.muendlich.erwartet, themen: s.themen, datenbasis: s.datenbasis };
    } catch { prog = null; }
  }
  const lastRun = runs[0] ? { grade: Number(runs[0].grade), kind: runs[0].kind, at: new Date(runs[0].at).toISOString(), topic: topicVMs.find((t) => t.id === runs[0].sub)?.title ?? null } : null;
  const mitMaterial = topicVMs.filter((t) => t.conceptsN > 0 || t.cardsN > 0);
  const next = mitMaterial.find((t) => t.status === "devam") ?? mitMaterial.find((t) => t.status === "neu") ?? null;

  // Dil dersleri: eser okuma notları (metin parçası usulü).
  let workRows: WorkRow[] = [];
  if (userId && subject.oralProcedure === "text_excerpt") {
    const [[cfg], noteRows] = await Promise.all([
      db.select({ works: schema.examUserConfig.works }).from(schema.examUserConfig)
        .where(and(eq(schema.examUserConfig.userId, userId), eq(schema.examUserConfig.subjectCode, subjectCode))).limit(1),
      db.select({ workIndex: schema.examWorkNotes.workIndex, note: schema.examWorkNotes.note }).from(schema.examWorkNotes)
        .where(and(eq(schema.examWorkNotes.userId, userId), eq(schema.examWorkNotes.subjectCode, subjectCode))),
    ]);
    const noteBy = new Map(noteRows.map((n) => [n.workIndex, n.note]));
    workRows = ((cfg?.works ?? []) as { autor?: string; titel?: string; gattung?: string }[]).map((w, i) => ({ index: i, autor: w.autor ?? "", titel: w.titel ?? "", gattung: w.gattung ?? "", note: noteBy.get(i) ?? "" }));
  }

  const data: PanelData = {
    subject: { code: subject.code, nameDe: subject.nameDe, textExcerpt: subject.oralProcedure === "text_excerpt", targetGrade: Number(subject.targetGrade) },
    prog, lastRun, next: next ? { id: next.id, title: next.title } : null,
    counts: { total: topicVMs.length, gemessen: topicVMs.filter((t) => t.run).length, bearbeitet: topicVMs.filter((t) => t.status !== "neu").length, material: mitMaterial.length },
    topics: topicVMs,
  };

  return (
    <Shell stage="flow" chrome={<a className="label exs__back" href="/exam">← Dersler</a>}>
      <SubjectPanel data={data}>
        {workRows.length > 0 && <WorkNotes subjectCode={subjectCode} works={workRows} />}
      </SubjectPanel>
    </Shell>
  );
}
