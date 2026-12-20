// Kullanıcı isteği (2026-09-06): "bana plan yap hangi gün ne çalışmalıyım,
// Max'ten ne kadar çalışmalıyım."
//
// Bu bir TAKVİM DEĞİL. planWeek ileri günleri bugünün verisiyle hesaplıyor;
// yarın gerçekten bir konu çalışırsan 1. kural devreye girer ve liste değişir.
// O yüzden başlık "sıradakiler", her satırda da planın gerekçesi yazıyor.
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";
import { planWeek } from "../../../lib/exam-plan";

export const dynamic = "force-dynamic";

const KIND_LABEL: Record<string, string> = {
  lernen: "Lernen",
  lernprobe: "Lernprobe",
  pruefung: "Prüfung",
  blitz: "Blitz",
  werk: "Werkliste",
  vertiefung: "Vertiefung",
};
const DAYS = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

export default async function ExamPlanPage() {
  const userId = process.env.MAX_USER_ID;
  const db = getDb();
  const [week, vertiefung] = userId
    ? await Promise.all([
        planWeek(userId, 7),
        db
          .select({ subjectCode: schema.examUserConfig.subjectCode })
          .from(schema.examUserConfig)
          .where(eq(schema.examUserConfig.isVertiefung, true))
          .limit(1),
      ])
    : [[], []];

  const totalMinutes = week.reduce((a, d) => a + (d.session?.minutes ?? 0), 0);
  const subjectsTouched = new Set(week.map((d) => d.session?.subjectCode).filter(Boolean)).size;

  return (
    <Shell stage="flow" chrome={<a className="label exp__back" href="/exam">← Sözlü prova</a>}>
      <header className="exp__head">
        <h1 className="exp__h1">Sıradakiler</h1>
        <p className="exp__sub">
          Yedi günlük öneri. Takvim değil: bir konu çalıştığın gün liste kendini yeniden kurar, çünkü
          çalıştığın konu her şeyin önüne geçer.
        </p>
        <p className="exp__meta mono">
          {totalMinutes} dk toplam · {subjectsTouched} ders
        </p>
      </header>

      <div className="exp__list">
        {week.map(({ date, session }) => {
          const isToday = date.toDateString() === new Date().toDateString();
          return (
            <div key={date.toISOString()} className={`exp__row${isToday ? " exp__row--today" : ""}`}>
              <span className="mono exp__day">
                {DAYS[date.getDay()]} {String(date.getDate()).padStart(2, "0")}.
                {String(date.getMonth() + 1).padStart(2, "0")}
              </span>
              {session ? (
                <a
                  className="exp__body"
                  href={session.href ?? `/call?exam=${session.subjectCode}&kind=${session.kind}${session.subtopicId ? `&topic=${session.subtopicId}` : ""}`}
                >
                  <span className="exp__title" lang="de">
                    {session.subjectName}
                    {session.topicTitle && <> · {session.topicTitle}</>}
                  </span>
                  <span className="exp__note">
                    {session.gunTuru === "kagit" ? "Kâğıt günü · " : session.gunTuru === "agir" ? "Yoğun gün · " : ""}{KIND_LABEL[session.kind] ?? session.kind} · <span className="mono">{session.minutes}</span> dk ·{" "}
                    {session.reason}
                  </span>
                </a>
              ) : (
                <span className="exp__body exp__body--empty">öneri yok — tüm konular yoklandı</span>
              )}
              {session?.extras?.map((x) => (
                x.href
                  ? <a key={x.label} className="exp__extra" href={x.href}>+ {x.label} · <span className="mono">{x.minutes}</span> dk · {x.note}</a>
                  : <span key={x.label} className="exp__extra exp__extra--plain">+ {x.label} · <span className="mono">{x.minutes}</span> dk · {x.note}</span>
              ))}
            </div>
          );
        })}
      </div>

      {/* Kayıt 2027-04-01'de kapanıyor; § 20 Vertiefung'un İKİ konusunu
          bildirmeyi zorunlu kılıyor ve bu bir karar, veri değil. */}
      {vertiefung.length === 0 && (
        <p className="exp__warn">
          Vertiefung dersi seçilmedi. § 20 dört seçmeliden tam birinde zorunlu:{" "}
          <span className="mono">pnpm exam:config vertiefung wirtschaft_recht …</span>
        </p>
      )}

      <style>{`
        .exp__back { color: var(--ink-muted); text-decoration: none; }
        .exp__head { margin-bottom: var(--s-6); }
        .exp__h1 { margin: 0; font-size: var(--t-title); line-height: var(--lh-tight); font-weight: 500; letter-spacing: -0.02em; }
        .exp__sub { margin: var(--s-3) 0 0; color: var(--ink-muted); line-height: var(--lh-normal); max-width: 44ch; }
        .exp__meta { margin: var(--s-3) 0 0; font-size: var(--t-label); letter-spacing: var(--track-label); color: var(--ink-faint); }
        .exp__list { display: grid; }
        .exp__extra { grid-column: 2; display: block; padding: 2px 0; color: var(--ink-muted); font-size: var(--t-label); text-decoration: none; }
        .exp__extra--plain { color: var(--ink-faint); }
        .exp__row { display: flex; align-items: baseline; gap: var(--s-4); padding: var(--s-3) 0; border-bottom: 1px solid var(--hairline); }
        .exp__row--today .exp__day { color: var(--ink); }
        .exp__day { flex: none; width: 5.5rem; color: var(--ink-faint); font-size: var(--t-label); }
        .exp__body { display: grid; gap: 2px; min-width: 0; color: var(--ink); text-decoration: none; }
        .exp__body--empty { color: var(--ink-faint); font-size: var(--t-label); }
        .exp__title { line-height: 1.3; }
        .exp__note { color: var(--ink-muted); font-size: var(--t-label); line-height: 1.35; }
        .exp__warn { margin-top: var(--s-8); padding-top: var(--s-4); border-top: 1px solid var(--hairline); color: var(--ink-muted); font-size: var(--t-label); line-height: var(--lh-normal); }
      `}</style>
    </Shell>
  );
}
