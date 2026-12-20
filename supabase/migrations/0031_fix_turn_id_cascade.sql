-- KRİTİK DÜZELTME (2026-08-03, gerçek testte bulundu): error_instances.turn_id
-- ve lexical_gaps.turn_id "ON DELETE CASCADE" idi. transcribe-measure her
-- işlemede (idempotency için) o seansın turns satırlarını SİLİP yeniden
-- yazıyor — bu CASCADE, önceki bir çalıştırmada bir turn'e eşlenmiş GERÇEK
-- hata/boşluk kayıtlarını (kullanıcının raporunda gösterilen "Bugünün 3
-- Şeyi" gibi) sessizce ve KALICI olarak SİLİYORDU. Doğrusu SET NULL —
-- turn eşlemesi kaybolur (yeniden kurulabilir), ama asıl hata/boşluk kaydı
-- KALIR.
alter table error_instances drop constraint error_instances_turn_id_fkey;
alter table error_instances add constraint error_instances_turn_id_fkey
  foreign key (turn_id) references turns(id) on delete set null;

alter table lexical_gaps drop constraint lexical_gaps_turn_id_fkey;
alter table lexical_gaps add constraint lexical_gaps_turn_id_fkey
  foreign key (turn_id) references turns(id) on delete set null;
