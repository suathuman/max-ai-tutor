# SPRACHEN — çok dilli sistem

**Claude Code implementasyon görevi**
Tarih: 2026-08-04 · Tek kullanıcı sürümü, deploy hazırlığı

---

## 0. MUTLAK KURAL — mevcut oturum korunuyor

> **Kullanıcı günlerdir Max ile Schweizerdeutsch konuşuyor. Hafızası,
> açık döngüleri, seans geçmişi ve konuşma deneyimi HİÇBİR ŞEKİLDE
> değişmeyecek.**
>
> Bu görev tamamen **ek katman.** Bir işlem mevcut veriye veya sohbet
> davranışına dokunuyorsa **yapma** ve dur.

### 0.1 Neden korunuyor — mimari gerekçe

Hafıza ve geçmiş şu tablolarda:

```
memories           Mia, Anna, kediler, iş arama — her şey
open_loops         "libs'ten cevap bekliyor"
sessions           tüm seans geçmişi
turns              konuşma dökümleri
error_profile      hata geçmişi
srs_items          kelime bankası
max_life_events    Max'ın hayatı
lexical_gaps       söyleyemedikleri
topic_profile      konu derinliği
```

**Bu görevde bu tabloların hiçbirine yazma, silme veya değiştirme yok.**
Yalnızca `profiles`'a üç yeni kolon ekleniyor ve iki yeni tablo
oluşturuluyor.

### 0.2 BUGÜN — kod yazmadan önce

```bash
# 1. TAM YEDEK — Supabase free tier'da otomatik yedek YOK
mkdir -p ~/max-backups
supabase db dump --project-ref YOUR_PROJECT_REF \
  -f ~/max-backups/max-$(date +%Y%m%d)-pre-i18n.sql

# 2. YEDEĞİ DOĞRULA — boş dosya en kötü senaryo
ls -lh ~/max-backups/
grep -c "INSERT INTO" ~/max-backups/max-*-pre-i18n.sql
grep -c "memories" ~/max-backups/max-*-pre-i18n.sql
# Her ikisi de 0'dan büyük olmalı

# 3. ÇALIŞAN HALİ ETİKETLE
git add -A && git commit -m "checkpoint: i18n öncesi çalışan hal"
git tag -a stable-pre-i18n -m "hafıza, Mundart sohbeti, tüm veri sağlam"
git push && git push --tags

# 4. Yedeği repo DIŞINDA tut — kişisel konuşma verisi var
echo "max-backups/" >> ~/.gitignore_global
```

⚠ **Adım 2 atlanmaz.** Yedek almak yetmez, içinde veri olduğunu görmek
gerekir. Boş bir yedek dosyası, yedek olmadığını fark etmemekten kötüdür.

### 0.3 Migration kuralı — bu görevde geçerli

```
YASAK
  ✗ DROP TABLE
  ✗ DROP COLUMN
  ✗ ALTER COLUMN ... TYPE
  ✗ RENAME
  ✗ DELETE / TRUNCATE
  ✗ UPDATE (tek istisna §5, kullanıcının kendi satırı)

İZİN VERİLEN
  ✓ CREATE TABLE
  ✓ ADD COLUMN ... NOT NULL DEFAULT ...
  ✓ CREATE INDEX
  ✓ INSERT (seed)
```

`ADD COLUMN ... DEFAULT` mevcut satırları bozmuyor — hepsi varsayılan
değeri alıyor ve başka hiçbir şey değişmiyor.

### 0.4 Her migration'dan sonra — doğrulama

```sql
-- Sayılar ÖNCEKİYLE AYNI olmalı
select
  (select count(*) from memories        where user_id = '<uid>') as hafiza,
  (select count(*) from sessions        where user_id = '<uid>') as seans,
  (select count(*) from open_loops      where user_id = '<uid>') as acik_dongu,
  (select count(*) from srs_items       where user_id = '<uid>') as kelime,
  (select count(*) from error_instances where user_id = '<uid>') as hata,
  (select count(*) from max_life_events where user_id = '<uid>') as olay;
```

Migration öncesi bu sorguyu çalıştır, sonucu bir yere yaz. Sonrasında
tekrar çalıştır. **Herhangi bir sayı düşerse dur ve geri al.**

### 0.5 Geri alma

```bash
# Kod
git checkout stable-pre-i18n

# Veritabanı (yalnız felaket durumunda)
psql "<direct connection string>" < ~/max-backups/max-<tarih>-pre-i18n.sql

# Tek bir migration'ı geri al
supabase migration repair --status reverted <version>
```

`DESIGN-NOTES.md`'ye bu üç komutu yaz. Panik anında hatırlamak zor olur.

### 0.6 Son test — her aşamada

