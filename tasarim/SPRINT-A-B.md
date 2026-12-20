# SPRINT-A-B — güvenli altyapı turu

**Claude Code implementasyon görevi**
Tarih: 2026-08-02 · Tek kullanıcı sürümü, deploy öncesi

---

## 0. MUTLAK KURAL — bunu her adımda oku

> **Kullanıcı her akşam Max ile konuşuyor. Bu asla kesintiye uğramamalı.**
>
> Bu görevdeki hiçbir iş sohbet akışına dokunmuyor. Dokunma isteği gelirse
> **yapma** ve `DESIGN-NOTES.md`'ye not düş.

### 0.1 DOKUNULMAYACAK dosyalar

```
✗  packages/prompts/**                    (bu turda prompt değişmiyor)
✗  supabase/functions/_shared/prompts.ts
✗  supabase/functions/_shared/behavior-extensions.ts
✗  supabase/functions/session-start/**    (§A5 hariç, aşağıda)
✗  apps/web/lib/voice/**                  (WebSocket, MediaRecorder)
✗  apps/web/lib/voice/session-relay.ts
✗  apps/web/app/call/page.tsx             (§A2 kayıt kaydı hariç)
✗  Gemini Live bağlantı akışının hiçbir parçası
```

`DESIGN-NOTES.md`'ye göre bu dosyalar beş ayrı bug'dan sonra zorlukla
çalışır hale geldi (relay context kaybı, stale closure, WebSocket metodu,
CORS, JWT gateway). **Çalışıyor. İyileştirme dürtüsü gelirse ertele.**

### 0.2 İki istisna — dikkatli yap

| Dosya | Neden dokunuluyor | Kısıt |
|---|---|---|
| `app/call/page.tsx` | `recording_started_at` kaydı (§A2) | Yalnız **bir satır ekle**. Başka hiçbir şey. |
| `session-start` | Ağırlık okuma fallback'i (§A5) | Üretilen prompt **birebir aynı** kalmalı, diff testi zorunlu |

### 0.3 Günlük doğrulama ritmi

```
Her iş bloğundan sonra:
  1. tsc --noEmit  (apps/web + packages/*)
  2. Tüm route'lar HTTP 200
  3. GERÇEK BİR SEANS YAP — 3 dakika yeter
  4. Rapor geldi mi, hafıza yazıldı mı kontrol et

Akşam seansından ÖNCE deploy yapma.
Bir şey tuhaf geldiyse hemen §0.4'e dön.
```

---

## 0.4 GERİ DÖNÜŞ GÜVENLİĞİ — ilk iş, kod yazmadan önce

### Adım 1 · Git etiketi

```bash
cd ~/max
git status                          # temiz olmalı
git add -A && git commit -m "checkpoint: çalışan hal, sprint A-B öncesi"
git tag -a stable-2026-08-02 -m "çalışan hal, geri dönüş noktası"
git push && git push --tags
```

### Adım 2 · Veritabanı yedeği

Supabase free tier'da **otomatik yedek YOK.** Bu turda çok migration var.

```bash
mkdir -p ~/max-backups

# Şema + veri, tam yedek
supabase db dump --project-ref YOUR_PROJECT_REF \
  -f ~/max-backups/max-full-2026-08-02.sql

# Sadece veri (geri yükleme kolaylığı için ayrı)
supabase db dump --project-ref YOUR_PROJECT_REF --data-only \
  -f ~/max-backups/max-data-2026-08-02.sql

# Doğrula — boş dosya değil
ls -lh ~/max-backups/
head -30 ~/max-backups/max-full-2026-08-02.sql
```

⚠ Yedek dosyasını **repoya commit etme** — içinde kişisel konuşma verisi
var. `~/max-backups/` repo dışında olsun, ve `.gitignore`'a ekle.

### Adım 3 · Prompt kopyası

```bash
cp -r packages/prompts packages/prompts.backup-0802
cp supabase/functions/_shared/prompts.ts \
   supabase/functions/_shared/prompts.backup-0802.ts
echo "packages/prompts.backup-*" >> .gitignore
echo "*.backup-*.ts" >> .gitignore
```

### Adım 4 · Geri dönüş talimatını yaz

`DESIGN-NOTES.md`'ye ekle:

```markdown
## GERİ DÖNÜŞ — bir şey bozulursa

Kod:
    git checkout stable-2026-08-02

Veritabanı:
    psql "<direct connection string>" < ~/max-backups/max-full-2026-08-02.sql

Yalnız prompt:
    rm -rf packages/prompts
    cp -r packages/prompts.backup-0802 packages/prompts
    cp supabase/functions/_shared/prompts.backup-0802.ts \
       supabase/functions/_shared/prompts.ts

Edge Function geri al:
    git checkout stable-2026-08-02 -- supabase/functions/
    supabase functions deploy <ad> --project-ref YOUR_PROJECT_REF
```

