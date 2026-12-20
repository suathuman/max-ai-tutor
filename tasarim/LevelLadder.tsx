'use client';

/**
 * MAX — LevelLadder (DESIGN-BRIEF.md §K4)
 *
 * The /progress level display.
 *
 * Why a ladder and not a percentage: CEFR is a scale, not a ratio.
 * "You are 57% of the way to German" is meaningless. A ladder shows
 * where you stand on a real, named scale.
 *
 * Why THREE tracks: production, comprehension and Mundart move at
 * very different speeds, and the gap between them is the actual
 * diagnosis. A user whose comprehension sits a full band above
 * production is not missing knowledge — they are missing retrieval.
 * Seeing that gap tells them the fix is talking more, which is the
 * one thing this product is for.
 *
 * SCALE
 *   level_numeric is continuous, 1.0 – 7.0
 *     1.0 = start of A1     4.0 = start of B2
 *     2.0 = start of A2     5.0 = start of C1
 *     3.0 = start of B1     6.0 = start of C2
 *                           7.0 = end of scale
 *   Six equal bands, so position% = (v - 1) / 6 * 100
 *
 * Rendered with HTML + CSS rather than SVG on purpose: the numbers
 * and band names stay real selectable text, which keeps this
 * readable to screen readers without a parallel description.
 */

import { useEffect, useState } from 'react';
import './LevelLadder.css';

const BANDS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
const RANGE_MIN = 1;
const RANGE_MAX = 7;

export interface LadderTrack {
  /** Uppercase German label, e.g. "PRODUKTION" */
  label: string;
  /** Short Turkish gloss shown under the label */
  note?: string;
  /**
   * Current continuous estimate, 1.0–7.0.
   * null → track not unlocked yet (e.g. Mundart before B1/B2)
   */
  value: number | null;
  /** Previous formal assessment (Standortbestimmung), 1.0–7.0 */
  previous?: number;
  /** Shown in place of the value when locked */
  lockedNote?: string;
}

export interface LevelLadderProps {
  tracks: LadderTrack[];
  /** Date of the last formal assessment, for the legend */
  assessedOn?: string;
  /** Date of the current estimate, for the header */
  asOf?: string;
  title?: string;
}

const pct = (v: number) =>
  ((Math.max(RANGE_MIN, Math.min(RANGE_MAX, v)) - RANGE_MIN) /
    (RANGE_MAX - RANGE_MIN)) *
  100;

const bandOf = (v: number) =>
  BANDS[Math.max(0, Math.min(BANDS.length - 1, Math.floor(v) - 1))];

const bandIndexOf = (v: number) =>
  Math.max(0, Math.min(BANDS.length - 1, Math.floor(v) - 1));

export function LevelLadder({
  tracks,
  assessedOn,
  asOf,
  title = 'DEIN NIVEAU',
}: LevelLadderProps) {
  /* Dots animate from the previous assessment to the current estimate
     on mount. One orchestrated move, then nothing animates. §D1 */
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const hasPrev = tracks.some((t) => t.previous !== undefined);

  return (
    <section className="ll" data-settled={settled}>
      <header className="ll__head">
        <span className="label">{title}</span>
        {asOf && <span className="label ll__asof">STAND {asOf}</span>}
      </header>

      <div className="ll__tracks">
        {tracks.map((t) => (
          <Track key={t.label} track={t} settled={settled} />
        ))}
      </div>

      {hasPrev && (
        <footer className="ll__legend micro">
          <span className="ll__key">
            <i className="ll__keyhollow" aria-hidden="true" />
            Standortbestimmung{assessedOn ? ` ${assessedOn}` : ''}
          </span>
          <span className="ll__key">
            <i className="ll__keyfilled" aria-hidden="true" />
            jetzt
          </span>
        </footer>
      )}
    </section>
  );
}

function Track({ track, settled }: { track: LadderTrack; settled: boolean }) {
  const { label, note, value, previous, lockedNote } = track;
  const locked = value === null;

  const target = locked ? 0 : pct(value);
  const from = previous !== undefined ? pct(previous) : target;
  const left = settled ? target : from;

  const activeIndex = locked ? -1 : bandIndexOf(value);
  const segment = 100 / BANDS.length;

  return (
    <div className="ll__track" data-locked={locked || undefined}>
      <div className="ll__meta">
        <span className="ll__name label">{label}</span>
        {locked ? (
          <span className="ll__locked">{lockedNote ?? 'noch nicht dabei'}</span>
        ) : (
          <span className="ll__readout">
            <span className="ll__band mono">{bandOf(value)}</span>
            <span className="ll__num mono">{value.toFixed(1)}</span>
          </span>
        )}
      </div>

      {note && <span className="ll__note">{note}</span>}

      <div
        className="ll__rail"
        role="img"
        aria-label={
          locked
            ? `${label}: henüz ölçülmedi`
            : `${label}: ${bandOf(value)}, ölçekte ${value.toFixed(1)}` +
              (previous !== undefined
                ? `, önceki ölçüm ${previous.toFixed(1)}`
                : '')
        }
      >
        {/* six band segments */}
        {BANDS.map((b, i) => (
          <span
            key={b}
            className="ll__seg"
            data-active={i === activeIndex || undefined}
            style={{ left: `${i * segment}%`, width: `${segment}%` }}
          />
        ))}

        {/* previous formal assessment */}
        {!locked && previous !== undefined && (
          <span
            className="ll__prev"
            style={{ left: `${pct(previous)}%` }}
            aria-hidden="true"
          />
        )}

        {/* current estimate */}
        {!locked && (
          <span
            className="ll__dot"
            style={{ left: `${left}%` }}
            aria-hidden="true"
          />
        )}
      </div>

      <div className="ll__scale" aria-hidden="true">
        {BANDS.map((b, i) => (
          <span
            key={b}
            className="ll__scalelabel mono"
            data-active={i === activeIndex || undefined}
          >
            {b}
          </span>
        ))}
      </div>
    </div>
  );
}