```
[ ] GERÇEK BİR SEANS YAP
    · Max seni tanıyor mu (isim, Mia, iş arama)
    · Açık döngülerden birine değindi mi
    · Schweizerdeutsch konuşuyor mu
    · Rapor geldi mi

Hiçbir fark hissetmiyorsan iş doğru yapılmış.
Bir fark varsa DUR.
```

---

## 1. DİL MİMARİSİ — üç ayrı ayar

Karıştırılması en kolay yer burası. Üç bağımsız ayar var:

| # | Ayar | Ne yapıyor | Kolon |
|---|---|---|---|
| 1 | **Ana dil** | Hata sistemini kalibre ediyor, tanışma sohbeti bu dilde | `native_language` |
| 2 | **Arayüz dili** | Butonlar, raporlar, ayarlar | `ui_language` |
| 3 | **Öğrenilen dil** | Max'ın konuştuğu dil | `target_language` |

**Neden ayrı:** Türk biri ana dili Türkçe seçebilir ama arayüzü Almanca
isteyebilir — çünkü her yerde Almanca görmek de pratik. Ana dili Almanca
olan biri Schweizerdeutsch öğrenebilir.

Varsayılan: `ui_language = native_language`. Kullanıcı ayarlardan
değiştirebilir.

---

## 2. ÖĞRENİLEN DİLLER

### 2.1 Dört seçenek

```sql
target_language check in ('de', 'de-CH', 'fr', 'en')
```

| Kod | Etiket | Durum | Açıklama |
|---|---|---|---|
| `de` | Deutsch | ✓ aktif | Hochdeutsch. Tam ölçüm. |
| `de-CH` | Schweizerdeutsch | ✓ aktif | **İkisi de Mundart konuşuyor.** |
| `fr` | Français | `bald` | Kilitli, tıklama sayılıyor |
| `en` | English | `bald` | Kilitli, tıklama sayılıyor |

### 2.2 `de-CH` — karar netleşti

`MAX-DIALEKT.md`'de asimetrik bir yapı önerilmişti (Max Mundart, kullanıcı
Hochdeutsch). **Bu karar geri alındı.**

```
ESKİ    Max Mundart · kullanıcı Hochdeutsch
YENİ    Max Mundart · kullanıcı Mundart        ← mevcut çalışan davranış
```

Gerekçe: kullanıcı zaten Mundart konuşuyor ve sistem kaliteli çalışıyor.
Asimetrik yapı yeni başlayanlar için tasarlanmıştı, ama şu anki gerçek
kullanım bunu gerektirmiyor.

**Mevcut prompt davranışı değişmiyor.** `MAX-DIALEKT.md`'deki L1b
Züridütsch bloğundan yalnız şu kısım kaldırılıyor:

```
"Er antwortet auf Hochdeutsch — das isch VOLL okay"
"Verlang NIE, dass er Mundart redt."
```

Yerine:

```markdown
Er redt au Mundart. Das isch guet — lueg ihm nöd uf d Finger.

Wenn er es Wort nöd findet, gib's em uf Mundart, beiläufig.
Korrigier sini Mundart NÖD — nöd emal mit Recast. Mundart hät kei
Standard und kei richtig oder falsch für en Lernende.

Wenn er vo sich us uf Hochdütsch wächslet: gang mit, kei Bemerkig.
```

⚠ **Bu prompt değişikliği `SPRINT-C.md` §C0'daki güvenlik ağı kurulmadan
yapılmaz.** Prompt diff aracı ve altın seans olmadan Max'ın davranışına
dokunma.

> **İleride:** yeni kullanıcılar için asimetrik mod (`de-CH-passiv`)
> gerekebilir — A2 seviyesindeki biri Mundart konuşamaz. Şema enum'u
> genişletmeye açık, ama şimdi eklenmiyor.

### 2.3 Mundart ölçüm dürüstlüğü ⚠

`MAX-DIALEKT.md` §V1'deki hesap hâlâ geçerli:

```
ASR                Whisper Mundart'ı yaklaşık Hochdeutsch'e "çeviriyor"
Hata taksonomisi   Präteritum yok, Genitiv yok, Kasus farklı birleşiyor
Telaffuz           de-CH fonem modeli yok
Yazım              standart ortografi yok — "doğru" tanımsız
```

Yani `de-CH` modunda:

```
✓ Sohbet mükemmel        — kullanıcı zaten görüyor
✓ Hafıza, devamlılık     — normal çalışıyor
✓ Süre, kelime, konuşma payı — sayım, güvenilir
✗ Gramer skoru           — anlamlı değil
✗ Hata defteri           — güvenilir değil
✗ Telaffuz               — ölçülemiyor
```

#### ⚠ Ama kullanıcının mevcut deneyimi değişmiyor