### Adım 5 · Migration kuralı

```
BU TURDA HİÇBİR MIGRATION:
  ✗ DROP TABLE
  ✗ DROP COLUMN
  ✗ ALTER COLUMN ... TYPE
  ✗ RENAME

YALNIZ:
  ✓ CREATE TABLE
  ✓ ADD COLUMN ... DEFAULT ...
  ✓ CREATE INDEX
  ✓ INSERT (seed)
```

Additive migration'ın geri alınması = kodu geri al, tablo boş durur,
zarar vermez.

---

# GRUP A — sıfır riskli

Hepsi ek katman. Mevcut kod yolu değişmiyor.

## A2 · Kilometre taşı kesiti ⚠ ZAMAN-DUYARLI, BUGÜN

### Neden bugün

Her geçen gün "ilk seans" kaydı daha az anlamlı oluyor. Üç ay sonra
*"İlk sohbetin ▶ · Bugün ▶"* diye yan yana dinlemek istediğinde o kesit
ya var ya yok.

### Basitleştirme — ses KESİLMİYOR

İlk tasarımda 20 saniyelik kesit çıkarılacaktı. Ama Deno'da `ffmpeg` yok
ve tarayıcıda kesme zamanlaması karmaşık.

**Çok daha basit çözüm:** kilometre taşı seanslarının **tam kaydını
silme**, sadece oynatma aralığını sakla. Oynatıcı o aralığa seek eder.

```
5 kilometre taşı × 2.7 MB = 13.5 MB. Free tier 1 GB. Hiç.
Kesme kodu yok, ffmpeg yok, karmaşıklık yok.
```

### Şema

```sql
-- supabase/migrations/00XX_milestones.sql

alter table sessions
  add column if not exists milestone_kind text,
      -- 'first'|'week1'|'month1'|'month3'|'month6'
  add column if not exists milestone_clip_start_ms int,
  add column if not exists milestone_clip_end_ms int,
  add column if not exists recording_started_at timestamptz;

create index if not exists sessions_milestone_idx
  on sessions (user_id, milestone_kind)
  where milestone_kind is not null;
```

`recording_started_at` burada da lazım — hem `TURNS-WHISPER.md` §2.3
istiyor hem kesit aralığı hesabı için.

### İşaretleme

`session-end` içinde, seans kapatılırken:

```ts
const MILESTONE_AT: Record<number, string> = {
  1: 'first', 7: 'week1', 30: 'month1', 90: 'month3', 180: 'month6',
};

const seq = await countCompletedSessions(userId);   // bu seans dahil
const kind = MILESTONE_AT[seq];

if (kind && session.durationSec >= 240) {
  await db.update(sessions)
    .set({ milestoneKind: kind })
    .where(eq(sessions.id, sessionId));
}
```

`durationSec >= 240` kontrolü: 2 dakikalık bir seansı "ilk sohbetin"
diye saklamanın anlamı yok. Kısa seans kilometre taşı sayılmaz, bir
sonraki uzun seans alır.

### Aralık seçimi

`turns` doluysa (Whisper görevi bittiyse) en uzun kesintisiz konuşmanın
ortası:

```ts
function pickClipRange(turns: Turn[], durationMs: number) {
  const userTurns = turns.filter(t => t.speaker === 'user');

  if (userTurns.length > 0) {
    const longest = userTurns.reduce((a, b) =>
      (b.endMs - b.startMs) > (a.endMs - a.startMs) ? b : a);
    const mid = (longest.startMs + longest.endMs) / 2;
    return {
      startMs: Math.max(0, Math.round(mid - 10_000)),
      endMs:   Math.min(durationMs, Math.round(mid + 10_000)),
    };
  }

  // Fallback: seansın %40-%60 arası. Başı ve sonu genelde selamlaşma.
  const mid = durationMs * 0.5;
  return {
    startMs: Math.max(0, Math.round(mid - 10_000)),
    endMs:   Math.min(durationMs, Math.round(mid + 10_000)),
  };
}
```

`turns` yoksa fallback kullanılır ve **sonradan güncellenir** —
`transcribe_measure` işi bittiğinde aralık yeniden hesaplanır.

### ⚠ Purge cron'u — atlanırsa 7/30 gün sonra silinir

```sql
-- MEVCUT purge-session-audio içinde
-- ESKİ:
--   where audio_url is not null
--     and created_at < now() - interval '7 days'

-- YENİ:
where audio_url is not null
  and milestone_kind is null                    -- ← EKLE
  and created_at < now() - interval '30 days'   -- ← A3
```

**Bu satır eklenmezse tüm iş boşa gider.** Ekledikten sonra cron'u elle
bir kez çalıştır ve kilometre taşı seansının `audio_url`'ünün hâlâ dolu
olduğunu doğrula.

