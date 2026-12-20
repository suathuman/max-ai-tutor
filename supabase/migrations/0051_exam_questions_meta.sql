-- 0051 — Üretilmiş / realitätsnah sınav soruları için meta (2026-10-20).
-- Suat: «gerçek sorularla aynı yapı, karmaşıklık ve zorlukta sorular üret; hocalar konuları birleştirip çok çeşitli soruyor».
-- uzh-prep 446 konu × 3 soru üretir (kern / transfer / verknuepfung) + gerçek Matura görevlerinden «realitaetsnah» uyarlamalar.
-- meta: {"typ": "kern"|"transfer"|"verknuepfung", "verknuepft": ["<subtopic_id>", …], "zeichnen": true|false}
-- Yalnız EKLEME; var olan satırlar meta='{}' alır. source değerleri: 'generiert', 'realitaetsnah' (KEINE Originalfrage).
alter table exam_questions add column if not exists meta jsonb not null default '{}'::jsonb;
