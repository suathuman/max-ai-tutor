# MAX — Lean-Cost Architecture

**Override document for MAX.md v1.0**
Tarih: 2026-07-28

> Bu doküman MAX.md'nin **§4 (Teknoloji Yığını)**, **§17 (Maliyet Modeli)** ve
> **§3.1'in async katmanını** geçersiz kılar. Diğer tüm bölümler aynen geçerlidir.
> Çelişki durumunda **bu doküman kazanır**.
>
> Design invariant'lar (§1) değişmedi. Maliyet düşürmek için I1–I10'dan hiçbiri
> feda edilmiyor. Feda edilen tek şey: **ses kalitesi ve gecikme, Tier 0'da.**

---

## L1. Fiyat verilerinin geçerliliği

Aşağıdaki tüm sayılar **Temmuz 2026** itibarıyla toplanmıştır. Bu piyasada
fiyatlar ve free tier limitleri 2-3 ayda bir değişiyor ve Aralık 2025'te
Gemini kotaları %50-80 kesildi. **Implementasyona başlarken her satırı
kaynağından doğrula.** Doğrulanmış sayıları `COSTS.md`'ye yaz.

Doğrulama kaynakları:
```
ai.google.dev/gemini-api/docs/pricing        # Gemini + Live API
ai.google.dev/gemini-api/docs/rate-limits    # free tier kotaları
console.groq.com/docs/rate-limits            # Groq free tier
deepgram.com/pricing                          # Deepgram + $200 kredi
supabase.com/pricing                          # free tier limitleri
developers.cloudflare.com/r2/pricing          # R2 free tier
```

---

## L2. Üç kademe

Aynı mimari, üç maliyet noktası. Faz 1'de Tier 0 ile başla, işleyince Tier 1'e geç.

| | **Tier 0** | **Tier 1** ← hedef | **Tier 2** |
|---|---|---|---|
| Aylık maliyet | **$0** | **~$0–6** | ~$18–28 |
| Ses mimarisi | Chained (tarayıcı STT + LLM + tarayıcı TTS) | Gemini Live **free tier** | Gemini Live **paid** |
| Gecikme | 1.2–2.5 s | ~500–700 ms | ~500–700 ms |
| Söz kesme (barge-in) | Yok | Var | Var |
| Ses kalitesi | OS sesi, robotik | Doğal, duygu tonlu | Doğal |
| Veri gizliliği | Tarayıcı STT → Google'a gider | **Google eğitimde kullanabilir** | Eğitimde kullanılmaz |
| Kullanım hakkı | Kişisel | Kişisel (İsviçre kısıtı, §L6) | Ticari OK |
| Ne zaman | İskelet/prototip | **Günlük kullanım** | Ürünleştirme |

**Karar: Faz 1'i Tier 0 ile başlat, ama Tier 1'e 1 gün içinde geç.**
Tier 0'ın tek işi provider abstraction'ın gerçekten çalıştığını kanıtlamak ve
Gemini kotası tükendiğinde/kesildiğinde ürünün ölmemesini garanti etmek.
Tier 0 ile günlük kullanım denemesi yapma — robotik ses I4'ü (Max arkadaş gibi
hissetsin) baltalar ve projeden erken vazgeçmene yol açar.

---

## L3. Tier 1 yığını (REPLACES §4)

