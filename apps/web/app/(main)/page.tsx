// MAX-DESIGN.md §10.2 — Ana ekran, piksel kesin. Shell (§6.7) + CallButton
// (§9.2) + SegmentedControl (§9.3).
//
// Kullanıcı kararı (2026-07-30, üçüncü tur — "boşluğu doldur" brief'i):
// gerçek veriye dayalı üç katman eklendi — ghost İz (dünkü seansın gerçek
// genlik özeti), gün serisi (streak, sessions.started_at'tan hesaplanır) ve
// son seansların mini şeridi (stack modu, her seans tek "çubuk" — bkz.
// call/page.tsx downsample()). Hâlâ sıfır metrik ilkesi (§D8/§8.8): veri
// yoksa o öğe hiç render edilmez, iskelet/placeholder yok.
import { and, desc, eq, gt, isNotNull, isNull, lt, notInArray } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../components/Shell/Shell";
import { Button } from "../../components/Button/Button";
import { CallButton } from "../../components/CallButton/CallButton";
import { HomeControls } from "./home-controls";
import { DayNoteButton } from "./day-note-button";
import { DocumentButton } from "./document-button";
import { VoiceLetterRow } from "./voice-letter-row";
import { AppOpenedTracker } from "./app-opened-tracker";
import { fmtWeekday, fmtTime } from "@max/core/util";
import { isSessionMeasurable } from "@max/core/util";
import { Trace, type TraceSeries } from "../../components/Trace/Trace";

// Next.js build heuristikleri bu sayfayı "static" saymaya çalışıyordu (drizzle
// sorguları fetch() olmadığı için otomatik algılanmıyor) — bu, gerçek zamanlı
// seans/hafıza/streak verisinin build anında dondurulup bir daha hiç
// güncellenmemesi demekti. §8.8 (uydurma/eski veri yasağı) ihlali olur.
export const dynamic = "force-dynamic";

async function getPendingDayNote(userId: string): Promise<boolean> {
  const db = getDb();
  const [row] = await db
    .select({ id: schema.dayNotes.id })
    .from(schema.dayNotes)
    .where(and(eq(schema.dayNotes.userId, userId), isNull(schema.dayNotes.usedInSession), gt(schema.dayNotes.expiresAt, new Date())))
    .limit(1);
  return Boolean(row);
}

// §7.4 — olay 24-36 saat içindeyse "Üben →" satırı.
async function getUpcomingRehearsal(userId: string): Promise<{ id: string; title: string } | null> {
  const db = getDb();
  const in24h = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const in36h = new Date(Date.now() + 36 * 60 * 60 * 1000);
  const [row] = await db
    .select({ id: schema.upcomingEvents.id, title: schema.upcomingEvents.title })
    .from(schema.upcomingEvents)
    .where(
      and(
        eq(schema.upcomingEvents.userId, userId),
        isNull(schema.upcomingEvents.rehearsedAt),
        gt(schema.upcomingEvents.occursAt, in24h),
        lt(schema.upcomingEvents.occursAt, in36h),
      ),
    )
    .limit(1);
  return row ?? null;
}

// §7.9 — henüz eşiğe (%80) ulaşmamış en yeni mektup, ana ekranda çalınabilir.
async function getPendingVoiceLetter(userId: string): Promise<{ id: string; durationSec: number } | null> {
  const db = getDb();
  const [row] = await db
    .select({ id: schema.voiceLetters.id, durationSec: schema.voiceLetters.durationSec })
    .from(schema.voiceLetters)
    .where(and(eq(schema.voiceLetters.userId, userId), isNull(schema.voiceLetters.listenedAt)))
    .orderBy(desc(schema.voiceLetters.createdAt))
    .limit(1);
  return row ?? null;
}

// §7.9 "streak kuralı" — %80+ dinlenmiş bir mektup de bir "geçerli gün"
// sayılır (sessions'a hiç girmez, yalnız burada streak hesaplanırken).
async function getListenedLetterDays(userId: string): Promise<string[]> {
  const db = getDb();
  const rows = await db
    .select({ listenedAt: schema.voiceLetters.listenedAt })
    .from(schema.voiceLetters)
    .where(and(eq(schema.voiceLetters.userId, userId), isNotNull(schema.voiceLetters.listenedAt)))
    .orderBy(desc(schema.voiceLetters.listenedAt))
    .limit(20);
  return rows.filter((r) => r.listenedAt).map((r) => dayKey(new Date(r.listenedAt!)));
}

interface SessionRow {
  id: string;
  startedAt: Date;
  durationSec: number | null;
  metrics: unknown;
  scores: unknown;
}