Kullanıcı şu an rapor alıyor ve skor görüyor. **Bunu aniden kaldırmak
§0'daki kuralı ihlal eder.**

Çözüm — ayar olarak ekle, kullanıcı karar versin:

```sql
alter table profiles
  add column dialect_measurement text not null default 'as_is'
      check (dialect_measurement in ('as_is','counts_only','off'));
```

```
as_is        mevcut davranış — hiçbir şey değişmiyor    ← KULLANICININ VARSAYILANI
counts_only  süre, kelime, konuşma payı gösterilir
             gramer/telaffuz skoru gizlenir
off          rapor yok, sadece sohbet

YENİ kullanıcılar için varsayılan: counts_only
```

Ve `/settings`'te tek satır açıklama:

```
Mundart ölçümü
Schweizerdeutsch'ün standart yazımı olmadığı için gramer
ölçümü güvenilir değil. Nasıl görmek istersin?
```

Kullanıcı `counts_only`'a geçmek isterse geçer. Ama **biz onun adına
karar vermiyoruz.**

### 2.4 `fr` ve `en` — kilitli

```
Etiket: "bald"    ✓ esnek, tarih vermiyor
        "März 2027"  ✗ tutmazsan güven kaybı
```

Tıklama `language_interest` tablosuna yazılıyor. Üç ay sonra hangisinin
önce yapılacağını **veri söyleyecek**, tahmin değil.

Kilitli seçeneğe dokununca:

```
Français — bald

Wir bauen gerade eine Sprache nach der anderen richtig,
statt fünf halb. Sag Bescheid, wenn du Französisch willst —
wir zählen mit.

[ Ich will Französisch ]
```

Buton `language_interest`'e yazıyor. Kullanıcı sesini duyurmuş oluyor,
biz veri topluyoruz.

---

## 3. ANA DİLLER — 20 seçenek

### 3.1 Liste

İsviçre'deki göçmen nüfusuna göre. Kullanıcının özellikle istedikleri
(Türkçe, Ukraynaca, Arnavutça, İngilizce, İspanyolca, İtalyanca) hepsi
Kademe A'da.

| # | Kod | Kendi yazımı | Almanca | Kademe | Yazı |
|---|---|---|---|---|---|
| 1 | `tr` | Türkçe | Türkisch | **A** | latin |
| 2 | `sq` | Shqip | Albanisch | **A** | latin |
| 3 | `uk` | Українська | Ukrainisch | **A** | kiril |
| 4 | `es` | Español | Spanisch | **A** | latin |
| 5 | `it` | Italiano | Italienisch | **A** | latin |
| 6 | `en` | English | Englisch | **A** | latin |
| 7 | `pt` | Português | Portugiesisch | B | latin |
| 8 | `sh` | Srpski · Hrvatski · Bosanski | BKS | B | latin |
| 9 | `ar` | العربية | Arabisch | B | **RTL** |
| 10 | `fr` | Français | Französisch | B | latin |
| 11 | `ru` | Русский | Russisch | B | kiril |
| 12 | `pl` | Polski | Polnisch | B | latin |
| 13 | `ro` | Română | Rumänisch | B | latin |
| 14 | `ta` | தமிழ் | Tamilisch | B | tamil |
| 15 | `fa` | فارسی · دری | Persisch | B | **RTL** |
| 16 | `ti` | ትግርኛ | Tigrinya | B | ge'ez |
| 17 | `vi` | Tiếng Việt | Vietnamesisch | B | latin |
| 18 | `ku` | Kurmancî | Kurdisch | B | latin |
| 19 | `el` | Ελληνικά | Griechisch | B | yunan |
| 20 | `de` | Deutsch | Deutsch | B | latin |

Artı: **`other`** → İngilizce'ye düşer, sistem çalışmaya devam eder.

**20 numara özel:** ana dili Almanca olan biri Schweizerdeutsch öğrenmek
isteyebilir. Almanya'dan İsviçre'ye taşınanlar için gerçek bir ihtiyaç ve
neredeyse sıfır ek maliyet.

### 3.2 Kademe A / B ayrımı

```
KADEME A (6 dil)  — tam kalibrasyon
  · Hata ağırlıkları özel araştırılmış (error_class_weights)
  · Arayüz tam çevrilmiş
  · Tanışma sohbeti elle test edilmiş
  · Rapor metinleri gözden geçirilmiş

KADEME B (14 dil) — arayüz + tanışma
  · Arayüz çevrilmiş
  · Tanışma sohbeti çalışıyor
  · Hata sistemi GENEL taksonomiye düşüyor (l1_weight fallback)
  · Sistem çalışıyor, hedefleme daha kaba
```

**Bu ayrımın mümkün olmasının sebebi:** tanışma sohbeti bir kez oluyor.
Sonraki her şey öğrenilen dilde. Yani ana dil kalitesinin mükemmel olması
gerekmiyor.

