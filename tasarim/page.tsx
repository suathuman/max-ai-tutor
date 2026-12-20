/**
 * MAX — Component preview
 *
 * Drop-in route to see both components with realistic data before
 * wiring them to real queries. Delete once /progress is live.
 *
 *   app/preview/page.tsx  →  http://localhost:3000/preview
 *
 * Data below is hand-written, shaped to match the real thing:
 * comprehension a full band above production, Mundart not unlocked.
 */

import { LevelLadder } from '@/components/LevelLadder/LevelLadder';
import { ScoreBar, ScoreBarGroup } from '@/components/ScoreBar/ScoreBar';

export default function PreviewPage() {
  return (
    <main className="pv safe-b">
      <div className="pv__inner">
        <header className="pv__title">
          <h1 className="pv__h1">Fortschritt</h1>
          <p className="pv__sub">30. Juli 2026 · 41 Gespräche</p>
        </header>

        {/* ── 1. Level ladder ─────────────────────────────────── */}
        <LevelLadder
          asOf="30.07."
          assessedOn="01.07."
          tracks={[
            {
              label: 'PRODUKTION',
              note: 'konuşurken ürettiğin',
              value: 3.4,
              previous: 3.1,
            },
            {
              label: 'VERSTEHEN',
              note: 'duyduğunda anladığın',
              value: 4.2,
              previous: 4.0,
            },
            {
              label: 'MUNDART',
              note: 'Züridütsch anlama',
              value: 2.3,
              previous: 2.0,
            },
          ]}
        />

        <p className="pv__read">
          Anlaman üretiminden bir tam basamak yukarıda. Bu, eksiğin
          bilgi değil erişim olduğu anlamına geliyor — çözümü daha çok
          konuşmak.
        </p>

        <hr className="pv__rule" />

        {/* ── 2. Score bars ───────────────────────────────────── */}
        <ScoreBarGroup
          title="LETZTES GESPRÄCH"
          columns={['HEUTE', 'Ø7']}
          footnote="Bugün daha zor konuştun (soyut kelime, daha çok yan cümle) — gramer skoru buna göre yukarı düzeltildi."
        >
          <ScoreBar label="FLUSS"      value={68} rollingAvg={64} targetBand={[55, 75]} />
          <ScoreBar label="GRAMMATIK"  value={71} rollingAvg={69} targetBand={[55, 75]} />
          <ScoreBar label="WORTSCHATZ" value={58} rollingAvg={61} targetBand={[55, 75]} />
          <ScoreBar label="AUSSPRACHE" value={54} rollingAvg={52} targetBand={[50, 70]} />
          <ScoreBar label="VERSTEHEN"  value={79} rollingAvg={77} targetBand={[60, 80]} />
          <div className="sb--total">
            <ScoreBar label="GESAMT" value={66} rollingAvg={64} targetBand={[55, 75]} />
          </div>
        </ScoreBarGroup>

        <div className="pv__gap" />

        <ScoreBarGroup title="MUNDART">
          <ScoreBar label="VERSTEHEN" value={68} rollingAvg={62} targetBand={[45, 65]} />
        </ScoreBarGroup>

        <hr className="pv__rule" />

        {/* ── 3. Error rate + categories ──────────────────────── */}
        <ScoreBarGroup title="FEHLERQUOTE">
          <p className="pv__quota">
            <span className="mono pv__quotanum">6.2</span>
            <span className="label"> / 100 WÖRTER</span>
          </p>
          <ScoreBar
            label="B1 BAND 3–14"
            value={100 - (6.2 / 20) * 100}
            targetBand={[30, 85]}
            hideValue
          />
          <p className="pv__hint">Hedefin (7) altındasın.</p>
        </ScoreBarGroup>

        <div className="pv__gap" />

        <ScoreBarGroup title="HÄUFIGSTE KLASSEN">
          <ScoreBar label="ARTIKEL · GENUS"     value={80} variant="error" displayValue="4×" />
          <ScoreBar label="WORTSTELLUNG · V2"   value={40} variant="error" displayValue="2×" />
          <ScoreBar label="PRÄPOSITION · VERB"  value={40} variant="error" displayValue="2×" />
        </ScoreBarGroup>

        <footer className="pv__credit micro">
          entworfen von Suat Human · Zürich
        </footer>
      </div>

      {/* Page-local layout only. Component styles live with the
          components; nothing here is reusable. */}
      <style>{`
        .pv { min-height: 100dvh; padding: var(--s-8) var(--s-4); }
        .pv__inner { max-width: 34rem; margin: 0 auto; }
        .pv__title { margin-bottom: var(--s-12); }
        .pv__h1 {
          margin: 0;
          font-size: var(--t-display);
          line-height: var(--lh-tight);
          font-weight: 500;
          letter-spacing: -0.02em;
        }
        .pv__sub {
          margin: var(--s-2) 0 0;
          font-family: var(--font-mono);
          font-size: var(--t-label);
          letter-spacing: var(--track-label);
          color: var(--ink-faint);
        }
        .pv__read {
          margin: var(--s-6) 0 0;
          font-size: var(--t-body);
          line-height: var(--lh-normal);
          color: var(--ink-muted);
          max-width: 42ch;
        }
        .pv__rule {
          border: 0;
          border-top: 1px solid var(--hairline);
          margin: var(--s-12) 0;
        }
        .pv__gap { height: var(--s-8); }
        .pv__quota { margin: 0 0 var(--s-3); display: flex; align-items: baseline; gap: var(--s-2); }
        .pv__quotanum { font-size: var(--t-title); font-weight: 500; color: var(--ink); }
        .pv__hint { margin: var(--s-3) 0 0; font-size: var(--t-label); color: var(--ink-muted); }
        .pv__credit {
          margin-top: var(--s-16);
          padding-top: var(--s-4);
          border-top: 1px solid var(--hairline);
        }
      `}</style>
    </main>
  );
}