### `recording_started_at` kaydı

`app/call/page.tsx` içinde, `MediaRecorder.start()` çağrısının **hemen
ardından**:

```ts
recorder.start(30_000);
const recordingStartedAt = Date.now();   // ← TEK EKLENEN SATIR
// session-end payload'ına ekle
```

Bu tek satır dışında `/call` dosyasına dokunma.

### Kabul kriterleri

```
[ ] milestone_kind, clip aralığı, recording_started_at kolonları var
[ ] Bir sonraki seansta (seq neyse) doğru işaretleme oluyor
[ ] Mevcut 1. seansın kaydı hâlâ duruyorsa GERİYE DÖNÜK işaretle
[ ] purge cron'u milestone satırlarına DOKUNMUYOR (elle test et)
[ ] recording_started_at doluyor
[ ] < 4 dk seans kilometre taşı sayılmıyor
```

### Geriye dönük işaretleme

En eski seansın kaydı hâlâ duruyorsa hemen işaretle:

```sql
update sessions set milestone_kind = 'first'
where id = (
  select id from sessions
  where user_id = '<uid>' and audio_url is not null
    and duration_sec >= 240
  order by started_at asc limit 1
);
```

Kaydı silinmişse yapılacak bir şey yok — bir sonraki kilometre taşı
(`week1` veya `month1`) yakalanır.

---

## A3 · Ses saklama süresi 30 güne

7 gün çok kısa — raporu bir hafta sonra açtığında dinleyemiyorsun.

```
30 gün ≈ günde 1 seans × 2.7 MB = ~81 MB
Supabase free tier: 1 GB
```

```sql
-- purge-session-audio cron'unda interval'i değiştir
-- '7 days' → '30 days'
```

```sql
-- profiles.settings jsonb içindeki varsayılan da güncellensin
update profiles
set settings = jsonb_set(settings, '{audio_retention_days}', '30')
where settings->>'audio_retention_days' = '7';
```

```
[ ] Cron interval 30 gün
[ ] profiles.settings güncellendi
[ ] milestone_kind koşulu da aynı sorguda (A2)
```

---

## A4 · Persona katmanı — YALNIZ ŞEMA

### ⚠ Kapsam sınırı

```
BU TURDA:      tablo + seed + profiles kolonları
BU TURDA DEĞİL: prompt şablonlaştırma (identity.de.md'ye dokunma)
```

Prompt tarafı C grubunda, prompt diff aracı kurulduktan sonra.
Şimdi şemayı kurmak sıfır risk; prompt'a dokunmak yüksek risk.

### Şema

```sql
-- supabase/migrations/00XX_persona.sql

create table persona_templates (
  id             text primary key,
  display_label  text not null,
  gender         text not null check (gender in ('male','female')),
  age            int not null,
  age_band       text not null check (age_band in ('young','mid')),

  bio_de         text not null,
  personality_de text not null,
  opinions_de    jsonb not null default '[]'::jsonb,
  speech_de      text not null,
  life_seeds_de  jsonb not null default '[]'::jsonb,
  relationships  jsonb not null default '[]'::jsonb,

  voice_id       text,
  voice_sample_url text,

  active         boolean not null default true,
  sort_order     int not null default 0,
  created_at     timestamptz not null default now()
);

alter table persona_templates enable row level security;
create policy "read personas" on persona_templates for select using (true);

alter table profiles
  add column if not exists persona_id text
      references persona_templates(id),
  add column if not exists persona_name text default 'Max',
  add column if not exists voice_gender text default 'male'
      check (voice_gender in ('male','female'));
```

### Seed — `young_male` mevcut Max'tan

**Kritik:** `packages/prompts/identity.de.md` içeriğini **birebir** taşı.
Yeniden yazma, düzeltme, iyileştirme yapma. Kopyala.

```sql
insert into persona_templates
  (id, display_label, gender, age, age_band, bio_de, personality_de,
   opinions_de, speech_de, life_seeds_de, relationships, sort_order)
values (
  'young_male',
  'Genç erkek · 24',
  'male', 24, 'young',
  $$<identity.de.md'deki biyografi bölümü, BİREBİR>$$,
  $$<kişilik bölümü, BİREBİR>$$,
  $$[<fikirler, BİREBİR>]$$::jsonb,
  $$<konuşma tarzı bölümü, BİREBİR>$$,
  $$[<life engine tohumları>]$$::jsonb,
  $$[{"role":"Freundin","name":"Nadine","note":"ETH, Architektur"},
     {"role":"Mitbewohner","name":"Jonas","note":"Informatiker, chaotisch"},
     {"role":"Mitbewohnerin","name":"Lea","note":"Physiotherapeutin"},
     {"role":"bester Freund","name":"Timo","note":"wohnt in Bern"}]$$::jsonb,
  0
);

-- Kullanıcı profilini bağla — DAVRANIŞ DEĞİŞMİYOR
update profiles
set persona_id = 'young_male', persona_name = 'Max', voice_gender = 'male'
where id = '<uid>';
```

