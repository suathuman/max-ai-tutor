/**
 * MAX — Font setup (DESIGN-BRIEF.md §C3)
 *
 * Two roles, two families:
 *   sans → Max's voice, UI copy, headlines
 *   mono → every number, label, timer, score
 *
 * The split IS the product thesis: machine precision for
 * measurement, human warmth for conversation.
 *
 * NOTE on the display face:
 * The brief's first choice is Uncut Sans, which is not on Google
 * Fonts. Instrument Sans is the guaranteed-available substitute
 * and is used here so this drops in with zero setup.
 * To switch to Uncut Sans later: put the woff2 files in
 * /public/fonts, swap to next/font/local, keep the same CSS
 * variable name — nothing else changes.
 *
 * Do NOT substitute Inter. It is the default of every app right
 * now and it is exactly what kills the "I made this" feeling.
 */

import { Instrument_Sans, Geist_Mono } from 'next/font/google';

export const sans = Instrument_Sans({
  subsets: ['latin', 'latin-ext'], // latin-ext: ä ö ü ß + Turkish ı ş ğ
  display: 'swap',
  weight: ['400', '500', '700'],   // only these three, §C3
  variable: '--font-instrument-sans',
});

export const mono = Geist_Mono({
  subsets: ['latin'],
  display: 'swap',
  weight: ['400', '500'],
  variable: '--font-geist-mono',
});

export const fontVars = `${sans.variable} ${mono.variable}`;

/* ------------------------------------------------------------------
   app/layout.tsx:

     import { fontVars } from '@/lib/fonts';
     import '@/styles/tokens.css';

     export default function RootLayout({ children }) {
       return (
         <html lang="tr" className={fontVars}>
           <body>{children}</body>
         </html>
       );
     }

   If Geist_Mono is unavailable in your next/font version, swap to
   IBM_Plex_Mono and keep the variable name --font-geist-mono so no
   CSS has to change.
------------------------------------------------------------------- */
