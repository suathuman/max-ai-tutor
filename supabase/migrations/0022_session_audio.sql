-- "Ses kaydı + raporda dinleme" — Storage'daki chunk'ların yaşam döngüsünü
-- her seansta Storage'a sorgu atmadan takip etmek için tek kolon.
alter table sessions
  add column audio_deleted_at timestamptz;