### Diğer üç arketip

`young_female`, `mid_male`, `mid_female`. Bu turda **iskelet satırları**
oluştur, içerik boş bırakılabilir (`active = false`).

```sql
insert into persona_templates (id, display_label, gender, age, age_band,
  bio_de, personality_de, speech_de, active, sort_order)
values
  ('young_female','Genç kadın · 25','female',25,'young','TODO','TODO','TODO',false,1),
  ('mid_male',    'Orta yaş erkek · 48','male',  48,'mid',  'TODO','TODO','TODO',false,2),
  ('mid_female',  'Orta yaş kadın · 46','female',46,'mid',  'TODO','TODO','TODO',false,3);
```

İçerikleri elle yazılacak — **LLM'e ürettirme.** Dört iyi arketip, kırk
kötüsünden değerli. Bu ayrı bir görev.

### Kabul kriterleri

```
[ ] persona_templates tablosu var, 4 satır
[ ] young_male içeriği identity.de.md ile BİREBİR aynı (diff al)
[ ] profiles.persona_id = 'young_male' senin profilinde
[ ] identity.de.md dosyasına HİÇ DOKUNULMADI
[ ] session-start çıktısı değişmedi (prompt diff boş)
[ ] Bir seans yapıldı, Max normal davrandı
```

---

## A5 · Ana dil parametresi

### Şema

```sql
-- supabase/migrations/00XX_native_language.sql

alter table profiles
  add column if not exists native_language text not null default 'tr';

create table error_class_weights (
  class_code       text not null references error_classes(code) on delete cascade,
  native_language  text not null,
  l1_weight        numeric(3,2) not null,
  note             text,
  primary key (class_code, native_language)
);

alter table error_class_weights enable row level security;
create policy "read weights" on error_class_weights for select using (true);

-- Mevcut değerleri 'tr' olarak taşı — DEĞİŞTİRME, KOPYALA
insert into error_class_weights (class_code, native_language, l1_weight)
select code, 'tr', l1_weight from error_classes
on conflict do nothing;

-- error_classes.l1_weight KALIYOR — fallback olarak
```

### Okuma mantığı

```ts
// packages/analysis/src/weights.ts

export async function getL1Weight(
  classCode: string,
  nativeLanguage: string,
): Promise<number> {
  const specific = await db.query.errorClassWeights.findFirst({
    where: and(
      eq(errorClassWeights.classCode, classCode),
      eq(errorClassWeights.nativeLanguage, nativeLanguage),
    ),
  });
  if (specific) return Number(specific.l1Weight);

  // Fallback: error_classes.l1_weight
  const fallback = await db.query.errorClasses.findFirst({
    where: eq(errorClasses.code, classCode),
  });
  return Number(fallback?.l1Weight ?? 1.0);
}
```

### ⚠ Doğrulama — hedefleme değişmemeli

Bu, `session-start`'ın L4 katmanına (hedeflenen hata sınıfları) dolaylı
dokunuyor. `tr` satırları mevcut değerlerin kopyası olduğu için sonuç
aynı olmalı — ama **kanıtla:**

```bash
# Değişiklik ÖNCESİ
curl <session-start> > /tmp/prompt-before.json

# Değişiklik SONRASI
curl <session-start> > /tmp/prompt-after.json

diff <(jq -r '.systemPrompt.dynamic' /tmp/prompt-before.json) \
     <(jq -r '.systemPrompt.dynamic' /tmp/prompt-after.json)
# BOŞ dönmeli
```

Fark varsa geri al ve nedenini bul.

```
[ ] error_class_weights tablosu, tüm sınıflar için 'tr' satırı
[ ] getL1Weight fallback'li çalışıyor
[ ] Bilinmeyen dilde çökmüyor, fallback kullanıyor
[ ] Prompt diff BOŞ
[ ] Bir seans yapıldı, hedefleme aynı sınıfları önceliklendiriyor
```

---

## A6 · PostHog + Sentry

### ⚠ Gizlilik — en önemli kural

**Analitiğe asla transkript, hafıza içeriği, hata cümlesi, kişisel bilgi
gitmez.** Sadece sayı ve kategori.

```ts
// YANLIŞ
posthog.capture('error_detected', { sentence: 'Ich hab gegangen' });

// DOĞRU
posthog.capture('error_detected', { class_code: 'VERB.AUX_HABEN_SEIN' });
```

Kurulumdan sonra tarama:

```bash
grep -rn "posthog.capture\|captureException" apps/web supabase | \
  grep -iE "text|transcript|content|message|sentence|utterance|memory"
# Boş dönmeli
```