function traceSamplesOf(row: SessionRow): TraceSeries | null {
  const m = row.metrics as { traceSamples?: TraceSeries } | null;
  return m?.traceSamples ?? null;
}

async function getRecentSessions(userId: string): Promise<SessionRow[]> {
  const db = getDb();
  return db
    .select({
      id: schema.sessions.id,
      startedAt: schema.sessions.startedAt,
      durationSec: schema.sessions.durationSec,
      metrics: schema.sessions.metrics,
      scores: schema.sessions.scores,
    })
    .from(schema.sessions)
    // 'live' satırlar sayılmıyor: bunlar ya şu an süren bir arama, ya da
    // hiç session-end görmemiş bir seans (çöken bağlantılar). İkisi de
    // son-seans satırına, streak'e ya da
    // "Bericht wird vorbereitet"e düşmemeli; süresi/ölçümü hiç yazılmadı.
    .where(and(eq(schema.sessions.userId, userId), notInArray(schema.sessions.status, ["live", "discarded"])))
    .orderBy(desc(schema.sessions.startedAt))
    .limit(7);
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

// Ardışık gün sayısı — sessions.started_at'tan gerçekten hesaplanır (§D8:
// sahte sayı yasak). En son seans bugün/dün değilse zincir kopmuştur, 0.
// letterDays: §7.9 streak kuralı — %80+ dinlenmiş mektup günleri de sayılır.
function computeStreak(rows: SessionRow[], letterDays: string[] = []): number {
  if (rows.length === 0 && letterDays.length === 0) return 0;
  const days = Array.from(new Set([...rows.map((r) => dayKey(new Date(r.startedAt))), ...letterDays]))
    .sort()
    .reverse();
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000));
  if (days[0] !== today && days[0] !== yesterday) return 0;
  let streak = 1;
  let cursor = new Date(`${days[0]}T00:00:00.000Z`);
  for (let i = 1; i < days.length; i++) {
    cursor = new Date(cursor.getTime() - 86_400_000);
    if (days[i] !== dayKey(cursor)) break;
    streak++;
  }
  return streak;
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}

// Son seansların mini şeridi — her seans TEK çubuğa özetlenir (ortalama
// genlik), en eski solda. Sadece gerçek İz verisi olan seanslar sayılır;
// bu özellikten önceki seanslar atlanır, boş gün de eklenmez (§D6).
function buildSessionStrip(rows: SessionRow[]): TraceSeries | null {
  const withData = rows
    .map(traceSamplesOf)
    .filter((s): s is TraceSeries => s !== null)
    .reverse(); // en eski önce
  if (withData.length === 0) return null;
  return {
    you: withData.map((s) => mean(s.you)),
    max: withData.map((s) => mean(s.max)),
  };
}

// §15.2 — display satırı havuzu (Max'ın sesi). CTA metni ("LOS QUATSCHEN")
// sabit ve ayrı — ikisine birden kişilik yüklemek çakışma yaratır.
const CTA_POOL_DEFAULT = ["Bock zu quatschen?", "Hey, was läuft?", "Los, erzähl mal.", "Zeit für ne Runde?"];
const CTA_LONG_GAP = "Hoi — alles gut bei dir?";
const CTA_FIRST_TIME = "Hoi. Ich bin Max.";

function pickDisplayLine(hasHistory: boolean, daysSinceLastSession: number | null): string {
  if (!hasHistory) return CTA_FIRST_TIME;
  if (daysSinceLastSession !== null && daysSinceLastSession >= 2) return CTA_LONG_GAP;
  return CTA_POOL_DEFAULT[Math.floor(Math.random() * CTA_POOL_DEFAULT.length)];
}

function formatMetaLine(startedAt: Date, durationSec: number | null, streak: number): string {
  const days = Math.floor((Date.now() - new Date(startedAt).getTime()) / (1000 * 60 * 60 * 24));
  const minutes = Math.max(1, Math.round((durationSec ?? 0) / 60));
  const when = days <= 0 ? "HEUTE" : days === 1 ? "GESTERN" : `VOR ${days} TAGEN`;
  const streakPart = streak >= 2 ? ` · ${streak} TAGE` : "";
  return `${when} · ${minutes} MIN${streakPart}`;
}

