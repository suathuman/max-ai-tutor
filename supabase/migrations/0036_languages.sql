-- SPRACHEN.md §4 (2026-08-04) — çok dilli sistem, hepsi additive.
--
-- Uzlaştırma notu (bu migration yazılmadan ÖNCE gerçek şemaya bakıldı):
-- `profiles.native_language` VE `profiles.target_language` zaten VARDI
-- (F3 çalışmasından, sırasıyla `text not null default 'tr'` ve
-- `text not null default 'de'` — SPRACHEN.md'nin istediğiyle birebir
-- aynı). `add column if not exists` bu ikisi için gerçek bir no-op.
-- Ama `target_language` üzerinde CHECK kısıtı hiç yoktu (sütun zaten
-- var olduğu için `add column if not exists ... check (...)` klozunun
-- check kısmı hiç çalışmaz) — o yüzden aşağıda ayrı bir
-- `add constraint if not exists` ile ekleniyor.

-- ── Desteklenen diller — koda gömme, tablodan oku ─────────────
create table if not exists supported_languages (
  code           text primary key,
  name_native    text not null,
  name_de        text not null,
  kind           text not null check (kind in ('native','target','both')),
  tier           int  not null default 2,
  script         text not null default 'latin',
  rtl            boolean not null default false,
  active         boolean not null default true,
  coming_soon    boolean not null default false,
  sort_order     int  not null default 0
);

alter table supported_languages enable row level security;

drop policy if exists "read languages" on supported_languages;
create policy "read languages" on supported_languages for select using (true);

-- ── Profil kolonları — DEFAULT'lu, mevcut satır bozulmuyor ────
alter table profiles
  add column if not exists native_language text not null default 'tr',
  add column if not exists ui_language     text not null default 'tr',
  add column if not exists target_language text not null default 'de',
  add column if not exists dialect_measurement text not null default 'as_is'
      check (dialect_measurement in ('as_is','counts_only','off'));

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'profiles'::regclass
      and conname = 'profiles_target_language_check'
  ) then
    alter table profiles
      add constraint profiles_target_language_check
      check (target_language in ('de','de-CH','fr','en'));
  end if;
end $$;

-- ── Kilitli dile ilgi — talep verisi ─────────────────────────
create table if not exists language_interest (
  user_id     uuid not null references profiles(id) on delete cascade,
  language    text not null,
  clicked_at  timestamptz not null default now(),
  primary key (user_id, language)
);

alter table language_interest enable row level security;

drop policy if exists "own interest" on language_interest;
create policy "own interest" on language_interest
  for all using (user_id = auth.uid());

-- ── Hata sınıflarına hedef dil boyutu ────────────────────────
alter table error_classes
  add column if not exists target_language text not null default 'de';

alter table error_class_weights
  add column if not exists target_language text not null default 'de';

-- Mevcut birincil anahtarı genişletmek YERİNE yeni benzersiz indeks
-- (error_class_weights_pkey = (class_code, native_language) — dokunulmuyor).
create unique index if not exists ecw_unique
  on error_class_weights (class_code, native_language, target_language);

-- ── Seed — desteklenen diller ─────────────────────────────────
insert into supported_languages
  (code, name_native, name_de, kind, tier, script, rtl, coming_soon, sort_order)
values
  -- Öğrenilen diller
  ('de',    'Deutsch',        'Deutsch',          'both',   1, 'latin', false, false,  0),
  ('de-CH', 'Schwiizerdütsch','Schweizerdeutsch', 'target', 1, 'latin', false, false,  1),
  ('fr',    'Français',       'Französisch',      'both',   2, 'latin', false, true,   2),
  ('en',    'English',        'Englisch',         'both',   1, 'latin', false, true,   3),

  -- Ana diller · Kademe A
  ('tr', 'Türkçe',     'Türkisch',   'native', 1, 'latin',    false, false, 10),
  ('sq', 'Shqip',      'Albanisch',  'native', 1, 'latin',    false, false, 11),
  ('uk', 'Українська', 'Ukrainisch', 'native', 1, 'cyrillic', false, false, 12),
  ('es', 'Español',    'Spanisch',   'native', 1, 'latin',    false, false, 13),
  ('it', 'Italiano',   'Italienisch','native', 1, 'latin',    false, false, 14),

  -- Ana diller · Kademe B
  ('pt', 'Português',  'Portugiesisch','native', 2, 'latin',   false, false, 20),
  ('sh', 'Srpski · Hrvatski · Bosanski', 'BKS','native', 2, 'latin', false, false, 21),
  ('ar', 'العربية',     'Arabisch',   'native', 2, 'arabic',   true,  false, 22),
  ('ru', 'Русский',    'Russisch',    'native', 2, 'cyrillic', false, false, 23),
  ('pl', 'Polski',     'Polnisch',    'native', 2, 'latin',    false, false, 24),
  ('ro', 'Română',     'Rumänisch',   'native', 2, 'latin',    false, false, 25),
  ('ta', 'தமிழ்',       'Tamilisch',   'native', 2, 'tamil',    false, false, 26),
  ('fa', 'فارسی · دری', 'Persisch',    'native', 2, 'arabic',   true,  false, 27),
  ('ti', 'ትግርኛ',       'Tigrinya',    'native', 2, 'geez',     false, false, 28),
  ('vi', 'Tiếng Việt', 'Vietnamesisch','native',2, 'latin',    false, false, 29),
  ('ku', 'Kurmancî',   'Kurdisch',    'native', 2, 'latin',    false, false, 30),
  ('el', 'Ελληνικά',   'Griechisch',  'native', 2, 'greek',    false, false, 31),
  ('other','…',        'Andere',      'native', 2, 'latin',    false, false, 99)
on conflict (code) do nothing;
