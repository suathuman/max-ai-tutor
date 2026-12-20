Read-only measurement (2026-11-21, audit items 1/3/17). Every DB call is GET/HEAD. Trees = `git archive <commit> supabase/functions/_shared | tar -x -C <dir>`.
  dump-q.ts <dir>/qs.json                      all exam_questions (text lookup for the analysis)
  olcum-bau.ts <tree> <dir>/m/<name>-<k>.json k/3   Lernen blocks + Prüfung directive per subtopic (3 shards)
  alt-eq.ts <baseTree> <kinds> - <newTree>     REGELN_EDGE_ALT directives byte comparison
  olcum-analiz.ts <dir>                        independent checks (token co-occurrence figure check, term-prefix concept fit, label scan) — does not import lern-auswahl
FK2 (2026-11-22): run olcum-bau with --no-config --no-lock from a copy outside the repo (no node_modules in a worktree).
  fk2-score.ts <dir> <tree> <libTree> <out.json>  foreign real block questions of m/<tree>-*.json + concept lexicon (GET) + FK2 score
  fk2-etiketten-2026-11-22.json                   hand labels (+ fit, ~ partial, - off-concept) of the 33 base rows the threshold was set on
  fk2-vergleich.py <dir>                          base vs neu: foreign count, questionless blocks, every changed block question
FK3 (2026-11-22): comparative fit, veto / rescue around FK2 (lern-auswahl.ts fachLexikon / fk3Vergleich / passtKonzeptFremd3).
  fk3-dump.ts <fk2Dir> <libTree> <out.json>        stored concept lexicons + labelled row texts (GET) for the offline search
  fk3-tune-basis.py, fk3-tune.py                   parameter search on the 33 labelled foreign rows (FK3_DIR=<dir with fk2/ fk3/>)
       NOTE: the search treats an own-subtopic row without sibling concepts as ref 0; the library falls back to the whole subject —
       fk3-score.ts (library) is the authoritative holdout figure.
  fk3-score.ts <libTree> <qs.json> <rows.json> <out.json> [--eigen]   library FK3 on fk2-score.ts rows (--eigen: holdout)
  fk3-holdout-etiketten-2026-11-22.json            hand labels of the 48 own-subtopic holdout rows (index = base-eigen-score order)
  fk3-vergleich.py <dir> <qs.json> <fk2-labels> <fk3-labels> [vor nach]   before/after: foreign count, questionless, changes, labels
  fk3-etiketten-2026-11-22.json  label of the one foreign row first seen unlabelled (math-geo-01/1, ~)
