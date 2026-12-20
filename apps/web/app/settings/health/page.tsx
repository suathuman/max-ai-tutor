// FUNDAMENT.md §7.4 "Gösterge paneli" (2026-08-03) — 7 sağlık metriği,
// PostHog'a bağımlı olmadan doğrudan gerçek DB'den hesaplanıyor (bkz.
// migration 0034/0035 — mandatory_callback_issued/guard_violation_count/
// report_first_opened_at/talk_ratio_pct, hepsi bu turda eklendi ve
// session-start/session-end'de gerçekten yazılıyor). §8.8 sıfır-veri ilkesi:
// yeterli veri yoksa metrik "yeterli veri yok" der, ASLA uydurma bir sayı
// göstermez.
import { sql } from "drizzle-orm";
import { getDb } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";

export const dynamic = "force-dynamic";

interface HealthRow {
  total_sessions: number;
  measurable_sessions: number;
  completed_4min: number;
  avg_duration_recent: number | null;
  avg_duration_prior: number | null;
  avg_talk_ratio_recent: number | null;
  reports_opened: number;
  reports_denominator: number;
  guard_violated_sessions: number;
  transcribed_sessions: number;
  callback_eligible: number;
  callback_delivered: number;
  relay_attempted: number;
  relay_succeeded: number;
}

function pct(numerator: number, denominator: number): string | null {
  if (denominator <= 0) return null;
  return `${Math.round((numerator / denominator) * 1000) / 10}%`;
}