| Katman | Seçim | Maliyet | Limit / risk |
|---|---|---|---|
| Realtime ses | **Gemini Live API, free tier** (`gemini-2.5-flash-native-audio-*` veya güncel `*-flash-live-*`) | $0 | Preview model, ID'ler değişiyor. Oturum limitleri §L5. |
| Fallback ses | Chained: Web Speech API + Gemini Flash + SpeechSynthesis | $0 | Kota tükenirse otomatik devreye girer |
| Analiz ASR | **Groq, `whisper-large-v3-turbo`** | $0 (free tier: ~2000 istek/gün) | Günde 1-2 istek kullanacaksın. Fiilen sınırsız. |
| Yedek ASR | Deepgram Nova-3 batch ($200 kayıt kredisi) | $0 (yıllarca) | ~$0.26/saat. Aylık 4 saatlik kullanımda kredi ~15 yıl yeter. |
| Hata çıkarımı LLM | Gemini Flash (free tier) | $0 | 1500 RPD. Seans başına 2 çağrı → sorun yok. |
| Rapor nesri LLM | Gemini 2.5 Pro (free tier) | $0 | **50 RPD.** Günde 1 rapor → tam sığar. Kaliteyi buraya harca. |
| Consolidation LLM | Gemini Flash-Lite (free tier) | $0 | 1000+ RPD |
| Telaffuz | Azure Speech **F0** | $0 | 5 ses saati/ay ücretsiz. 3 seansta 1 örnekleme ile ~1 saat/ay → rahat sığar. |
| DB + vektör + auth | Supabase Free | $0 | 500 MB DB, 1 GB storage. 7 gün hareketsizlikte projeyi duraklatır — günlük kullanımda sorun yok. |
| Ses depolama | Cloudflare R2 Free | $0 | 10 GB. §L4'teki retention ile ~150 MB kullanacaksın. |
| Async orchestration | **Supabase Edge Functions + pg_cron + pg_net** | $0 | n8n YERİNE. Sebep §L7. |
| Frontend hosting | Vercel Hobby | $0 | Kişisel kullanım. Ticari kullanım Hobby'de yasak → ürünleştirmede Pro ($20). |
| Push | Web Push (VAPID, self-hosted) | $0 | Servis yok, kütüphane yeter (`web-push`) |
| Proaktif mesaj TTS | Metni gönder, **client'ta** `SpeechSynthesis` ile okut | $0 | Sunucuda TTS üretme. Ses dosyası da saklamıyorsun. |
| Embedding | Gemini `text-embedding-004` free tier | $0 | 100 RPM / 1000 RPD |

**Toplam: $0/ay.** Aşılırsa tek kalem Gemini Live kotası olur → o ay Tier 2'ye
geçilir (~$0.02-0.03/dk).

### Değişen env vars

```bash
# §23'ün yerine
VOICE_PROVIDER=gemini-live-free
VOICE_PROVIDER_FALLBACK=browser-chained     # Tier 0 zinciri, kota koruması
GEMINI_API_KEY=                              # billing KAPALI projeden
GROQ_API_KEY=
DEEPGRAM_API_KEY=                            # yedek, $200 kredi

# LLM kademelendirmesi — kalite bütçesi burada dağıtılıyor
LLM_ERROR_EXTRACTION=gemini-flash
LLM_REPORT_PROSE=gemini-2.5-pro              # 50 RPD, günde 1 kullan
LLM_CONSOLIDATION=gemini-flash-lite

# Kota koruması
DAILY_LIVE_MINUTES_CAP=25
MONTHLY_BUDGET_USD=0
FALLBACK_ON_QUOTA_ERROR=true
```

---

## L4. Depolama stratejisi (yeni)

En büyük gizli maliyet kalemi ses depolama. Çözüm: **sakla ama kısa süre.**

```
Kayıt: Opus mono, 24 kbps, 16 kHz
       → 15 dk seans ≈ 2.7 MB (kullanıcı) + 2.7 MB (Max)
       → Max'ın sesini HİÇ saklama: metni var, gerekirse tekrar üretilir
       → 15 dk seans ≈ 2.7 MB

Retention:
  Ham ses:      7 gün   (rapordaki hatayı dinlemek için yeterli)
  Transkript:   süresiz (metin, bedava)
  Kelime ts:    süresiz (JSON, bedava)

Aylık kullanım: 30 × 2.7 MB = ~81 MB, 7 gün retention ile
                sürekli ~20 MB → R2 10 GB free tier'ın %0.2'si
```

`pg_cron` gecelik job: 7 günden eski `audio_url` kayıtlarını R2'den sil,
DB'de `audio_url = null` yap, `audio_deleted_at` işaretle. Rapor ekranında
"kayıt silindi" göster.

**16 kHz kararı:** Realtime API girdisi zaten 16 kHz PCM istiyor, ve Whisper
16 kHz'de eğitildi. Daha yükseği ne ASR'a ne analize fayda sağlar, sadece
dosyayı büyütür.

---

## L5. Gemini Live oturum limitleri (KRİTİK — mimariyi etkiler)

Bu sadece maliyet değil, **tasarım kısıtı**. Doğrulanmış limitler:

```
Bağlantı süresi:        ~10 dakika
Oturum süresi (audio):  15 dakika
Oturum context window:  128k token
Aşılırsa:               BAĞLANTI KESİLİR
                        (kapanmadan önce "going away" bildirimi gelir)
```

Senin hedef seans süren 15 dk → **tam limitte.** Bu, session resumption'ı
opsiyonel değil zorunlu yapıyor.

### Gerekli implementasyon: sessiz oturum devri

