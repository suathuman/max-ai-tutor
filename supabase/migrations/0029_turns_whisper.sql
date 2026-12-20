-- TURNS-WHISPER.md (2026-08-02/03) — Groq Whisper entegrasyonu ve gerçek
-- metrik motorunun daha sağlam bir mimariyle yeniden kurulması. PART III'ün
-- (transcribe-turns) yerini alıyor: ayrı bir job_queue, segment-bazlı güven +
-- çapraz doğrulama maskeleme, söylem belirteci/tereddüt/L1 ayrımı, POS-lite
-- duraklama haritası, gerçek BANDS/SCORE_WEIGHTS tabanlı skorlama
-- (llm_impression ile ayrıştırılmış), scoring_version ile trend bütünlüğü.
--
-- "Hiçbir mevcut davranış değişmiyor" ilkesi (§0, TURNS-WHISPER.md) —
-- sohbet akışı, prompt'lar, /call ekranı, session-end'in mevcut LLM analizi
-- aynen kalıyor. Bu tamamen ek bir katman.

-- 1. job_queue — ZATEN VARDI (Faz 1 şema-öncelikli migration, MAX-GELISTIRME
-- §10.3, hiç kullanılmamış — 0 satır). Eksik olan `locked_at`/`completed_at`
-- kolonları ve idempotency index'i ekleniyor.
alter table job_queue
  add column if not exists locked_at timestamptz,
  add column if not exists completed_at timestamptz,
  add constraint job_queue_status_check check (status in ('pending', 'running', 'done', 'failed'));
-- Aynı seans için iki iş oluşmasını ENGELLER (idempotency).
create unique index job_queue_unique_pending on job_queue (job_type, (payload->>'sessionId'))
  where status in ('pending', 'running');
alter table job_queue enable row level security;
-- Politika yok — yalnız service_role (RLS'i bypass eder) erişir, kullanıcı hiç erişmez.

-- 2. turns — eksik kolonlar (§2.2).
alter table turns
  add column if not exists persona text,
  add column if not exists source text not null default 'whisper',
  add column if not exists segment_conf numeric(4, 3),
  add column if not exists discourse_marker_count int not null default 0,
  add column if not exists hesitation_count int not null default 0,
  add column if not exists l1_filler_count int not null default 0;
comment on column turns.source is '''whisper'' (kullanıcı, Groq) | ''realtime'' (Max, Gemini Live outputTranscription)';
comment on column turns.filler_count is 'Geriye uyum için korunuyor — artık hesitation_count + l1_filler_count toplamı olarak yazılıyor (discourse_marker_count HARİÇ, o akıcılık işareti, ceza değil).';

-- 3. sessions — ölçüm durumu ve sürüm (§2.3).
--
-- analysis_status (migration 0027, dünkü PART III) measurement_status ile
-- DEĞİŞTİRİLİYOR — daha zengin durum kümesi (skipped dahil) ve bu belgenin
-- kendi adlandırmasıyla tutarlı. Bu kolon dünkü PART III'te eklendi ve
-- session-end/transcribe-turns dışında hiçbir yerde kullanılmıyor (kontrol
-- edildi) — güvenle taşınabilir, iki paralel alan tutmaya gerek yok.
alter table sessions add column measurement_status text not null default 'pending'
  check (measurement_status in ('pending', 'running', 'complete', 'failed', 'skipped'));
update sessions set measurement_status = case
  when analysis_status is null then 'skipped'
  when analysis_status = 'complete' then 'complete'
  when analysis_status = 'failed' then 'failed'
  else 'pending'
end;
alter table sessions drop column analysis_status;

alter table sessions
  add column measurement_error text,
  add column scoring_version int not null default 1,
  add column asr_masked_ratio numeric(4, 3),
  add column recording_started_at timestamptz,
  add column llm_impression jsonb;
comment on column sessions.scoring_version is '1 = LLM holistik (eski/varsayılan), 2 = gerçek metrik motoru (BANDS/SCORE_WEIGHTS). /progress trend grafiğinde bu sınırda kesikli çizgi gösterilir — sessizce birleştirilmez.';
comment on column sessions.llm_impression is 'session-end''in LLM holistik yargısı (eski sessions.scores''un taşındığı yer) — formülün göremediği şeyleri (bağlam uygunluğu, doğallık) yakalıyor, ama barlar/trend artık scores''tan (gerçek metrik) geliyor.';
comment on column sessions.recording_started_at is 'MediaRecorder.start() çağrısının hemen ardından Date.now() — Whisper''in kayıt-göreli zaman damgalarını epoch''a hizalamak için KRİTİK (latency_ms hesap edilemez yoksa).';

-- 4. pause_profile — YENİ (§2.4). Duraklama haritası: hangi kelime
-- türünden önce takılıyorsun. Her seans işlendiğinde o seansın satırları
-- silinip yeniden yazılıyor (transcribe-measure'ın kendi idempotency deseni).
create table pause_profile (
  user_id uuid not null references profiles(id) on delete cascade,
  session_id uuid not null references sessions(id) on delete cascade,
  before_pos text not null,
  pause_count int not null,
  mean_pause_ms numeric(8, 2) not null,
  max_pause_ms int not null,
  primary key (user_id, session_id, before_pos)
);
create index pause_profile_user_pos_idx on pause_profile (user_id, before_pos);

-- 5. lexical_gaps — ses oynatma zaman damgaları (§8). turn_id ZATEN VARDI
-- (MAX.md §7.2'nin orijinal şeması, migration'da kontrol edildi) — burada
-- yalnız yeni iki kolon ekleniyor.
alter table lexical_gaps
  add column if not exists audio_start_ms int,
  add column if not exists audio_end_ms int;
