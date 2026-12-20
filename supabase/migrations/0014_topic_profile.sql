-- Source: MAX-GELISTIRME.md §7.8 "Konu tavanı haritası" — kolon seti
-- planın önerdiğiyle aynı, ama depth_score hesaplaması BASİTLEŞTİRİLDİ:
-- planın istediği mean_mlr/mean_clause/mean_cefr/gap_rate formülü gerçek
-- bir dilbilimsel metrik motoru gerektiriyor (Faz 2'nin turns-seviyesi
-- analizi, bu projede henüz yok). Bunun yerine depth_score, o konunun
-- geçtiği seansların GERÇEK holistik skorlarının (sessions.scores)
-- ortalaması — daha kaba ama uydurma değil. mean_mlr/mean_clause/mean_cefr/
-- gap_rate kolonları ileride gerçek motor kurulduğunda doldurulmak üzere
-- nullable bırakıldı.
create table topic_profile (
  user_id       uuid not null references profiles(id) on delete cascade,
  topic         text not null,
  session_count int not null default 0,
  total_words   int not null default 0,

  mean_mlr      numeric(6,2),
  mean_clause   numeric(4,3),
  mean_cefr     numeric(4,2),
  gap_rate      numeric(5,2),

  depth_score   numeric(5,2),
  last_seen     timestamptz,
  primary key (user_id, topic)
);

alter table topic_profile enable row level security;
create policy "own rows" on topic_profile
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
