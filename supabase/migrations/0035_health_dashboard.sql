-- FUNDAMENT.md §7.4 (2026-08-03) — sağlık göstergesi paneli, gerçek DB'den
-- hesaplanabilsin diye (PostHog'a bağımlı olmayan iki ek gösterge:
-- "konuşma payı" ve "relay başarı oranı" — ikisi de öncesinde yalnız
-- ekranda anlık gösterilip hiç kalıcı yazılmıyordu).
alter table sessions
  add column talk_ratio_pct numeric(5, 2);

comment on column sessions.talk_ratio_pct is
  'FUNDAMENT.md §7.4 "Konuşma payı" göstergesi — tüm seansın gerçek RMS örneklerinden (call/page.tsx), kullanıcının payı yüzde olarak.';
