# TURNS — Whisper entegrasyonu ve gerçek metrik motoru

**Claude Code implementasyon görevi**
Tarih: 2026-08-02 · Tek kullanıcı sürümü (deploy öncesi)

> Bu görev `MAX.md` §11 ve §12'yi **çalışır hale getiriyor.** İkisi de yazılı
> ama `turns` tablosu boş olduğu için hiç çalışmıyor.
>
> **Hiçbir mevcut davranış değişmiyor.** Sohbet akışı, prompt'lar, `/call`
> ekranı, session-end'in mevcut LLM analizi — hepsi olduğu gibi kalıyor.
> Bu görev tamamen **ek bir katman.**

---

## 0. Neden bu görev

### 0.1 Mevcut durum

`DESIGN-NOTES.md`'den:

> *"`turns` tablosu hiç doldurulmuyor — session-end yalnızca transkript
> üzerinde TEK geçişlik bir Gemini Flash analizi yapıyor, turn-bazlı zaman
> damgası veya ses klibi çıkarma motoru yok."*

> *"`topic_profile.depth_score`: gerçek MLR/clause-density/CEFR formülü
> yerine basitleştirilmiş bir vekil."*

Sonuç: `MAX.md` §12'deki ~200 satırlık metrik motoru (MLR, pauseRatio,
latency, MTLD, disfluency) **hiç çalışmıyor.** Skorlar LLM'in holistik
tahmini — aynı transkripti iki kez versen iki farklı sayı gelir.

Bunun görünür sonuçları:

| Nerede | Ne oluyor |
|---|---|
| `/progress` | Skorlar 0 veya tutarsız |
| Rapor barları | Ölçüm değil, tahmin |
| Trend grafiği | İlerleme değil, LLM'in günlük varyansı |
| İkinci deneme | Ses oynatma yok (timestamp yok) |
| Duraklama analizi | Hiç yok |

### 0.2 Neden artık mümkün

Ses kaydı eklendi (Supabase Storage, kullanıcı kanalı, 7 gün retention).
Groq `whisper-large-v3-turbo` **ücretsiz — günde 2000 istek.** Günlük
kullanım: 1.

### 0.3 Bu görevin sonunda ne olacak

```
· turns tablosu her seansta doluyor (kullanıcı + Max)
· MLR, duraklama oranı, cevap gecikmesi, MTLD, disfluency GERÇEK
· Duraklama haritası: hangi kelime türünden önce takılıyorsun
· Söylem belirteci / tereddüt ayrımı
· İkinci deneme'de gerçek zaman damgası
· scoring_version ile trend bütünlüğü korunuyor
```

---

## 1. Mimari karar: AYRI İŞ KUYRUĞU

### 1.1 Neden session-end'e eklenmiyor

`DESIGN-NOTES.md`:

> *"5 arka-plan session-end çağrısının 2'si `sessions.scores` YAZMADI…
> Kök sebep muhtemelen `EdgeRuntime.waitUntil` arka plan görevlerinin
> sınırlı bir çalışma süresi bütçesi olması — analiz geçişi büyüdükçe
> (artık 7 adım) bu bütçeyi aşma ihtimali artıyor."*

Whisper çağrısı 15 dakikalık ses için birkaç saniye sürer. Bunu mevcut
zincire eklemek **zaten kırılgan olan yolu daha da kırılgan yapar.**

### 1.2 Karar

```
session-end        → DEĞİŞMEZ. Mevcut LLM analizi aynen çalışır.
                     Sonunda tek şey ekler: job_queue'ya iş yazar.

transcribe-measure → YENİ Edge Function. Kuyruktan iş alır.
                     Whisper → turns → metrikler → skorlar.
                     Başarısız olursa retry eder.
```

**Bu ayrımın üç faydası var:**
1. `AUFLEGEN` hızı değişmiyor — kullanıcı beklemiyor
2. Whisper başarısız olsa bile seans, transkript ve LLM raporu duruyor
3. `job_queue` altyapısı kuruluyor — `MAX-GELISTIRME.md` §10.3'te zaten
   planlıydı, ve ileride diğer ağır işler de oraya taşınabilir

### 1.3 Kullanıcı ne görüyor

```
/call/done      → değişmez (zaten sayım gösteriyor)
/reports/[id]   → ilk açılışta LLM raporu var, metrik bölümü:
                  "Ölçümler hesaplanıyor."  (mono, --ink-muted, spinner YOK)
                → iş bitince sayfa yenilendiğinde gerçek metrikler
```

Bekleme metni `MAX-DESIGN.md` D9'a uyuyor: spinner yok, tek satır mono.

---

## 2. Şema değişiklikleri

### 2.1 `job_queue` — yeni tablo

