'use client';

/**
 * MAX — ScoreBar (DESIGN-BRIEF.md §K3)
 *
 * A score bar that shows the target band for THIS user's level,
 * not a bare 0–100 fill.
 *
 * Why that matters: a B1 speaker seeing 68 on a 0–100 bar reads it
 * as "not 100" and gets demoralised. Seeing 68 sit inside a marked
 * B1 target zone of 55–75 reads as "on target". Being inside the
 * band is the goal; clearing the band is the level-up signal.
 *
 * Layers, back to front:
 *   1. track       — --surface-raised
 *   2. target band — the expected range for the user's level
 *   3. fill        — today's value
 *   4. avg tick    — 7-session rolling average
 *   5. value+delta — mono, tabular-nums, right aligned
 */

import type { ReactNode } from 'react';
import './ScoreBar.css';

export type ScoreBarVariant = 'score' | 'error';

export interface ScoreBarProps {
  /** Uppercase label, e.g. "FLUSS" or "ARTIKEL · GENUS" */
  label: string;
  /** Today's value, 0–100 */
  value: number;
  /** 7-session rolling average, 0–100. Omit to hide the tick. */
  rollingAvg?: number;
  /** Expected range for this user's level, e.g. [55, 75]. Omit to hide. */
  targetBand?: [number, number];
  /**
   * 'score' → --you  (this is about the user's ability)
   * 'error' → --max  (error categories; deliberately NOT red —
   *                   a mistake is a place to work, not a failure)
   */
  variant?: ScoreBarVariant;
  /** Raw count shown instead of the 0–100 value, e.g. "4×" */
  displayValue?: string;
  /** Hide the numeric column entirely */
  hideValue?: boolean;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

function formatDelta(value: number, avg: number): string | null {
  const d = Math.round(value - avg);
  if (d === 0) return '±0';
  // U+2212 minus sign, not a hyphen — aligns in tabular-nums
  return d > 0 ? `+${d}` : `\u2212${Math.abs(d)}`;
}

export function ScoreBar({
  label,
  value,
  rollingAvg,
  targetBand,
  variant = 'score',
  displayValue,
  hideValue = false,
}: ScoreBarProps) {
  const v = clamp(value);
  const delta = rollingAvg !== undefined ? formatDelta(v, rollingAvg) : null;

  const bandLeft = targetBand ? clamp(targetBand[0]) : 0;
  const bandWidth = targetBand ? clamp(targetBand[1]) - clamp(targetBand[0]) : 0;

  const inBand =
    targetBand !== undefined && v >= targetBand[0] && v <= targetBand[1];

  return (
    <div className="sb" data-variant={variant}>
      <span className="sb__label label">{label}</span>

      <div
        className="sb__rail"
        role="img"
        aria-label={
          `${label}: ${Math.round(v)}` +
          (rollingAvg !== undefined
            ? `, Schnitt letzte 7 Gespräche ${Math.round(rollingAvg)}`
            : '') +
          (targetBand
            ? `, Zielbereich ${targetBand[0]}–${targetBand[1]}, ${
                inBand ? 'im Zielbereich' : 'ausserhalb'
              }`
            : '')
        }
      >
        {targetBand && (
          <div
            className="sb__band"
            style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
          />
        )}

        <div className="sb__fill" style={{ width: `${v}%` }} />

        {rollingAvg !== undefined && (
          <div className="sb__tick" style={{ left: `${clamp(rollingAvg)}%` }} />
        )}
      </div>

      {!hideValue && (
        <div className="sb__nums">
          <span className="sb__value mono">
            {displayValue ?? Math.round(v)}
          </span>
          {delta && <span className="sb__delta mono">{delta}</span>}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------
   Grouping wrapper — gives the header row and consistent gaps.

     <ScoreBarGroup title="DEIN DEUTSCH HEUTE" columns={['HEUTE','Ø7']}>
       <ScoreBar ... />
     </ScoreBarGroup>
------------------------------------------------------------------- */

export function ScoreBarGroup({
  title,
  columns,
  children,
  footnote,
}: {
  title?: string;
  columns?: [string, string];
  children: ReactNode;
  footnote?: string;
}) {
  return (
    <section className="sbg">
      {(title || columns) && (
        <header className="sbg__head">
          {title && <span className="label">{title}</span>}
          {columns && (
            <span className="sbg__cols label">
              <span>{columns[0]}</span>
              <span>{columns[1]}</span>
            </span>
          )}
        </header>
      )}
      <div className="sbg__body">{children}</div>
      {footnote && <p className="sbg__foot">{footnote}</p>}
    </section>
  );
}