### 3.3 Kademe yükseltme

B'den A'ya çıkarmak = **bir seed dosyası.** Kod değişmiyor.

```sql
insert into error_class_weights (class_code, native_language,
                                  target_language, l1_weight)
values
  ('ART.GENDER_WRONG', 'pt', 'de', 1.2),   -- Portekizce'de cinsiyet VAR
  ('WO.V2_VIOLATION',  'pt', 'de', 1.6),
  ...;
```

Hangi dilin yükseltileceğini kullanım verisi söyler.

---

## 4. ŞEMA — hepsi additive

```sql
-- supabase/migrations/00XX_languages.sql

-- ── Desteklenen diller — koda gömme, tablodan oku ─────────────
create table supported_languages (
  code           text primary key,
  name_native    text not null,     -- 'Türkçe', 'Українська'
  name_de        text not null,     -- 'Türkisch', 'Ukrainisch'
  kind           text not null check (kind in ('native','target','both')),
  tier           int  not null default 2,
  script         text not null default 'latin',  -- latin|cyrillic|arabic|
                                                 -- tamil|geez|greek
  rtl            boolean not null default false,
  active         boolean not null default true,
  coming_soon    boolean not null default false,
  sort_order     int  not null default 0
);

alter table supported_languages enable row level security;
create policy "read languages" on supported_languages for select using (true);

-- ── Profil kolonları — DEFAULT'lu, mevcut satır bozulmuyor ────
alter table profiles
  add column if not exists native_language text not null default 'tr',
  add column if not exists ui_language     text not null default 'tr',
  add column if not exists target_language text not null default 'de'
      check (target_language in ('de','de-CH','fr','en')),
  add column if not exists dialect_measurement text not null default 'as_is'
      check (dialect_measurement in ('as_is','counts_only','off'));

-- ── Kilitli dile ilgi — talep verisi ─────────────────────────
create table language_interest (
  user_id     uuid not null references profiles(id) on delete cascade,
  language    text not null,
  clicked_at  timestamptz not null default now(),
  primary key (user_id, language)
);

alter table language_interest enable row level security;
create policy "own interest" on language_interest
  for all using (user_id = auth.uid());

-- ── Hata sınıflarına hedef dil boyutu ────────────────────────
alter table error_classes
  add column if not exists target_language text not null default 'de';

alter table error_class_weights
  add column if not exists target_language text not null default 'de';

-- Mevcut birincil anahtarı genişletmek YERİNE yeni benzersiz indeks
create unique index if not exists ecw_unique
  on error_class_weights (class_code, native_language, target_language);
```

⚠ **`error_class_weights`'in birincil anahtarını değiştirme.** Mevcut
kayıtlar bozulur. Yeni benzersiz indeks yeterli.

### 4.1 Seed

```sql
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
```

`on conflict do nothing` — migration iki kez çalışsa bile bozulmuyor.

---

## 5. KULLANICININ PROFİLİ — tek satır

Migration sonrası kullanıcının satırı varsayılanlarla dolacak:

```
native_language     = 'tr'      ✓ doğru
ui_language         = 'tr'      ✓ doğru
target_language     = 'de'      ✗ kullanıcı Mundart konuşuyor
dialect_measurement = 'as_is'   ✓ doğru — mevcut davranış korunuyor
```

Üçüncüsü elle düzeltilecek:

```sql
update profiles
set target_language = 'de-CH'
where id = '<uid>';
```

**Bu tek `UPDATE`, §0.3'teki yasağın tek istisnası.** Yalnız kullanıcının
kendi satırı, yalnız bu kolon.

### 5.1 ⚠ Kritik kontrol

Bu güncellemeden **sonra** mutlaka:

```
[ ] session-start çağır, üretilen prompt'u kaydet
[ ] Migration ÖNCESİ prompt'la diff al
[ ] Diff BOŞ olmalı — Mundart davranışı zaten aktifti
[ ] Bir seans yap, Max hâlâ Mundart konuşuyor
```

Eğer `target_language` daha önce başka bir mekanizmayla belirleniyorduysa
(env var, sabit değer, `settings` jsonb), **o mekanizma kaldırılmadan bu
kolon okunmaya başlamamalı.** İkisi çakışırsa Max Hochdeutsch'e düşer.

---

## 6. ARAYÜZ DİLİ VE i18n

### 6.1 String disiplini — en önemli kural

```
80 string × 20 dil  = 1.600 çeviri   → yönetilebilir
300 string × 20 dil = 6.000 çeviri   → bakım kâbusu
```

**String sayısını küçük tutmak bu sistemin yaşayıp yaşamayacağını
belirliyor.**

### 6.2 Çevrilmeyecekler