```ts
// apps/web/lib/voice/session-relay.ts

const CONNECTION_BUDGET_MS = 8 * 60 * 1000;   // 10 dk limitten önce devret

async function relaySession(current: LiveSession, ctx: SessionContext) {
  // 1. Konuşma geçmişini özetle (mevcut trimSessionContext'i kullan)
  const carry = await summarizeForCarryover(current.turns);

  // 2. Yeni bağlantıyı ARKA PLANDA aç, context'e özeti enjekte et
  const next = await provider.connect({
    ...ctx,
    carryover: carry,
    directive: 'Führe das Gespräch nahtlos weiter. Erwähne KEINEN Unterbruch.',
  });

  // 3. Kullanıcı sessizken (Max konuşmuyor, kullanıcı konuşmuyor) devret
  await waitForSilenceWindow(400);   // ms
  await current.close();
  return next;
}
```

**Kural:** Devir kullanıcıya **hiç belli edilmez**. Max "wo waren wir?" demez.
Devir anında ses kesilirse deneme başarısız sayılır ve eski bağlantı korunur.

**Yan fayda:** Devir aynı zamanda en büyük maliyet optimizasyonu. Context
sıfırlanır → §L8'deki kuadratik büyüme kırılır.

**Test:** `fixtures/` altına 25 dakikalık bir senaryo koy, 3 devir olmalı ve
transkript sürekli olmalı.

---

## L6. Free tier tuzakları (okumadan başlama)

### T1 — Billing açarsan free tier YOK OLUR
Bir Google Cloud projesinde billing etkinleştirildiği anda o projenin free
tier'ı tamamen kaybolur. Geri dönüşü yok.

**Zorunlu kurulum: iki ayrı proje.**
```
max-free    → billing KAPALI. Günlük kullanım. GEMINI_API_KEY buradan.
max-paid    → billing AÇIK. Sadece ürünleştirme/yük testi. Ayrı key.
```

### T2 — Free tier verisi eğitimde kullanılır
Gemini free tier'da gönderdiğin içerik Google tarafından modelleri
iyileştirmek için kullanılabilir. Paid tier ve Vertex AI'da kullanılmaz.

**Bu senin durumunda önemsiz bir detay değil.** Max'la konuşacağın şeyler:
Bunlar sesli olarak ve tam kimlikle gidiyor.

Bu bilinçli bir karar olmalı (§L11 D7). Üç seçenek:
1. Kabul et — kişisel proje, risk toleransı senin
2. Tier 2'ye geç (paid) — ~$18-28/ay, eğitim yok
3. Hassas konu filtresi: `topic_blocklist`'e mali/hukuki konuları ekle,
   Max o konulara girmez. Kısmi koruma, tam değil.

### T3 — İsviçre kısıtı
Gemini free tier'ın AB/AEA/İngiltere/**İsviçre**'deki kullanıcılara hizmet
sunmak için kullanılamayacağına dair kısıt raporlanıyor. Kendi kişisel
kullanımın büyük olasılıkla bunun kapsamı dışında ("serving users" ≠ kendi
kullanımın), ama **ürünleştirirsen ilk günden paid tier zorunlu.**

Bunu §17.3'teki fiyatlandırma hesabına doğrudan yansıt: İsviçre'den DACH'a
satacaksan free tier bir seçenek değil, maliyet tabanın Tier 2.

### T4 — Preview model ID'leri değişiyor
Live API native audio modelleri preview ekiyle geliyor ve isimler dönüyor.
Model ID'sini **env var'da tut, kodda hardcode etme.** 404 alırsan
`/api/health/models` endpoint'i güncel listeyi çeksin ve logla.

### T5 — Cloud kredileri Gemini API'ye geçmiyor
2 Mart 2026'dan sonra verilen Google Cloud welcome/trial kredileri Gemini API
veya AI Studio kullanımını ödemiyor. "$300 kredim var" diye plan yapma.

---

## L7. n8n → Supabase Edge Functions (REPLACES §3.1 async katmanı)

**n8n neden çıktı:** Self-hosted n8n bir sunucu ister (Hetzner CX11 ≈ €4-5/ay).
Tek kalemde aylık maliyetin tamamı bu olur — hesaplanan diğer her şey $0.
n8n Cloud daha pahalı. Kendi bilgisayarında Docker'da çalıştırmak bedava ama
gecelik cron'lar PC kapalıyken çalışmaz.

**Yerine:**

