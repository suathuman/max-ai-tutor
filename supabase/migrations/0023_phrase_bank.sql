-- "Kalıp bankası" — srs_items.item_type='phrase' zaten enum'da vardı,
-- origin plain text (enum değil). Tek eksik: bir kalıbın kaç FARKLI
-- konu bağlamında üretildiğini izleyen kolon (bkz. session-end).
alter table srs_items
  add column distinct_contexts jsonb not null default '[]'::jsonb;