```sql
-- supabase/migrations/00XX_job_queue.sql

create table job_queue (
  id            bigserial primary key,
  job_type      text not null,              -- 'transcribe_measure'
  payload       jsonb not null,             -- { sessionId, userId }
  status        text not null default 'pending',
                                            -- pending|running|done|failed
  attempts      int not null default 0,
  max_attempts  int not null default 3,
  next_run_at   timestamptz not null default now(),
  last_error    text,
  locked_at     timestamptz,                -- çift işlemeyi engeller
  created_at    timestamptz not null default now(),
  completed_at  timestamptz
);

create index on job_queue (status, next_run_at) where status = 'pending';
create unique index job_queue_unique_pending
  on job_queue (job_type, (payload->>'sessionId'))
  where status in ('pending','running');
-- ↑ aynı seans için iki iş oluşmasını ENGELLER (idempotency)

alter table job_queue enable row level security;
-- politika: yalnız service_role erişir, kullanıcı erişmez
```

### 2.2 `turns` — mevcut tablo, kolon ekleme

`turns` zaten `MAX.md` §5'te tanımlı. Eksik olanlar:

```sql
alter table turns
  add column if not exists persona text,           -- §6.3 (üçüncü sesler)
  add column if not exists source text not null default 'whisper',
                                                   -- 'whisper'|'realtime'
  add column if not exists segment_conf numeric(4,3),
                                                   -- kelime bazlı YOK, §3.2
  add column if not exists discourse_marker_count int not null default 0,
  add column if not exists hesitation_count int not null default 0,
  add column if not exists l1_filler_count int not null default 0;

-- mevcut filler_count kolonu KALSIN (geriye uyum), ama artık
-- hesitation_count + l1_filler_count toplamı olarak yazılacak
```

### 2.3 `sessions` — ölçüm durumu ve sürüm

```sql
alter table sessions
  add column if not exists measurement_status text not null default 'pending',
      -- pending|running|complete|failed|skipped
  add column if not exists measurement_error text,
  add column if not exists scoring_version int not null default 1,
  add column if not exists asr_masked_ratio numeric(4,3),
  add column if not exists recording_started_at timestamptz;
      -- ↑ ZAMAN EKSENİ HİZALAMASI İÇİN KRİTİK (§4.2)
```

**`recording_started_at` yoksa `latency_ms` hesaplanamaz.** Bunu
`/call` tarafında `MediaRecorder.start()` çağrısının hemen ardından
`Date.now()` olarak kaydet ve `session-end`'e gönder.

### 2.4 Duraklama haritası — yeni tablo

```sql
create table pause_profile (
  user_id       uuid not null references profiles(id) on delete cascade,
  session_id    uuid not null references sessions(id) on delete cascade,
  before_pos    text not null,        -- 'article'|'verb'|'noun'|'prep'|
                                      -- 'adjective'|'conjunction'|'other'
  pause_count   int not null,
  mean_pause_ms numeric(8,2) not null,
  max_pause_ms  int not null,
  primary key (user_id, session_id, before_pos)
);

create index on pause_profile (user_id, before_pos);
```

---

## 3. Groq Whisper entegrasyonu

### 3.1 API çağrısı

```
POST https://api.groq.com/openai/v1/audio/transcriptions
Authorization: Bearer ${GROQ_API_KEY}
Content-Type: multipart/form-data

file                        seans ses dosyası (webm/opus)
model                       whisper-large-v3-turbo
language                    de
response_format             verbose_json
timestamp_granularities[]   word
timestamp_granularities[]   segment
temperature                 0
prompt                      (§3.4)
```

**Doğrulanmış kısıtlar (console.groq.com/docs/speech-to-text):**

```
Max dosya boyutu     25 MB (free tier)     → 15 dk Opus ≈ 2.7 MB ✓
Min süre             0.01 sn
Min faturalanan      10 sn
Desteklenen format   flac mp3 mp4 mpeg mpga m4a ogg wav webm
Ses işleme           16 kHz mono'ya indiriliyor (bizim kayıt zaten öyle)
Rate limit           ~2000 istek/gün (free tier)
```