```
✗ Almanca veri etiketleri
  Fluss · Grammatik · Wortschatz · Aussprache · Verstehen · Gesamt
  → Bunlar öğrenilen terimler. Çevirmek öğrenmeyi engelliyor.

✗ Max'ın konuştuğu hiçbir şey
  → Prompt'lar, replikler, açılışlar — hepsi hedef dilde

✗ Rapor nesri
  → LLM üretiyor, string dosyasında değil
  → LLM'e ui_language veriliyor, o dilde yazıyor

✗ Hata sınıfı Almanca adları
  → ADJEKTIVDEKLINATION kalıyor, altında küçük çeviri
```

### 6.3 Çevrilecekler — ~80 string

```
NAVİGASYON      Başla · Devam · Geri · Tamam · İptal · Kaydet
EKRANLAR        Ayarlar · İlerleme · Raporlar · Hafıza · Hakkında
ONBOARDING      isim/ses/dil sorusu başlıkları (~12)
İZİNLER         mikrofon ön ekranı, bildirim ön ekranı (~6)
PAYWALL         plan etiketleri, güven cümleleri (~10)
HATA HALLERİ    bağlantı, kota, mikrofon, analiz (~10)
BOŞ HALLER      "Henüz konuşmadınız" vb. (~6)
AYARLAR         etiket + tek satır açıklama (~20)
RAPOR BAŞLIK    bölüm başlıkları (~8)
```

### 6.4 Dosya yapısı

```
packages/i18n/
  locales/
    tr.json    sq.json    uk.json    es.json    it.json    en.json
    pt.json    sh.json    ar.json    ru.json    ...
  index.ts
  types.ts        ← tr.json'dan türetilen tip, eksik anahtar HATA
```

```ts
// Eksik çeviri derleme hatası olsun, sessiz fallback DEĞİL
type StringKey = keyof typeof import('./locales/tr.json');
export type Locale = Record<StringKey, string>;
```

Sessiz fallback en kötü seçenek — kullanıcı yarı Türkçe yarı İngilizce
bir ekran görür ve ürün bozuk sanır. Derleme hatası ver.

### 6.5 ⚠ RTL — Arapça ve Farsça

İki dil sağdan sola. Bu bir çeviri değil, **layout** meselesi.

```css
[dir='rtl'] .shell        { direction: rtl; }
[dir='rtl'] .label        { letter-spacing: 0; }  /* RTL'de tracking bozuk */
[dir='rtl'] .sb           { grid-template-columns: auto 1fr minmax(6.5rem,9rem); }
```

```
[ ] <html dir="rtl"> ui_language rtl ise
[ ] Mantıksal CSS özellikleri kullan:
    margin-inline-start  (margin-left DEĞİL)
    padding-inline-end   (padding-right DEĞİL)
    inset-inline-start   (left DEĞİL)
[ ] İZ (trace) yön değiştirmez — ses zamanı her dilde soldan sağa
[ ] Sayılar ve mono metin LTR kalır (bidi izolasyon)
[ ] Skor barları LTR kalır (0'dan 100'e)
```

⚠ İz ve grafikler **RTL'de aynalanmaz.** Zaman ekseni evrensel.

### 6.6 ⚠ Font kapsamı

`MAX-DESIGN.md` §7.1'de Instrument Sans + Geist Mono seçilmişti. **Bu
fontlar Tamil, Tigrinya, Arapça, Farsça, Yunanca ve Kiril'i kapsamıyor.**

```css
--font-sans:
  var(--font-display),
  'Noto Sans',              /* kiril, yunan */
  'Noto Sans Arabic',
  'Noto Sans Tamil',
  'Noto Sans Ethiopic',     /* tigrinya */
  -apple-system, sans-serif;
```

```
[ ] Noto alt kümeleri YALNIZ gerektiğinde yüklensin (dinamik import)
    → 20 dilin fontunu her kullanıcıya indirtme
[ ] ui_language'a göre gerekli fontu yükle
[ ] Fallback zinciri test edilmiş olsun — tofu kutusu (□) görünmemeli
```

Kapsam kontrolü basit: her dilde bir ekran görüntüsü al, boş kutu ara.

---

## 7. DİL SEÇİM EKRANLARI

### 7.1 Öğrenilen dil

Kurulum akışında, isim ve sesten **sonra**:

```
    ┌─────────────────────────────────┐
    │  Was möchtest du lernen?        │
    │                                 │
    │  ● Deutsch                      │
    │    Hochdeutsch                  │
    │                                 │
    │  ○ Schwiizerdütsch              │
    │    Ihr redet beide Mundart      │
    │                                 │
    │  ○ Français            bald     │
    │  ○ English             bald     │
    └─────────────────────────────────┘
```