### PostHog kurulumu

```bash
pnpm add posthog-js --filter web
pnpm add posthog-node --filter web
```

```ts
// apps/web/lib/analytics.ts
import posthog from 'posthog-js';

const ALLOWED_KEYS = new Set([
  'mode','variant','is_short','duration_sec','end_reason','turn_count',
  'status','steps_failed','masked_ratio','scoring_version','class_code',
  'bucket','seq','pattern','provider','at_sec','recovered','success',
  'section','hit','pct','source','session_age_hours',
]);

/** Whitelist: izin verilmeyen anahtar sessizce düşürülür. */
export function track(event: string, props: Record<string, unknown> = {}) {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(props)) {
    if (!ALLOWED_KEYS.has(k)) continue;
    if (typeof v === 'string' && v.length > 64) continue;   // ek güvenlik
    clean[k] = v;
  }
  posthog.capture(event, clean);
}
```

Whitelist yaklaşımı kritik — blacklist'te bir gün birileri yeni bir alan
ekler ve içerik sızar.

### Olay listesi

```
YAŞAM DÖNGÜSÜ
  app_opened                { source }
  session_started           { mode, variant, is_short }
  session_ended             { duration_sec, end_reason, turn_count }
  session_abandoned         { duration_sec }        ← <60 sn kapatma

ÖLÇÜM
  analysis_completed        { status, steps_failed }
  measurement_completed     { masked_ratio, scoring_version }

ETKİLEŞİM
  report_opened             { session_age_hours }
  report_section_expanded   { section }
  progress_opened
  retry_attempted           { hit }
  error_disputed            { class_code }
  day_note_recorded

DAVRANIŞ
  talk_ratio_bucket         { bucket }   '<45'|'45-55'|'55-75'|'>75'
  guard_violation           { pattern }

SİSTEM
  quota_fallback_triggered  { provider }
  connection_dropped        { at_sec, recovered }
  relay_performed           { seq, success }
```

### Sentry

```bash
pnpm add @sentry/nextjs --filter web
npx @sentry/wizard@latest -i nextjs
```

```ts
// sentry.client.config.ts
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  tracesSampleRate: 0.1,
  beforeSend(event) {
    // PII scrub — transkript ve hafıza asla gitmesin
    if (event.request?.data) delete event.request.data;
    if (event.extra) {
      for (const k of Object.keys(event.extra)) {
        if (/text|transcript|content|memory|utterance/i.test(k)) {
          delete event.extra[k];
        }
      }
    }
    return event;
  },
});
```

Edge Function'larda `console.error` yeterli — Supabase Dashboard'dan
izlenebiliyor. Sentry'yi Deno'ya sokmak bu aşamada gereksiz.

### Kabul kriterleri

```
[ ] PostHog olayları akıyor (dashboard'da görünüyor)
[ ] track() whitelist ile çalışıyor
[ ] grep taraması boş — içerik sızıntısı yok
[ ] Sentry client + server kurulu, kaynak haritası yüklü
[ ] beforeSend PII scrub aktif — test et: bilerek bir hata fırlat
[ ] Sohbet akışına hiç dokunulmadı
```

---

## A7 · Veritabanı yedekleme cron'u

### Neden GitHub Actions

Supabase Edge Functions Deno'da çalışıyor ve `pg_dump` binary'si yok.
GitHub Actions ücretsiz (2000 dk/ay) ve `pg_dump` var.

```yaml
# .github/workflows/db-backup.yml
name: Nightly DB backup

on:
  schedule:
    - cron: '0 2 * * *'      # 02:00 UTC
  workflow_dispatch:

jobs:
  backup:
    runs-on: ubuntu-latest
    steps:
      - name: Install postgresql-client
        run: |
          sudo apt-get update
          sudo apt-get install -y postgresql-client-16

      - name: Dump
        env:
          PGURL: ${{ secrets.SUPABASE_DB_URL }}
        run: |
          STAMP=$(date -u +%Y-%m-%d)
          pg_dump "$PGURL" --no-owner --no-acl -Fc \
            -f "max-$STAMP.dump"
          ls -lh "max-$STAMP.dump"
          # Boş yedek koruması
          SIZE=$(stat -c%s "max-$STAMP.dump")
          if [ "$SIZE" -lt 10000 ]; then
            echo "Yedek çok küçük, muhtemelen başarısız"; exit 1
          fi

      - name: Upload
        uses: actions/upload-artifact@v4
        with:
          name: db-backup-${{ github.run_id }}
          path: max-*.dump
          retention-days: 14
```

### Gizli anahtar

```
GitHub repo → Settings → Secrets → Actions → New secret
  SUPABASE_DB_URL = <direct connection string, port 5432>
```

