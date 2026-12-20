// MAX-GELISTIRME.md §5.3 — kapatma ile rapor arasındaki boşluğu dolduran
// ekran. SADECE SAYIM gösterir, skor göstermez (D1) — skor verisi bu anda
// henüz yok: session-end'in analiz geçişi arka planda çalışıyor (bkz.
// supabase/functions/session-end). Bu yüzden "Rapor hazırlanıyor." dürüst
// bir durum, poll/bekleme değil.
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";
import { Button } from "../../../components/Button/Button";
import { Trace, type TraceSeries } from "../../../components/Trace/Trace";
import { fmtDuration, fmtTime, fmtWeekday } from "@max/core/util";

interface TalkStats {
  youWords: number;
  maxWords: number;
  longestSentence: number;
}

function computeTalkStats(transcript: string): TalkStats {
  const lines = transcript.split("\n").filter(Boolean);
  let youWords = 0;
  let maxWords = 0;
  let longestSentence = 0;
  for (const line of lines) {
    const isYou = line.startsWith("Suat:");
    const isMax = line.startsWith("Max:");
    if (!isYou && !isMax) continue;
    const text = line.replace(/^(Suat|Max):\s*/, "");
    const words = text.split(/\s+/).filter(Boolean);
    if (isYou) {
      youWords += words.length;
      text
        .split(/[.!?]+/)
        .map((s) => s.trim().split(/\s+/).filter(Boolean).length)
        .forEach((n) => {
          if (n > longestSentence) longestSentence = n;
        });
    } else {
      maxWords += words.length;
    }
  }
  return { youWords, maxWords, longestSentence };
}

export default async function CallDonePage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string }>;
}) {
  const { session: rawSessionId } = await searchParams;
  const sessionId = rawSessionId && /^[0-9a-f-]{36}$/i.test(rawSessionId) ? rawSessionId : null;

  const db = getDb();
  const row = sessionId
    ? (
        await db
          .select({
            startedAt: schema.sessions.startedAt,
            endedAt: schema.sessions.endedAt,
            durationSec: schema.sessions.durationSec,
            realtimeTranscript: schema.sessions.realtimeTranscript,
            metrics: schema.sessions.metrics,
          })
          .from(schema.sessions)
          .where(eq(schema.sessions.id, sessionId))
          .limit(1)
      )[0]
    : null;

  const transcript = (row?.realtimeTranscript as string | null) ?? "";
  const stats = transcript ? computeTalkStats(transcript) : null;
  const totalWords = stats ? stats.youWords + stats.maxWords : 0;
  const youPct = stats && totalWords > 0 ? Math.round((stats.youWords / totalWords) * 100) : null;
  const traceSamples = (row?.metrics as { traceSamples?: TraceSeries } | null)?.traceSamples ?? null;
  const topics = (row?.metrics as { topics?: string[] } | null)?.topics ?? null;
  // 2026-10-11 — gerçek seans maliyeti (session-end → metrics.liveCost, Gemini usageMetadata'dan).
  const liveCost = (row?.metrics as { liveCost?: { chf: number; priced: boolean; textInputSharePct: number } } | null)?.liveCost ?? null;

  const chromeLabel =
    row?.startedAt && row?.endedAt
      ? `${fmtWeekday(new Date(row.startedAt))} · ${fmtTime(new Date(row.startedAt))} – ${fmtTime(new Date(row.endedAt))}`
      : "";

  // §5.3 Durumlar — kısa seans veya Mundart ölçüme girmez, ama sayımlar
  // yine de gösterilir (dürüstlük, D6: suçlama yok).
  const durationSec = row?.durationSec ?? 0;
  const tooShort = durationSec > 0 && durationSec < 240;

  return (
    <Shell
      stage="flow"
      chrome={
        <span className="done__chrome label" lang="de">
          {chromeLabel}
        </span>
      }
      dock={
        <Button href="/">FERTIG (Bitti)</Button>
      }
    >
      <div className="done__trace-wrap">
        {traceSamples && <Trace mode="record" recordSamples={traceSamples} />}
      </div>

      <p className="done__duration mono">{fmtDuration(durationSec)}</p>
      <span className="done__duration-label label">Dauer (Süre)</span>

      {liveCost?.priced && (
        <span className="done__talkbar-label micro">
          Kosten (Maliyet) CHF {liveCost.chf.toFixed(2)}
          {durationSec > 0 && ` · ${((liveCost.chf / durationSec) * 60).toFixed(3)}/min`}
          {` · Kontext ${liveCost.textInputSharePct}%`}
        </span>
      )}

      {youPct !== null && (
        <div
          className="done__talkbar"
          role="img"
          aria-label={`Du ${youPct} Prozent, Max ${100 - youPct} Prozent (Sen %${youPct}, Max %${100 - youPct})`}
        >
          <div className="done__talkbar-fill" style={{ width: `${youPct}%` }} />
        </div>
      )}
      {youPct !== null && (
        <span className="done__talkbar-label micro">
          Du (Sen) {youPct}% · Max {100 - youPct}%
        </span>
      )}

      {stats && (
        <dl className="done__counts">
          <div className="done__count-row">
            <dt className="mono">{stats.youWords}</dt>
            <dd className="done__count-label">Wörter von dir (Senin kelimelerin)</dd>
          </div>
          <div className="done__count-row">
            <dt className="mono">{stats.longestSentence}</dt>
            <dd className="done__count-label">Längster Satz (En uzun cümle)</dd>
          </div>
          {topics && topics.length > 0 && (
            <div className="done__count-row">
              <dt className="mono">{topics.length}</dt>
              <dd className="done__count-label">Themen (Konular)</dd>
            </div>
          )}
        </dl>
      )}

      {tooShort && (
        <p className="done__notice label">
          Kurzes Gespräch. Diese Sitzung fliesst nicht in die Messung ein. (Kısa bir sohbetti. Bu seans ölçüme
          girmiyor.)
        </p>
      )}

      {!topics && <p className="done__status micro">Bericht wird vorbereitet. (Rapor hazırlanıyor.)</p>}
      {topics && sessionId && (
        <a className="done__report-link label" href={`/reports/${sessionId}`}>
          Bericht ansehen (Raporu görüntüle) →
        </a>
      )}
    </Shell>
  );
}
