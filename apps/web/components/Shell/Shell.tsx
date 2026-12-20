// MAX-DESIGN.md §6.7 — the app shell. Fixes 7 of the 12 SERT KAPI issues
// (§0.3) by itself: bounded viewport, fixed chrome/dock + single scrolling
// stage, one grid line, a vertical-space ceiling instead of space-between
// void, and removal of document artifacts (selectable UI text, tap
// highlight, pull-to-refresh).
//
// Mobile: full-bleed (100dvw x 100dvh), frame invisible.
// Desktop (>=60rem): 402x874 device frame, centered on --backdrop.
// Same markup, same code path — no separate desktop layout (§6.7.1).
import type { ReactNode } from "react";
import "./Shell.css";

export interface ShellProps {
  /** Top row: contextual label left, secondary action right. Never scrolls. */
  chrome?: ReactNode;
  /** The only scrolling region. */
  children: ReactNode;
  /** Primary action cluster. Fixed, always thumb-reachable. */
  dock?: ReactNode;
  /** 'anchored' -> content sits at the bottom of the stage (home screen).
   *  'flow'     -> content flows from the top (reports, settings). */
  stage?: "anchored" | "flow";
  /** 'call' vertically centers the stage (globals.css) — the Trace is the
   *  only content on that screen. Kullanıcı kararı (2026-07-30): no longer
   *  changes color; the Espresso dark face was removed from tokens.css. */
  surface?: "default" | "call";
}

export function Shell({ chrome, children, dock, stage = "flow", surface = "default" }: ShellProps) {
  return (
    <div className="viewport">
      <div className="frame" data-surface={surface === "call" ? "call" : undefined}>
        <div className="shell">
          {chrome && <header className="chrome">{chrome}</header>}
          <main className={`stage stage--${stage}`}>{children}</main>
          {dock && <div className="dock">{dock}</div>}
        </div>
      </div>
    </div>
  );
}