⚠ **Pooler değil, direct connection** kullan (port 6543 değil 5432).
Pooler `pg_dump` ile bazı işlemlerde sorun çıkarıyor.

⚠ Repo **private** olmalı. Yedek artifact'ında kişisel veri var.

### Geri yükleme testi — atlanmasın

Yedek alınıyor olması yeterli değil, **geri yüklenebildiği** kanıtlanmalı.

```bash
# Bir kez, boş bir yerel Postgres'te
createdb max_restore_test
pg_restore -d max_restore_test --no-owner max-2026-08-02.dump
psql max_restore_test -c "select count(*) from sessions;"
dropdb max_restore_test
```

```
[ ] Workflow çalışıyor (manuel tetikle, artifact indi)
[ ] Boş yedek koruması var
[ ] Geri yükleme testi bir kez yapıldı
[ ] Repo private
[ ] Yedekler .gitignore'da, commit edilmiyor
```

---

# GRUP B — düşük riskli, analiz tarafı

Sohbetten **sonra** çalışıyor. Bozulursa o seansın raporu eksik kalır,
seans kaybolmaz.

## B1 · Analiz güvenilirliği

### Sorun

`DESIGN-NOTES.md`:

> *"5 arka-plan session-end çağrısının 2'si `sessions.scores` YAZMADI…
> analiz geçişi büyüdükçe (artık 7 adım) `EdgeRuntime.waitUntil`
> bütçesini aşma ihtimali artıyor."*

### Çözüm — üç parça

#### 1. `job_queue`'ya taşı

`TURNS-WHISPER.md` §2.1'de `job_queue` tablosu zaten kuruluyor. Aynı
tabloyu kullan, ikinci bir iş türü ekle.

```
session-end (senkron, hızlı — kullanıcı bekliyor)
  ├─ seans kapat, süre/kelime sayımı
  ├─ transkripti kaydet
  ├─ milestone işaretle (§A2)
  └─ job_queue'ya İKİ iş:
       { job_type: 'analyze_session',    payload: { sessionId } }
       { job_type: 'transcribe_measure', payload: { sessionId } }
```

⚠ `session-end`'in **kullanıcıya dönen kısmı hızlı kalmalı.** AUFLEGEN
hızı değişirse iş yanlış yapılmış.

#### 2. Paralelleştir

```ts
// analyze_session içinde
const results = await Promise.allSettled([
  extractSummary(transcript),
  consolidateMemories(transcript, existingMemories),
  extractOpenLoops(transcript),
  extractErrors(transcript),
  extractLexicalGaps(transcript),
  llmImpression(transcript),
  extractTopics(transcript),
]);

let failed = 0;
for (const [i, r] of results.entries()) {
  if (r.status === 'rejected') {
    failed++;
    console.error(`[analyze] step ${STEP_NAMES[i]} failed:`, r.reason);
  }
}
```

⚠ **`Promise.all` DEĞİL, `Promise.allSettled`.** `Promise.all` bir adım
patlayınca hepsini iptal eder — mevcut sorunun ta kendisi.

#### 3. Durum takibi

```sql
alter table sessions
  add column if not exists analysis_status text not null default 'pending',
      -- pending|running|complete|partial|failed
  add column if not exists analysis_error text,
  add column if not exists analysis_completed_at timestamptz;
```

```ts
session.analysisStatus =
  failed === 0 ? 'complete' :
  failed < results.length ? 'partial' : 'failed';
```

`partial` önemli: 7 adımın 5'i başarılıysa rapor gösterilir, **eksik
bölümler hiç gösterilmez** — boş bölüm gösterip "veri yok" yazma.

### Retry

```ts
job.attempts++;
if (job.attempts >= job.maxAttempts) {
  job.status = 'failed';
} else {
  job.status = 'pending';
  job.nextRunAt = new Date(Date.now() + 2 ** job.attempts * 60_000);
}
```

### Kabul kriterleri

```
[ ] AUFLEGEN hızı DEĞİŞMEDİ — ölç, önce/sonra karşılaştır
[ ] Promise.allSettled kullanılıyor (Promise.all DEĞİL)
[ ] Bir adım bilerek patlatıldığında diğerleri yazılıyor
[ ] analysis_status doğru set ediliyor
[ ] partial durumunda rapor açılıyor, eksik bölüm gizli
[ ] 3 denemeden sonra failed, sonsuz retry yok
[ ] Aynı seans için iki analiz işi oluşmuyor (unique index)
[ ] 10 SEANS ÜST ÜSTE: hepsinde scores yazıldı ← asıl test
```

Son madde bu görevin gerçek kabulü. 10 seans yapmak birkaç gün sürer —
o yüzden B1'i erken yap, sonucu sonra doğrula.

---

## B2 · Duraklama haritası

**Ön koşul:** `TURNS-WHISPER.md` bitmiş olmalı (`turns` dolu).

### Şema

