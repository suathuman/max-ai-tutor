-- Kullanıcı isteği (2026-09-06): "Fransızca/İngilizcede de hedef
-- olabildiğince hızlı gelişmemiz olsun."
--
-- Hız takip edilemiyorsa hedef değil temennidir. Seviye şu ana kadar
-- yalnız ELLE yükseliyordu (pnpm lang:level) ve kullanıcı ne zaman hazır
-- olduğunu bilemiyordu. Koç raporu artık her A1/A2 seansında "bir üst
-- seviyeye hazır mı" değerlendirmesi yapıyor; burada saklanıyor ve
-- `pnpm lang:level` bunu gösteriyor.
--
-- OTOMATİK yükseltme bilerek YOK: tek bir iyi sohbet seviye atlatmaz ve
-- erken atlanan seviye öğrenciyi hızlandırmaz, susturur. Karar kullanıcıda
-- kalıyor, sinyal ona yardım ediyor.

alter table grammar_reports
  add column level_ready boolean,
  add column level_note text;