export default async function HomePage() {
  const userId = process.env.MAX_USER_ID;
  // Performans: bu 5 sorgu birbirinden bağımsız — sıralı (await ... await ...)
  // her biri ayrı bir network round-trip'ti, art arda gecikmeleri toplardı.
  // Paralel çalıştırmak toplam süreyi ~5 round-trip'ten ~1'e indiriyor.
  const [recentSessions, letterDays, pendingNote, rehearsal, voiceLetter] = userId
    ? await Promise.all([
        getRecentSessions(userId).catch(() => []),
        getListenedLetterDays(userId).catch(() => []),
        getPendingDayNote(userId).catch(() => false),
        getUpcomingRehearsal(userId).catch(() => null),
        getPendingVoiceLetter(userId).catch(() => null),
      ])
    : [[], [], false, null, null];
  const lastSession = recentSessions[0] ?? null;
  const daysSinceLastSession = lastSession
    ? Math.floor((Date.now() - new Date(lastSession.startedAt).getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const displayLine = pickDisplayLine(Boolean(lastSession), daysSinceLastSession);
  const streak = computeStreak(recentSessions, letterDays);
  const metaLine = lastSession ? formatMetaLine(lastSession.startedAt, lastSession.durationSec, streak) : null;
  const ghostSamples = lastSession ? traceSamplesOf(lastSession) : null;
  const sessionStrip = buildSessionStrip(recentSessions);
  // §5.1 "Rapor hazır" / "Rapor hazırlanıyor" — gerçek durum: son seansın
  // skoru session-end'in arka plan analizinden gelmiş mi (bkz. Sprint 2).
  // Kök neden bulundu (2026-08-02): skoru olan ama çok kısa (kullanıcının
  // hiç konuşmadığı) bir seans "Bericht von gestern" olarak öne çıkıp dört
  // sıfır gösteriyordu — bkz. lib/session-quality.ts. Artık yalnız GERÇEKTEN
  // ölçülebilir bir seans "hazır" sayılıyor.
  const reportReady = lastSession && Boolean(lastSession.scores) && isSessionMeasurable(lastSession.durationSec);
  const reportPending = lastSession && !lastSession.scores && daysSinceLastSession === 0;

  return (
    <Shell
      stage="anchored"
      chrome={
        <>
          <span className="home__chrome-label label" lang="de">
            {fmtWeekday(new Date())} · {fmtTime(new Date())}
          </span>
          <span className="home__chrome-actions">
            {Boolean(process.env.DOCUMENT_MODE_API_KEY) && <DocumentButton />}
            <DayNoteButton />
            <Button variant="quiet" href="/settings">
              MEHR
            </Button>
          </span>
        </>
      }
      dock={
        <div className="home__dock">
          {(metaLine || sessionStrip) && (
            <div className="home__meta-row">
              {metaLine && (
                <span className="home__meta micro" lang="de">
                  {metaLine}
                </span>
              )}
              {sessionStrip && (
                <span className="home__strip" aria-hidden="true">
                  <Trace mode="stack" stackSamples={sessionStrip} />
                </span>
              )}
            </div>
          )}
          <CallButton />
          <div className="home__links">
            <a className="home__link label" href="/call?duration=5" lang="de">
              Nur 5 Minuten
            </a>
            <a className="home__link label" href="/progress" lang="de">
              Fortschritt →
            </a>
          </div>
          <HomeControls />
        </div>
      }
    >
      <AppOpenedTracker />
      {reportReady && (
        <a className="home__listrow" href={`/reports/${lastSession!.id}`}>
          <span>Bericht von gestern</span>
          <span aria-hidden="true">→</span>
        </a>
      )}
      {reportPending && <p className="home__report-pending micro">Bericht wird vorbereitet.</p>}
      {voiceLetter && <VoiceLetterRow id={voiceLetter.id} durationSec={voiceLetter.durationSec} />}
      {rehearsal && (
        <a className="home__listrow" href={`/call?rehearse=${rehearsal.id}`}>
          <span>Morgen: {rehearsal.title}</span>
          <span aria-hidden="true">Üben →</span>
        </a>
      )}
      {pendingNote && (
        <p className="home__listrow">
          <span>1 Notiz wartet</span>
          <span aria-hidden="true">→</span>
        </p>
      )}
      {/* Kullanıcı isteği (2026-09-02) — UZH sözlü provası. Dock'taki iki
          linkin yanına ÜÇÜNCÜ bir link koymak yerine buraya alındı: 402px
          çerçevede üç link yan yana sığmıyor, ve bu satır zaten "bugün
          yapılacak bir şey var" listesinin yeri. */}
      <a className="home__listrow" href="/exam">
        <span lang="de">Mündliche Prüfung</span>
        <span aria-hidden="true">Üben →</span>
      </a>
      <p className="home__display" lang="de">
        {displayLine}
      </p>
      <p className="home__sub" lang="de">
        Sprich jeden Tag ein paar Minuten. Kein Grammatikunterricht, keine Korrekturen —
        einfach ein natürliches Gespräch.
      </p>
      <div className="home__traces">
        {ghostSamples && <Trace mode="ghost" ghostSamples={ghostSamples} />}
        <Trace mode="idle" />
      </div>
    </Shell>
  );
}