⚠ **`timestamp_granularities` MUTLAKA hem `word` hem `segment` olsun.**
Yalnız `word` gönderildiğinde bazı istemcilerde `segments` boş dönüyor
(vercel/ai issue #12119) — ve bize `segment.avg_logprob` güven için
gerekiyor (§3.2).

### 3.2 ⚠ KELİME BAZLI GÜVEN SKORU YOK — adaptasyon

`MAX.md` §11.3 Deepgram varsayımıyla yazılmıştı:

```ts
// SPEC'TE YAZAN — Whisper'da BÖYLE BİR ŞEY YOK
const lowConfWords = utt.words.filter(w => w.confidence < CONF_THRESHOLD);
```

**Whisper kelime başına `confidence` döndürmüyor.** Dönen yapı:

```jsonc
{
  "text": "...",
  "segments": [
    {
      "id": 0, "start": 0.0, "end": 4.2, "text": "...",
      "avg_logprob": -0.31,        // ← SEGMENT bazlı güven vekili
      "no_speech_prob": 0.02,      // ← sessizlik/gürültü olasılığı
      "compression_ratio": 1.4     // ← tekrar/halüsinasyon sinyali
    }
  ],
  "words": [
    { "word": "Ich", "start": 0.12, "end": 0.31 }   // confidence YOK
  ]
}
```

**Adaptasyon — iki katmanlı güven:**

```ts
// packages/analysis/src/confidence.ts

/** Segment-level confidence proxy. avg_logprob → 0..1 */
export function segmentConfidence(seg: WhisperSegment): number {
  // avg_logprob tipik aralık: -1.0 (kötü) .. -0.1 (çok iyi)
  const fromLogprob = Math.exp(seg.avg_logprob);       // 0.37 .. 0.90
  // Normalize: -0.6 altı şüpheli kabul
  const norm = Math.max(0, Math.min(1, (seg.avg_logprob + 1.0) / 0.9));

  // Halüsinasyon sinyalleri
  const speechOk   = 1 - seg.no_speech_prob;
  const repeatPenalty = seg.compression_ratio > 2.4 ? 0.5 : 1.0;

  return norm * speechOk * repeatPenalty;
}

export const SEGMENT_CONF_THRESHOLD = 0.55;
```

**İkinci katman — iki-ASR çapraz doğrulama.** `MAX.md` §11.3 bunu zaten
istiyordu ve şimdi gerçekten uygulanabilir: Gemini Live'ın
`inputTranscription` çıktısı elimizde (realtime transkript), Whisper
çıktısı da elimizde. İki bağımsız ASR.

```ts
/**
 * Kelime seviyesinde: Whisper kelimesi realtime transkriptte de var mı?
 * Varsa yüksek güven, yoksa maskele.
 */
export function crossValidate(
  whisperWords: Word[],
  realtimeText: string,
): Word[] {
  const rtTokens = new Set(
    normalize(realtimeText).split(/\s+/)
  );
  return whisperWords.map(w => ({
    ...w,
    agreed: rtTokens.has(normalize(w.word)),
  }));
}

function normalize(s: string): string {
  return s.toLowerCase()
    .replace(/[.,!?;:„"»«]/g, '')
    .replace(/ß/g, 'ss')          // İsviçre yazımı (MAX-DESIGN §7.2)
    .trim();
}
```

**Maskeleme kuralı:**

```
Kelime MASKELENIR ([?] olur) eğer:
  segmentConfidence < 0.55   VEYA   agreed === false

Maskelenen kelimeler:
  · turns.words içinde masked:true ile işaretlenir
  · hata analizine GÖNDERİLMEZ (I6)
  · metrik hesabında kelime sayısına GİRER (konuşulmuş, sadece
    ne dendiği belirsiz) ama disfluency sınıflandırmasına girmez
```

**Seans geçerliliği (`MAX.md` §11.3'ten):**

```ts
if (maskedRatio > 0.15) {
  // Metrikler hesaplanır ama hata defteri GÜNCELLENMEZ
  session.measurement_status = 'complete';
  session.asr_masked_ratio = maskedRatio;
  // Rapor Notice gösterir:
  // "Bu seansta ses kalitesi düşüktü, gramer analizi güvenilir değil."
}
```

### 3.3 Prompt parametresi

Whisper'ın `prompt` alanı (max 224 token) tanım doğruluğunu artırıyor.
Kullanıcıya özel terimleri ver:

```ts
const WHISPER_PROMPT = [
  'Gespräch auf Deutsch mit Schweizer Ausdrücken.',
  'Namen und Begriffe:',
  profile.displayName,
  ...topPersonNames,        // Mia, Anna, Max, Nadine...
  ...topPlaceNames,         // Wädenswil, Zürichsee, Verzasca...
  ...topDomainTerms,        // Lehrstelle, RAV, Shopify, Egli...
].join(' ').slice(0, 800);  // ~224 token güvenli sınır
```

Bu liste `memories` (layer=profile) ve `topic_profile`'dan üretilir,
haftada bir yenilenir. **Etkisi büyük** — özel isimler ve İsviçre
terimleri Whisper'ın en çok yanıldığı yer.

### 3.4 Kota koruması

```ts
// Mevcut quota_counters altyapısını kullan
const GROQ_DAILY_CAP = 1800;   // 2000'e 200 pay bırak

if (await getQuotaUsed(userId, 'groq_stt') >= GROQ_DAILY_CAP) {
  job.status = 'pending';
  job.next_run_at = tomorrowMidnightUtc();
  return;  // ertesi gün işlenir, seans kaybolmaz
}
```

---

## 4. `turns` tablosunu doldurma

### 4.1 İki kaynak

```
speaker='user'   → Whisper (kelime bazlı timestamp)     source='whisper'
speaker='max'    → Gemini Live outputTranscription      source='realtime'
```

**Ses kaydı yalnız kullanıcı kanalıdır** (mevcut karar — Max'ın sesi
kaydedilmiyor, metni zaten var). Yani diarization gerekmiyor, Whisper'ın
tüm çıktısı kullanıcıya ait. Bu büyük bir sadeleştirme.

### 4.2 Zaman ekseni hizalama ⚠ EN KRİTİK KISIM

Whisper zaman damgaları **kayıt başlangıcına göre** (0'dan başlar).
Realtime olayları **epoch ms** cinsinden. İkisini hizalamak lazım,
yoksa `latency_ms` hesaplanamaz.

```ts
// /call tarafında — MediaRecorder.start()'ın HEMEN ardından
const recordingStartedAt = Date.now();
// session-end'e gönder → sessions.recording_started_at

// Realtime olayları da epoch ms ile sakla
// sessions.realtime_transcript içinde:
// [{ role:'max', text:'...', startedAt: 1754..., endedAt: 1754... }]

// Hizalama
function whisperMsToEpoch(whisperSec: number, recStart: number): number {
  return recStart + Math.round(whisperSec * 1000);
}
function epochToSessionMs(epoch: number, recStart: number): number {
  return epoch - recStart;
}
```

**Kabul edilen hata payı:** ±200 ms. `latency_ms` bandı
`[2200, 1100, 500]` olduğu için bu tolere edilebilir.

**`recording_started_at` yoksa:** `latency_ms` null bırakılır, diğer tüm
metrikler hesaplanır. `SCORE_WEIGHTS.fluency` içinde `latencyMs` ağırlığı
kalan metriklere yeniden dağıtılır (§7.3).

### 4.3 Turn segmentasyonu

```ts
const TURN_GAP_MS = 1500;   // bu kadar sessizlikten sonra yeni turn

function buildUserTurns(words: Word[], recStart: number): Turn[] {
  const turns: Turn[] = [];
  let cur: Word[] = [];

  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    const next = words[i + 1];
    const gap = next ? (next.start - words[i].end) * 1000 : Infinity;

    // Max bu boşlukta konuştu mu? Konuştuysa kesin turn sınırı.
    const maxSpokeInGap = maxTurnsOverlap(
      whisperMsToEpoch(words[i].end, recStart),
      next ? whisperMsToEpoch(next.start, recStart) : Infinity,
    );

    if (gap >= TURN_GAP_MS || maxSpokeInGap || !next) {
      turns.push(makeTurn(cur, recStart));
      cur = [];
    }
  }
  return turns;
}
```

Sonra kullanıcı ve Max turn'leri `start_ms`'e göre birleştirilip `idx`
verilir.

### 4.4 Turn başına hesaplananlar

```ts
function makeTurn(words: Word[], recStart: number): Turn {
  const startMs = Math.round(words[0].start * 1000);
  const endMs   = Math.round(words[words.length - 1].end * 1000);

  return {
    speaker: 'user',
    source: 'whisper',
    startMs, endMs,
    text: words.map(w => w.word).join(' '),
    wordCount: words.filter(w => !w.masked).length,
    words: words.map(w => ({
      w: w.word,
      s: Math.round(w.start * 1000),
      e: Math.round(w.end * 1000),
      m: w.masked ?? false,
    })),
    segmentConf: meanSegmentConf(words),
    pauseCount: countPauses(words, 250),
    ...classifyDisfluencies(words),      // §5
    latencyMs: null,                     // sonra doldurulur (§4.2)
  };
}
```

---

## 5. Disfluency sınıflandırması — söylem belirteci ayrımı

### 5.1 Neden bu değişiyor

`MAX.md` §12.2'de:

```ts
fillerPer100: [12, 6, 2]   // ters yönlü — az olan iyi
```

Ama `also`, `halt`, `weisch`, `eigentlich` **doğru kullanıldığında
akıcılık işaretidir**, disfluency değil. Anadili konuşanlar bunları bolca
kullanıyor.

Mevcut formül kullanıcıyı yanlış yöne itiyor — ve kalıp bankası
çalışmaya başlarsa skoru düşürüyor.

### 5.2 Üç sınıf

```ts
// packages/analysis/src/disfluency.ts

/** Hedef dil söylem belirteçleri — akıcılık işareti, ceza YOK */
const DISCOURSE_MARKERS_DE = [
  'also','halt','eigentlich','weisch','weisst','mein','naja','nun',
  'sozusagen','quasi','irgendwie','schon','eben','gäll','gell','oder',
  'jaja','tja','okay','gut',
];

/** Gerçek tereddüt — ceza */
const HESITATION = ['ähm','ähh','äh','ehm','öhm','hm','hmm','mhm','mh'];

/** Ana dil sızması — ceza */
const L1_FILLERS_TR = ['yani','işte','şey','falan','hani','ya','abi'];

export type FillerClass =
  | 'discourse' | 'hesitation' | 'l1' | 'content';

export function classifyToken(
  word: string,
  prevGapMs: number,
  isUtteranceInitial: boolean,
): FillerClass {
  const w = normalize(word);
  if (L1_FILLERS_TR.includes(w)) return 'l1';
  if (HESITATION.includes(w))    return 'hesitation';

  if (DISCOURSE_MARKERS_DE.includes(w)) {
    // 400ms+ duraklamadan HEMEN SONRA geliyorsa tereddüt sayılır
    if (prevGapMs > 400 && !isUtteranceInitial) return 'hesitation';
    return 'discourse';
  }
  return 'content';
}
```

⚠ `also`, `schon`, `eben`, `gut`, `oder` kelimeleri **hem söylem
belirteci hem normal kelime.** Sadece duraklama komşuluğu ve cümle
konumuna bakarak sınıflandır. Şüphedeysen `content` say — yanlış ceza
vermek, kaçırmaktan kötü.

### 5.3 Yeni bantlar

```ts
// MAX.md §12.2 BANDS içine, B1 için:
discourseMarkerPer100: [0, 6, 12],    // DÜZ yönlü — 4-8 arası iyi
hesitationPer100:      [10, 4, 1],    // ters
l1FillerPer100:        [6, 1, 0],     // ters
selfRepairPer100:      [8, 4, 1],     // değişmedi
```

`discourseMarkerPer100` düz yönlü ve alt ucu 0'da ceza veriyor —
**hiç söylem belirteci kullanmamak da bir sorun.** Robotik konuşmak
akıcı değil.

### 5.4 `fillerPer100` geriye uyum

Eski kolon silinmiyor:

```ts
turn.fillerCount = turn.hesitationCount + turn.l1FillerCount;
```

Eski raporlar bozulmuyor, yeni formül `hesitation` + `l1` kullanıyor.

---

## 6. Duraklama haritası — YENİ

### 6.1 Fikir

Duraklamanın **hangi kelimeden önce** geldiği, ne çalışman gerektiğini
söylüyor:

```
Artikel öncesi uzun duraklama   → Genus sorunu (kelime değil)
Fiil öncesi duraklama            → Verbstellung
İsim öncesi duraklama            → kelime eksiği
Edat öncesi duraklama            → Präposition seçimi
```

Bu, hata defterinden bir kat daha derin bir teşhis — çünkü hata *yaptığın*
şeyi değil, *yapamadığın* şeyi gösteriyor.

### 6.2 POS etiketleme — kütüphanesiz

Tam POS tagger gerekmiyor. Almanca için basit sözlük + morfoloji yeterli:

```ts
// packages/analysis/src/pos-lite.ts

const ARTICLES = new Set([
  'der','die','das','den','dem','des','ein','eine','einen','einem',
  'einer','eines','kein','keine','keinen','keinem','keiner',
  'mein','meine','dein','deine','sein','seine','ihr','ihre',
]);

const PREPOSITIONS = new Set([
  'in','an','auf','über','unter','vor','hinter','neben','zwischen',
  'mit','nach','aus','bei','seit','von','zu','durch','für','gegen',
  'ohne','um','wegen','trotz','während','bis','ab','gegenüber',
]);

const CONJUNCTIONS = new Set([
  'und','oder','aber','denn','weil','dass','wenn','als','ob','obwohl',
  'damit','bevor','nachdem','während','sobald','falls','sondern',
]);

const AUX_MODAL = new Set([
  'bin','bist','ist','sind','seid','war','waren','hab','habe','hast',
  'hat','haben','hatte','hatten','werde','wirst','wird','werden',
  'kann','kannst','können','muss','musst','müssen','will','willst',
  'wollen','soll','sollst','sollen','darf','darfst','dürfen','mag',
]);

export function posLite(word: string, nextWord?: string): PosTag {
  const w = normalize(word);
  if (ARTICLES.has(w))      return 'article';
  if (PREPOSITIONS.has(w))  return 'prep';
  if (CONJUNCTIONS.has(w))  return 'conjunction';
  if (AUX_MODAL.has(w))     return 'verb';

  // Büyük harfle başlıyorsa ve cümle başı değilse → isim (Almanca kuralı)
  if (/^[A-ZÄÖÜ]/.test(word)) return 'noun';

  // -en, -st, -te, -t ile biten ve 3+ harf → muhtemelen fiil
  if (/(?:en|st|te|t)$/.test(w) && w.length >= 4) return 'verb';

  // -ig, -lich, -isch, -bar → sıfat
  if (/(?:ig|lich|isch|bar|sam|haft)$/.test(w)) return 'adjective';

  return 'other';
}
```

**Bu kaba bir etiketleyici ve öyle olduğu kabul ediliyor.** Amaç
dilbilimsel doğruluk değil, kaba bir dağılım. `noun` kuralı Almanca'da
%90+ doğru çünkü isimler büyük harfle yazılıyor — ve Whisper büyük
harfleri koruyor.

⚠ Cümle başındaki kelimeler `noun` sayılmasın: `isUtteranceInitial`
kontrolü ekle.

### 6.3 Hesaplama

```ts
const PAUSE_THRESHOLD_MS = 400;   // bunun üstü "duraklama" sayılır

export function buildPauseProfile(turns: Turn[]): PauseProfileRow[] {
  const buckets = new Map<PosTag, number[]>();

  for (const t of turns.filter(t => t.speaker === 'user')) {
    const ws = t.words;
    for (let i = 1; i < ws.length; i++) {
      const gap = ws[i].s - ws[i - 1].e;
      if (gap < PAUSE_THRESHOLD_MS) continue;
      if (ws[i].m) continue;                    // maskeli kelime atla

      const tag = posLite(ws[i].w, ws[i + 1]?.w);
      if (!buckets.has(tag)) buckets.set(tag, []);
      buckets.get(tag)!.push(gap);
    }
  }

  return [...buckets].map(([tag, gaps]) => ({
    beforePos: tag,
    pauseCount: gaps.length,
    meanPauseMs: mean(gaps),
    maxPauseMs: Math.max(...gaps),
  }));
}
```

### 6.4 Gösterim — `/reports/[id]` ve `/progress`

```
NEREDE TAKILIYORSUN

  Artikel öncesi     ████████░░   3.2 sn ort.   12×
  Fiil öncesi        █████░░░░░   1.9 sn         8×
  İsim öncesi        ███░░░░░░░   1.1 sn        15×
  Edat öncesi        ██░░░░░░░░   0.8 sn         6×

  Artikel'den önce en çok duruyorsun — bu kelime eksiği değil,
  cinsiyet (der/die/das) belirsizliği.
```

Son cümle **deterministik üretilir**, LLM'e sordurma. En yüksek ortalama
duraklamaya sahip POS'a göre sabit bir metin haritası:

```ts
const PAUSE_EXPLANATION_TR: Record<PosTag, string> = {
  article: 'bu kelime eksiği değil, cinsiyet (der/die/das) belirsizliği',
  verb: 'fiilin cümlede nereye gideceğini düşünüyorsun — Verbstellung',
  noun: 'kelime arıyorsun — söz varlığı',
  prep: 'hangi edatın geleceğinden emin değilsin',
  adjective: 'sıfat çekimi (Adjektivdeklination)',
  conjunction: 'cümleyi nasıl bağlayacağını planlıyorsun',
  other: '',
};
```

Barlar `--max` (okra) renginde — kırmızı değil (`MAX-DESIGN.md` §6.1.2).

---

## 7. Metrik motorunun bağlanması

### 7.1 `MAX.md` §12 zaten yazılı

`packages/analysis/src/metrics.ts` içindeki fonksiyonlar (`MLR`, `MTLD`,
`scoreMetric`, `BANDS`, `SCORE_WEIGHTS`) **var ve doğru.** Tek eksik:
girdi. Şimdi `turns` dolduğu için girdi geldi.

```ts
// transcribe-measure sonunda
const raw = computeRawMetrics(turns, session);
const scores = computeScores(raw, profile.levelNumeric, session.mode);

await db.update(sessions).set({
  metrics: raw,
  scores: scores,
  scoring_version: 2,
  measurement_status: 'complete',
}).where(eq(sessions.id, sessionId));
```

### 7.2 Mevcut LLM skorlarıyla çakışma

`session-end` şu an LLM tabanlı holistik skor yazıyor. Bu görev bittiğinde
**iki kaynak var.** Karar:

```
sessions.scores            → GERÇEK metrik motoru (scoring_version=2)
sessions.llm_impression    → LLM'in holistik yargısı (yeni kolon)
```

```sql
alter table sessions add column if not exists llm_impression jsonb;
```

**Neden ikisi de tutuluyor:** LLM yargısı formülün göremediği şeyleri
yakalıyor (bağlam uygunluğu, doğallık, mizah). Rapor nesrinde
kullanılabilir. Ama **barlar ve trend gerçek metrikten** gelir.

`session-end` şu anki skor yazımını `llm_impression`'a taşı, `scores`'a
dokunmasın.

### 7.3 Eksik metrik durumunda ağırlık dağıtımı

```ts
function redistributeWeights(
  weights: Record<string, number>,
  available: string[],
): Record<string, number> {
  const total = available.reduce((s, k) => s + (weights[k] ?? 0), 0);
  if (total === 0) return weights;
  return Object.fromEntries(
    available.map(k => [k, (weights[k] ?? 0) / total])
  );
}
```

`latencyMs` yoksa (recording_started_at eksik) akıcılık skoru kalan beş
metrikten hesaplanır.

### 7.4 `scoring_version` — trend bütünlüğü ⚠

Formül değişti. Eski seansların skorları yeni formülle **karşılaştırılamaz.**

```
scoring_version = 1   → LLM holistik (eski seanslar)
scoring_version = 2   → gerçek metrik motoru
```

**`/progress` trend grafiğinde:**

```
· Sürüm değişim noktasında DİKEY KESİKLİ ÇİZGİ
· Altında mono etiket: "ölçüm yöntemi değişti"
· Sürüm 1 ve 2 verisi AYNI çizgide birleştirilmez
```

Sessizce birleştirmek grafiği yalancı yapar.

**Geriye dönük hesaplama:** ses kaydı hâlâ duran seanslar (7 gün)
yeniden işlenebilir — `backfill` scripti (§9.3). Sesi silinmiş eski
seanslar `scoring_version=1` olarak kalır, bu normal.

---

## 8. İkinci deneme — ses oynatma tamamlanıyor

`DESIGN-NOTES.md` diyor ki bu kısım yapılmadı çünkü timestamp yoktu ve
sahte timestamp göstermek §8.8 (uydurma veri yasağı) ihlali olurdu.
**Doğru karardı.** Şimdi gerçek timestamp var.

```ts
// lexical_gaps → turns eşleştirme
// gap.attempted metnini turns içinde ara (fuzzy, normalize edilmiş)
const turn = findTurnContaining(turns, gap.attempted);
if (turn) {
  gap.turn_id = turn.id;
  gap.audio_start_ms = Math.max(0, turn.start_ms - 1500);  // 1.5 sn önce
  gap.audio_end_ms   = turn.end_ms + 500;
}
```

```sql
alter table lexical_gaps
  add column if not exists turn_id bigint references turns(id) on delete set null,
  add column if not exists audio_start_ms int,
  add column if not exists audio_end_ms int;
```

Rapor bölümü:

```
ZWEITER VERSUCH

  [▶ 04:12]  Burada takıldın
             „das Ding zum Fisch fangen"
             → die Angelrute

  [ NOCHMAL VERSUCHEN ]
```

`audio_start_ms` yoksa (eşleşme bulunamadı) **oynat butonu gösterilmez**,
mevcut metin tabanlı hali kullanılır. Sahte zaman damgası asla.

---

## 9. Uygulama sırası

### 9.1 Adımlar

```
[ ] 1  Migration: job_queue, turns kolonları, sessions kolonları,
       pause_profile, lexical_gaps kolonları
[ ] 2  /call: recording_started_at kaydı + session-end'e iletim
[ ] 3  session-end: mevcut skoru llm_impression'a taşı,
       job_queue'ya iş yaz. BAŞKA HİÇBİR ŞEY DEĞİŞMESİN.
[ ] 4  packages/analysis: confidence.ts, disfluency.ts, pos-lite.ts
[ ] 5  Edge Function: transcribe-measure
[ ] 6  pg_cron: her 2 dakikada bir kuyruk işleyici
[ ] 7  Metrik motorunu bağla (§7)
[ ] 8  pause_profile hesaplama + gösterim
[ ] 9  /reports/[id]: ölçüm bekleme hali + duraklama haritası
[ ] 10 /progress: scoring_version kesikli çizgi
[ ] 11 lexical_gaps ↔ turns eşleştirme, ses oynatma
[ ] 12 Backfill scripti (§9.3)
```

### 9.2 Kuyruk işleyici

```sql
select cron.schedule('process-job-queue', '*/2 * * * *',
  $$ select net.http_post(
       url := 'https://<ref>.supabase.co/functions/v1/process-jobs',
       headers := jsonb_build_object('x-cron-secret', '<secret>')
     ) $$);
```

```ts
// Retry: exponential backoff
job.attempts++;
job.next_run_at = new Date(Date.now() + Math.pow(2, job.attempts) * 60_000);
if (job.attempts >= job.max_attempts) {
  job.status = 'failed';
  session.measurement_status = 'failed';
  session.measurement_error = job.last_error;
}
```

`locked_at` ile çift işleme koruması: `update ... where status='pending'
and (locked_at is null or locked_at < now() - interval '10 minutes')`.

### 9.3 Backfill

```
scripts/backfill-measurements.ts

· sessions where audio_url is not null and measurement_status='pending'
· Her biri için job_queue'ya iş yaz
· Kota tavanına dikkat: günde max 50 backfill işi
· Sonuç raporu: kaç seans işlendi, kaç tanesi maskelenme yüzünden
  hata defterine girmedi
```

---

## 10. Hata halleri

| Durum | Davranış |
|---|---|
| Ses dosyası yok (eski seans) | `measurement_status='skipped'`. Rapor LLM verisiyle gösterilir |
| Ses dosyası > 25 MB | Parçala (10'ar dakika) veya `skipped`. 15 dk kayıt asla aşmaz |
| Groq 429 (kota) | İş ertesi güne ertelenir, `pending` kalır |
| Groq 5xx | Retry, 3 deneme |
| Whisper boş `words` dizisi | `timestamp_granularities` parametresini kontrol et. `failed` |
| `maskedRatio > 0.15` | Metrikler yazılır, hata defteri güncellenmez, rapor Notice gösterir |
| `recording_started_at` yok | `latency_ms` null, diğer metrikler hesaplanır, ağırlık dağıtılır |
| Seans < 4 dk veya < 120 kelime | `measurement_status='skipped'` — `MAX.md` §12.4 geçerlilik kuralı |
| `mode='assessment'` | Ölçülür ama trende girmez (mevcut kural) |
| Turn eşleştirme başarısız | `lexical_gaps.turn_id` null, oynat butonu gösterilmez |

---

## 11. Kabul kriterleri

```
VERİ
[ ] Bir seans sonrası turns tablosunda hem 'user' hem 'max' satırları var
[ ] user turn'lerinde words jsonb dolu, timestamp'ler artan sırada
[ ] Maskelenen kelimeler m:true ile işaretli
[ ] sessions.metrics içinde MLR, pauseRatio, wpm, mtld GERÇEK değerler
[ ] sessions.scores scoring_version=2 ile yazılmış
[ ] sessions.llm_impression eski LLM yargısını tutuyor
[ ] pause_profile satırları oluşmuş

DOĞRULUK
[ ] Aynı seansı iki kez işle → AYNI metrikler (determinizm testi)
[ ] Elle sayılan bir 60 sn kesitin kelime sayısı ±%3 tutuyor
[ ] Bilinçli olarak 3 sn duraklanmış bir kayıtta pauseCount doğru
[ ] Türkçe kelime söylenmiş bir kayıtta l1FillerCount > 0
[ ] "also" cümle başında → discourse, uzun duraklamadan sonra → hesitation

GÜVENİLİRLİK
[ ] AUFLEGEN hızı DEĞİŞMEDİ (session-end'e ağır iş eklenmedi)
[ ] Whisper başarısız olsa bile seans + LLM raporu duruyor
[ ] Aynı seans için ikinci bir iş oluşmuyor (unique index)
[ ] 3 başarısız denemeden sonra failed, sonsuz retry yok
[ ] Kota dolduğunda iş ertesi güne erteleniyor, kaybolmuyor

ARAYÜZ
[ ] Ölçüm beklerken tek satır mono metin, SPINNER YOK
[ ] Duraklama haritası --max renginde, kırmızı değil
[ ] Duraklama açıklaması deterministik (LLM değil)
[ ] scoring_version değişiminde trend grafiğinde kesikli çizgi
[ ] maskedRatio yüksekse rapor Notice gösteriyor
[ ] audio_start_ms yoksa oynat butonu HİÇ gösterilmiyor

KORUNAN
[ ] Sohbet akışı, prompt'lar, /call ekranı değişmedi
[ ] session-end'in mevcut analiz adımları çalışıyor
[ ] fillerCount kolonu geriye uyumlu doldu
[ ] Kodda tokens.css dışında hex yok, emoji yok, ß yok
```

---

## 12. Test planı

### 12.1 Kalibrasyon kaydı — ilk iş

60 saniyelik tek bir kayıt yap, içinde dört rejim olsun:

```
0-15 sn    normal konuşma
15-25 sn   fısıltı
25-35 sn   yüksek sesle
35-45 sn   kasıtlı 3 sn duraklama × 3
45-60 sn   içinde "yani", "işte" geçen Türkçe kaçışlı cümle
```

Bu tek kayıt hem Whisper doğruluğunu hem disfluency sınıflandırmasını
hem duraklama tespitini test ediyor. Beklenen sonuçları elle yaz, koda
karşı doğrula.

### 12.2 Fixture'lar

```
fixtures/whisper/
  clean-15min.json        temiz kayıt, yüksek güven
  noisy.json              maskedRatio > 0.15 → hata defteri güncellenmemeli
  short.json              3 dk → skipped
  no-recording-start.json latency null, ağırlık dağıtımı
  tr-heavy.json           çok Türkçe kaçış
  empty-words.json        Whisper words boş → failed
```

### 12.3 Determinizm

Aynı fixture'ı 5 kez işle, çıkan `metrics` birebir aynı olmalı. Farklıysa
bir yerde LLM veya rastgelelik sızmış.

---

## 13. Yapılmayacaklar

| Şey | Neden |
|---|---|
| Whisper'ı session-end'e eklemek | Zaten kırılgan yolu daha kırılgan yapar (§1.1) |
| Sahte kelime bazlı confidence üretmek | Whisper vermiyor. Segment + çapraz doğrulama kullan (§3.2) |
| Diarization | Ses kaydı yalnız kullanıcı kanalı — gerek yok |
| Tam POS tagger kütüphanesi | Bundle şişirir. `pos-lite` kaba ama yeterli (§6.2) |
| Duraklama açıklamasını LLM'e yazdırmak | Her seferinde farklı metin çıkar. Sabit harita (§6.4) |
| Eski seansların skorlarını sessizce yeni formülle birleştirmek | Trend yalan söyler (§7.4) |
| `sessions.scores`'a LLM yargısı yazmaya devam etmek | İki kaynak karışır. `llm_impression`'a taşı (§7.2) |
| Ses oynatma için sahte timestamp | §8.8 uydurma veri yasağı |
| Metrikleri `/call` ekranında göstermek | D1 — kalıcı olarak hayır |

---

## 14. Env

```bash
GROQ_API_KEY=                    # ücretsiz, console.groq.com
GROQ_STT_MODEL=whisper-large-v3-turbo
GROQ_DAILY_CAP=1800
JOB_QUEUE_CRON_SECRET=           # cron → process-jobs yetkilendirmesi
```

---

## 15. Son not

Bu görev yeni bir özellik eklemiyor — **zaten yazılmış ama çalışmayan bir
motoru çalıştırıyor.** `MAX.md` §12 aylar önce yazıldı ve bugüne kadar
tek satırı çalışmadı.

Bittiğinde ilerleme ekranındaki sayılar bir tahmin değil, bir ölçüm olacak.
Ve bu, ürünün "gerçekten ölçüyor" iddiasının tek dayanağı.

**Sıra önemli:** §9.1'deki 3. adımı (session-end'e dokunma) dikkatli yap.
Orası şu an çalışan en kırılgan yer, ve tek yapması gereken kuyruğa bir
satır yazmak.