`Schwiizerdütsch` kendi yazımıyla — daha karakterli ve İsviçreli
kullanıcıya doğru geliyor.

Alt satır kısa ve net: **"Ihr redet beide Mundart."** Kullanıcı ne
alacağını biliyor.

### 7.2 Ana dil

```
    ┌─────────────────────────────────┐
    │  Deine Muttersprache?           │
    │                                 │
    │  [  suchen               ]       │
    │                                 │
    │  Türkçe                         │
    │  Shqip                          │
    │  Українська                     │
    │  Español                        │
    │  Italiano                       │
    │  English                        │
    │  ─────────────────              │
    │  Português                      │
    │  Srpski · Hrvatski · Bosanski   │
    │  العربية                          │
    │  ...                            │
    │                                 │
    │  Erstes Gespräch in deiner      │
    │  Sprache. Danach Deutsch.       │
    └─────────────────────────────────┘
```

```
[ ] Arama kutusu ZORUNLU — 21 seçenek kaydırmayla bulunmaz
[ ] Her dil KENDİ yazımıyla (Almanca isimle değil)
[ ] Kademe A üstte, ince çizgi, sonra Kademe B
[ ] Cihaz diline göre ön seçim yapılabilir, ama kilitli değil
[ ] Alt satır: tanışmanın ana dilde olduğunu söylüyor
```

⚠ Arama kutusu **hem kendi yazımını hem Almanca adı** aramalı.
Arapça klavyesi olmayan biri "arabisch" yazabilmeli.

### 7.3 Arayüz dili — ayarlarda

Onboarding'de sorulmuyor (fazla soru = fazla kayıp). Varsayılan ana
dille aynı. `/settings`'te değiştirilebilir.

---

## 8. TANIŞMA SOHBETİ — ana dilde

### 8.1 Kural

```
Tanışma sohbeti     native_language
Sonraki her şey     target_language
```

Gerekçe: A2 seviyesindeki biri 10 dakika hayatını Almanca anlatamaz.
Üç cümlede tıkanır ve siler.

### 8.2 Prompt

`packages/prompts/erstgespraech.md` — dil parametrik:

```markdown
# ERSTES GESPRÄCH

Du redest in {{native_language_name}}. NICHT in {{target_language_name}}.
Das ist das einzige Gespräch in seiner Sprache.

Ziel: ihn kennenlernen. Kein Interview, ein Gespräch.

## Was du wissen willst (in dieser Reihenfolge)
1. Name, Alter ungefähr, wo er wohnt
2. Wo er {{target_language_name}} braucht
3. Wo es am meisten hakt          ← wichtigste Information
4. Was er gern macht

Danach, wenn Zeit ist:
5. Mit wem er redet, wo er hingeht
6. Ob er schon mal einen Kurs gemacht hat
7. Ob bald was ansteht (Gespräch, Termin)
8. Worüber er NICHT reden will

## Wie
· Sag NIE, wie lange es dauert
· Alle zwei bis drei Fragen erzählst du auch was von dir
· Wenn er kurz antwortet, überspring Fragen und geh in die Tiefe
· Ein Thema pro Zug, nie zwei Fragen auf einmal
```

### 8.3 Kademeli kayıt

```
Her 60 saniyede ara kayıt → memories'e yazılıyor
Kullanıcı 4. dakikada kapatsa bile öğrenilen kalıyor
```

Bu, `GTM-FUNNEL.md` §3.11'de zaten belirlenmişti. Dil sistemi bunu
değiştirmiyor.

### 8.4 Ses kalitesi — dil başına test

Realtime API 20 dilin hepsinde aynı kalitede değil.

```
[ ] Her Kademe A dilinde bir tanışma testi yap
[ ] Ses doğal mı, aksan tuhaf mı
[ ] Kabul edilemezse o dil için yazılı fallback
```

⚠ Tamil, Tigrinya, Kurmancî gibi dillerde sağlayıcı desteği zayıf
olabilir. Kademe B dillerinde test edilmemiş olması kabul edilebilir,
ama **kırıksa yazılı forma düşmeli**, sessizce bozuk çalışmamalı.

---

## 9. HATA TAKSONOMİSİ — hedef dil boyutu

### 9.1 Mevcut yapı

`error_classes` şu an Almanca'ya özel: `ART.GENDER_WRONG`,
`WO.V2_VIOLATION`, `PRON.CH_ICH_LAUT`...

`target_language` kolonu ekleniyor, mevcut kayıtlar `'de'` oluyor.

### 9.2 Matris azaltma

```
4 hedef dil × 21 ana dil = 84 kombinasyon → imkânsız

Çözüm:
  Hedef dil başına GENEL taksonomi (l1_weight = error_classes'tan)
  + Kademe A dilleri için ÖZEL ağırlıklar
```

