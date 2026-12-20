/**
 * MAX — Font setup (MAX-DESIGN.md §7.5)
 *
 * Two roles, two families:
 *   display → Max's voice, UI copy, headlines
 *   data    → every number, label, timer, score
 *
 * The split IS the product thesis: machine precision for
 * measurement, human warmth for conversation.
 *
 * NOTE on the display face:
 * The spec's first choice is Uncut Sans, which is not on Google
 * Fonts. Instrument Sans is the guaranteed-available substitute
 * and is used here so this drops in with zero setup.
 * To switch to Uncut Sans later: put the woff2 files in
 * /public/fonts, swap to next/font/local, keep the same CSS
 * variable name — nothing else changes.
 *
 * Do NOT substitute Inter. It is the default of every app right
 * now and it is exactly what kills the "I made this" feeling.
 */

import { Instrument_Sans, Geist_Mono } from "next/font/google";

export const display = Instrument_Sans({
  subsets: ["latin", "latin-ext"], // ä ö ü + Turkish ı ş ğ ç — both needed (§7.2, §7.3)
  display: "swap",
  weight: ["400", "500", "700"], // only these three, §7.1
  variable: "--font-display",
  adjustFontFallback: true, // reduces CLS — critical on the 36px home display line
});

export const data = Geist_Mono({
  subsets: ["latin"],
  display: "swap",
  weight: ["400", "500"],
  variable: "--font-data",
});

export const fontVars = `${display.variable} ${data.variable}`;
