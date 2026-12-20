// MAX-GELISTIRME.md §5.5 — "Ürünün eksik yarısı". 11 bölüm, gerçek veriden:
// session-end'in analiz geçişi (summary/scores/topics/highlights/errors/gaps)
// buraya akar. §7.3 "İkinci deneme" — retry_attempts tablosu ve akışı bkz.
// retry-widget.tsx üstündeki not (ses-oynatma/zaman damgası yok, gerçek
// nedenle: turns tablosu doldurulmuyor).
import { eq, and, desc, isNull, isNotNull, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";
import { Button } from "../../../components/Button/Button";
import { Trace, type TraceSeries } from "../../../components/Trace/Trace";
import { ScoreBar, ScoreBarGroup } from "../../../components/ScoreBar/ScoreBar";
import { fmtDuration, fmtTime, fmtWeekday } from "@max/core/util";
import { isSessionMeasurable } from "@max/core/util";
import { ErrorRow } from "./error-row";
import { RetryWidget } from "./retry-widget";
import { AudioPlayerButton } from "./audio-player-button";
import { FollowUpButton } from "./follow-up-button";
import { captureEvent } from "@max/core/api";

const TARGET_BAND: [number, number] = [55, 75]; // ScoreBar.tsx'in kendi B1 örneği

// TURNS-WHISPER.md §6.4 — deterministik üretilir, LLM'e SORDURULMAZ. En
// yüksek ortalama duraklamaya sahip POS'a göre sabit bir metin haritası.
const POS_LABELS: Record<string, string> = {
  article: "Artikel öncesi",
  verb: "Fiil öncesi",
  noun: "İsim öncesi",
  prep: "Edat öncesi",
  adjective: "Sıfat öncesi",
  conjunction: "Bağlaç öncesi",
  other: "Diğer",
};
const PAUSE_EXPLANATION_TR: Record<string, string> = {
  article: "bu kelime eksiği değil, cinsiyet (der/die/das) belirsizliği",
  verb: "fiilin cümlede nereye gideceğini düşünüyorsun (Verbstellung)",
  noun: "kelime arıyorsun — söz varlığı",
  prep: "hangi edatın geleceğinden emin değilsin",
  adjective: "sıfat çekimi (Adjektivdeklination)",
  conjunction: "cümleyi nasıl bağlayacağını planlıyorsun",
  other: "",
};

const AXIS_LABELS: Record<string, string> = {
  fluency: "FLUSS (Akıcılık)",
  grammar: "GRAMMATIK (Dilbilgisi)",
  vocabulary: "WORTSCHATZ (Kelime Bilgisi)",
  comprehension: "VERSTEHEN (Anlama)",
};

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isUuid = /^[0-9a-f-]{36}$/i.test(id);
  const db = getDb();

  const session = isUuid
    ? (
        await db
          .select({
            userId: schema.sessions.userId,
            startedAt: schema.sessions.startedAt,
            durationSec: schema.sessions.durationSec,
            scores: schema.sessions.scores,
            metrics: schema.sessions.metrics,
            measurementStatus: schema.sessions.measurementStatus,
            asrMaskedRatio: schema.sessions.asrMaskedRatio,
            scoringVersion: schema.sessions.scoringVersion,
            reportFirstOpenedAt: schema.sessions.reportFirstOpenedAt,
          })
          .from(schema.sessions)
          .where(eq(schema.sessions.id, id))
          .limit(1)
      )[0]
    : null;

  if (!session) {
    return (
      <Shell stage="flow" chrome={<span className="label">Bericht (Rapor)</span>}>
        <p className="report__empty">Dieser Bericht wurde nicht gefunden. (Bu rapor bulunamadı.)</p>
      </Shell>
    );
  }

  // FUNDAMENT.md §7.3/§7.4 "report_opened" — idempotent, ilk açılışta bir kez.
  // Sayfa render'ını bloklamıyor (fire-and-forget, kendi try/catch'i).
  if (!session.reportFirstOpenedAt) {
    void db
      .update(schema.sessions)
      .set({ reportFirstOpenedAt: new Date() })
      .where(eq(schema.sessions.id, id))
      .catch((err) => console.error("report_first_opened_at update failed (non-fatal):", err));
  }
  if (session.userId) {
    const sessionAgeHours = (Date.now() - new Date(session.startedAt).getTime()) / (1000 * 60 * 60);
    captureEvent(session.userId, "report_opened", { session_age_hours: Math.round(sessionAgeHours * 10) / 10 });
  }

  // Performans: bu 6 sorgu birbirinden bağımsız, tek Promise.all ile paralel.
  const [summaryRows, errorRows, gapRows, retryGapsRaw, newWords, openLoopRows, pausePoints] = await Promise.all([
    db
      .select({ content: schema.memories.content, contentTr: schema.memories.contentTr })
      .from(schema.memories)
      .where(and(eq(schema.memories.sourceSession, id), eq(schema.memories.layer, "episodic")))
      .limit(1),
    db
      .select({
        id: schema.errorInstances.id,
        utterance: schema.errorInstances.utterance,
        correction: schema.errorInstances.correction,
        classCode: schema.errorClasses.code,
        labelDe: schema.errorClasses.labelDe,
        labelTr: schema.errorClasses.labelTr,
        explanationTr: schema.errorClasses.explanationTr,
        // PART IV "B1 — Yan yana dinleme": turn_id varsa (transcribe-turns'ün
        // geriye dönük eşlemesi, bkz. o dosya üstündeki not) gerçek zaman
        // penceresi — yoksa null, buton hiç render edilmiyor (§8.8).
        turnStartMs: schema.turns.startMs,
        turnEndMs: schema.turns.endMs,
      })
      .from(schema.errorInstances)
      .innerJoin(schema.errorClasses, eq(schema.errorInstances.classCode, schema.errorClasses.code))
      .leftJoin(schema.turns, eq(schema.errorInstances.turnId, schema.turns.id))
      .where(and(eq(schema.errorInstances.sessionId, id), eq(schema.errorInstances.disputed, false)))
      .orderBy(desc(schema.errorInstances.severity))
      .limit(3), // §5.5 — en fazla 3, daha fazlası ezici
    db
      .select({
        attempted: schema.lexicalGaps.attempted,
        targetDe: schema.lexicalGaps.targetDe,
      })
      .from(schema.lexicalGaps)
      .where(eq(schema.lexicalGaps.sessionId, id))
      .limit(5),
    db
      .select({
        id: schema.lexicalGaps.id,
        attempted: schema.lexicalGaps.attempted,
        targetDe: schema.lexicalGaps.targetDe,
        confidence: schema.lexicalGaps.confidence,
        audioStartMs: schema.lexicalGaps.audioStartMs,
        audioEndMs: schema.lexicalGaps.audioEndMs,
      })
      .from(schema.lexicalGaps)
      .where(
        and(
          eq(schema.lexicalGaps.sessionId, id),
          isNull(schema.lexicalGaps.resolvedAt),
          isNotNull(schema.lexicalGaps.targetDe),
        ),
      )
      .orderBy(desc(schema.lexicalGaps.confidence))
      .limit(3), // §7.3 kabul kriteri — en fazla 3, daha fazlası ders hissi verir
    db
      .select({ target: schema.srsItems.target, glossTr: schema.srsItems.glossTr })
      .from(schema.srsItems)
      .where(eq(schema.srsItems.originSession, id))
      .limit(10),
    db
      .select({ questionDe: schema.openLoops.questionDe })
      .from(schema.openLoops)
      .where(eq(schema.openLoops.openedSession, id))
      .limit(1),
    // TURNS-WHISPER.md §6.4 — bu seansın duraklama haritası (persisted, transcribe-measure yazıyor).
    db
      .select({ beforePos: schema.pauseProfile.beforePos, pauseCount: schema.pauseProfile.pauseCount, meanPauseMs: schema.pauseProfile.meanPauseMs })
      .from(schema.pauseProfile)
      .where(eq(schema.pauseProfile.sessionId, id))
      .orderBy(desc(schema.pauseProfile.meanPauseMs)),
  ]);
  const summaryRow = summaryRows[0];
  const openLoop = openLoopRows[0];
  const retryGaps = retryGapsRaw as {
    id: number;
    attempted: string;
    targetDe: string;
    confidence: string;
    audioStartMs: number | null;
    audioEndMs: number | null;
  }[];

  // PART V "C2 — Tekrarlanan boşluk takibi" (2026-08-02): bu seansta gösterilen
  // gap'lerin her biri için, kullanıcının bu HEDEF kelimeyi (target_de) daha
  // önce kaç seansta çözemediğini sayar — yeni bir zamanlama/algoritma YOK,
  // sadece görünürlük (lexical_gaps zaten var olan verisi).
  const repeatCounts = new Map<string, number>();
  if (retryGaps.length > 0) {
    const targets = [...new Set(retryGaps.map((g) => g.targetDe).filter(Boolean))];
    if (targets.length > 0) {
      const counts = await db
        .select({ targetDe: schema.lexicalGaps.targetDe, n: sql<number>`count(*)`.as("n") })
        .from(schema.lexicalGaps)
        .where(
          and(
            eq(schema.lexicalGaps.userId, session.userId),
            isNull(schema.lexicalGaps.resolvedAt),
            inArray(schema.lexicalGaps.targetDe, targets),
          ),
        )
        .groupBy(schema.lexicalGaps.targetDe);
      for (const row of counts) {
        if (row.targetDe) repeatCounts.set(row.targetDe, Number(row.n));
      }
    }
  }

  const traceSamples = (session.metrics as { traceSamples?: TraceSeries } | null)?.traceSamples ?? null;
  const highlights = (session.metrics as { highlights?: { wins?: string[]; difficulty_note?: string | null } } | null)
    ?.highlights;
  // §7.5 Fosilleşme alarmı — sohbet DEĞİŞMEDİ (I1), yalnız burada, debriefing'de.
  const fossilization = (
    session.metrics as {
      fossilization?: { labelTr: string; explanationTr: string; example: { utterance: string; correction: string } };
    } | null
  )?.fossilization;
  // "Kalıp bankası" — bu seansta 3 farklı bağlamda üretilip aktifleşen kalıplar.
  const newlyActivePhrases = (session.metrics as { newlyActivePhrases?: string[] } | null)?.newlyActivePhrases ?? [];
  // "Dolgu kelimesi ayrımı" — yalnız belirgin şekilde yüksekse tek cümlelik not.
  const fillerMetrics = (
    session.metrics as { fillerMetrics?: { hesitationPer100: number; l1FillerPer100: number } } | null
  )?.fillerMetrics;
  const fillerNote =
    fillerMetrics && (fillerMetrics.l1FillerPer100 >= 4 || fillerMetrics.hesitationPer100 >= 8)
      ? fillerMetrics.l1FillerPer100 >= 4
        ? "Bugün Türkçe dolgu kelimeleri (yani, şey, işte gibi) sık geçti — normal, ama fark etmen iyi olur."
        : "Bugün biraz daha fazla tereddüt/duraksama vardı — belki yorgun bir gündü."
      : null;

  // "Gerçek metrik motoru" (2026-08-02) — yalnız transcribe-turns bu seansı
  // işleyip §12.4 güvenilirlik kapılarını geçtiyse dolu. Yoksa bölüm hiç
  // render edilmiyor (§8.8 — tahmini/eksik veri gösterilmiyor).
  const realMetrics = (
    session.metrics as {
      raw?: {
        wpm: number;
        meanLengthOfRun: number;
        pauseRatio: number;
        longPauseCount: number;
        meanResponseLatencyMs: number | null;
        mtld: number;
        userWords: number;
        userTurns: number;
      };
      errorsPer100Words?: number | null;
    } | null
  )?.raw;
  const errorsPer100Words = (session.metrics as { errorsPer100Words?: number | null } | null)?.errorsPer100Words;

  // TURNS-WHISPER.md §1.3/§9.1 (2026-08-03) — ölçüm bekleme hali: SPINNER
  // YOK, tek satır mono (MAX-DESIGN §D9). scores henüz yoksa ve
  // measurement_status hâlâ pending/running'se, transcribe-measure kuyrukta.
  const measurementWaiting = !session.scores && (session.measurementStatus === "pending" || session.measurementStatus === "running");
  // §3.2 — asr_masked_ratio > 0.15: metrikler var ama gramer analizi güvenilir değil.
  const maskedRatio = session.asrMaskedRatio !== null ? Number(session.asrMaskedRatio) : null;
  const lowAudioQuality = maskedRatio !== null && maskedRatio > 0.15;

  // Kök neden bulundu (2026-08-02): çok kısa (kullanıcının hiç konuşmadığı)
  // bir seans gerçek ama anlamsız {fluency:0,...} skorlarıyla kaydolabiliyordu
  // — bkz. lib/session-quality.ts. Böyle bir seansta skor barları yerine
  // dürüst bir not gösteriliyor, ASLA sıfır değil (§8.8).
  const measurable = isSessionMeasurable(session.durationSec);
  const scores = measurable ? (session.scores as Record<string, number> | null) : null;
  const axisEntries = scores ? Object.entries(AXIS_LABELS).filter(([k]) => typeof scores[k] === "number") : [];
  const gesamt = axisEntries.length
    ? Math.round(axisEntries.reduce((sum, [k]) => sum + scores![k], 0) / axisEntries.length)
    : null;
  const tooShortForScores = Boolean(session.scores) && !measurable;

  const title = `${fmtWeekday(new Date(session.startedAt))} ${new Intl.DateTimeFormat("de-CH", { day: "2-digit", month: "2-digit" }).format(new Date(session.startedAt))}. · ${Math.round((session.durationSec ?? 0) / 60)} min`;

  return (
    <Shell
      stage="flow"
      chrome={
        <span className="report__title mono" lang="de">
          {title}
        </span>
      }
      dock={
        <div className="report__dock">
          <Button variant="quiet" href={`/reports/${id}/text`}>
            TRANSKRIPT (Döküm)
          </Button>
          <AudioPlayerButton sessionId={id} />
        </div>
      }
    >
      {traceSamples && (
        <div className="report__trace">
          <Trace mode="record" recordSamples={traceSamples} />
        </div>
      )}

      {summaryRow?.contentTr && <p className="report__summary">{summaryRow.contentTr}</p>}

      {axisEntries.length > 0 && (
        <ScoreBarGroup title="DEIN DEUTSCH HEUTE (Bugünkü Almancan)">
          {axisEntries.map(([key, label]) => (
            <ScoreBar key={key} label={label} value={scores![key]} targetBand={TARGET_BAND} />
          ))}
          {gesamt !== null && <ScoreBar label="GESAMT (Toplam)" value={gesamt} targetBand={TARGET_BAND} />}
        </ScoreBarGroup>
      )}

      {tooShortForScores && (
        <p className="report__difficulty">
          Diese Sitzung war zu kurz zum Messen. (Bu seans çok kısaydı, ölçüme girmiyor.)
        </p>
      )}

      {measurementWaiting && <p className="report__measuring mono">Ölçümler hesaplanıyor.</p>}

      {lowAudioQuality && (
        <p className="report__difficulty">
          Bu seansta ses kalitesi düşüktü, gramer analizi güvenilir değil. (Kelimelerin bir kısmı net anlaşılamadı.)
        </p>
      )}

      {realMetrics && (
        <section className="report__section">
          <h2 className="label">ECHTE METRIKEN (Gerçek Ölçümler)</h2>
          <dl className="report__realmetrics">
            <div className="report__realmetrics-row">
              <dt>WPM</dt>
              <dd className="mono">{realMetrics.wpm}</dd>
            </div>
            <div className="report__realmetrics-row">
              <dt>MLR (duraklamalar arası ort. kelime)</dt>
              <dd className="mono">{realMetrics.meanLengthOfRun}</dd>
            </div>
            <div className="report__realmetrics-row">
              <dt>Duraklama oranı</dt>
              <dd className="mono">%{Math.round(realMetrics.pauseRatio * 100)}</dd>
            </div>
            <div className="report__realmetrics-row">
              <dt>1sn+ duraklama sayısı</dt>
              <dd className="mono">{realMetrics.longPauseCount}</dd>
            </div>
            {realMetrics.meanResponseLatencyMs !== null && (
              <div className="report__realmetrics-row">
                <dt>Ortalama cevap gecikmesi</dt>
                <dd className="mono">{(realMetrics.meanResponseLatencyMs / 1000).toFixed(1)}sn</dd>
              </div>
            )}
            <div className="report__realmetrics-row">
              <dt>MTLD (kelime çeşitliliği)</dt>
              <dd className="mono">{realMetrics.mtld}</dd>
            </div>
            {typeof errorsPer100Words === "number" && (
              <div className="report__realmetrics-row">
                <dt>100 kelimede hata</dt>
                <dd className="mono">{errorsPer100Words.toFixed(1)}</dd>
              </div>
            )}
          </dl>
          <p className="report__realmetrics-note micro">
            Groq Whisper'ın kelime zaman damgalarından, {realMetrics.userWords} kelime / {realMetrics.userTurns} tur
            üzerinden hesaplandı.
          </p>
        </section>
      )}

      {pausePoints.length > 0 && (
        <section className="report__section">
          <h2 className="label">NEREDE TAKILIYORSUN</h2>
          <ul className="report__pausemap">
            {(() => {
              const maxMean = Math.max(...pausePoints.map((p) => Number(p.meanPauseMs)));
              return pausePoints.map((p) => (
                <li key={p.beforePos} className="report__pausemap-row">
                  <span className="report__pausemap-label">{POS_LABELS[p.beforePos] ?? p.beforePos}</span>
                  <span className="report__pausemap-rail">
                    <span className="report__pausemap-fill" style={{ width: `${Math.round((Number(p.meanPauseMs) / maxMean) * 100)}%` }} />
                  </span>
                  <span className="mono report__pausemap-meta">
                    {(Number(p.meanPauseMs) / 1000).toFixed(1)}sn · {p.pauseCount}×
                  </span>
                </li>
              ));
            })()}
          </ul>
          {PAUSE_EXPLANATION_TR[pausePoints[0].beforePos] && (
            <p className="report__pausemap-note micro">
              {POS_LABELS[pausePoints[0].beforePos]} en çok duruyorsun — {PAUSE_EXPLANATION_TR[pausePoints[0].beforePos]}.
            </p>
          )}
        </section>
      )}

      {highlights?.difficulty_note && <p className="report__difficulty">{highlights.difficulty_note}</p>}
      {fillerNote && <p className="report__difficulty">{fillerNote}</p>}

      {highlights?.wins && highlights.wins.length > 0 && (
        <section className="report__section">
          <h2 className="label">GUT GELAUFEN (İyi Gidenler)</h2>
          <ul className="report__wins">
            {highlights.wins.map((w, i) => (
              <li key={i} lang="de">
                „{w}"
              </li>
            ))}
          </ul>
        </section>
      )}

      {errorRows.length > 0 ? (
        <section className="report__section">
          <h2 className="label">
            {errorRows.length === 1 ? "1 SACHE VON HEUTE" : `${errorRows.length} SACHEN VON HEUTE`} (Bugünün{" "}
            {errorRows.length} Şeyi)
          </h2>
          {errorRows.map((e) => (
            <ErrorRow key={e.id} {...e} sessionId={id} />
          ))}
        </section>
      ) : (
        scores && (
          <p className="report__no-errors">
            Heute kein auffälliger Fehler. (Bugün belirgin bir hata yakalanmadı.)
          </p>
        )
      )}

      {fossilization && (
        <section className="report__section">
          <h2 className="label">HARTNÄCKIG (Inatçı) · {fossilization.labelTr.toUpperCase()}</h2>
          <p className="report__fossil-intro">
            Diesen Fehler machst du schon eine Weile und er wird nicht weniger. Max korrigiert weiter im
            Gespräch, aber es setzt sich nicht — das ist normal, manche Strukturen sind so. Schauen wir uns die
            Regel einmal klar an.
            <br />
            <em>
              (Bu hatayı bir süredir yapıyorsun ve azalmıyor. Max sohbette düzeltmeye devam ediyor ama tutmuyor —
              bu normal, bazı yapılar böyle. Kuralı bir kez net görelim.)
            </em>
          </p>
          <p className="report__fossil-rule">{fossilization.explanationTr}</p>
          <p className="report__error-utterance" lang="de">
            „{fossilization.example.utterance}"
          </p>
          <p className="report__error-correction" lang="de">
            „{fossilization.example.correction}"
          </p>
        </section>
      )}

      {gapRows.length > 0 && (
        <section className="report__section">
          <h2 className="label">WAS DU NICHT SAGEN KONNTEST (Söyleyemediklerin)</h2>
          <ul className="report__gaps">
            {gapRows.map((g, i) => (
              <li key={i}>
                <span lang="de">„{g.attempted}"</span>
                {g.targetDe && (
                  <>
                    {" → "}
                    <span lang="de">{g.targetDe}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="report__gaps-note">
            Das sind keine Fehler. Das ist deine Grenze. Max wird diese Wörter in kommenden Gesprächen benutzen.
            <br />
            <em>(Bunlar hata değil. Bunlar sınırın. Max önümüzdeki sohbetlerde bu kelimeleri kullanacak.)</em>
          </p>
        </section>
      )}

      {newWords.length > 0 && (
        <section className="report__section">
          <h2 className="label">NEUE WÖRTER (Yeni Kelimeler)</h2>
          <ul className="report__words mono">
            {newWords.map((w, i) => (
              <li key={i} lang="de">
                {w.target}
              </li>
            ))}
          </ul>
        </section>
      )}

      {newlyActivePhrases.length > 0 && (
        <section className="report__section">
          <h2 className="label">WENDUNGEN, DIE DU JETZT BENUTZT (Artık Kullandığın Kalıplar)</h2>
          <ul className="report__words mono">
            {newlyActivePhrases.map((p, i) => (
              <li key={i} lang="de">
                {p}
              </li>
            ))}
          </ul>
        </section>
      )}

      {retryGaps.length > 0 && (
        <section className="report__section">
          <h2 className="label">ZWEITER VERSUCH (İkinci Deneme)</h2>
          <ul className="retry-widget__list">
            {retryGaps.map((g) => (
              <RetryWidget
                key={g.id}
                gapId={g.id}
                attempted={g.attempted}
                targetDe={g.targetDe}
                repeatCount={repeatCounts.get(g.targetDe) ?? 0}
                sessionId={id}
                audioStartMs={g.audioStartMs}
                audioEndMs={g.audioEndMs}
              />
            ))}
          </ul>
        </section>
      )}

      {openLoop?.questionDe ? (
        <section className="report__section">
          <h2 className="label">BEIM NÄCHSTEN MAL (Sonraki Sefere)</h2>
          <p lang="de">{openLoop.questionDe}</p>
        </section>
      ) : (
        summaryRow?.content && (
          <section className="report__section">
            <FollowUpButton sessionId={id} />
          </section>
        )
      )}

      <p className="report__signature micro">entworfen von Suat Human</p>
    </Shell>
  );
}
