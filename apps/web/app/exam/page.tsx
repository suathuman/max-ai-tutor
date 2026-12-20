// Kullanıcı isteği (2026-09-02 → 2026-09-06): UZH sözlü provası. Bu tur:
// "hangi gün ne çalışmalıyım" (bugün satırı), "dokuz ders de dönsün,
// hiçbirinden hiçbir şey atlama" (ders başına kapsama), "konuyu ekrandan
// ben seçeyim" (ders → /exam/[ders] konu listesi).
//
// Kapsama TAHMİN DEĞİL: müfredattaki kapsam içi alt konu sayısına karşı
// gerçekten yoklanmış olanların oranı. Hiç prova yapılmamış derste not
// gösterilmiyor (§8.8 — uydurma veri yok).
import { count, eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../components/Shell/Shell";
import { planDay } from "../../lib/exam-plan";
import { computeReadiness, PESSIMISTIC_GRADE, PROJECTION_MIN_COVERAGE } from "../../lib/exam-readiness";

export const dynamic = "force-dynamic";

const LANGUAGE_NOTE: Record<string, string> = { en: "prova İngilizce", fr: "prova Fransızca" };
const FORMAT_NOTE: Record<string, string> = {
  written_oral: "yazılı + sözlü",
  oral_only: "sadece sözlü",
};
const KIND_LABEL: Record<string, string> = {
  lernen: "Lernen",
  lernprobe: "Lernprobe",
  pruefung: "Prüfung",
  blitz: "Blitz",
  werk: "Werkliste",
  vertiefung: "Vertiefung",
};

export default async function ExamPage() {
  const userId = process.env.MAX_USER_ID;
  const db = getDb();

  const [readiness, runs, today] = userId
    ? await Promise.all([
        computeReadiness(userId),
        db.select({ n: count() }).from(schema.examRuns).where(eq(schema.examRuns.userId, userId)),
        planDay(userId),
      ])
    : [null, [{ n: 0 }], null];

  const rows = readiness?.subjects ?? [];
  const totalTopics = readiness?.totalTopics ?? 0;
  const totalExamined = readiness?.totalExamined ?? 0;
  const totalRuns = Number(runs[0]?.n ?? 0);

  return (
    <Shell stage="flow" chrome={<span className="label">Prüfung (Sözlü prova)</span>}>
      <header className="ex__head">
        <h1 className="ex__h1">Sözlü prova</h1>
        <p className="ex__sub">
          Max komisyon önündeki sözlüyü canlandırıyor — sizli, Hochdeutsch, sert sorular. Sorular senin
          çalıştığın konudan geliyor. Prova bitince rolden çıkıp öğretiyor.
        </p>
        <p className="ex__count mono">
          {totalRuns} prova · <span className="ex__cov">{totalExamined}/{totalTopics}</span> konu yoklandı · hedef 5.0
        </p>
      </header>

      {/* Bugün ne yapılacağı — plan kendini açıklıyor (reason). */}
      {today && (
        <a
          className="ex__today"
          href={`/call?exam=${today.subjectCode}&kind=${today.kind}${today.subtopicId ? `&topic=${today.subtopicId}` : ""}`}
        >
          <span className="label ex__today-label">BUGÜN</span>
          <span className="ex__today-main">
            <span lang="de">{today.subjectName}</span>
            {today.topicTitle && (
              <>
                {" · "}
                <span lang="de">{today.topicTitle}</span>
              </>
            )}
          </span>
          <span className="ex__today-meta">
            {KIND_LABEL[today.kind] ?? today.kind} · <span className="mono">{today.minutes}</span> dk · {today.reason}
          </span>
          <span className="ex__today-go" aria-hidden="true">
            başla →
          </span>
        </a>
      )}

      <p className="label ex__section-label">DERS SEÇ</p>
      <div className="ex__list">
        {rows.map((s) => {
          const languageNote = LANGUAGE_NOTE[s.examLanguage];
          const pct = s.total > 0 ? Math.round((s.examined / s.total) * 100) : 0;
          return (
            <a key={s.code} className="ex__row" href={`/exam/${s.code}`}>
              <span className="ex__row-main">
                <span className="ex__row-head">
                  <span className="ex__row-name" lang="de">
                    {s.nameDe}
                  </span>
                  <span className="ex__row-prio mono">Ö{s.priority}</span>
                </span>
                <span className="ex__row-meta">
                  {FORMAT_NOTE[s.examFormat] ?? s.examFormat}
                  {languageNote && <> · {languageNote}</>}
                  {" · "}
                  <span className="mono">
                    {s.examined}/{s.total}
                  </span>{" "}
                  konu
                  {/* Yazılı+sözlüde MAX notun yalnız yarısını ölçüyor — sayı
                      bunu söylemeden gösterilirse yanlış güven verir. */}
                  {s.measured !== null && s.oralOnlyMeasurement && <> · yalnız sözlü ölçüldü</>}
                  {s.measured !== null && s.optimistic === null && (
                    <> · kapsama düşük, projeksiyon yok</>
                  )}
                </span>
                <span className="ex__row-rail" aria-hidden="true">
                  <span className="ex__row-fill" style={{ width: `${pct}%` }} />
                </span>
              </span>
              <span className="ex__row-right">
                {s.measured !== null && (
                  <span className={`ex__row-grade mono${s.measured < s.target ? " ex__row-grade--low" : ""}`}>
                    {s.measured.toFixed(1)}
                  </span>
                )}
                <span className="ex__row-arrow" aria-hidden="true">
                  →
                </span>
              </span>
            </a>
          );
        })}
      </div>


      {/* § 19 — dört koşul aynı anda. Tek sayı (ortalama) yanıltıcı:
          ortalaman 4.2 olup iki dersin 2.5 ise sınav kalır. Bant, ölçülmemiş
          derslerin hükmü nasıl çevirdiğini gösteriyor. */}
      {readiness && (
        <section className="ex__verdict">
          <p className="label ex__section-label">§ 19 HÜKMÜ</p>
          {readiness.projectable === 0 ? (
            <p className="ex__verdict-none">
              Henüz ölçülmedi. Bir dersin notu ancak konularının{" "}
              <span className="mono">%{Math.round(PROJECTION_MIN_COVERAGE * 100)}</span>'i yoklandıktan
              sonra projekte ediliyor — üç konudan dokuz derse hüküm çıkmaz.
            </p>
          ) : (
            <>
              <div className="ex__band">
                <span className="ex__band-cell">
                  <span className="label ex__band-label">İYİMSER</span>
                  <span className="mono ex__band-grade">{readiness.best?.ortalama?.toFixed(2) ?? "—"}</span>
                  <span className="ex__band-note">
                    {readiness.best?.gecer ? "geçer" : (readiness.best?.ihlaller[0]?.ad ?? "eksik ders")}
                  </span>
                </span>
                <span className="ex__band-cell">
                  <span className="label ex__band-label">KÖTÜMSER</span>
                  <span className="mono ex__band-grade">{readiness.worst?.ortalama?.toFixed(2) ?? "—"}</span>
                  <span className="ex__band-note">
                    {readiness.worst?.gecer ? "geçer" : (readiness.worst?.ihlaller[0]?.ad ?? "eksik ders")}
                  </span>
                </span>
              </div>
              <p className="ex__verdict-scope">
                <span className="mono">
                  {readiness.projectable}/{readiness.totalSubjects}
                </span>{" "}
                derste yeterli kapsama var — kalanı hesaba girmiyor. Kötümser senaryo, yoklanmamış her
                konuyu <span className="mono">{PESSIMISTIC_GRADE.toFixed(1)}</span> sayıyor.
              </p>
              {readiness.worst && (
                <ul className="ex__cond">
                  {readiness.worst.kosullar.map((k) => (
                    <li key={k.id} className={k.saglandi ? "ex__cond-row" : "ex__cond-row ex__cond-row--broken"}>
                      <span className="ex__cond-ad">{k.ad}</span>
                      <span className="mono ex__cond-deger">{k.deger ?? "—"}</span>
                      <span className="ex__cond-aciklama">{k.aciklama}</span>
                    </li>
                  ))}
                </ul>
              )}
              {readiness.sacrifice?.uyari && (
                <p className="ex__sacrifice">{readiness.sacrifice.uyari}</p>
              )}
            </>
          )}
        </section>
      )}

      <p className="ex__foot micro">
        Yeni konu eklemek için: <span className="mono">pnpm exam:sync</span> · plan:{" "}
        <a href="/exam/plan">bu haftanın listesi →</a>{" · "}<a href="/exam/prognose">UZH-Prognose →</a>
      </p>

      <style>{`
        .ex__head { margin-bottom: var(--s-6); }
        .ex__h1 { margin: 0; font-size: var(--t-title); line-height: var(--lh-tight); font-weight: 500; letter-spacing: -0.02em; }
        .ex__sub { margin: var(--s-3) 0 0; color: var(--ink-muted); line-height: var(--lh-normal); max-width: 42ch; }
        .ex__count { margin: var(--s-3) 0 0; font-size: var(--t-label); letter-spacing: var(--track-label); color: var(--ink-faint); }
        .ex__cov { color: var(--ink-muted); }
        .ex__today { display: grid; gap: 2px; padding: var(--s-4) 0; margin-bottom: var(--s-8); border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline); color: var(--ink); text-decoration: none; }
        .ex__today-label { color: var(--ink-faint); }
        .ex__today-main { font-size: var(--t-body); font-weight: 500; line-height: 1.35; }
        .ex__today-meta { color: var(--ink-muted); font-size: var(--t-label); }
        .ex__today-go { margin-top: var(--s-2); color: var(--ink-muted); font-size: var(--t-label); }
        @media (hover: hover) and (pointer: fine) { .ex__today:hover .ex__today-go { color: var(--ink); } }
        .ex__section-label { margin-bottom: var(--s-3); }
        .ex__list { display: grid; }
        .ex__row { display: flex; align-items: center; justify-content: space-between; gap: var(--s-4); min-height: 64px; padding: var(--s-3) 0; border-bottom: 1px solid var(--hairline); color: var(--ink); text-decoration: none; }
        @media (hover: hover) and (pointer: fine) { .ex__row:hover .ex__row-arrow { color: var(--ink); } }
        .ex__row-main { display: grid; gap: 3px; min-width: 0; flex: 1; }
        .ex__row-head { display: flex; align-items: baseline; gap: var(--s-2); }
        .ex__row-name { font-weight: 500; line-height: 1.3; }
        .ex__row-prio { color: var(--ink-faint); font-size: var(--t-label); }
        .ex__row-meta { color: var(--ink-muted); font-size: var(--t-label); line-height: 1.35; }
        .ex__row-rail { position: relative; height: 3px; background: var(--surface-raised); border-radius: var(--r-1); overflow: hidden; margin-top: 2px; max-width: 12rem; }
        .ex__row-fill { position: absolute; inset-block: 0; left: 0; background: var(--max); border-radius: var(--r-1); }
        .ex__row-right { display: flex; align-items: center; gap: var(--s-3); flex: none; }
        .ex__row-grade { color: var(--ink); font-size: var(--t-body); }
        .ex__row-grade--low { color: var(--sever); }
        .ex__row-arrow { color: var(--ink-faint); }
        .ex__verdict { margin-top: var(--s-8); padding-top: var(--s-4); border-top: 1px solid var(--hairline); }
        .ex__verdict-none { margin: 0; color: var(--ink-muted); line-height: var(--lh-normal); max-width: 46ch; }
        .ex__band { display: flex; gap: var(--s-8); margin-bottom: var(--s-4); }
        .ex__band-cell { display: grid; gap: 2px; }
        .ex__band-label { color: var(--ink-faint); }
        .ex__band-grade { font-size: var(--t-title); line-height: var(--lh-tight); }
        .ex__band-note { color: var(--ink-muted); font-size: var(--t-label); }
        .ex__verdict-scope { margin: 0 0 var(--s-4); color: var(--ink-muted); font-size: var(--t-label); line-height: var(--lh-normal); max-width: 46ch; }
        .ex__cond { list-style: none; margin: 0; padding: 0; display: grid; }
        .ex__cond-row { display: grid; grid-template-columns: 1fr 2.5rem auto; align-items: baseline; gap: var(--s-3); padding: var(--s-2) 0; border-bottom: 1px solid var(--hairline); font-size: var(--t-label); color: var(--ink-muted); }
        .ex__cond-row--broken .ex__cond-ad, .ex__cond-row--broken .ex__cond-deger { color: var(--sever); }
        .ex__cond-deger { text-align: right; }
        .ex__cond-aciklama { color: var(--ink-faint); }
        .ex__sacrifice { margin: var(--s-4) 0 0; color: var(--ink-muted); font-size: var(--t-label); line-height: var(--lh-normal); max-width: 46ch; }
        .ex__foot { margin-top: var(--s-8); padding-top: var(--s-4); border-top: 1px solid var(--hairline); color: var(--ink-faint); }
        .ex__foot a { color: var(--ink-muted); }
      `}</style>
    </Shell>
  );
}