```sql
create table pause_profile (
  user_id       uuid not null references profiles(id) on delete cascade,
  session_id    uuid not null references sessions(id) on delete cascade,
  before_pos    text not null,
  pause_count   int not null,
  mean_pause_ms numeric(8,2) not null,
  max_pause_ms  int not null,
  primary key (user_id, session_id, before_pos)
);

create index on pause_profile (user_id, before_pos);
alter table pause_profile enable row level security;
create policy "own pauses" on pause_profile for all using (user_id = auth.uid());
```

### POS etiketleme — kütüphanesiz

`TURNS-WHISPER.md` §6.2'de tam kod var. Özet: Almanca'da isimler büyük
harfle yazıldığı için sözlük + basit morfoloji %90+ doğru sonuç veriyor.
Bundle şişmiyor.

⚠ Cümle başındaki kelimeler `noun` sayılmasın — `isUtteranceInitial`
kontrolü şart.

### Hesaplama ve gösterim

`TURNS-WHISPER.md` §6.3 ve §6.4'te tam kod ve tasarım var.

Kritik iki kural:

```
· Barlar --max (okra) renginde. KIRMIZI DEĞİL.
  (MAX-DESIGN §6.1.2 — hata bir arıza değil, çalışılacak yer)

· Açıklama cümlesi DETERMINISTIK, LLM'e sordurma.
  Sabit harita: article → "cinsiyet belirsizliği", verb → "Verbstellung"...
```

```
[ ] pause_profile doluyor
[ ] POS dağılımı makul (elle 20 kelime kontrol et)
[ ] Cümle başı kelimeler noun sayılmıyor
[ ] Barlar --max renginde
[ ] Açıklama deterministik, aynı veri → aynı metin
[ ] turns yoksa bölüm HİÇ gösterilmiyor (boş blok değil)
```

---

## B3 · İlerleme ekranı düzeltmeleri

### B3.1 ⚠ Önce teşhis — skorlar neden sıfır

Ekran görüntüsünde `FLUSS 0`, `GRAMMATIK 0`, `WORTSCHATZ 0`,
`VERSTEHEN 0`. 30 sohbetten sonra dört sıfır bir hata, düşük performans
değil.

```sql
-- 1. scores yazılmış mı?
select id, started_at, analysis_status,
       scores, jsonb_object_keys(scores) as keys
from sessions
where user_id = '<uid>'
order by started_at desc limit 10;

-- 2. Anahtar adları tutuyor mu?
--    {fluency:68} yazılıp {fluss:0} okunuyorsa sıfır görünür
select scores from sessions
where scores is not null order by started_at desc limit 1;

-- 3. Kaç seansta scores null?
select count(*) filter (where scores is null) as null_scores,
       count(*) as total
from sessions where user_id = '<uid>';
```

Üç muhtemel sebep:

```
a) scores hiç yazılmamış        → B1 çözüyor
b) anahtar adı uyuşmazlığı      → okuma tarafını düzelt
c) 0 gerçekten yazılmış         → yazma tarafını düzelt
```

**Sebebi bulmadan ekranı düzeltme.** Bozuk veriyi güzelce göstermiş
olursun.

### B3.2 `0` yerine dürüst hal

```
scores null                → "Bu seans analiz edilemedi"  (0 DEĞİL)
analysis_status='partial'  → eksik bölüm hiç gösterilme
< 3 seans                  → "Henüz ölçmek için yeterli veri yok"
< 5 seans                  → trend çizgisi hiç gösterilme
iz verisi yok              → o satır hiç çizilme (boş satır değil)
```

`0` en kötü seçenek — kullanıcı bunu "kötü performans" diye okur.

### B3.3 Etiket kesilmesi

`FLUSS (Akı…`, `WORTSCHATZ…`, `SIFAT ÇEKİ…`, `ENTSCHEIDU…`

```
Çözüm ellipsis DEĞİL:
  · Etiketi kısalt (MAX-DESIGN §7.2: mono etikette uzun Almanca yasak)
  · Veya iki satıra kır
  · Etiket kolonu minmax() ile esnek
```

### B3.4 Çift dillilik

`Fortschritt (İlerleme)`, `LETZTE 17 (Son 17)`,
`HÄUFIGSTE KLASSEN (En Sık Hata Sınıfları)` — ekranın %30'u tekrar.

```
MAX-DESIGN §0.2 dil kuralı:
  Arayüz başlıkları → TÜRKÇE (tek dil)
  Veri etiketleri   → Almanca kalabilir (Fluss, Grammatik — öğrenilen terim)
```

### B3.5 Hata sınıfı adları

`SIFAT ÇEKİ…` Türkçe, `AKKUSATIV/…` Almanca — karışık.

Önerilen: **Almanca terim + altında küçük Türkçe açıklama.** Terimleri
Almanca öğrenmek de işine yarar.

