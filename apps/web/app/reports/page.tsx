// MAX-GELISTIRME.md §5.4 — rapor listesi. Aylık toplu rapor (kind='daily'/
// 'monthly' reports tablosu) henüz üretilmiyor — bu liste doğrudan
// sessions'tan, gerçek skoru olan seansları gösteriyor.
//
// PART V "D1+D2 — Transkript araması + kelime geçmişi" (2026-08-02): arama
// kutusu eklendi. Migration 0028'in transcript_tsv (generated, GIN index'li)
// kolonu üzerinden gerçek Postgres full-text search. D1 (arama) ve D2 (bir
// kelimenin tüm geçmiş kullanımları) TEK bir arayüzde birleştirildi —
// kelimeyi aratmak zaten "bu kelime nerede geçti" sorusunu cevaplıyor, ayrı
// bir tıklanabilir-kelime mekanizması kurmaya gerek kalmadı (kapsam
// sadeleştirmesi, DESIGN-NOTES'ta not edilecek).
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../components/Shell/Shell";
import { Trace, type TraceSeries } from "../../components/Trace/Trace";
import { fmtWeekday, fmtDateShort } from "@max/core/util";

// Bkz. app/(main)/page.tsx üstündeki aynı not.
export const dynamic = "force-dynamic";

// ts_headline'ın vurgu işaretçileri olarak gerçek Almanca konuşmada
// gerçekçi biçimde geçmeyecek bir metin dizisi kullanılıyor —
// dangerouslySetInnerHTML YOK, snippet güvenli React elemanlarına
// bölünüyor (transkript teorik olarak HTML içerse bile hiçbir zaman ham
// olarak render edilmez).
const MARK_OPEN = "@@MAXHIT@@";
const MARK_CLOSE = "@@/MAXHIT@@";

function renderSnippet(snippet: string) {
  return snippet.split(MARK_OPEN).map((chunk, i) => {
    if (i === 0) return chunk;
    const closeIdx = chunk.indexOf(MARK_CLOSE);
    if (closeIdx === -1) return chunk;
    const marked = chunk.slice(0, closeIdx);
    const rest = chunk.slice(closeIdx + MARK_CLOSE.length);
    return (
      <span key={i}>
        <mark>{marked}</mark>
        {rest}
      </span>
    );
  });
}

interface SearchHit {
  id: string;
  started_at: string;
  snippet: string;
}

export default async function ReportsListPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const userId = process.env.MAX_USER_ID;
  const db = getDb();
  const { q } = await searchParams;
  const query = q?.trim() ?? "";

  const rows =
    userId && !query
      ? await db
          .select({
            id: schema.sessions.id,
            startedAt: schema.sessions.startedAt,
            durationSec: schema.sessions.durationSec,
            scores: schema.sessions.scores,
            metrics: schema.sessions.metrics,
          })
          .from(schema.sessions)
          .where(and(eq(schema.sessions.userId, userId), isNotNull(schema.sessions.scores)))
          .orderBy(desc(schema.sessions.startedAt))
          .limit(30)
      : [];

  let searchHits: SearchHit[] = [];
  if (userId && query) {
    // realtime_transcript jsonb bir STRING taşıyor (#>>'{}' ile düz metne
    // çevrilir, migration 0028'deki generated kolonla aynı mantık).
    // websearch_to_tsquery kullanıcı girdisini (boşluk/tırnak) doğal olarak
    // ele alıyor — elle tsquery sözdizimi kurmaya gerek yok.
    const result = await db.execute(sql`
      select id, started_at,
        ts_headline('german', coalesce(realtime_transcript #>> '{}', ''), websearch_to_tsquery('german', ${query}),
          ${sql.raw(`'MaxFragments=1,MinWords=6,MaxWords=18,StartSel=${MARK_OPEN},StopSel=${MARK_CLOSE}'`)}) as snippet
      from sessions
      where user_id = ${userId}
        and transcript_tsv @@ websearch_to_tsquery('german', ${query})
      order by started_at desc
      limit 20
    `);
    searchHits = result as unknown as SearchHit[];
  }

  return (
    <Shell stage="flow" chrome={<span className="label">Berichte (Raporlar)</span>}>
      <form action="/reports" method="GET" className="reports-list__search">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Transkriptte ara (z.B. ein Wort)…"
          className="reports-list__search-input"
        />
        {query && (
          <a href="/reports" className="reports-list__search-clear micro">
            Temizle
          </a>
        )}
      </form>

      {query ? (
        searchHits.length === 0 ? (
          <p className="reports-list__empty">&quot;{query}&quot; için bir şey bulunamadı.</p>
        ) : (
          <div className="reports-list">
            {searchHits.map((hit) => (
              <a key={hit.id} className="reports-list__row reports-list__row--search" href={`/reports/${hit.id}`}>
                <span>
                  <span className="reports-list__date">
                    {fmtWeekday(new Date(hit.started_at))} {fmtDateShort(new Date(hit.started_at))}
                  </span>
                  <span className="reports-list__snippet" lang="de">
                    {renderSnippet(hit.snippet)}
                  </span>
                </span>
              </a>
            ))}
          </div>
        )
      ) : rows.length === 0 ? (
        <p className="reports-list__empty">Du hast noch nicht gesprochen. (Henüz konuşmadınız.)</p>
      ) : (
        <div className="reports-list">
          {rows.map((r) => {
            const scores = r.scores as Record<string, number> | null;
            const gesamt = scores
              ? Math.round(Object.values(scores).reduce((a, b) => a + b, 0) / Object.values(scores).length)
              : null;
            const traceSamples = (r.metrics as { traceSamples?: TraceSeries } | null)?.traceSamples ?? null;
            const minutes = Math.round((r.durationSec ?? 0) / 60);
            return (
              <a key={r.id} className="reports-list__row" href={`/reports/${r.id}`}>
                <span aria-hidden="true">{traceSamples && <Trace mode="stack" stackSamples={traceSamples} />}</span>
                <span>
                  <span className="reports-list__date">
                    {fmtWeekday(new Date(r.startedAt))} {fmtDateShort(new Date(r.startedAt))}
                  </span>
                  <span className="reports-list__meta">{minutes} min</span>
                </span>
                {gesamt !== null && <span className="reports-list__score mono">{gesamt}</span>}
              </a>
            );
          })}
        </div>
      )}
    </Shell>
  );
}
