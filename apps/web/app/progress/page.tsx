// MAX-GELISTIRME.md §5.7 — Fortschritt. app/preview/page.tsx'in (sahte demo
// verisiyle kurulmuş) yerini alan GERÇEK ekran.
//
// 2026-08-02 — kullanıcı gerçek ekran görüntüsüyle ciddi sorunlar bildirdi:
// tüm skorlar sıfır (kök sebep: kullanıcının hiç konuşmadığı 13sn'lik bir
// seans "en son sohbet" sayılıyordu — bkz. lib/session-quality.ts),
// etiketler kesiliyordu, çift dillilik ekranı şişirmişti, ekran "gelişiyor
// muyum?" sorusuna cevap vermiyordu (seviye merdiveni hiç bağlanmamıştı,
// trend/delta yoktu). Bu turda: dil TEK dile (Türkçe arayüz, Almanca veri
// etiketleri) döndü, LevelLadder (inşa edilmiş ama hiç kullanılmamış
// bileşen) gerçek skorlardan kaba bir TAHMİNLE bağlandı, ScoreBar'ın zaten
// var olan rollingAvg/delta/targetBand desteği kullanılmaya başlandı, tek
// cümlelik özet eklendi, blok sırası "özet önce, iz yığını en sonda" olacak
// şekilde değişti.
import { and, count, desc, eq, gt, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Trace, type TraceSeries } from "../../components/Trace/Trace";
import { ScoreBar, ScoreBarGroup } from "../../components/ScoreBar/ScoreBar";
import { LevelLadder, type LadderTrack } from "../../components/LevelLadder/LevelLadder";
import { HighlightListenButton } from "../../components/HighlightListenButton/HighlightListenButton";
import { fmtDateShort } from "@max/core/util";
import { isSessionMeasurable } from "@max/core/util";
import { MIN_PAUSES_FOR_DISPLAY } from "@max/core/util";
import { captureEvent } from "@max/core/api";
import { computeReadiness } from "../../lib/exam-readiness";

// Bkz. app/(main)/page.tsx üstündeki aynı not — drizzle sorguları Next.js'in
// static algılamasını tetiklemiyor, bu sayfa build anında donmasın diye.
export const dynamic = "force-dynamic";

const TARGET_BAND: [number, number] = [55, 75];
// Kullanıcı kararı (2026-08-02): bu ekranda arayüz Türkçe, veri etiketleri
// (öğrenilen Almanca terimler) Almanca kalabilir — ikili "Almanca (Türkçe)"
// format burada kaldırıldı, hem daha kısa (kesilme sorunu çözülür) hem
// kullanıcının netleştirdiği ayrıma uyar.
const AXIS_LABELS: Record<string, string> = {
  fluency: "FLUSS",
  grammar: "GRAMMATIK",
  vocabulary: "WORTSCHATZ",
  comprehension: "VERSTEHEN",
};
const AXIS_ORDER = ["fluency", "grammar", "vocabulary", "comprehension"] as const;

// Kelime listesi artık üç dilde gelebiliyor (migration 0044) — başlık
// hangi dilin listesi olduğunu göstersin.
const WORD_SECTION_LABEL: Record<string, string> = {
  de: "WORTSCHATZ",
  fr: "VOCABULAIRE",
  en: "VOCABULARY",
};

// _shared/pos-lite.ts'teki PosTag anahtarlarının Türkçe karşılığı.
const POS_LABELS_TR: Record<string, string> = {
  article: "Artikel öncesi",
  verb: "Fiil öncesi",
  noun: "İsim öncesi",
  prep: "Edat öncesi",
  adjective: "Sıfat öncesi",
  conjunction: "Bağlaç öncesi",
  other: "Diğer",
};

// Kaba bir seviye TAHMİNİ — gerçek bir CEFR değerlendirme motoru yok (bkz.
// yukarıki not), 0-100 holistik skoru 1.0-7.0 ölçeğine (LevelLadder'ın
// beklediği) doğrusal olarak yayıyor. Bu bir ölçüm değil bir tahmin —
// LevelLadder'ın başlığı bunu açıkça söylüyor.
function scoreToLevel(score: number): number {
  return 1 + (Math.max(0, Math.min(100, score)) / 100) * 6;
}