Şu an: `de` × 6 Kademe A dili = **6 kalibrasyon.** Yönetilebilir.

### 9.3 Okuma mantığı — fallback zinciri

```ts
export async function getL1Weight(
  classCode: string,
  nativeLanguage: string,
  targetLanguage: string,
): Promise<number> {
  // 1. Tam eşleşme: bu ana dil × bu hedef dil
  const exact = await db.query.errorClassWeights.findFirst({
    where: and(
      eq(errorClassWeights.classCode, classCode),
      eq(errorClassWeights.nativeLanguage, nativeLanguage),
      eq(errorClassWeights.targetLanguage, targetLanguage),
    ),
  });
  if (exact) return Number(exact.l1Weight);

  // 2. Fallback: hedef dilin genel ağırlığı
  const generic = await db.query.errorClasses.findFirst({
    where: and(
      eq(errorClasses.code, classCode),
      eq(errorClasses.targetLanguage, targetLanguage),
    ),
  });
  return Number(generic?.l1Weight ?? 1.0);
}
```

⚠ **Bu değişiklik `session-start`'ın L4 katmanına dokunuyor.** Kullanıcının
hedeflemesi değişmemeli — `tr` × `de` satırları mevcut değerlerin kopyası.

```bash
# Zorunlu doğrulama
pnpm tsx scripts/prompt-snapshot.ts before
# … migration …
pnpm tsx scripts/prompt-snapshot.ts after
diff .prompt-snapshots/before.txt .prompt-snapshots/after.txt
# BOŞ dönmeli
```

### 9.4 `de-CH` taksonomisi — yok

Schweizerdeutsch'ün hata taksonomisi **yok ve olmayacak.** §2.3'teki
gerekçe: standart yazım yok, ASR güvenilmez, "doğru" tanımsız.

```
de-CH seansları:
  error_instances'a YAZILMIYOR
  error_profile GÜNCELLENMİYOR
  → mevcut davranış buysa değiştirme (§0)
  → değilse ve kullanıcı skor görüyorsa, dialect_measurement ayarı karar veriyor
```

---

## 10. UYGULAMA SIRASI

```
GÜN 0 — koruma
  [ ] DB yedeği + doğrulama (§0.2)
  [ ] git tag stable-pre-i18n
  [ ] Doğrulama sorgusunu çalıştır, sonucu KAYDET (§0.4)

ADIM 1 — şema, davranış değişmiyor
  [ ] supported_languages tablosu + seed
  [ ] profiles'a dört kolon (DEFAULT'lu)
  [ ] language_interest tablosu
  [ ] error_classes + error_class_weights'e target_language
  [ ] Doğrulama sorgusu → sayılar AYNI
  [ ] SEANS YAP → fark yok

ADIM 2 — kullanıcının profili
  [ ] target_language = 'de-CH' (tek UPDATE)
  [ ] Eski mekanizma varsa çakışma kontrolü (§5.1)
  [ ] Prompt diff → BOŞ
  [ ] SEANS YAP → Max hâlâ Mundart

ADIM 3 — ağırlık okuma
  [ ] getL1Weight fallback zinciri
  [ ] tr × de satırları seed (mevcut değerlerin kopyası)
  [ ] Prompt diff → BOŞ
  [ ] SEANS YAP → hedefleme aynı

ADIM 4 — i18n altyapısı
  [ ] packages/i18n, tip güvenli
  [ ] ~80 string çıkarılmış
  [ ] tr.json referans, en.json ikinci
  [ ] Arayüz string'leri hardcode'dan i18n'e geçirilmiş
  [ ] SEANS YAP → arayüz Türkçe, hiçbir şey bozulmamış

ADIM 5 — dil seçim ekranları
  [ ] Öğrenilen dil ekranı
  [ ] Ana dil ekranı + arama
  [ ] Kilitli dil → language_interest
  [ ] Ayarlarda arayüz dili

ADIM 6 — Kademe A çevirileri
  [ ] sq, uk, es, it, en

ADIM 7 — Mundart prompt düzeltmesi ⚠ EN SON
  [ ] SPRINT-C §C0 güvenlik ağı KURULMUŞ olmalı
  [ ] Altın seans baseline alınmış olmalı
  [ ] "Hochdeutsch cevap" kısmı kaldırılıyor
  [ ] Altın seans 10/10
  [ ] 3 SEANS YAP → fark yok

DEPLOY ÖNCESİ
  [ ] RTL (ar, fa) test edilmiş
  [ ] Font kapsamı test edilmiş — tofu yok
  [ ] Tanışma sohbeti Kademe A dillerinde test edilmiş
  [ ] Kademe B çevirileri (talebe göre)
```

**Adım 7 en sona bırakıldı** çünkü prompt'a dokunan tek adım o. Diğer
altısı tamamen additive.

