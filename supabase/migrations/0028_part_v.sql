-- PART V (2026-08-02, kanka-senle-bir-proje-reflective-bengio.md) — Öneri
-- 1'in III'e bağımlı olmayan kalanı.

-- V1 "Eski/yeni kayıt kıyası" — transcribe-turns bir chunk'ı ayrı,
-- 7 günlük purge'ün dokunmadığı session-highlights bucket'ına kopyalayınca
-- bu alan işaretlenir.
alter table sessions add column highlight_audio_key text;

-- V3 "Transkript araması" — realtime_transcript jsonb bir STRING olarak
-- saklanıyor (session-end'in body.realtimeTranscript'i doğrudan yazması),
-- bu yüzden #>>'{}' ile düz metne çevrilip to_tsvector'a veriliyor (jsonb'nin
-- kendi metnini değil, içindeki gerçek string'i indeksler — aksi halde
-- tırnak/kaçış karakterleri de indekslenirdi). 'german' config bu projede
-- gerçekten var (canlı DB'de doğrulandı, 2026-08-02) — plandaki 'simple'
-- fallback'e gerek kalmadı.
alter table sessions add column transcript_tsv tsvector
  generated always as (
    to_tsvector('german', coalesce(realtime_transcript #>> '{}', ''))
  ) stored;
create index sessions_transcript_tsv_idx on sessions using gin (transcript_tsv);