function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export default async function ProgressPage() {
  const userId = process.env.MAX_USER_ID;
  const db = getDb();
  if (userId) captureEvent(userId, "progress_opened", {});

  // Performans: aşağıdaki sorgular birbirinden bağımsız — tek bir
  // Promise.all ile hepsi aynı anda gönderiliyor.
  const [allSessions, errorClasses, hartnackig, geschlossen, gapCountRows, topicRows, profileRows, wordRows, grammarRows, examRunRows] = userId
    ? await Promise.all([
        db
          .select({
            id: schema.sessions.id,
            startedAt: schema.sessions.startedAt,
            durationSec: schema.sessions.durationSec,
            scores: schema.sessions.scores,
            metrics: schema.sessions.metrics,
            highlightAudioKey: schema.sessions.highlightAudioKey,
            scoringVersion: schema.sessions.scoringVersion,
          })
          .from(schema.sessions)
          .where(eq(schema.sessions.userId, userId))
          .orderBy(desc(schema.sessions.startedAt))
          .limit(30),
        db
          .select({
            labelDe: schema.errorClasses.labelDe,
            labelTr: schema.errorClasses.labelTr,
            totalCount: schema.errorProfile.totalCount,
          })
          .from(schema.errorProfile)
          .innerJoin(schema.errorClasses, eq(schema.errorProfile.classCode, schema.errorClasses.code))
          .where(and(eq(schema.errorProfile.userId, userId), gt(schema.errorProfile.totalCount, 0)))
          .orderBy(desc(schema.errorProfile.totalCount))
          .limit(3), // kullanıcı isteği: 5 değil en fazla 3 — dağınıklık azalsın
        // §7.5 Fosilleşme alarmı — inatçı sınıflar.
        db
          .select({
            labelDe: schema.errorClasses.labelDe,
            labelTr: schema.errorClasses.labelTr,
            explanationTr: schema.errorClasses.explanationTr,
          })
          .from(schema.errorProfile)
          .innerJoin(schema.errorClasses, eq(schema.errorProfile.classCode, schema.errorClasses.code))
          .where(and(eq(schema.errorProfile.userId, userId), isNotNull(schema.errorProfile.fossilizationFlaggedAt)))
          .limit(3),
        // GESCHLOSSEN — kapanan hata sınıfları (zaten kodlanmış, Sprint 4.4).
        db
          .select({ labelDe: schema.errorClasses.labelDe, labelTr: schema.errorClasses.labelTr })
          .from(schema.errorProfile)
          .innerJoin(schema.errorClasses, eq(schema.errorProfile.classCode, schema.errorClasses.code))
          .where(and(eq(schema.errorProfile.userId, userId), eq(schema.errorProfile.status, "resolved")))
          .limit(5),
        db
          .select({ n: count() })
          .from(schema.srsItems)
          .where(and(eq(schema.srsItems.userId, userId), eq(schema.srsItems.origin, "user_gap"))),
        // §7.8 Konu tavanı haritası — depth_score basitleştirilmiş formül, bkz. migration 0014 notu.
        db
          .select({ topic: schema.topicProfile.topic, depthScore: schema.topicProfile.depthScore })
          .from(schema.topicProfile)
          .where(eq(schema.topicProfile.userId, userId))
          .orderBy(desc(schema.topicProfile.depthScore))
          .limit(8),
        // PART V "E1 — Haftalık tek odak" — session-start'ın yazdığı seçim.
        db.select({ settings: schema.profiles.settings }).from(schema.profiles).where(eq(schema.profiles.id, userId)).limit(1),
        // Kullanıcı isteği (2026-09-02) — son sohbetin 15 kelimelik listesi.
        // Neden limit 30 ve JS tarafında filtre: bir seans 15'ten AZ kelime
        // üretmiş olabilir (kısa sohbet); doğrudan limit(15) çekmek o durumda
        // listenin sonuna BİR ÖNCEKİ seansın kelimelerini karıştırırdı. İki
        // seansı kapsayacak kadar satır çekip en yeni session_id'ye göre
        // filtrelemek bunu yapısal olarak imkânsız kılıyor.
        db
          .select({
            sessionId: schema.wordSuggestions.sessionId,
            rank: schema.wordSuggestions.rank,
            kind: schema.wordSuggestions.kind,
            target: schema.wordSuggestions.target,
            article: schema.wordSuggestions.article,
            plural: schema.wordSuggestions.plural,
            gloss: schema.wordSuggestions.gloss,
            exampleDe: schema.wordSuggestions.exampleDe,
            exampleGloss: schema.wordSuggestions.exampleGloss,
            replaces: schema.wordSuggestions.replaces,
            replacesContext: schema.wordSuggestions.replacesContext,
            cefrBand: schema.wordSuggestions.cefrBand,
            language: schema.wordSuggestions.language,
            createdAt: schema.wordSuggestions.createdAt,
          })
          .from(schema.wordSuggestions)
          .where(eq(schema.wordSuggestions.userId, userId))
          .orderBy(desc(schema.wordSuggestions.createdAt))
          .limit(30),
        db
          .select({
            sessionId: schema.grammarReports.sessionId,
            headline: schema.grammarReports.headline,
            body: schema.grammarReports.body,
            focus: schema.grammarReports.focus,
            nextSessionGoal: schema.grammarReports.nextSessionGoal,
            createdAt: schema.grammarReports.createdAt,
          })
          .from(schema.grammarReports)
          .where(eq(schema.grammarReports.userId, userId))
          .orderBy(desc(schema.grammarReports.createdAt))
          .limit(1),
        // Kullanıcı isteği (2026-09-02) — sözlü prova özeti. Detay /exam'de;
        // burada sadece TEK satırlık bir hatırlatma (§ "Chanel kuralı" —
        // aynı bilgiyi iki ekranda tekrar etmiyoruz).
        db
          .select({
            subjectCode: schema.examRuns.subjectCode,
            topic: schema.examRuns.topic,
            scoreContent: schema.examRuns.scoreContent,
            scoreLanguage: schema.examRuns.scoreLanguage,
            scoreStructure: schema.examRuns.scoreStructure,
            createdAt: schema.examRuns.createdAt,
          })
          .from(schema.examRuns)
          // 2026-10-08: yalnız sınav provaları (Lernen ölçümü yardımlı, ayrı gösterilir — /exam/prognose)
          .where(and(eq(schema.examRuns.userId, userId), sql`${schema.examRuns.sessionKind} <> 'lernen'`))
          .orderBy(desc(schema.examRuns.createdAt))
          .limit(30),
      ])
    : [[], [], [], [], [], [], [], [], [], []];
  const sessionCount = allSessions.length; // gerçek toplam değil (limit 30) ama "yeterli veri var mı" kararı için kullanılıyor
  const newWordCount = gapCountRows[0]?.n ?? 0;

  // PART V "E1" devamı: settings.weekly_focus varsa, o class_code'un GERÇEK
  // last14d/prev14d sayaçlarını (error_profile'da zaten hesaplanıyor)
  // çekip dürüst bir cümle kuruyoruz. Veri yoksa (ör. henüz hiç seans
  // olmamış hafta) bölüm hiç render edilmiyor.
  let weeklyFocus: { labelDe: string; labelTr: string; last14d: number; prev14d: number } | null = null;
  const weeklyFocusSetting = (profileRows[0]?.settings as { weekly_focus?: { class_code: string } } | undefined)
    ?.weekly_focus;
  if (userId && weeklyFocusSetting?.class_code) {
    const [row] = await db
      .select({
        labelDe: schema.errorClasses.labelDe,
        labelTr: schema.errorClasses.labelTr,
        last14d: schema.errorProfile.last14dCount,
        prev14d: schema.errorProfile.prev14dCount,
      })
      .from(schema.errorProfile)
      .innerJoin(schema.errorClasses, eq(schema.errorProfile.classCode, schema.errorClasses.code))
      .where(and(eq(schema.errorProfile.userId, userId), eq(schema.errorProfile.classCode, weeklyFocusSetting.class_code)))
      .limit(1);
    if (row) weeklyFocus = row;
  }

  // Kullanıcı isteği (2026-09-02) — "her konuşma sonrası 15 kelimelik bir
  // liste + gramerimi nasıl geliştireceğime dair detaylı rapor". İkisi de
  // SON sohbete ait; eski sohbetlerinkiyle karışmasın diye en yeni
  // session_id'ye göre süzülüyor (bkz. sorgudaki not).
  const latestWordSessionId = wordRows[0]?.sessionId ?? null;
  const words = latestWordSessionId
    ? wordRows.filter((w) => w.sessionId === latestWordSessionId).sort((a, b) => a.rank - b.rank)
    : [];
  const wordsDate = wordRows[0]?.createdAt ?? null;
  const grammar = grammarRows[0] ?? null;
  // Sözlü prova özeti — hiç prova yoksa blok hiç render edilmiyor.
  const examSummary = (() => {
    if (examRunRows.length === 0) return null;
    const latest = examRunRows[0];
    const scores = [latest.scoreContent, latest.scoreLanguage, latest.scoreStructure].filter(
      (n): n is number => typeof n === "number",
    );
    return {
      count: examRunRows.length,
      subjects: new Set(examRunRows.map((r) => r.subjectCode)).size,
      latestTopic: latest.topic,
      latestAvg: scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
    };
  })();
  // § 19 hükmü — /exam'deki bandın tek satırlık hâli. Prova yoksa hiç
  // sorulmuyor (boş bir "ölçülmedi" satırı kimseye bir şey söylemez).
  const readiness = userId && examRunRows.length > 0 ? await computeReadiness(userId) : null;

  const grammarFocus = (grammar?.focus ?? []) as {
    class_code: string | null;
    label_de: string | null;
    you_said: string;
    correct: string;
    rule: string | null;
    drill: string | null;
  }[];

  // TURNS-WHISPER.md §6 "Duraklama haritası" (2026-08-03) — artık transcribe-
  // measure'ın PERSISTE ettiği pause_profile tablosundan (POS-lite + gerçek
  // Groq zaman damgaları) — canlı hesaplama YOK, sadece son N seansın
  // satırları toplanıyor ("rolling"). Yalnız işlenmiş seanslarda var (eski
  // seanslarda hiç yok, sorun değil, o zaman bölüm hiç render edilmiyor).
  let pauseMap: { total: number; counts: Record<string, number> } | null = null;
  if (userId) {
    const rows = await db
      .select({ beforePos: schema.pauseProfile.beforePos, pauseCount: schema.pauseProfile.pauseCount })
      .from(schema.pauseProfile)
      .innerJoin(schema.sessions, eq(schema.pauseProfile.sessionId, schema.sessions.id))
      .where(eq(schema.pauseProfile.userId, userId))
      .orderBy(desc(schema.sessions.startedAt))
      .limit(500);
    const counts: Record<string, number> = {};
    let total = 0;
    for (const r of rows) {
      counts[r.beforePos] = (counts[r.beforePos] ?? 0) + r.pauseCount;
      total += r.pauseCount;
    }
    if (total >= MIN_PAUSES_FOR_DISPLAY) pauseMap = { total, counts };
  }

  // Kök neden bulundu (2026-08-02): eskiden "scores var mı" tek kriterdi —
  // kullanıcının hiç konuşmadığı çok kısa bir seans de skorla (dört sıfır)
  // kaydolabiliyordu ve "son sohbet" diye öne çıkıyordu. Artık yalnızca
  // GERÇEKTEN ölçülebilir (bkz. lib/session-quality.ts) seanslar bu
  // ekranın hesaplarına giriyor.
  const measurable = allSessions
    .filter((s) => Boolean(s.scores) && isSessionMeasurable(s.durationSec))
    .map((s) => ({
      id: s.id,
      startedAt: s.startedAt,
      scores: s.scores as Record<string, number>,
      topics: (s.metrics as { topics?: string[] } | null)?.topics ?? [],
      highlightAudioKey: s.highlightAudioKey,
      scoringVersion: s.scoringVersion,
    }));

  // §7.7 Karşılaştırmalı seans — aynı konu, ≥60 gün arayla.
  const sessionsWithTopics = measurable.filter((s) => s.topics.length > 0);
  let comparison: { topic: string; old: (typeof sessionsWithTopics)[number]; recent: (typeof sessionsWithTopics)[number] } | null = null;
  outer: for (const recent of sessionsWithTopics) {
    for (const topic of recent.topics) {
      const older = sessionsWithTopics
        .filter((s) => s.topics.includes(topic) && s.startedAt.getTime() < recent.startedAt.getTime())
        .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())[0];
      if (older && recent.startedAt.getTime() - older.startedAt.getTime() >= 60 * 24 * 60 * 60 * 1000) {
        comparison = { topic, old: older, recent };
        break outer;
      }
    }
  }

  const lastWithScores = measurable[0] ?? null;
  const scores = lastWithScores?.scores ?? null;
  const axisEntries = scores ? AXIS_ORDER.filter((k) => typeof scores[k] === "number").map((k) => [k, AXIS_LABELS[k]] as const) : [];

  // II4 — 7-seans ortalaması + hedef bant. ScoreBar zaten rollingAvg/
  // targetBand destekliyor (kod var, hiç kullanılmıyordu).
  const last7 = measurable.slice(0, 7);
  const rollingAvgByAxis: Record<string, number | undefined> = {};
  for (const axis of AXIS_ORDER) {
    const vals = last7.map((s) => s.scores[axis]).filter((v): v is number => typeof v === "number");
    rollingAvgByAxis[axis] = mean(vals) ?? undefined;
  }
  const gesamtToday = axisEntries.length
    ? mean(axisEntries.map(([k]) => scores![k])) ?? undefined
    : undefined;
  const gesamtRollingAvg = mean(
    last7
      .map((s) => mean(AXIS_ORDER.filter((k) => typeof s.scores[k] === "number").map((k) => s.scores[k])))
      .filter((v): v is number => v !== null),
  );

  // II1 — tek cümlelik, deterministik özet: son 7 vs önceki 7 seansın
  // her ekseninin ortalaması karşılaştırılıp EN BELİRGİN gerçek değişim
  // seçiliyor. Yeterli veri yoksa (en az 4+4 seans) cümle hiç gösterilmez —
  // sahte bir "harika gidiyorsun" YAZILMAZ (§8.8).
  const prior7 = measurable.slice(7, 14);
  let summarySentence: string | null = null;
  if (last7.length >= 4 && prior7.length >= 4) {
    let biggestAxis: string | null = null;
    let biggestDelta = 0;
    for (const axis of AXIS_ORDER) {
      const recentAvg = mean(last7.map((s) => s.scores[axis]).filter((v): v is number => typeof v === "number"));
      const priorAvg = mean(prior7.map((s) => s.scores[axis]).filter((v): v is number => typeof v === "number"));
      if (recentAvg === null || priorAvg === null) continue;
      const delta = recentAvg - priorAvg;
      if (Math.abs(delta) > Math.abs(biggestDelta)) {
        biggestDelta = delta;
        biggestAxis = axis;
      }
    }
    if (biggestAxis) {
      const axisLabelTr: Record<string, string> = {
        fluency: "akıcılıkta",
        grammar: "dilbilgisinde",
        vocabulary: "kelime kullanımında",
        comprehension: "anlamada",
      };
      if (Math.abs(biggestDelta) < 3) {
        summarySentence = `Son dönemde ${axisLabelTr[biggestAxis]} durumun aşağı yukarı aynı seviyede — bariz bir sıçrama yok.`;
      } else if (biggestDelta > 0) {
        summarySentence = `Son dönemde en çok ${axisLabelTr[biggestAxis]} ilerledin.`;
      } else {
        summarySentence = `Son dönemde ${axisLabelTr[biggestAxis]} biraz zorlanıyorsun — önceki döneme göre düşüş var.`;
      }
    }
  }

  // II2 — LevelLadder: KONUŞMA (üretim skorları ortalaması) ve ANLAMA
  // (comprehension) gerçek skorlardan kaba bir tahmin. MUNDART hiç
  // ölçülemiyor — hangi seansın de-CH/de-DE olduğu şu an hiçbir yerde
  // saklanmıyor (bilinçli olarak kilitli bırakıldı, bkz. DESIGN-NOTES.md).
  const oldestMeasurable = measurable[measurable.length - 1] ?? null;
  const productionNow = lastWithScores
    ? mean(["fluency", "grammar", "vocabulary"].map((k) => lastWithScores.scores[k]).filter((v): v is number => typeof v === "number"))
    : null;
  const productionPrev =
    oldestMeasurable && oldestMeasurable !== lastWithScores
      ? mean(["fluency", "grammar", "vocabulary"].map((k) => oldestMeasurable.scores[k]).filter((v): v is number => typeof v === "number"))
      : null;
  const ladderTracks: LadderTrack[] = [
    {
      label: "KONUŞMA",
      note: "üretim — kaba tahmin",
      value: productionNow !== null ? scoreToLevel(productionNow) : null,
      previous: productionPrev !== null ? scoreToLevel(productionPrev) : undefined,
      lockedNote: "henüz ölçülmedi",
    },
    {
      label: "ANLAMA",
      note: "kaba tahmin",
      value: typeof lastWithScores?.scores.comprehension === "number" ? scoreToLevel(lastWithScores.scores.comprehension) : null,
      previous: typeof oldestMeasurable?.scores.comprehension === "number" && oldestMeasurable !== lastWithScores ? scoreToLevel(oldestMeasurable.scores.comprehension) : undefined,
      lockedNote: "henüz ölçülmedi",
    },
    {
      label: "MUNDART",
      note: "henüz ölçülemiyor",
      value: null,
      lockedNote: "henüz ölçülmedi",
    },
  ];
  const hasAnyLadderData = ladderTracks.some((t) => t.value !== null);

  const stripSessions = allSessions
    .map((s) => (s.metrics as { traceSamples?: TraceSeries } | null)?.traceSamples)
    .filter((s): s is TraceSeries => Boolean(s))
    .reverse();

  // FUNDAMENT.md §5.7 (2026-08-03) — "Kilometre taşı kesiti". allSessions
  // (son 30) DEĞİL — "first" milestone çoğu zaman 30 seans öncesinde kalır,
  // ayrı bir sorgu gerekiyor (nadir satırlar, ucuz bir sorgu).
  const milestoneSessions = userId
    ? await db
        .select({
          id: schema.sessions.id,
          startedAt: schema.sessions.startedAt,
          scores: schema.sessions.scores,
          milestoneKind: schema.sessions.milestoneKind,
        })
        .from(schema.sessions)
        .where(and(eq(schema.sessions.userId, userId), isNotNull(schema.sessions.milestoneKind)))
        .orderBy(schema.sessions.startedAt)
    : [];
  const milestoneComparison =
    milestoneSessions.length >= 2
      ? { first: milestoneSessions[0], latest: milestoneSessions[milestoneSessions.length - 1] }
      : null;

  // II4 — genel trend: son 30 seans içindeki ÖLÇÜLEBİLİR olanların GESAMT
  // ortalamasından tek bir sparkline. En az 5 nokta yoksa gösterilmez.
  //
  // TURNS-WHISPER.md §7.4 (2026-08-03) — scoring_version 1 (LLM holistik)
  // ile 2 (gerçek metrik motoru) SESSİZCE birleştirilmiyor, formül
  // değiştiği noktada kesikli bir dikey çizgi + etiket gösteriliyor.
  const trendPointsWithVersion = [...measurable]
    .reverse() // en eski önce
    .map((s) => ({
      value: mean(AXIS_ORDER.filter((k) => typeof s.scores[k] === "number").map((k) => s.scores[k])),
      scoringVersion: s.scoringVersion,
    }))
    .filter((p): p is { value: number; scoringVersion: number } => p.value !== null);
  const trendPoints = trendPointsWithVersion.map((p) => p.value);
  const versionChangeIndex = trendPointsWithVersion.findIndex(
    (p, i) => i > 0 && p.scoringVersion !== trendPointsWithVersion[i - 1].scoringVersion,
  );

  const today = new Date();

  return (
    <main className="pg safe-b">
      <div className="pg__inner">
        <header className="pg__title">
          <h1 className="pg__h1">İlerleme</h1>
          <p className="pg__sub mono">
            {fmtDateShort(today)} · {sessionCount} sohbet
          </p>
          <a className="pg__memory-link label" href="/settings/memory">
            Anıları görüntüle →
          </a>
        </header>

        {sessionCount === 0 && <p className="pg__empty">Henüz sohbet yok.</p>}

        {sessionCount > 0 && measurable.length < 3 && (
          <p className="pg__empty">Ölçmek için henüz yeterli veri yok.</p>
        )}

        {/* II1 — tek cümlelik özet, en üstte. */}
        {summarySentence && <p className="pg__summary">{summarySentence}</p>}

        {/* PART V "E1 — Haftalık tek odak" — gerçek last14d/prev14d karşılaştırması. */}
        {weeklyFocus && (
          <p className="pg__summary pg__weekly-focus">
            Bu haftanın odağı: <strong>{weeklyFocus.labelDe}</strong> ({weeklyFocus.labelTr}).{" "}
            {weeklyFocus.last14d < weeklyFocus.prev14d
              ? "Son 14 günde azalıyor, iyi gidiyor."
              : weeklyFocus.last14d > weeklyFocus.prev14d
                ? "Son 14 günde arttı, biraz daha dikkat et."
                : "Son 14 günde aynı seviyede."}
          </p>
        )}

        {/* Kullanıcı isteği (2026-09-02): "her konuşma sonrası 15 kelimelik
            liste + gramerimi nasıl geliştireceğime dair detaylı rapor".
            Sıra bilinçli: günlük döngü "konuş → burayı aç → raporu oku →
            kelimeleri yaz" olduğu için ikisi de merdiven/eğilim gibi
            HAFTALIK soruları yanıtlayan bloklardan ÖNCE geliyor. Rapor
            kısa ve teşhis edici, o yüzden uzun listeden önce. */}
        {grammar && (
          <>
            <p className="label pg__section-label">GRAMMATIK · RAPOR</p>
            <p className="pg__gr-headline">{grammar.headline}</p>
            {grammar.body.split(/\n{2,}/).map((para, i) => (
              <p key={i} className="pg__gr-body">
                {para}
              </p>
            ))}
            {grammarFocus.length > 0 && (
              <ul className="pg__gr-focus">
                {grammarFocus.map((f, i) => (
                  <li key={i} className="pg__gr-item">
                    {f.label_de && (
                      <p className="pg__gr-label" lang="de">
                        {f.label_de}
                      </p>
                    )}
                    <p className="pg__gr-line">
                      <span className="pg__gr-key mono">dedin</span>
                      <span className="pg__gr-said" lang="de">
                        {f.you_said}
                      </span>
                    </p>
                    <p className="pg__gr-line">
                      <span className="pg__gr-key mono">doğrusu</span>
                      <span className="pg__gr-correct" lang="de">
                        {f.correct}
                      </span>
                    </p>
                    {f.rule && (
                      <p className="pg__gr-line">
                        <span className="pg__gr-key mono">kural</span>
                        <span>{f.rule}</span>
                      </p>
                    )}
                    {f.drill && (
                      <p className="pg__gr-line">
                        <span className="pg__gr-key mono">çalış</span>
                        <span>{f.drill}</span>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {grammar.nextSessionGoal && (
              <p className="pg__gr-goal">
                <span className="label pg__gr-goal-label">SONRAKİ SOHBETTE</span>
                {grammar.nextSessionGoal}
              </p>
            )}
            <hr className="pg__rule" />
          </>
        )}

        {words.length > 0 && (
          <>
            <p className="label pg__section-label">
              {WORD_SECTION_LABEL[words[0].language] ?? "WORTSCHATZ"} · {words.length} KELİME
            </p>
            <p className="pg__ws-note">
              {wordsDate ? `${fmtDateShort(new Date(wordsDate))} sohbetinden. ` : ""}
              Kullandığın basit karşılıkların yerine geçenler başta.
            </p>
            <ol className="pg__ws">
              {words.map((w) => (
                <li key={w.rank} className="pg__ws-row">
                  <span className="pg__ws-idx mono">{String(w.rank).padStart(2, "0")}</span>
                  <div>
                    <p className="pg__ws-head">
                      {/* Fransızcada elizyon: "l'eau" — artikel kesme
                          işaretiyle bitiyorsa araya boşluk girmemeli. */}
                      <span className="pg__ws-target" lang={w.language === "de" ? "de" : w.language}>
                        {w.article ? (w.article.endsWith("'") || w.article.endsWith("\u2019") ? w.article : `${w.article} `) : ""}
                        {w.target}
                      </span>
                      <span className="pg__ws-cefr mono">{w.cefrBand}</span>
                    </p>
                    {w.plural && (
                      <p className="pg__ws-plural" lang={w.language}>
                        {w.plural}
                      </p>
                    )}
                    <p className="pg__ws-gloss">{w.gloss}</p>
                    <p className="pg__ws-example" lang={w.language}>
                      {w.exampleDe}
                    </p>
                    {w.replaces && (
                      <p className="pg__ws-replaces">
                        <span lang="de">{w.replaces}</span> yerine
                        {w.replacesContext && (
                          <>
                            {" · "}
                            <span lang="de">&bdquo;{w.replacesContext}&ldquo;</span>
                          </>
                        )}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
            <hr className="pg__rule" />
          </>
        )}

        {examSummary && (
          <>
            <a className="pg__examrow" href="/exam">
              <span>
                <span className="label pg__examrow-label">SÖZLÜ PROVA</span>
                <span className="pg__examrow-text">
                  <span className="mono">{examSummary.count}</span> prova ·{" "}
                  <span className="mono">{examSummary.subjects}</span> ders · son konu{" "}
                  <span lang="de">{examSummary.latestTopic}</span>
                  {examSummary.latestAvg !== null && (
                    <>
                      {" ("}
                      <span className="mono">{examSummary.latestAvg}</span>
                      {")"}
                    </>
                  )}
                </span>
              </span>
              <span aria-hidden="true">&rarr;</span>
            </a>
            {readiness && (
              <p className="pg__verdict">
                {readiness.projectable === 0 ? (
                  <>
                    § 19 projeksiyonu için ders başına <span className="mono">%30</span> kapsama gerekiyor —
                    henüz o kadarı yoklanmadı.
                  </>
                ) : (
                  <>
                    § 19 · iyimser{" "}
                    <span className="mono">{readiness.best?.ortalama?.toFixed(2) ?? "—"}</span>{" "}
                    {readiness.best?.gecer ? "geçer" : "kalır"} · kötümser{" "}
                    <span className="mono">{readiness.worst?.ortalama?.toFixed(2) ?? "—"}</span>{" "}
                    {readiness.worst?.gecer ? "geçer" : "kalır"}
                    {" · "}
                    <span className="mono">
                      {readiness.projectable}/{readiness.totalSubjects}
                    </span>{" "}
                    derste ölçüm var
                    {readiness.sacrifice?.uyari && <> · {readiness.sacrifice.uyari}</>}
                  </>
                )}
              </p>
            )}
            <hr className="pg__rule" />
          </>
        )}

        {/* II2 — Seviye merdiveni (tahmin). */}
        {hasAnyLadderData && (
          <>
            <LevelLadder title="SEVİYEN (TAHMİN)" tracks={ladderTracks} />
            <hr className="pg__rule" />
          </>
        )}

        {/* GESCHLOSSEN kapanan hata yoksa hiç gösterilmez — boş blok moral bozar. */}
        {geschlossen.length > 0 && (
          <>
            <p className="label pg__section-label">ARTIK YAPMIYORSUN</p>
            <ul className="pg__geschlossen">
              {geschlossen.map((g, i) => (
                <li key={i}>
                  {g.labelDe} <span className="pg__label-tr">({g.labelTr})</span>
                </li>
              ))}
            </ul>
            <hr className="pg__rule" />
          </>
        )}

        {/* II4 — genel trend, tek çizgi. */}
        {trendPoints.length >= 5 && (
          <>
            <p className="label pg__section-label">GENEL EĞİLİM</p>
            <Sparkline points={trendPoints} versionChangeIndex={versionChangeIndex >= 0 ? versionChangeIndex : null} />
            {versionChangeIndex >= 0 && (
              <p className="pg__spark-note micro">Ölçüm yöntemi değişti (kesikli çizgiden sonra: gerçek metrik motoru).</p>
            )}
            <hr className="pg__rule" />
          </>
        )}

        {axisEntries.length > 0 && (
          <>
            <ScoreBarGroup title="SON SOHBET" columns={["BUGÜN", "Ø7"]}>
              {axisEntries.map(([key, label]) => (
                <ScoreBar
                  key={key}
                  label={label}
                  value={scores![key]}
                  rollingAvg={rollingAvgByAxis[key]}
                  targetBand={TARGET_BAND}
                />
              ))}
              {gesamtToday !== undefined && (
                <ScoreBar label="GESAMT" value={gesamtToday} rollingAvg={gesamtRollingAvg ?? undefined} targetBand={TARGET_BAND} />
              )}
            </ScoreBarGroup>
            <hr className="pg__rule" />
          </>
        )}

        {errorClasses.length > 0 && (
          <>
            <p className="label pg__section-label">ÜZERİNDE ÇALIŞILANLAR</p>
            <ul className="pg__errlist">
              {errorClasses.map((e, i) => (
                <li key={i} className="pg__errrow">
                  <div className="pg__errrow-head">
                    <span className="pg__errrow-label">
                      {e.labelDe} <span className="pg__label-tr">({e.labelTr})</span>
                    </span>
                    <span className="pg__errrow-count mono">{e.totalCount}×</span>
                  </div>
                  <div className="pg__errrow-rail">
                    <div className="pg__errrow-fill" style={{ width: `${Math.min(100, e.totalCount * 20)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {hartnackig.length > 0 && (
          <>
            <p className="label pg__section-label">HARTNÄCKIG (Inatçı)</p>
            <ul className="pg__hartnackig">
              {hartnackig.map((h, i) => (
                <li key={i}>
                  <strong>
                    {h.labelDe} ({h.labelTr})
                  </strong>{" "}
                  — {h.explanationTr}
                </li>
              ))}
            </ul>
          </>
        )}

        {/* TURNS-WHISPER.md §6 — POS-lite kategorizasyon (transcribe-measure'da
            persiste edilmiş, bkz. _shared/pos-lite.ts) — TAM bir sözdizimi
            analizi DEĞİL, dürüstçe sınırlı bir yaklaşım. */}
        {pauseMap && (
          <>
            <p className="label pg__section-label">DURAKLAMA HARİTASI</p>
            <p className="pg__pausemap-note">
              Duraklamalarının ({pauseMap.total}) nereden önce geldiği — kaba bir yaklaşım, tam bir dilbilgisi analizi
              değil.
            </p>
            <ul className="pg__pausemap">
              {(Object.entries(pauseMap.counts) as [string, number][])
                .filter(([, n]) => n > 0)
                .sort(([, a], [, b]) => b - a)
                .map(([bucket, n]) => (
                  <li key={bucket} className="pg__pausemap-row">
                    <span>{POS_LABELS_TR[bucket] ?? bucket}</span>
                    <span className="mono">{Math.round((n / pauseMap!.total) * 100)}%</span>
                  </li>
                ))}
            </ul>
          </>
        )}

        {newWordCount > 0 && (
          <a className="pg__wordcount" href="/settings/memory">
            <span>
              <span className="mono">{newWordCount}</span> yeni kelime kaydedildi
            </span>
            <span aria-hidden="true">→</span>
          </a>
        )}

        {/* D3 — konu haritası 3 satıra indi: 8 bar yerine en derin/en sığ + bir eylem cümlesi. */}
        {topicRows.length > 0 && (
          <>
            <hr className="pg__rule" />
            <p className="label pg__section-label">KONU HARİTASI</p>
            <p className="pg__topic-note">
              En derinleştiğin konu <strong>{topicRows[0].topic}</strong>
              {topicRows.length > 1 && (
                <>
                  , en sığ kalan <strong>{topicRows[topicRows.length - 1].topic}</strong>
                </>
              )}
              .{" "}
              {topicRows.length > 1 && (
                <>Max önümüzdeki sohbette &quot;{topicRows[topicRows.length - 1].topic}&quot; konusuna biraz daha girecek.</>
              )}
            </p>
          </>
        )}

        {milestoneComparison && (
          <>
            <hr className="pg__rule" />
            <p className="label pg__section-label">İLK VE ŞİMDİ</p>
            <div className="pg__compare">
              <div>
                <p className="pg__compare-date mono">{fmtDateShort(new Date(milestoneComparison.first.startedAt))}</p>
                {Boolean(milestoneComparison.first.scores) &&
                  Object.entries(milestoneComparison.first.scores as Record<string, number>).map(([k, v]) => (
                    <p key={k} className="pg__compare-score">
                      {k}: {Math.round(v)}
                    </p>
                  ))}
                <HighlightListenButton sessionId={milestoneComparison.first.id} endpoint="milestone-audio" />
              </div>
              <div>
                <p className="pg__compare-date mono">{fmtDateShort(new Date(milestoneComparison.latest.startedAt))}</p>
                {Boolean(milestoneComparison.latest.scores) &&
                  Object.entries(milestoneComparison.latest.scores as Record<string, number>).map(([k, v]) => (
                    <p key={k} className="pg__compare-score">
                      {k}: {Math.round(v)}
                    </p>
                  ))}
                <HighlightListenButton sessionId={milestoneComparison.latest.id} endpoint="milestone-audio" />
              </div>
            </div>
          </>
        )}

        {comparison && (
          <>
            <hr className="pg__rule" />
            <p className="label pg__section-label">O ZAMAN VE ŞİMDİ · {comparison.topic.toUpperCase()}</p>
            <div className="pg__compare">
              <div>
                <p className="pg__compare-date mono">{fmtDateShort(new Date(comparison.old.startedAt))}</p>
                {Object.entries(comparison.old.scores).map(([k, v]) => (
                  <p key={k} className="pg__compare-score">
                    {k}: {Math.round(v)}
                  </p>
                ))}
                {comparison.old.highlightAudioKey && <HighlightListenButton sessionId={comparison.old.id} />}
              </div>
              <div>
                <p className="pg__compare-date mono">{fmtDateShort(new Date(comparison.recent.startedAt))}</p>
                {Object.entries(comparison.recent.scores).map(([k, v]) => (
                  <p key={k} className="pg__compare-score">
                    {k}: {Math.round(v)}
                  </p>
                ))}
                {comparison.recent.highlightAudioKey && <HighlightListenButton sessionId={comparison.recent.id} />}
              </div>
            </div>
          </>
        )}

        {newWordCount === 0 && errorClasses.length === 0 && axisEntries.length === 0 && sessionCount >= 3 && (
          <p className="pg__empty">Değerler bir sonraki sohbetten sonra burada görünecek.</p>
        )}

        {/* D1 — İz yığını dekoratif, en az bilgi taşıyan öğe: en alta indi. */}
        {stripSessions.length > 0 && (
          <>
            <hr className="pg__rule" />
            <p className="label pg__section-label">SES İZLERİ</p>
            <p className="pg__strip-note micro">
              {stripSessions.length}/{sessionCount} sohbette ses izi kaydedildi.
            </p>
            <div className="pg__stack">
              {stripSessions.map((s, i) => (
                <Trace key={i} mode="stack" stackSamples={s} />
              ))}
            </div>
          </>
        )}

        <footer className="pg__credit micro">entworfen von Suat Human · Zürich</footer>
      </div>

      <style>{`
        .pg { min-height: 100dvh; padding: var(--s-8) var(--s-4); }
        .pg__inner { max-width: 34rem; margin: 0 auto; }
        .pg__title { margin-bottom: var(--s-8); }
        .pg__h1 { margin: 0; font-size: var(--t-display); line-height: var(--lh-tight); font-weight: 500; letter-spacing: -0.02em; }
        .pg__sub { margin: var(--s-2) 0 0; font-size: var(--t-label); letter-spacing: var(--track-label); color: var(--ink-muted); }
        .pg__errlist { list-style: none; margin: 0 0 var(--s-8); padding: 0; display: grid; gap: var(--s-4); }
        .pg__errrow-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--s-3); margin-bottom: var(--s-2); }
        .pg__errrow-label { color: var(--ink); font-size: var(--t-label); line-height: 1.3; }
        .pg__errrow-count { color: var(--ink-muted); flex: none; }
        .pg__errrow-rail { position: relative; height: 6px; background: var(--surface-raised); border-radius: var(--r-1); overflow: hidden; }
        .pg__errrow-fill { position: absolute; inset-block: 0; left: 0; background: var(--max); border-radius: var(--r-1); }
        .pg__memory-link { display: inline-block; margin-top: var(--s-4); color: var(--ink-muted); text-decoration: none; }
        @media (hover: hover) and (pointer: fine) { .pg__memory-link:hover { color: var(--ink); } }
        .pg__empty { color: var(--ink-muted); }
        .pg__summary { margin: 0 0 var(--s-8); font-size: var(--t-body); line-height: var(--lh-normal); color: var(--ink); max-width: 34ch; }
        .pg__section-label { margin-bottom: var(--s-3); }
        .pg__stack { display: grid; gap: var(--s-2); }
        .pg__strip-note { color: var(--ink-muted); margin: 0 0 var(--s-3); }
        .pg__wordcount { display: flex; align-items: center; justify-content: space-between; min-height: 44px; color: var(--ink); text-decoration: none; border-bottom: 1px solid var(--hairline); padding-bottom: var(--s-2); margin-bottom: var(--s-6); }
        @media (hover: hover) and (pointer: fine) { .pg__wordcount:hover { color: var(--ink-muted); } }
        .pg__geschlossen, .pg__hartnackig { margin: 0 0 var(--s-6); padding: 0; list-style: none; display: grid; gap: var(--s-2); }
        .pg__geschlossen li { color: var(--ink); }
        .pg__label-tr { color: var(--ink-muted); font-size: var(--t-label); }
        .pg__hartnackig li { color: var(--ink-muted); font-size: var(--t-label); }
        .pg__hartnackig strong { color: var(--ink); font-weight: 500; }
        .pg__pausemap-note { margin: 0 0 var(--s-3); color: var(--ink-muted); font-size: var(--t-label); }
        .pg__pausemap { margin: 0 0 var(--s-6); padding: 0; list-style: none; display: grid; gap: var(--s-2); }
        .pg__pausemap-row { display: flex; justify-content: space-between; color: var(--ink); }
        .pg__topic-note { margin: var(--s-3) 0 0; color: var(--ink-muted); font-size: var(--t-label); }
        .pg__topic-note strong { color: var(--ink); font-weight: 500; }
        .pg__compare { display: grid; grid-template-columns: 1fr 1fr; gap: var(--s-6); }
        .pg__compare-date { color: var(--ink-muted); margin: 0 0 var(--s-2); }
        .pg__compare-score { margin: 0; color: var(--ink); font-size: var(--t-label); }
        .pg__compare-listen { margin-top: var(--s-3); background: none; border: 1px solid var(--hairline); border-radius: 999px; padding: var(--s-1) var(--s-3); color: var(--ink-muted); cursor: pointer; }
        .pg__compare-listen:disabled { opacity: 0.5; cursor: default; }
        .pg__verdict { margin: var(--s-2) 0 0; color: var(--ink-muted); font-size: var(--t-label); line-height: var(--lh-normal); max-width: 52ch; }
        .pg__rule { border: 0; border-top: 1px solid var(--hairline); margin: var(--s-12) 0; }
        .pg__credit { margin-top: var(--s-16); padding-top: var(--s-4); border-top: 1px solid var(--hairline); }
        .pg__spark { display: block; width: 100%; height: 48px; margin-bottom: var(--s-2); }
        .pg__spark-note { color: var(--ink-muted); margin: 0 0 var(--s-6); }

        /* Kullanıcı isteği (2026-09-02) — gramer raporu + günün kelimeleri. */
        .pg__gr-headline { margin: 0 0 var(--s-4); font-size: var(--t-body); line-height: var(--lh-normal); color: var(--ink); }
        .pg__gr-body { margin: 0 0 var(--s-3); color: var(--ink-muted); line-height: var(--lh-normal); }
        .pg__gr-focus { list-style: none; margin: var(--s-6) 0 0; padding: 0; display: grid; gap: var(--s-6); }
        .pg__gr-item { border-left: 1px solid var(--hairline); padding-left: var(--s-4); }
        .pg__gr-label { margin: 0 0 var(--s-2); color: var(--ink); font-size: var(--t-label); font-weight: 500; }
        /* Etiket kolonu: "doğrusu" mono + track-label ile 5.5rem'e sığmayıp
           iki satıra bölünüyordu (ekran görüntüsüyle görüldü). Genişletildi
           ve nowrap eklendi — başka bir dile çevrilse de bölünmesin. */
        .pg__gr-line { display: grid; grid-template-columns: 6.5rem 1fr; gap: var(--s-3); margin: 0 0 var(--s-2); color: var(--ink-muted); font-size: var(--t-label); line-height: 1.45; }
        .pg__gr-key { color: var(--ink-faint); letter-spacing: var(--track-label); white-space: nowrap; }
        .pg__gr-said { color: var(--ink-muted); }
        .pg__gr-correct { color: var(--ink); }
        .pg__gr-goal { margin: var(--s-6) 0 0; color: var(--ink); line-height: var(--lh-normal); }
        .pg__gr-goal-label { display: block; margin-bottom: var(--s-2); color: var(--ink-faint); }

        .pg__ws-note { margin: 0 0 var(--s-6); color: var(--ink-muted); font-size: var(--t-label); }
        .pg__ws { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--s-6); }
        .pg__ws-row { display: grid; grid-template-columns: 2rem 1fr; gap: var(--s-3); }
        .pg__ws-idx { color: var(--ink-faint); font-size: var(--t-label); line-height: 1.5; }
        .pg__ws-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--s-3); margin: 0; }
        .pg__ws-target { color: var(--ink); font-weight: 500; line-height: 1.35; }
        .pg__ws-cefr { flex: none; color: var(--ink-faint); font-size: var(--t-label); }
        .pg__ws-plural { margin: 0; color: var(--ink-faint); font-size: var(--t-label); }
        .pg__ws-gloss { margin: var(--s-1) 0 0; color: var(--ink-muted); }
        .pg__ws-example { margin: var(--s-2) 0 0; color: var(--ink-muted); font-size: var(--t-label); line-height: 1.45; }
        .pg__ws-replaces { margin: var(--s-2) 0 0; color: var(--ink-faint); font-size: var(--t-label); line-height: 1.45; }
        .pg__examrow { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); min-height: 44px; color: var(--ink); text-decoration: none; }
        @media (hover: hover) and (pointer: fine) { .pg__examrow:hover { color: var(--ink-muted); } }
        .pg__examrow-label { display: block; margin-bottom: var(--s-1); color: var(--ink-faint); }
        .pg__examrow-text { color: var(--ink-muted); font-size: var(--t-label); }
      `}</style>
    </main>
  );
}

// II4 — basit, bağımlılıksız bir sparkline: yalnızca gerçek GESAMT
// değerlerinden (§8.8 — uydurma yok), eksen/etiket yok, tek çizgi.
//
// TURNS-WHISPER.md §7.4 — versionChangeIndex verilirse (scoring_version 1→2
// geçişi), o noktada kesikli bir dikey çizgi çiziliyor — iki dönem
// SESSİZCE birleştirilmiyor.
function Sparkline({ points, versionChangeIndex }: { points: number[]; versionChangeIndex?: number | null }) {
  const width = 320;
  const height = 48;
  const max = Math.max(...points, 100);
  const min = Math.min(...points, 0);
  const range = max - min || 1;
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const d = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(height - ((p - min) / range) * height).toFixed(1)}`)
    .join(" ");
  const changeX = versionChangeIndex && versionChangeIndex > 0 ? versionChangeIndex * step : null;
  return (
    <svg className="pg__spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      {changeX !== null && (
        <line x1={changeX} y1={0} x2={changeX} y2={height} stroke="var(--ink-muted)" strokeWidth="1" strokeDasharray="3,3" />
      )}
      <path d={d} fill="none" stroke="var(--you)" strokeWidth="2" />
    </svg>
  );
}