```
Supabase Edge Functions (Deno)  → adım A–I zinciri
pg_cron                          → zamanlanmış işler
pg_net                           → HTTP çağrıları DB'den
Database Webhooks                → sessions.status değişince tetikle
```

Free tier'da yeterli: 500k Edge Function çağrısı/ay (sen ~200 kullanacaksın).

### Fonksiyon haritası

```
supabase/functions/
├── session-start/          # token mint + context bundle (§7.3)
├── session-end/            # kayıt kapat, analiz zincirini tetikle
├── analyze-session/        # A→F: ASR, gate, hata çıkarımı, metrik, rapor
├── consolidate-memory/     # §9.2
├── life-engine/            # cron: Pazartesi 06:00
├── proactive-message/      # cron: günlük, rastgele saat
├── monthly-report/         # cron: ayın 1'i
├── memory-rollup/          # cron: gecelik
└── purge-audio/            # cron: gecelik, 7 günden eski sesi sil
```

### Cron kurulumu

```sql
select cron.schedule('life-engine', '0 5 * * 1',  -- UTC, Pazartesi
  $$ select net.http_post(
       url := current_setting('app.functions_url') || '/life-engine',
       headers := jsonb_build_object('Authorization',
                    'Bearer ' || current_setting('app.service_key'))
     ) $$);

select cron.schedule('purge-audio', '0 2 * * *', $$ ... $$);
select cron.schedule('monthly-report', '0 7 1 * *', $$ ... $$);
```

### Analiz zinciri — retry ile

Edge Function'larda n8n'in görsel retry'ı yok. Elle kur:

```sql
create table job_queue (
  id          bigserial primary key,
  job_type    text not null,
  payload     jsonb not null,
  status      text not null default 'pending',  -- pending|running|done|failed
  attempts    int not null default 0,
  max_attempts int not null default 3,
  next_run_at timestamptz not null default now(),
  last_error  text,
  created_at  timestamptz not null default now()
);

create index on job_queue (status, next_run_at) where status = 'pending';
```

`pg_cron` her 2 dakikada bir `pending` ve `next_run_at <= now()` olanları
çeker. Başarısızlıkta `attempts++`, `next_run_at = now() + (2^attempts) minutes`.

**Repo değişikliği (§22):** `apps/n8n/` klasörünü sil, `supabase/functions/`
ekle. Diğer yapı aynı.

> **Not:** n8n'i tamamen bırakmak istemiyorsan alternatif: analiz zincirini
> Edge Functions'ta tut, ama Life Engine ve proaktif mesaj gibi "yaratıcı"
> işleri lokal n8n'de tut. Bunlar gecikmeye toleranslı — PC 2 gün kapalı
> kalırsa Life Engine 2 gün sonra çalışır, kimse ölmez. Yine $0.

---

## L8. Maliyet mühendisliği — etki sırasına göre (REPLACES §17.2)

Tier 2'ye geçmen gerekirse veya ürünleştirirsen, etkisi en büyükten küçüğe:

### 1. Context birikmesini kır — %50-70 tasarruf
Live API'de oturum context'i her turn'de **yeniden işlenir ve yeniden
faturalanır**: mevcut turn + önceki tüm turn'ler. 15 dakikalık bir seansta
maliyetin çoğu baz dakika ücreti değil, bu birikim.

```
Naif:     T1..T20 → toplam işlenen token ≈ n²/2 büyür
Trimli:   20 turn'de bir özetle → lineer
Devirli:  8 dakikada bir oturum devri (§L5) → context sıfırlanır
```

§L5'teki session relay bunu zaten yapıyor. Tek bir kod parçası, maliyetin
yarısı. Bunu Faz 1'de kur, sonraya bırakma.

### 2. Prompt caching — %20-30
L0+L1+L2 (≈2500 token) sabit. Cache'le. §7.1'deki katman sırası tam bu yüzden
sabit içerik başta.

### 3. Max'ın sesini saklamayı bırak — depolama yarıya
Metni var. Gerekirse TTS ile yeniden üretilir. §L4.

### 4. Telaffuz analizini örnekle — %66
Her seans değil, 3 seansta 1. Fonem trendleri seans bazında zaten gürültülü,
hiçbir şey kaybetmiyorsun. Azure F0'ın 5 saatlik ücretsiz kotasına da böyle
sığıyor.

### 5. LLM kademelendirmesi
Hata çıkarımı → Flash yeterli (structured output, yaratıcılık gerekmiyor).
Rapor nesri → Pro (kaliteyi burada görürsün, günde 1 çağrı).
Consolidation → Flash-Lite.

