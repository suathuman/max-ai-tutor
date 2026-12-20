Read-only measurement for the 2026-11-22 alignment audit (GET/HEAD only, deployed edge not called). Trees = `git archive <commit>
supabase/functions/_shared | tar -x -C <dir>`; run from a copy outside the repo with --no-config --no-lock.
  bau.ts <tree> <out.json> k/6        Lernen blocks, Prüfung + Gesamt list lines, Vertiefung screen material per subtopic (200)
  analiz.ts <dir>                     independent checks (does not import lern-auswahl): figure co-occurrence, MC regex, term fit
  probe-bw2b.ts <qs.json>             rows BW2 newly marks not askable (pool from exam_questions)
  probe-le.ts <qs.json>               raw cozum JSON rows + solutions contradicting their task
  fa-liste.ts <qs.json> <out.json>    FA proposal list in uzh-prep sbfi-soru-temiz shape (not written to uzh-prep)
Result 2026-11-22, base = main 1bf88f1, neu = d7877ad (REGELN_EDGE), 200 subtopics, 306 blocks, 0 build errors:
  helper list items 1473 -> 977; MC 19 -> 0; figure (independent, noisy) 138 -> 25; foreign real task without term fit 310 -> 0
  blocks with a list 306 -> 305 (1 emptied, vert); questionless blocks 0 -> 0; Prüfung list 1509 -> 1507, Gesamt 1717 -> 1717
  «Erwartete Punkte: {"soru"…» 93 -> 0; Vertiefung screen material 0/39 -> 38/39 (vert-gd-06: no fall in theme gd)
  alt-eq.ts (lernen,pruefung,vertiefung,lernprobe,gesamt,werkprova): 492/492 ALT directives byte-identical; sessions 193 -> 193