```
ADJEKTIVDEKLINATION          5×
sıfat çekimi
```

### B3.6 `17` vs `30` tutarsızlığı

Üstte `30 Gespräche`, altta `LETZTE 17`. 13 seansın iz verisi yok.

```
Ya hepsini göster, ya sebebini yaz:
  "Son 17 sohbet (13 sohbetin ses verisi yok)"
```

### B3.7 İz yığını en alta

Şu an en üstte ve ekranın yarısını kaplıyor ama en az bilgi veren şey o.
Dekoratif — aşağı insin.

```
Yeni sıra:
  1  Başlık
  2  Son sohbet skorları (delta + 7-seans ortalaması ile)
  3  Hata sınıfları (max 3, 5 değil)
  4  Konu haritası (3 satıra sadeleşmiş)
  5  İz yığını          ← en alta
```

### Kabul kriterleri

```
[ ] Sıfır skorların sebebi BULUNDU ve düzeltildi
[ ] null skorda "analiz edilemedi" gösteriliyor, 0 değil
[ ] Hiçbir etiket kesilmiyor
[ ] Başlıklar tek dilde
[ ] Hata sınıfı adları tutarlı
[ ] Seans sayıları tutarlı veya açıklamalı
[ ] İz yığını en altta
[ ] 390px'te taşma yok
[ ] Sohbete hiç dokunulmadı
```

---

# UYGULAMA SIRASI

```
BUGÜN
  0    Geri dönüş güvenliği — git tag, DB yedek, prompt kopyası
  A2   Kilometre taşı + recording_started_at + purge koşulu
  A3   Ses 30 güne
  → SEANS YAP, kontrol et

HAFTA 1
  A7   Yedekleme cron'u + geri yükleme testi
  A6   PostHog + Sentry
  B1   Analiz güvenilirliği (job_queue + allSettled)
  B3.1 Sıfır skor teşhisi
  → HER GÜN SEANS YAP

HAFTA 2
  A4   Persona şeması (prompt HARİÇ)
  A5   Ana dil parametresi + prompt diff testi
  B3   İlerleme ekranı düzeltmeleri
  → HER GÜN SEANS YAP

HAFTA 3  (TURNS-WHISPER bittikten sonra)
  B2   Duraklama haritası
  A2'  Kilometre taşı aralığını turns'ten yeniden hesapla
```

---

# GERİLEME TESTİ — her hafta sonu

```
DAVRANIŞ — en önemli bölüm
[ ] 5 seans yapıldı, Max'ta hiçbir fark hissedilmedi
[ ] Açılışlar aynı tonda
[ ] Recast çalışıyor, açık düzeltme yok
[ ] AUFLEGEN hızı değişmedi
[ ] Bağlantı ve relay sorunsuz

VERİ
[ ] Son 10 seansta analiz tamamlandı
[ ] Hafıza yazımı bozulmadı
[ ] Hata hedeflemesi aynı sınıfları önceliklendiriyor
[ ] Kilometre taşı kayıtları duruyor

TEKNİK
[ ] tsc --noEmit temiz (tüm paketler)
[ ] Tüm route'lar 200
[ ] Migration'larda DROP/RENAME yok
[ ] Analitikte içerik sızıntısı yok (grep)
[ ] Prompt dosyalarına dokunulmadı (git diff boş)

GÖRSEL
[ ] tokens.css dışında hex yok
[ ] --max/--you color: özelliğinde değil
[ ] Emoji yok, ß yok
```

---

# YAPILMAYACAKLAR — bu turda

| Şey | Neden |
|---|---|
| Prompt şablonlaştırma | C grubu, prompt diff aracı kurulduktan sonra |
| Feature bayrağı açma | C grubu, birer birer, aralarında 3 seans |
| "Hatırladı" direktifi | C grubu |
| Life Engine prompt revizyonu | C grubu |
| Ses hattına dokunmak | D grubu — dokunma |
| `/call` ekranı düzenlemesi | Tek satır `recording_started_at` hariç |
| Auth / RLS / kota | Deploy turu |
| Tanışma görüşmesi | Deploy turu |
| İlerleme ekranı yeniden tasarımı | B3 düzeltmeleri yeterli; yeniden tasarım Whisper sonrası |

---

# SON NOT

Bu turdaki on iki işin **hiçbiri Max'ın davranışına dokunmuyor.** İki
hafta boyunca her akşam normal seansını yapabilmelisin, ve arka planda
ölçüm altyapısı gelişiyor.

Bir şey Max'ı etkiler gibi görünüyorsa **dur ve sor.** Bu turda o tür
bir iş yok — varsa yanlış bir şey yapılıyor demektir.

Ve §0.4'ü atlama. Bir akşam konuşamamak, bu turdaki her şeyden pahalı.