---

## 11. KABUL KRİTERLERİ

### 11.1 Oturum koruması — her adımda

```
[ ] memories sayısı değişmedi
[ ] sessions sayısı değişmedi
[ ] open_loops sayısı değişmedi
[ ] srs_items sayısı değişmedi
[ ] error_instances sayısı değişmedi
[ ] max_life_events sayısı değişmedi
[ ] Seans yapıldı, Max kullanıcıyı tanıyor
[ ] Açık döngülerden birine değindi
[ ] Schweizerdeutsch konuşuyor
[ ] Rapor geldi
[ ] AUFLEGEN hızı değişmedi
```

### 11.2 Dil sistemi

```
[ ] supported_languages 25 satır (4 hedef + 21 ana)
[ ] profiles.target_language = 'de-CH'
[ ] dialect_measurement = 'as_is' (kullanıcının mevcut deneyimi)
[ ] Kilitli dile tıklama language_interest'e yazılıyor
[ ] getL1Weight fallback'li, bilinmeyen dilde çökmüyor
[ ] Prompt diff BOŞ (adım 1-6)
[ ] Eksik çeviri anahtarı DERLEME HATASI veriyor
```

### 11.3 Arayüz

```
[ ] Ana dil listesi arama ile filtreleniyor
[ ] Her dil kendi yazımıyla
[ ] Arama hem kendi yazımını hem Almanca adı buluyor
[ ] RTL dillerde layout aynalanıyor, iz ve barlar aynalanMIYOR
[ ] Hiçbir dilde tofu kutusu (□) yok
[ ] 390px'te taşma yok
[ ] Almanca veri etiketleri çevrilmemiş (Fluss, Grammatik…)
```

---

## 12. YAPILMAYACAKLAR

| Şey | Neden |
|---|---|
| Mevcut tabloya DROP/RENAME/UPDATE | §0 — oturum koruması |
| Prompt'a adım 7'den önce dokunmak | Güvenlik ağı kurulmadan risk |
| `dialect_measurement` varsayılanını `counts_only` yapmak | Kullanıcının mevcut deneyimi değişir |
| Fransızca veya İngilizce'yi aktif etmek | Taksonomi yok, sığ ürün olur |
| 20 dilin fontunu herkese indirtmek | Bundle şişer |
| Sessiz çeviri fallback | Yarı Türkçe yarı İngilizce ekran = bozuk ürün algısı |
| Almanca veri etiketlerini çevirmek | Öğrenilen terimler, çeviri öğrenmeyi engelliyor |
| İzi RTL'de aynalamak | Zaman ekseni evrensel |
| Ana dili cihaz dilinden zorla seçmek | Kullanıcı seçmeli |
| `de-CH` için hata taksonomisi yazmak | Standart yok, "doğru" tanımsız |

---

## 13. RİSKLER

| Risk | Etki | Azaltma |
|---|---|---|
| **Migration mevcut veriyi bozar** | Hafıza kaybı — geri dönüşü zor | §0.2 yedek + §0.4 doğrulama, her adımda |
| **`target_language` çakışması** | Max Hochdeutsch'e düşer | §5.1 eski mekanizma kontrolü |
| **Ağırlık okuma hedeflemeyi değiştirir** | Hata odağı kayar | Prompt diff zorunlu |
| **Adım 7 Mundart davranışını bozar** | Sohbet kalitesi düşer | Güvenlik ağı + altın seans + 3 seans testi |
| **Font kapsamı eksik** | Tofu kutuları, bozuk ürün algısı | Her dilde ekran görüntüsü |
| **RTL layout kırılır** | Arapça/Farsça kullanıcı kaybı | Mantıksal CSS özellikleri, test |
| **String sayısı kontrolden çıkar** | 20 dil bakımı imkânsızlaşır | ~80 string tavanı, disiplin |
| **Tanışma bazı dillerde kötü çalışır** | İlk izlenim bozuk | Kademe A test, kırıksa yazılı fallback |

---

## 14. SON NOT

Bu görevdeki yedi adımın **altısı tamamen additive** — yeni tablo, yeni
kolon, yeni dosya. Hiçbiri mevcut veriye veya sohbet davranışına
dokunmuyor.

Yalnız **adım 7** (Mundart prompt düzeltmesi) Max'a dokunuyor, ve o da
en sona bırakıldı, güvenlik ağı şartına bağlandı.

Kullanıcı bu görev boyunca her akşam normal seansını yapabilmeli. Bir
adımdan sonra en ufak bir fark hissediyorsa — Max onu daha az tanıyor,
açılış farklı, Hochdeutsch'e kaymış — **dur ve geri al.**

Dil sistemi bekleyebilir. Oturum bekleyemez.