### 6. Batch mode
Gemini'de batch %50 indirimli. Analiz zinciri gerçek zamanlı olmak zorunda
değil — rapor 3 dk yerine 20 dk sonra gelse ne olur? Hiçbir şey.
**Ama:** ilk hafta batch kullanma. Hızlı geri bildirim döngüsü lazım,
prompt'ları iterasyona sokacaksın.

### 7. Analiz için sadece kullanıcı sesini gönder
Max'ın sesini ASR'a sokma. Metni zaten elinde. Analiz edilen dakikayı
yarıya indirir. (§16.5'teki iki kanallı kayıt tam bunun için.)

### 8. Kısa seans varsayılanı
Ana ekranda süre seçimi yok (§15.4) ama sistem 12 dakikada Max'a doğal bir
kapanış sinyali verebilir: `"Ey, ich muss langsam los — Nadine wartet."`
Kullanıcı devam etmek isterse eder. Ortalama seansı 15'ten 11'e indirir.
**Bunu ancak maliyet gerçekten sıkarsa aç** — I9 ve I3'e yakın bir müdahale.

---

## L9. Kota koruma katmanı (yeni, zorunlu)

Free tier'da çalışırken kota tükenmesi **sessizce ürünü bozar**. 429 alınca
kullanıcı boş ekrana bakar. Bunu baştan kur.

```ts
// apps/web/lib/quota/guard.ts

interface QuotaState {
  liveMinutesToday: number;
  llmRequestsToday: Record<string, number>;
  lastQuotaError: { provider: string; at: Date } | null;
}

const CAPS = {
  liveMinutesToday: Number(process.env.DAILY_LIVE_MINUTES_CAP ?? 25),
  'gemini-2.5-pro': 45,        // 50 RPD limitine 5 pay bırak
  'gemini-flash': 1300,        // 1500 RPD
  'groq-whisper': 1800,        // 2000/gün
};

async function preflightSession(): Promise<PreflightResult> {
  const q = await getQuotaState();

  if (q.liveMinutesToday >= CAPS.liveMinutesToday) {
    return {
      allow: true,
      provider: 'browser-chained',        // Tier 0'a düş
      notice: 'Bugünkü kota doldu — Max bugün biraz robotik konuşacak.',
    };
  }
  if (q.lastQuotaError && minutesSince(q.lastQuotaError.at) < 60) {
    return { allow: true, provider: 'browser-chained', notice: '...' };
  }
  return { allow: true, provider: process.env.VOICE_PROVIDER };
}
```

**Kural:** Kota sorunu **asla seansı engellemez.** Fallback'e düşer ve
kullanıcıya dürüstçe söylenir. "Bugün konuşamıyorsun" demek streak'i ve
alışkanlığı kırar — bu maliyetten pahalıdır.

Analiz tarafında kota tükenirse: seans `job_queue`'da bekler, ertesi gün
kota sıfırlanınca işlenir. Rapor gecikir, kaybolmaz.

---

## L10. Tier 0 zinciri — fallback implementasyonu

Bu hem Tier 0 hem de kota koruması. Bir kez yaz, iki işe yarar.

```
Kullanıcı sesi
  → webkitSpeechRecognition (continuous, interimResults, lang='de-DE')
  → interim sonuç UI'da, final sonuç LLM'e
  → Gemini Flash (free tier, streaming) — aynı L0-L4 prompt'u
  → cümle cümle SpeechSynthesisUtterance (lang='de-DE', en iyi OS sesi)
  → çalarken kullanıcı konuşmaya başlarsa utterance.cancel() → sahte barge-in
```

**Bilinen sınırlar — dokümante et, çözmeye çalışma:**
- Gecikme 1.2–2.5 s. Kabul et.
- `SpeechSynthesis` sesleri OS'a bağlı. macOS/iOS'ta Almanca sesler iyi
  (Anna, Markus), Android'de değişken, Windows'ta zayıf.
- iOS Safari'de `webkitSpeechRecognition` çalışır ama bağlantı koparsa
  sessizce durur → `onend` handler'ında yeniden başlat.
- Gerçek barge-in yok, `cancel()` ile taklit.
- Kelime bazlı timestamp vermez → **analiz için kullanılamaz.** Analiz
  yine Groq/Whisper'dan geçer. Bu zincir sadece konuşma için.

**Kritik:** Tier 0 aktifken kullanıcıya söyle. Sessizce kalite düşürmek
güveni bozar. Tek satır: *"Max bugün ekonomik modda — sesi biraz garip."*

---

## L11. Güncellenmiş açık kararlar

| # | Karar | Öneri |
|---|---|---|
| **D7** | Free tier eğitim verisi kabul edilebilir mi? | **Bu senin kararın, teknik değil.** Max'la hayatını konuşacaksın. Öneri: ilk 2 ay free tier ile alışkanlığı kur, ürün gerçekten hayatına girerse Tier 2'ye geç ($18-28/ay). Alışkanlık oturmadan gizlilik için para verme — belki 3. haftada bırakacaksın. |
| **D8** | Session relay mi, 8 dakikalık seans mı? | Relay. 8 dk seans süre baskısı yaratır, I3 ve I9'a aykırı. |
| **D9** | Groq mu Deepgram mı analiz ASR'ı? | Groq ile başla ($0, free tier). Türk aksanlı Almanca'da WER'ini ilk 10 seansta manuel kontrol et. Zayıfsa Deepgram'ın $200 kredisine geç — yıllar yeter. |
| **D10** | n8n tamamen çıksın mı? | Analiz zinciri Edge Functions. Life Engine + proaktif mesaj lokal n8n'de kalabilir (§L7 notu). Karar Faz 3'te, Faz 0'da değil. |
| **D11** | Vercel Hobby yeterli mi? | Kişisel kullanımda evet. Ürünleştirme anında Pro ($20/ay) zorunlu — Hobby ticari kullanımı yasaklıyor. Bunu fiyatlandırma hesabına ekle. |

---

## L12. Roadmap deltaları (§21'e ek)

**Faz 0'a ekle:**
```
[ ] İKİ Google Cloud projesi: max-free (billing kapalı) + max-paid
[ ] Groq + Deepgram hesapları, key'ler
[ ] Supabase pg_cron + pg_net extension'ları aç
[ ] job_queue tablosu (§L7)
[ ] Kota takip tablosu + guard iskeleti (§L9)
```

**Faz 1'e ekle (kritik):**
```
[ ] Session relay (§L5) — 15 dk limit yüzünden ZORUNLU, sonraya bırakılamaz
[ ] Tier 0 chained fallback (§L10) — kota koruması aynı kod
[ ] Prompt caching açık ve doğrulanmış (log'da cache hit oranı görünsün)
[ ] Context trimming aktif
[ ] usage_ledger her çağrıda yazıyor — free tier'da bile.
    Sebep: gerçek maliyeti ölçmezsen Tier 2 kararını veremezsin.
```

**Faz 1 çıkış koşuluna ekle:**
```
[ ] 25 dakikalık kesintisiz seans yapıldı, en az 2 relay oldu,
    transkript sürekli, kullanıcı kesintiyi fark etmedi
[ ] Kota kasıtlı tüketildi → fallback devreye girdi → seans devam etti
```

**Faz 2'ye ekle:**
```
[ ] purge-audio cron (§L4)
[ ] Analiz sadece kullanıcı kanalını gönderiyor (maliyet yarı)
```

---

## L13. Özet karar tablosu

```
BUGÜN BAŞLA:
  Gemini Live free tier (billing kapalı proje)
  Groq Whisper analiz
  Supabase + R2 + Vercel free
  Edge Functions + pg_cron (n8n yok)
  Session relay + chained fallback ilk günden
  → $0/ay

BUNU HEMEN KUR (sonra eklemek acı):
  usage_ledger — free tier'da bile ölç
  İki ayrı GCP projesi
  Kota guard + fallback
  Context trimming + relay

ERTELE:
  Telaffuz analizi (Azure F0, Faz 5)
  Aylık rapor
  Batch mode

PARA VERİLECEK İLK YER (sırayla):
  1. Gemini paid tier — gizlilik veya kota için (~$18-28/ay)
  2. Vercel Pro — sadece ürünleştirirsen ($20/ay)
  3. Supabase Pro — 500 MB DB dolarsa ($25/ay). Transkriptlerle
     ~2-3 yıl sürer. Uzun.
```

**Tek cümle:** Bu proje kişisel kullanımda **gerçekten $0** çalışabilir, ve
tek gerçek bedeli sesinin ve konuşmalarının Google'ın eğitim verisine
girmesi. Bunu bilerek kabul et veya ayda ~$20 ver — ama bu kararı
alışkanlığın oturduğu 2. aya bırak.
