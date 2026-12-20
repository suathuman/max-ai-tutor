-- FUNDAMENT.md §7 (2026-08-03) — ürün analitiği + sağlık göstergesi.
-- Bazı §7.4 sağlık metrikleri PostHog'a bağımlı olmadan, doğrudan gerçek
-- DB'den hesaplanabilsin diye (kullanıcının kendi kuralı: gerçek anahtarlar
-- gelene kadar bile dürüst, çalışan bir temel olsun) üç yeni kolon.

alter table sessions
  add column mandatory_callback_issued boolean not null default false,
  add column guard_violation_count int not null default 0,
  add column report_first_opened_at timestamptz;

comment on column sessions.mandatory_callback_issued is
  'FUNDAMENT.md §4/§7.3 "callback_delivered" göstergesi — session-start bu seans için zorunlu geri dönüş direktifi ÜRETTİĞİNDE true. Not: modelin bunu GERÇEKTEN söylediğini doğrulamıyor, sadece direktifin verildiğini.';
comment on column sessions.guard_violation_count is
  'FUNDAMENT.md §7.3 "guard_violation" göstergesi — session-end, Max''ın gerçek konuşma satırlarını yasaklı kalıplar için (bkz. _shared/guard-scan.ts) taradıktan sonra yazar.';
comment on column sessions.report_first_opened_at is
  'FUNDAMENT.md §7.3/§7.4 "report_opened" / "Rapor açma oranı" göstergesi — /reports/[id] ilk kez açıldığında (idempotent) yazılır.';