export default async function HealthPage() {
  const userId = process.env.MAX_USER_ID;
  const db = getDb();

  // FUNDAMENT.md §8.8 sıfır-veri ilkesi: guard_violation_count/
  // mandatory_callback_issued/report_first_opened_at bugün (bu turda)
  // eklendi — bu tarihten ÖNCEKİ seanslarda hepsi migration'ın varsayılan
  // değeri (false/0), GERÇEKTEN ölçülmüş bir "ihlal yok"/"teslim edilmedi"
  // değil. Bu yüzden bu üç göstergenin payda/pay hesapları SADECE bu
  // sütunların gerçekten yazıldığı andan (bugün) sonraki seanslarla
  // sınırlı — aksi halde 49 eski seans "0% ihlal" gibi YANLIŞ bir
  // kesinlik izlenimi verirdi, oysa gerçek durum "hiç ölçülmedi".
  const ANALYTICS_COLUMNS_DEPLOYED_AT = "2026-08-03T00:00:00Z";

  const row = userId
    ? ((
        await db.execute(sql`
      with base as (
        select id, duration_sec, guard_violation_count, report_first_opened_at,
               talk_ratio_pct, mandatory_callback_issued, realtime_transcript, metrics,
               started_at >= ${ANALYTICS_COLUMNS_DEPLOYED_AT}::timestamptz as new_cols_measurable,
               row_number() over (order by started_at desc) as rn_desc,
               row_number() over (order by started_at asc) as rn_asc
        from sessions
        where user_id = ${userId} and status = 'ended'
      )
      select
        (select count(*)::int from base) as total_sessions,
        (select count(*)::int from base where duration_sec >= 240) as measurable_sessions,
        (select count(*)::int from base where duration_sec >= 240) as completed_4min,
        (select round(avg(duration_sec))::int from base where rn_desc <= 14) as avg_duration_recent,
        (select round(avg(duration_sec))::int from base where rn_desc > 14 and rn_desc <= 28) as avg_duration_prior,
        (select round(avg(talk_ratio_pct), 1) from base where rn_desc <= 7 and talk_ratio_pct is not null) as avg_talk_ratio_recent,
        (select count(*)::int from base where duration_sec >= 240 and new_cols_measurable and report_first_opened_at is not null) as reports_opened,
        (select count(*)::int from base where new_cols_measurable and realtime_transcript is not null and guard_violation_count > 0) as guard_violated_sessions,
        (select count(*)::int from base where new_cols_measurable and realtime_transcript is not null) as transcribed_sessions,
        (select count(*)::int from base where new_cols_measurable and duration_sec >= 240) as reports_denominator,
        (select count(*)::int from base where new_cols_measurable and rn_asc between 2 and 6) as callback_eligible,
        (select count(*)::int from base where new_cols_measurable and rn_asc between 2 and 6 and mandatory_callback_issued) as callback_delivered,
        (select coalesce(sum((metrics->'relayStats'->>'attempted')::int), 0)::int from base) as relay_attempted,
        (select coalesce(sum((metrics->'relayStats'->>'succeeded')::int), 0)::int from base) as relay_succeeded
    `)
      ) as unknown as HealthRow[])[0]
    : null;

  const completionRate = row ? pct(row.completed_4min, row.total_sessions) : null;
  const durationTrend =
    row && row.avg_duration_recent !== null && row.avg_duration_prior !== null
      ? row.avg_duration_recent - row.avg_duration_prior
      : null;
  const reportOpenRate = row ? pct(row.reports_opened, row.reports_denominator) : null;
  const guardViolationRate = row ? pct(row.guard_violated_sessions, row.transcribed_sessions) : null;
  const callbackRate = row ? pct(row.callback_delivered, row.callback_eligible) : null;
  const relayRate = row ? pct(row.relay_succeeded, row.relay_attempted) : null;

  const metrics: { label: string; value: string | null; threshold: string; warn: boolean }[] = [
    {
      label: "Seans başlatma → 4 dk tamamlama oranı",
      value: completionRate,
      threshold: "< %80 ise akış bozuk",
      warn: completionRate !== null && parseFloat(completionRate) < 80,
    },
    {
      label: "Ortalama seans süresi trendi (son 14 vs önceki 14)",
      value: durationTrend !== null ? `${durationTrend >= 0 ? "+" : ""}${durationTrend}sn` : null,
      threshold: "düşüyorsa sıkılıyorsun",
      warn: durationTrend !== null && durationTrend < 0,
    },
    {
      label: "Konuşma payı (son 7 seans ortalaması)",
      value: row?.avg_talk_ratio_recent != null ? `%${row.avg_talk_ratio_recent}` : null,
      threshold: "< %55 ise Max çok konuşuyor",
      warn: row?.avg_talk_ratio_recent != null && row.avg_talk_ratio_recent < 55,
    },
    {
      label: "Rapor açma oranı",
      value: reportOpenRate,
      threshold: "< %50 ise rapor değersiz",
      warn: reportOpenRate !== null && parseFloat(reportOpenRate) < 50,
    },
    {
      label: "Guard ihlal oranı",
      value: guardViolationRate,
      threshold: "> %2 ise prompt zayıf",
      warn: guardViolationRate !== null && parseFloat(guardViolationRate) > 2,
    },
    {
      label: "Callback teslim oranı (seans 2-6)",
      value: callbackRate,
      threshold: "%100 olmalı",
      warn: callbackRate !== null && parseFloat(callbackRate) < 100,
    },
    {
      label: "Relay başarı oranı",
      value: relayRate,
      threshold: "> %95 olmalı",
      warn: relayRate !== null && parseFloat(relayRate) < 95,
    },
  ];

  return (
    <Shell stage="flow" chrome={<span className="label">Sistem Sağlığı</span>}>
      <div className="settings__section">
        <h2 className="label settings__section-title">SAĞLIK GÖSTERGELERİ (FUNDAMENT.md §7.4)</h2>
        <p className="micro" style={{ opacity: 0.7, marginBottom: "1rem" }}>
          {row?.total_sessions ?? 0} tamamlanmış seans üzerinden hesaplanıyor. PostHog henüz yapılandırılmadıysa
          bu, ÜRÜN ANALİTİĞİNDEN bağımsız, doğrudan veritabanından gelen dürüst bir alt küme — davranış olayları
          (relay/callback/guard/rapor açma/konuşma payı) gerçek veritabanı kolonlarından, PostHog anahtarı olmadan
          da doğru hesaplanıyor.
        </p>
        {metrics.map((m) => (
          <div
            key={m.label}
            className="settings__link"
            style={{ cursor: "default", flexDirection: "column", alignItems: "flex-start", gap: "0.25rem", minWidth: 0 }}
          >
            <span style={{ display: "block", width: "100%" }}>{m.label}</span>
            <span
              style={{
                fontWeight: 600,
                color: m.value === null ? undefined : m.warn ? "var(--fail, #b3392c)" : "var(--max, #2c7a4b)",
              }}
            >
              {m.value ?? "yeterli veri yok"}
            </span>
            <span className="micro" style={{ opacity: 0.6 }}>
              {m.threshold}
            </span>
          </div>
        ))}
      </div>
    </Shell>
  );
}
