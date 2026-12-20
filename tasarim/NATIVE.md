# NATIVE — mobil uygulamaya geçiş ve kimlik doğrulama

**Claude Code implementasyon görevi**
Tarih: 2026-08-04 · Deploy öncesi son büyük iş

> Bu doküman iki işi kapsıyor: **PWA → native uygulama** geçişi ve
> **tek kullanıcıdan çok kullanıcıya** geçiş.
>
> İkisi birlikte yazıldı çünkü aynı dosyalara dokunuyorlar ve ayrı ayrı
> yapmak iki kez migration demek.

---

## 0. MUTLAK KURALLAR

### 0.1 Mevcut oturum korunuyor

> **Kullanıcı her akşam Max ile konuşuyor. Bu görev boyunca bu
> kesintiye uğramamalı.**

Native uygulama **paralel** geliştiriliyor. Web sürümü çalışmaya devam
ediyor, ta ki native onun yerini alana kadar.

```
Hafta 1-4    Web sürümü çalışıyor · native geliştiriliyor
Hafta 5      İkisi de çalışıyor · native test ediliyor
Hafta 6      Native devralıyor · web arşivleniyor (silinmiyor)
```

Web sürümünü **hiçbir aşamada silme.** Native'de bir sorun çıkarsa geri
dönebilmelisin.

### 0.2 Veri koruma — auth geçişinin en riskli anı

Kullanıcının tüm hafızası şu an sabit bir UUID'ye bağlı:

```
NEXT_PUBLIC_MAX_USER_ID = '<uid>'
```

Gerçek kimlik doğrulamaya geçerken bu veri **yeni auth hesabına
devredilmeli.** Yanlış yapılırsa hafıza, seanslar, açık döngüler —
hepsi erişilemez hale gelir.

Tam prosedür §8'de. **O bölüm atlanmaz.**

### 0.3 Başlamadan önce

```bash
# 1. Tam yedek
mkdir -p ~/max-backups
supabase db dump --project-ref YOUR_PROJECT_REF \
  -f ~/max-backups/max-$(date +%Y%m%d)-pre-native.sql

# 2. Yedeği DOĞRULA
grep -c "INSERT INTO" ~/max-backups/max-*-pre-native.sql   # > 0 olmalı

# 3. Etiketle
git tag -a stable-pre-native -m "web sürümü, tek kullanıcı, çalışır hal"
git push --tags

# 4. Mevcut sayıları KAYDET
```

```sql
select
  (select count(*) from memories        where user_id='<uid>') as hafiza,
  (select count(*) from sessions        where user_id='<uid>') as seans,
  (select count(*) from open_loops      where user_id='<uid>') as acik_dongu,
  (select count(*) from srs_items       where user_id='<uid>') as kelime,
  (select count(*) from error_instances where user_id='<uid>') as hata,
  (select count(*) from turns           where session_id in
     (select id from sessions where user_id='<uid>')) as turn;
```

Bu sayıları bir yere yaz. Her aşamada tekrar kontrol edilecek.

---

## 1. STRATEJİ — ne taşınıyor, ne yeniden yazılıyor

### 1.1 Bölünme

```
%100 KORUNUYOR — hiç dokunulmuyor
  ✓ Supabase veritabanı, tüm tablolar, tüm veri
  ✓ Edge Functions (session-start, session-end, analyze, transcribe…)
  ✓ Prompt dosyaları
  ✓ Analiz hattı (Whisper, metrikler, raporlar)
  ✓ Life Engine, hafıza, SRS, hata defteri
  ✓ pg_cron işleri
  ✓ İş mantığı — provider abstraction, kota, oturum devri

YENİDEN YAZILIYOR — client kabuğu
  ✗ Tüm UI bileşenleri (HTML/CSS yok)
  ✗ Ses yakalama ve oynatma
  ✗ İz render (Canvas yok)
  ✗ Yönlendirme (Next.js router → Expo Router)
  ✗ Depolama (localStorage → SecureStore)

KISMEN TAŞINIYOR
  ~ Tasarım token'ları → CSS değişkeni yerine TS sabiti
  ~ WebSocket protokol mantığı → aynı, sadece taşıyıcı farklı
  ~ State yönetimi → React aynı, platform API'leri farklı
```

**Backend %100 korunuyor.** Bu, işin yarısının zaten bitmiş olması demek.

### 1.2 ⚠ En kritik keşif — protokol aynı kalıyor

`DECISIONS.md`'deki "WebSocket metodu" düzeltmesinden anlaşılıyor ki
mevcut ses hattı **WebSocket** üzerinden çalışıyor, WebRTC değil.

Bu çok önemli:

```
WebSocket protokol mantığı JS. React Native'de de JS.
→ Bağlantı kurma, mesaj formatı, olay işleme, oturum devri,
  bağlam enjeksiyonu — HEPSİ TAŞINIYOR

Yeniden yazılan tek şey:
→ Mikrofondan PCM alma
→ Gelen PCM'i çalma
```

Yani ses hattının %70'i mevcut kod. Bu, 3-6 haftalık tahmini **2-4 haftaya**
indiriyor.

### 1.3 Monorepo yapısı

```
max/
  apps/
    web/            mevcut Next.js — KORUNUYOR, arşiv
    mobile/         YENİ Expo uygulaması
  packages/
    core/           YENİ — paylaşılan iş mantığı, platform-bağımsız
      voice/          WebSocket protokolü, oturum devri, kota
      api/            Supabase istemcisi, tipler
      analysis/       metrik formülleri (zaten var)
      design/         token'lar (CSS + TS ikisi de üretiliyor)
    prompts/        zaten var, dokunulmuyor
  supabase/         zaten var, dokunulmuyor
```

**`packages/core`'u önce çıkar.** Web'den ortak mantığı oraya taşı, web
hâlâ çalışsın. Sonra mobile aynı paketi kullansın.

Bu sıra önemli: ortak paket web'de test edilmiş olarak mobile'a gidiyor.

---

## 2. TEKNOLOJİ SEÇİMLERİ

Her satırın gerekçesi var. Alternatifi denemeden değiştirme.

| İhtiyaç | Seçim | Neden | Alternatif |
|---|---|---|---|
| Çatı | **Expo SDK (dev build)** | Config plugin'lerle native modül, EAS Build ücretsiz katman | Bare RN — daha çok bakım |
| Yönlendirme | **Expo Router** | Dosya tabanlı, Next.js'e en yakın zihin modeli | React Navigation |
| Ses yakalama | **expo-audio** | Birinci taraf, gerçek zamanlı PCM mikrofon akışı destekliyor | expo-audio-stream (3. taraf) |
| Ses oynatma | **expo-audio** + kuyruk | Aynı paket, tek ses oturumu | react-native-audio-api |
| İz render | **react-native-skia** | GPU hızlandırmalı, 60fps, Canvas'a en yakın | SVG — yavaş, çok nokta olunca kırılır |
| Ekranı açık tutma | **expo-keep-awake** | Tek satır | — |
| Bildirim | **expo-notifications** | APNs + FCM tek API | — |
| Güvenli depolama | **expo-secure-store** | Keychain / Keystore | AsyncStorage — GÜVENLİ DEĞİL |
| Dosya | **expo-file-system** | Ses parçaları için | — |
| Abonelik | **RevenueCat SDK** | StoreKit 2 + Play Billing tek API, $2.5k'ya kadar bedava | react-native-iap — elle iş çok |
| Font | **expo-font** | Noto alt kümeleri dinamik | — |
| Haptik | **expo-haptics** | — | — |
| Derin bağlantı | **expo-linking** | OTP dönüşü, paylaşım | — |
| Durum | **Zustand** | Küçük, RN'de sorunsuz | Redux — fazla |

### 2.1 ⚠ Doğrulanacaklar

Bu satırları implementasyon başında **kendi ortamında doğrula** — RN
ekosistemi hızlı değişiyor:

```
[ ] expo-audio gerçek zamanlı mikrofon PCM veriyor mu (16 kHz, mono)
    → vermiyorsa: @cjblack/expo-audio-stream veya
      react-native-live-audio-stream
[ ] expo-audio kuyruklu PCM oynatma yapıyor mu (24 kHz, Gemini çıktısı)
    → yapmıyorsa: react-native-audio-api AudioBufferSourceNode
[ ] react-native-skia Expo dev build ile sorunsuz mu
[ ] RevenueCat Expo config plugin güncel mi
```

**Bunları ilk gün test et, spec'in geri kalanı buna bağlı.**

### 2.2 Capacitor YASAK

```
✗ Mevcut Next.js PWA'yı Capacitor ile sarmalamak
```

Gerekçe: Apple **Guideline 4.2** ("minimum functionality") ile
reddediyor — "bu sadece bir web sitesi". Ve ses hattı zaten yeniden
yazılacağı için kazanç da yok.

---

## 3. SES HATTI — en zor kısım

### 3.1 Mimari

```
┌─────────────────── NATIVE UYGULAMA ────────────────────┐
│                                                         │
│  expo-audio                                             │
│    mikrofon → PCM 16 kHz mono ──┐                       │
│                                  │                      │
│  packages/core/voice             │                      │
│    ┌─────────────────────────────▼──────────────┐      │
│    │  WebSocket istemcisi                        │      │
│    │  · bağlantı, yeniden bağlanma               │      │
│    │  · mesaj formatı (base64 PCM)               │      │
│    │  · oturum devri (8 dk)                      │      │
│    │  · bağlam enjeksiyonu                       │      │
│    │  · olay normalizasyonu                      │      │
│    └─────────────────┬───────────────────────────┘      │
│                      │  ← MEVCUT KODDAN TAŞINIYOR      │
│  expo-audio          ▼                                  │
│    PCM 24 kHz ← gelen ses → kuyruk → hoparlör           │
│                                                         │
│  react-native-skia                                      │
│    genlik → iz çizimi                                   │
└─────────────────────────────────────────────────────────┘
              │                        │
              ▼                        ▼
     Edge Function              Gemini Live WS
     (token, bağlam)            (ses akışı)
```

### 3.2 Mikrofon yakalama

```ts
// packages/core/voice/capture.ts  (platform arayüzü)
export interface AudioCapture {
  start(cfg: { sampleRate: 16000; channels: 1 }): Promise<void>;
  stop(): Promise<void>;
  /** Ham PCM parçaları — Int16, little-endian */
  onChunk(cb: (pcm: Int16Array, timestampMs: number) => void): () => void;
  /** İz için genlik — 20 Hz yeterli */
  onAmplitude(cb: (rms: number, timestampMs: number) => void): () => void;
}
```

Web ve native ayrı implementasyon, aynı arayüz. Böylece
`packages/core/voice` her iki platformda çalışıyor.

```
Örnekleme hızı    16 kHz    Gemini Live girdisi bunu istiyor
Kanal             1 (mono)
Format            Int16 PCM, little-endian
Parça boyutu      20-40 ms (320-640 örnek)
```

⚠ **Parça boyutu kritik.** Çok küçük → WS mesaj yükü artıyor. Çok büyük →
gecikme artıyor. 20 ms ile başla, gecikme ölçüldükten sonra ayarla.

### 3.3 Ses oynatma ⚠ en çok sorun çıkan yer

Gemini Live **24 kHz 16-bit mono PCM** parçalar gönderiyor, ~40 ms'de bir.
Bunları kesintisiz çalmak native'de tarayıcıdan zor.

```ts
// packages/core/voice/playback.ts
export interface AudioPlayback {
  /** Gelen PCM'i kuyruğa ekle */
  enqueue(pcm: Int16Array): void;
  /** Barge-in: kuyruğu temizle, sesi ANINDA kes */
  flush(): void;
  /** Max'ın sesi için genlik — izin üst yarısı */
  onAmplitude(cb: (rms: number) => void): () => void;
  readonly queuedMs: number;
}
```

**Kuyruk yönetimi kuralları:**

```
Hedef tampon      120-200 ms
  < 80 ms  → tıkırtı/kesinti riski
  > 300 ms → gecikme hissediliyor

Kuyruk boşalırsa  sessizlik ekle, DURDURMA
                  (durdurup başlatmak tıkırtı yapıyor)

Barge-in          kullanıcı konuşmaya başladı → flush() ANINDA
                  Provider'ın interrupt olayını bekleme, yerel VAD
                  daha hızlı
```

⚠ **Barge-in bu üründe kritik.** `MAX.md` I5: p95 < 800 ms. Kullanıcı
konuşmaya başlayınca Max'ın anında susması gerekiyor, yoksa sohbet
hissi ölüyor.

### 3.4 iOS ses oturumu — atlanırsa her şey bozulur

```swift
// Config plugin veya native modül
AVAudioSession.sharedInstance().setCategory(
  .playAndRecord,
  mode: .voiceChat,              // ← ses işleme, echo cancellation
  options: [
    .defaultToSpeaker,           // kulağa değil hoparlöre
    .allowBluetooth,             // AirPods, araba
    .allowBluetoothA2DP,
    .duckOthers                  // müzik çalıyorsa kıs
  ]
)
```

```
mode: .voiceChat  ← ZORUNLU
  · Donanımsal echo cancellation açılıyor
  · Olmadan Max kendi sesini duyuyor ve kendini kesiyor
  · Bu, native'e geçerken en sık yapılan hata
```

**Android karşılığı:**

```kotlin
audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
AcousticEchoCanceler.create(audioSessionId)
NoiseSuppressor.create(audioSessionId)
```

### 3.5 Arka plan sesi ⭐ native'in en büyük kazancı

PWA'da çözemediğimiz sorun native'de çalışıyor. Kullanıcı ekranı
kapatabiliyor, konuşma devam ediyor.

```xml
<!-- ios/Info.plist -->
<key>UIBackgroundModes</key>
<array>
  <string>audio</string>
</array>
```

```json
// app.json
{ "ios": { "infoPlist": { "UIBackgroundModes": ["audio"] } } }
```

⚠ **Apple bunu denetliyor.** Uygulaman gerçekten arka planda ses
çalmıyorsa reddediliyor. Bizde çalıyor, sorun yok — ama App Review
notunda belirt.

**Bunun ürün sonucu:** `MAX-GELISTIRME.md` §2.2'deki `Bildschirm ruhen`
çözümü artık gereksiz. Kullanıcı telefonu cebine koyup yürürken
konuşabiliyor. Pil sorunu da çözülüyor.

```
[ ] Ekran kapalıyken ses devam ediyor
[ ] Kilit ekranında oynatma kontrolü görünüyor (opsiyonel ama hoş)
[ ] Uygulama arka plandayken WS bağlantısı kopmuyor
[ ] Geri dönünce iz kaldığı yerden devam ediyor
```

### 3.6 ⚠ Kesinti yönetimi — çok sık atlanan

Telefon geliyor, Siri açılıyor, alarm çalıyor, başka uygulama ses
çalıyor. Bunların hepsi ses oturumunu kesiyor.

```ts
// iOS: AVAudioSession.interruptionNotification
// Android: AudioManager.OnAudioFocusChangeListener

onInterruptionBegan() {
  playback.flush();
  capture.stop();
  session.pause();              // seans DURDU, ölmedi
  ui.showBanner('Unterbrochen');
}

onInterruptionEnded(shouldResume: boolean) {
  if (!shouldResume) return;    // kullanıcı başka şey yapıyor
  // Ses oturumunu yeniden etkinleştir
  await audioSession.setActive(true);
  await capture.start();
  session.resume();             // WS hâlâ açıksa devam
}
```

**Kesinti senaryoları ve beklenen davranış:**

| Olay | Davranış |
|---|---|
| Telefon geldi, reddedildi | Otomatik devam, kullanıcı fark etmiyor |
| Telefon geldi, açıldı | Seans duraklıyor. Bitince "devam et?" soruluyor |
| Siri açıldı | Duraklıyor, kapanınca devam |
| Alarm çaldı | Duraklıyor, devam |
| Başka uygulama ses çaldı | `duckOthers` ile kısılıyor, devam |
| Kulaklık çıkarıldı | **DURAKLA** — hoparlörden devam etme, kullanıcı toplu taşımada olabilir |
| Bluetooth koptu | Hoparlöre geç, bildir |
| Uygulama arka plana atıldı | Devam (arka plan sesi açık) |
| Uygulama öldürüldü | Seans kaydediliyor, kısmi analiz |

Son satır önemli: **iOS istediği zaman arka plandaki uygulamayı
öldürebilir.** Ses parçaları 30 saniyede bir yükleniyorsa en fazla
30 saniye kaybediliyor.

### 3.7 Ses yönlendirme

```
[ ] AirPods takılıysa oraya
[ ] Araba Bluetooth'una bağlıysa oraya
[ ] Hiçbiri yoksa hoparlör (kulaklık değil — telefon masada olabilir)
[ ] Kulaklık çıkarılınca DURAKLA (§3.6)
[ ] Yönlendirme değişince kullanıcıya bildirme — sessizce geç
```

### 3.8 Oturum devri (relay) — mevcut mantık taşınıyor

`MAX-LEAN.md` §L5'teki 8 dakikalık oturum devri **aynen çalışıyor**,
çünkü WebSocket katmanında.

```
[ ] Devir sırasında ses kesintisi YOK
[ ] Kullanıcı sessizken devrediliyor (400 ms pencere)
[ ] Bağlam taşınıyor
[ ] Devir başarısızsa eski bağlantı korunuyor
[ ] Native'de 25 dakikalık seans testi → 3 devir, kesintisiz
```

⚠ `DESIGN-NOTES.md`'de relay bağlam kaybı bug'ı kayıtlı. Native'e
taşırken aynı hatayı tekrarlamamak için o düzeltmeyi kontrol et.

### 3.9 Ses kaydı

```ts
// Aynı PCM akışından kayıt — ikinci bir mikrofon açma
capture.onChunk((pcm) => {
  ws.send(encodeBase64(pcm));      // Gemini'ye
  recorder.append(pcm);            // dosyaya
});
```

```
Format          Opus veya AAC, 24 kbps mono
                (PCM'i doğrudan yazma — 15 dk = 28 MB)
Parça           30 saniyelik dosyalar
Yükleme         her parça tamamlanınca Supabase Storage'a
Kesinti         yüklenmemiş parçalar cihazda kalıyor, sonra yükleniyor
Temizlik        yüklendikten sonra cihazdan sil
```

⚠ **Sadece kullanıcı kanalı kaydediliyor.** Max'ın sesi kaydedilmiyor —
metni zaten var, ve depolamayı yarıya indiriyor.

### 3.10 Gecikme bütçesi

`MAX.md` I5: p95 < 800 ms.

```
Mikrofon → PCM parça          20-40 ms
Ağ (WS, İsviçre → Google)     30-60 ms
Model işleme                  200-400 ms
Ağ dönüş                      30-60 ms
Kuyruk tamponu                120-200 ms
Oynatma başlangıcı            10-20 ms
──────────────────────────────────────
TOPLAM                        410-780 ms
```

**Sınırda.** Ölçüm zorunlu:

```
[ ] Gerçek cihazda, gerçek WiFi'de p50 ve p95 ölç
[ ] 800 ms'i aşıyorsa sırayla:
      1. Kuyruk tamponunu 120 ms'e indir
      2. Parça boyutunu 20 ms'e indir
      3. WebRTC'ye geç (react-native-webrtc)
```

WebRTC son çare — UDP kullandığı için TCP tampon gecikmesi yok, ama
kurulumu ve bakımı çok daha karmaşık.

---

## 4. İZ RENDER — Skia

Canvas yok. `react-native-skia` en yakın karşılık ve GPU hızlandırmalı.

### 4.1 Mimari

```ts
import { Canvas, Path, Skia, useCanvasRef } from '@shopify/react-native-skia';
import { useSharedValue } from 'react-native-reanimated';

// Genlik verisi UI thread'e değil, Reanimated shared value'ya yazılıyor
const amplitudes = useSharedValue<Float32Array>(new Float32Array(800));
```

**Kural: genlik güncellemeleri React state'e YAZILMAZ.** Saniyede 20 kez
`setState` çağırmak RN'de her şeyi kilitliyor. Reanimated shared value
kullan, render UI thread'i bloklamıyor.

### 4.2 Beş mod aynen korunuyor

`MAX-DESIGN.md` §8'deki beş mod (`live`, `idle`, `ghost`, `record`,
`stack`) ve tüm kurallar geçerli:

```
[ ] Logaritmik genlik eşlemesi (üs 0.75)
[ ] Peak-picking downsampling, ortalama DEĞİL
[ ] idle modda veri YOK — düz çizgi + nefes
[ ] ghost ayrı katman, veri yoksa render edilmiyor
[ ] 30 FPS (60 değil)
[ ] Ring buffer, sabit boyut
[ ] Uygulama arka plana geçince render DUR, veri toplama DEVAM
```

Son satır native'de daha da önemli — arka planda ses çalarken çizim
yapmak pil yakar.

### 4.3 Performans

```
[ ] 15 dk seansta 30 FPS sabit
[ ] Kare süresi < 8 ms
[ ] Bellek sabit (ring buffer)
[ ] Pil < %8 (gerçek cihazda ölç)
[ ] AppState 'background' → render dur
```

⚠ **Skia yerine SVG kullanma.** 800 noktalı bir path'i saniyede 30 kez
güncellemek SVG'de imkânsız.

---

## 5. TASARIM SİSTEMİ TAŞIMASI

### 5.1 Token'lar — tek kaynak, iki çıktı

```
packages/design/
  tokens.ts          ← TEK GERÇEK KAYNAK
  tokens.css         ← üretiliyor (web için)
  index.native.ts    ← üretiliyor (RN için)
```

```ts
// packages/design/tokens.ts
export const color = {
  backdrop:       '#E4DFD4',
  ground:         '#EFEAE0',
  surface:        '#F6F2EA',
  surfaceRaised:  '#FBF8F2',
  hairline:       '#D2CCBE',
  ink:            '#1E1C18',
  inkMuted:       '#6A6459',
  inkFaint:       '#A39C8E',   // METİN DEĞİL — 2.27:1
  max:            '#694517',   // DOLGU — metin değil
  you:            '#3C8C95',   // DOLGU — metin değil
  sever:          '#96331F',
  selection:      '#CFE3E4',
} as const;

export const space = { s1: 4, s2: 8, s3: 12, s4: 16,
                       s6: 24, s8: 32, s12: 48, s16: 64 } as const;
```

⚠ RN'de `rem` yok — hepsi sayı (dp). `MAX-DESIGN.md`'deki rem değerleri
16 ile çarpılıyor.

### 5.2 RN'de olmayan CSS özellikleri

| CSS | RN karşılığı |
|---|---|
| `gap` | ✓ destekleniyor (0.71+) |
| `grid` | ✗ → flexbox |
| `position: fixed` | ✗ → absolute + SafeAreaView |
| `::before/::after` | ✗ → ayrı View |
| `text-wrap: balance` | ✗ → elle satır kırma veya kabul et |
| `hyphens: auto` | ✗ ⚠ **Almanca uzun kelimeler için sorun** |
| `env(safe-area-inset-*)` | `react-native-safe-area-context` |
| `letter-spacing` | ✓ `letterSpacing` (sayı) |
| `text-transform` | ✓ `textTransform` |
| `overflow: hidden` | ✓ (iOS'ta bazı durumlarda sorunlu) |
| `box-shadow` | `shadowColor` (iOS) + `elevation` (Android) — **kullanmıyoruz** |

### 5.3 ⚠ Almanca tireleme sorunu

`MAX-DESIGN.md` §7.2: `Vorstellungsgespräch` (21 karakter) 390px'te
taşıyor. Web'de `hyphens: auto` çözüyordu. **RN'de yok.**

Çözümler:

```
1. Etiketleri kısa tut (zaten kural)
2. adjustsFontSizeToFit + minimumFontScale (iOS)
3. numberOfLines + ellipsizeMode — SON ÇARE, metin kaybediliyor
4. Kritik uzun kelimeler için elle soft hyphen (\u00AD) ekle
```

**Öneri: 1 ve 4.** Ellipsis kullanma — kullanıcı ne ölçüldüğünü
okuyamıyorsa ölçüm işe yaramıyor.

### 5.4 Tipografi

```ts
// expo-font ile yükleme
useFonts({
  'InstrumentSans': require('./assets/fonts/InstrumentSans-Regular.ttf'),
  'InstrumentSans-Medium': require('...'),
  'GeistMono': require('...'),
});
```

⚠ RN'de `fontWeight` özel fontlarla güvenilir çalışmıyor. **Her ağırlık
için ayrı dosya yükle** ve `fontFamily` ile seç:

```ts
// YANLIŞ
{ fontFamily: 'InstrumentSans', fontWeight: '500' }
// DOĞRU
{ fontFamily: 'InstrumentSans-Medium' }
```

Ve `tabular-nums`:

```ts
{ fontVariant: ['tabular-nums'] }   // iOS ✓ · Android font desteğine bağlı
```

⚠ Android'de `tabular-nums` her fontta çalışmıyor. Geist Mono'da
test et; çalışmıyorsa sabit genişlikli konteyner kullan.

### 5.5 Çerçeve kavramı düşüyor

`MAX-DESIGN.md` §6.7'deki 402×874 masaüstü çerçevesi **native'de
gereksiz** — uygulama zaten telefon boyutunda.

```
Web:      viewport → frame → shell → chrome/stage/dock
Native:   SafeAreaView → shell → chrome/stage/dock
```

Shell mantığı (chrome / stage / dock) aynen korunuyor.

---

## 6. EKRAN TAŞIMA SIRASI

`MAX-DESIGN.md` §10'daki 12 ekran. Sıra önemli — en kritik olan önce.

```
1  /call              en az öğe, en çok kullanılan, ses hattı burada
                      kanıtlanıyor
2  /                  ana ekran, iz + CTA
3  /call/done         anlık özet
4  onboarding         isim, ses, dil, izinler, tadımlık
5  paywall            RevenueCat
6  /reports/[id]      raporun tamamı
7  /reports           liste
8  /progress          merdiven, barlar, iz yığını
9  /settings + alt    hafıza, Max hakkında
10 /reports/[id]/text transkript + ses
11 /about             künye
```

**`/call` neden ilk:** en az UI var, ses hattı orada test ediliyor.
Çalışırsa gerisi düz iş.

### 6.1 Her ekran için kontrol

```
[ ] SafeArea üst ve alt uygulanmış
[ ] Klavye açılınca içerik kaymıyor (KeyboardAvoidingView)
[ ] Geri jesti (iOS swipe) çalışıyor
[ ] Android donanım geri tuşu doğru davranıyor
[ ] Dönme kilitli (portrait)
[ ] Dinamik yazı tipi boyutunda taşma yok
[ ] Karanlıkta okunuyor (kullanım bağlamı)
```

⚠ **Android geri tuşu** web'de yok. `/call` ekranında geri tuşu seansı
öldürmemeli — onay sorulmalı.

---

## 7. AUTH — kimlik doğrulama

### 7.1 Neden OTP, magic link değil

```
Magic link:
  E-postadaki linke tıklanıyor → varsayılan tarayıcıda açılıyor
  → uygulamaya dönmesi için deep link gerekiyor
  → iOS'ta bazen çalışmıyor, kullanıcı kayboluyor

OTP (6 haneli kod):
  Kod e-postadan okunuyor → uygulamaya yazılıyor
  → bağlam hiç değişmiyor
  → şifre yok
```

**Native'de magic link deep link ile çalışabilir** ama OTP hâlâ daha
güvenilir: kullanıcı e-postayı başka cihazda açsa bile kodu girebiliyor.

### 7.2 Akış

```
1  E-posta gir
2  "Kod gönderildi" → 6 haneli kod
3  Kodu gir → oturum
4  Oturum expo-secure-store'da saklanıyor
5  Uygulama açılışında sessiz yenileme
```

```ts
// Kod gönder
const { error } = await supabase.auth.signInWithOtp({
  email,
  options: { shouldCreateUser: true },
});

// Kodu doğrula
const { data, error } = await supabase.auth.verifyOtp({
  email, token: code, type: 'email',
});
```

### 7.3 ⚠ E-posta gönderimi — Supabase yerleşiği YETMEZ

```
Supabase yerleşik SMTP:  saatte 4 e-posta
```

Beta'da 20 kişi kaydolursa **5 saat sürer.** Kabul edilemez.

```
[ ] Resend hesabı aç (ücretsiz: 3.000 e-posta/ay, 100/gün)
[ ] Alan adı doğrula (SPF + DKIM)
[ ] Supabase → Project Settings → Auth → SMTP Settings → Resend
[ ] E-posta şablonunu özelleştir (OTP kodu büyük ve net)
```

⚠ **Alan adı doğrulaması olmadan e-postalar spam'e düşüyor.** SPF ve
DKIM kayıtları şart.

**E-posta şablonu:**

```
Konu:  Dein Code: {{ .Token }}

{{ .Token }}

Dieser Code läuft in 10 Minuten ab.
Wenn du das nicht warst, ignorier diese Mail.
```

Kısa. Marka anlatımı yok. Kod ilk satırda — kullanıcı bildirimden bile
okuyabilsin.

### 7.4 Oturum saklama

```ts
import * as SecureStore from 'expo-secure-store';

const secureStorage = {
  getItem: (k: string) => SecureStore.getItemAsync(k),
  setItem: (k: string, v: string) => SecureStore.setItemAsync(k, v),
  removeItem: (k: string) => SecureStore.deleteItemAsync(k),
};

createClient(url, anonKey, {
  auth: {
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,   // native'de URL yok
  },
});
```

⚠ **AsyncStorage kullanma.** Şifrelenmemiş, jailbreak'li cihazda
okunabiliyor. SecureStore Keychain/Keystore kullanıyor.

⚠ SecureStore'un boyut sınırı var (~2 KB). Supabase oturumu genelde
sığıyor ama büyük JWT'lerde sorun olabilir — test et.

### 7.5 Oturum ömrü

```
Access token    1 saat (Supabase varsayılanı)
Refresh token   uzun ömürlü, otomatik yenileniyor

[ ] Uygulama ön plana gelince yenileme kontrolü
[ ] Yenileme başarısızsa → giriş ekranı, ama VERİ KAYBOLMUYOR
[ ] Çevrimdışıyken eski token ile devam (yerel okuma)
```

**Kullanıcı ayda bir kez bile giriş yapmak zorunda kalmamalı.**

### 7.6 Kötüye kullanım koruması

```
[ ] Aynı e-postaya OTP: 1 dakikada 1, saatte 5
[ ] Aynı IP'den kayıt: saatte 10
[ ] Kod deneme: 5 yanlış → 15 dakika kilit
[ ] E-posta doğrulanmadan deneme başlatılamıyor
```

Supabase bunların bir kısmını yerleşik yapıyor; Edge Function
seviyesinde ek katman ekle.

---

## 8. ⚠ MEVCUT VERİNİN DEVRALINMASI — en riskli adım

Kullanıcının tüm hafızası sabit bir UUID'ye bağlı. Auth'a geçerken bu
veri yeni hesaba devredilmeli.

### 8.1 İki yol

```
YOL A — auth kullanıcısını mevcut UUID ile oluştur    ← ÖNERİLEN
YOL B — yeni hesap oluştur, veriyi taşı
```

**Yol A çok daha güvenli** çünkü hiçbir satır güncellenmiyor.

### 8.2 Yol A — adım adım

```sql
-- 1. Mevcut UUID'yi öğren
select id, display_name from profiles;
-- → '<uid>'

-- 2. Bu UUID auth.users'da var mı?
select id, email from auth.users where id = '<uid>';
```

**Durum 1: `auth.users`'da yok** (muhtemel — auth hiç kullanılmadı)

Supabase Admin API ile **belirli bir ID ile** kullanıcı oluştur:

```ts
// scripts/claim-existing-user.ts  (bir kez çalıştırılır)
import { createClient } from '@supabase/supabase-js';

const admin = createClient(URL, SERVICE_ROLE_KEY);

const { data, error } = await admin.auth.admin.createUser({
  id: '<uid>',                    // ← MEVCUT UUID, kritik
  email: 'suat@...',
  email_confirm: true,
});
```

⚠ **`id` parametresi Admin API'de destekleniyor.** Desteklenmiyorsa
Yol B'ye geç.

**Durum 2: `auth.users`'da var ama farklı ID**

Yol B gerekiyor (§8.3).

### 8.3 Yol B — veri taşıma (yalnız A çalışmazsa)

```sql
begin;

-- ÖNCE sayıları kaydet
create temp table _before as
select
  (select count(*) from memories where user_id='<eski>') as m,
  (select count(*) from sessions where user_id='<eski>') as s,
  (select count(*) from open_loops where user_id='<eski>') as o,
  (select count(*) from srs_items where user_id='<eski>') as k;

-- profiles satırını YENİ id ile kopyala
insert into profiles (id, display_name, native_language, ui_language,
                      target_language, level_numeric, adaptation, settings, ...)
select '<yeni>', display_name, native_language, ui_language,
       target_language, level_numeric, adaptation, settings, ...
from profiles where id = '<eski>';

-- Tüm bağımlı tabloları güncelle
update memories        set user_id='<yeni>' where user_id='<eski>';
update sessions        set user_id='<yeni>' where user_id='<eski>';
update open_loops      set user_id='<yeni>' where user_id='<eski>';
update srs_items       set user_id='<yeni>' where user_id='<eski>';
update error_instances set user_id='<yeni>' where user_id='<eski>';
update error_profile   set user_id='<yeni>' where user_id='<eski>';
update max_life_events set user_id='<yeni>' where user_id='<eski>';
update max_state       set user_id='<yeni>' where user_id='<eski>';
update lexical_gaps    set user_id='<yeni>' where user_id='<eski>';
update topic_profile   set user_id='<yeni>' where user_id='<eski>';
update reports         set user_id='<yeni>' where user_id='<eski>';
update usage_ledger    set user_id='<yeni>' where user_id='<eski>';
-- … TÜM user_id kolonu olan tablolar

-- SONRA doğrula
select
  (select m from _before) = (select count(*) from memories where user_id='<yeni>') as m_ok,
  (select s from _before) = (select count(*) from sessions where user_id='<yeni>') as s_ok,
  (select o from _before) = (select count(*) from open_loops where user_id='<yeni>') as o_ok,
  (select k from _before) = (select count(*) from srs_items where user_id='<yeni>') as k_ok;

-- Hepsi true ise:
commit;
-- Değilse:
-- rollback;
```

⚠ **Eski `profiles` satırını SİLME.** Bir hafta bekle, her şeyin
çalıştığından emin ol, sonra sil. Veya hiç silme — bir satır yer
kaplamıyor.

### 8.4 Tablo listesini çıkar — elle yazma

```sql
-- user_id kolonu olan TÜM tablolar
select table_name
from information_schema.columns
where table_schema = 'public' and column_name = 'user_id'
order by table_name;
```

**Bu sorguyu çalıştır ve çıkan her tabloyu güncelleme listesine ekle.**
Elle yazılan liste eksik kalıyor.

### 8.5 Devralma sonrası test

```
[ ] Uygulamada giriş yap
[ ] Hafıza sayısı aynı
[ ] Seans geçmişi görünüyor
[ ] SEANS YAP → Max seni tanıyor, açık döngüleri biliyor
[ ] Rapor geliyor
[ ] İlerleme ekranı dolu
```

Son madde en önemli: **gerçek seans.** Sayılar tutsa bile Max seni
tanımıyorsa bir yerde bağlantı kopmuş.

---

## 9. RLS — satır seviyesi güvenlik

### 9.1 Mevcut durum kontrolü

```sql
-- RLS açık mı?
select tablename, rowsecurity from pg_tables
where schemaname = 'public' order by tablename;

-- Politika var mı?
select tablename, policyname, cmd, qual
from pg_policies where schemaname = 'public' order by tablename;
```

`rowsecurity = false` olan her tablo **açık kapı.**

### 9.2 Standart politika

Kullanıcı verisi içeren her tablo için:

```sql
alter table <tablo> enable row level security;

create policy "own rows" on <tablo>
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
```

⚠ **`with check` şart.** Sadece `using` yazarsan kullanıcı okuyamıyor
ama başkasının adına satır **yazabiliyor.**

### 9.3 Tablo tablo

```sql
-- Doğrudan user_id olanlar
profiles           using (id = auth.uid())
memories           using (user_id = auth.uid())
sessions           using (user_id = auth.uid())
open_loops         using (user_id = auth.uid())
srs_items          using (user_id = auth.uid())
error_instances    using (user_id = auth.uid())
error_profile      using (user_id = auth.uid())
max_life_events    using (user_id = auth.uid())
max_state          using (user_id = auth.uid())
lexical_gaps       using (user_id = auth.uid())
topic_profile      using (user_id = auth.uid())
reports            using (user_id = auth.uid())
usage_ledger       using (user_id = auth.uid())
quota_counters     using (user_id = auth.uid())
language_interest  using (user_id = auth.uid())
retry_attempts     using (user_id = auth.uid())
day_notes          using (user_id = auth.uid())
upcoming_events    using (user_id = auth.uid())
documents          using (user_id = auth.uid())
voice_letters      using (user_id = auth.uid())
pause_profile      using (user_id = auth.uid())
```

**`turns` özel — `user_id` kolonu yok, `session_id` üzerinden:**

```sql
alter table turns enable row level security;

create policy "own turns" on turns
  for all
  using (exists (
    select 1 from sessions s
    where s.id = turns.session_id and s.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from sessions s
    where s.id = turns.session_id and s.user_id = auth.uid()
  ));
```

⚠ Bu politika her satır için alt sorgu çalıştırıyor. `turns` büyük bir
tablo — **`sessions(id, user_id)` üzerinde indeks olduğundan emin ol.**

**Herkese açık okuma (kullanıcı verisi değil):**

```sql
supported_languages   for select using (true)
error_classes         for select using (true)
error_class_weights   for select using (true)
persona_templates     for select using (true)
voice_options         for select using (true)
```

**Yalnız service_role:**

```sql
job_queue    -- politika YOK, RLS açık → hiçbir kullanıcı erişemiyor
```

### 9.4 ⚠ Zorunlu sızıntı testi

```
1  İki test hesabı aç: A ve B
2  A ile giriş yap
3  B'nin user_id'siyle her tabloyu sorgula
4  HEPSİ BOŞ dönmeli

Bir tanesi bile veri dönerse YAYINA ÇIKMA.
```

```ts
// scripts/rls-leak-test.ts
const TABLES = ['memories','sessions','open_loops','srs_items',
  'error_instances','error_profile','max_life_events','lexical_gaps',
  'topic_profile','reports','usage_ledger','turns','documents',
  'day_notes','upcoming_events','voice_letters','retry_attempts',
  'pause_profile','quota_counters','language_interest'];

const clientA = createClient(URL, ANON, { /* A oturumu */ });

for (const t of TABLES) {
  const { data } = await clientA.from(t).select('*')
    .eq('user_id', USER_B_ID).limit(1);
  if (data && data.length > 0) {
    throw new Error(`SIZINTI: ${t} — A, B'nin verisini görüyor`);
  }
  console.log(`${t}: OK`);
}
```

**Bu scripti CI'a koy.** Yeni tablo eklendiğinde listeye eklemeyi
unutmak en olası hata.

---

## 10. EDGE FUNCTION GÜVENLİĞİ

### 10.1 ⚠ `--no-verify-jwt` ile deploy edilenler

`DESIGN-NOTES.md`'ye göre `purge-documents` ve `voice-letter-weekly`
yetkilendirmesiz deploy edilmiş. Gerekçe: "tek kullanıcının kendi
verisine dokunuyor."

**Çok kullanıcıda bu gerekçe çöküyor.** `voice-letter-weekly` TTS
üretiyor — yani para harcıyor. Yetkilendirmesiz endpoint = herkes
tetikleyebilir.

```ts
// Cron ile çağrılan her fonksiyonun başında
const secret = req.headers.get('x-cron-secret');
if (secret !== Deno.env.get('CRON_SECRET')) {
  return new Response('Unauthorized', { status: 401 });
}
```

```sql
-- pg_cron çağrısına header ekle
select cron.schedule('voice-letter-weekly', '0 9 * * 0',
  $$ select net.http_post(
       url := '<url>/functions/v1/voice-letter-weekly',
       headers := jsonb_build_object(
         'x-cron-secret', current_setting('app.cron_secret'),
         'Content-Type', 'application/json'
       )
     ) $$);
```

### 10.2 user_id kaynağı — tek kural

```ts
// ✗ YANLIŞ — istemci ne gönderirse ona güveniyor
const { userId } = await req.json();

// ✓ DOĞRU — JWT'den çıkarılıyor
const authHeader = req.headers.get('Authorization');
const jwt = authHeader?.replace('Bearer ', '');
const { data: { user }, error } = await supabase.auth.getUser(jwt);
if (error || !user) return new Response('Unauthorized', { status: 401 });
const userId = user.id;
```

```
[ ] HİÇBİR Edge Function user_id'yi gövdeden okumuyor
[ ] Kod taraması: grep -rn "body.userId\|params.userId" supabase/functions
[ ] Çıktı BOŞ olmalı
```

### 10.3 Service role anahtarı

```
✗ Uygulamada ASLA
✗ NEXT_PUBLIC_ / EXPO_PUBLIC_ ön ekiyle ASLA
✓ Yalnız Edge Function ortamında
```

```bash
# Sızıntı taraması
grep -rn "SERVICE_ROLE" apps/mobile apps/web/app apps/web/components
grep -rn "EXPO_PUBLIC_.*\(SERVICE\|SECRET\|GEMINI\|GROQ\|OPENAI\)" .
# İkisi de BOŞ dönmeli
```

⚠ `EXPO_PUBLIC_` ön ekli her değişken **uygulama paketine gömülüyor** ve
çıkarılabiliyor. Next.js'in `NEXT_PUBLIC_`'i ile aynı risk.

### 10.4 Ephemeral token

Gemini API anahtarı uygulamaya **hiç gitmiyor.** Edge Function kısa
ömürlü token üretiyor:

```
Uygulama → session-start (JWT ile)
         ← ephemeral token (10 dk ömür, tek oturum)
Uygulama → Gemini Live WS (ephemeral token ile)
```

```
[ ] Token ömrü ≤ 15 dakika
[ ] Token tek oturumluk
[ ] Kullanıcı başına eşzamanlı oturum sınırı (1)
[ ] Token üretimi kota kontrolünden GEÇİYOR
```

---

## 11. GİZLİ ANAHTAR YÖNETİMİ

```
UYGULAMADA (gömülü, herkese açık kabul et)
  EXPO_PUBLIC_SUPABASE_URL
  EXPO_PUBLIC_SUPABASE_ANON_KEY      ← RLS koruduğu için güvenli
  EXPO_PUBLIC_REVENUECAT_KEY         ← public SDK anahtarı

EDGE FUNCTION (asla dışarı çıkmıyor)
  SUPABASE_SERVICE_ROLE_KEY
  GEMINI_API_KEY                     ← ücretli, no-training proje
  GROQ_API_KEY
  RESEND_API_KEY
  CRON_SECRET
  REVENUECAT_WEBHOOK_SECRET
```

```
[ ] EAS Secrets kullanılıyor, .env repoya girmiyor
[ ] .gitignore: .env* , *.p8 , *.p12 , *.keystore
[ ] Anahtar rotasyon planı yazılı (DESIGN-NOTES.md)
```

---

## 12. ABONELİK — RevenueCat

### 12.1 Neden RevenueCat

```
✓ StoreKit 2 + Play Billing tek API
✓ Makbuz doğrulama sunucu tarafında
✓ Webhook → Supabase'e abonelik durumu
✓ $2.500 aylık gelire kadar ÜCRETSİZ
✓ Deneme, yükseltme, iade yönetimi hazır
```

Elle StoreKit yazmak haftalar sürüyor ve makbuz doğrulama hataları
gelir kaybettiriyor.

### 12.2 Şema

```sql
alter table profiles
  add column if not exists subscription_status text not null default 'none'
      check (subscription_status in ('none','trial','active','grace','expired','billing_issue')),
  add column if not exists subscription_plan text,      -- 'monthly'|'annual'
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists subscription_expires_at timestamptz,
  add column if not exists rc_app_user_id text;         -- RevenueCat kimliği
```

### 12.3 Webhook

```
RevenueCat → Edge Function → profiles güncelleniyor

Olaylar:
  INITIAL_PURCHASE    trial veya active
  RENEWAL             expires_at güncelle
  CANCELLATION        grace (dönem sonuna kadar erişim)
  EXPIRATION          expired
  BILLING_ISSUE       billing_issue → nazik bildirim
  PRODUCT_CHANGE      plan değişimi
```

```
[ ] Webhook imzası doğrulanıyor (REVENUECAT_WEBHOOK_SECRET)
[ ] Idempotent — aynı olay iki kez gelirse bozulmuyor
[ ] Webhook başarısızsa RevenueCat retry ediyor, log tutuluyor
```

### 12.4 Erişim kontrolü — tek yer

```ts
// packages/core/api/entitlement.ts
export function hasAccess(p: Profile): boolean {
  if (p.subscriptionStatus === 'active') return true;
  if (p.subscriptionStatus === 'grace')  return true;
  if (p.subscriptionStatus === 'trial')
    return !!p.trialEndsAt && new Date(p.trialEndsAt) > new Date();
  return false;
}
```

⚠ **Erişim kontrolü SUNUCUDA da olmalı.** `session-start` bu kontrolü
yapmadan token üretmemeli — yoksa uygulamayı değiştiren biri bedava
kullanır.

---

## 13. APP STORE HAZIRLIĞI

### 13.1 Zorunlu maddeler

```
[ ] NSMicrophoneUsageDescription — spesifik, belirsiz değil
[ ] UIBackgroundModes: audio
[ ] Privacy Nutrition Label — ses kaydı dahil TAM beyan
[ ] Gizlilik politikası URL'i
[ ] Hesap silme UYGULAMA İÇİNDE (2022'den beri zorunlu)
[ ] Satın alımları geri yükle butonu
[ ] Paywall'da fiyat, dönem, AGB, Datenschutz bağlantıları
[ ] Yaş sınırı: 17+ (AI sohbet)
[ ] App Review demo hesabı — abonelik AKTİF
[ ] Review notu: "Mikrofon gerekiyor, gerçek cihazda test edin"
```

### 13.2 Red riskleri

| Guideline | Risk | Azaltma |
|---|---|---|
| 4.2 minimum functionality | Web sarmalayıcı sanılması | Native ses, push, arka plan ses |
| 3.1.1 IAP | Stripe ile satış | RevenueCat + StoreKit |
| 5.1.1 gizlilik | Belirsiz izin metni | Spesifik `Info.plist` metni |
| 2.1 eksik bilgi | Demo hesabı çalışmıyor | Test et |
| 1.2 kullanıcı üretimi içerik | AI moderasyon sorusu | Filtre + raporlama + 17+ |

### 13.3 OTA güncellemeler

```
expo-updates ile JS güncellemeleri App Review'sız gönderilebiliyor.

✓ İzin verilen: hata düzeltmesi, metin, küçük UI
✗ Yasak: yeni özellik, ödeme değişikliği, izin değişikliği
```

Apple bunu denetliyor. Kural: **incelenen sürümün işlevini değiştirme.**

---

## 14. TEST PROTOKOLÜ

### 14.1 Gerçek cihaz zorunlu

```
[ ] iPhone (OLED) — ses, arka plan, kesinti, pil
[ ] Orta seviye Android — performans tabanı
[ ] Simülatör/emülatör: ses ve pil için GEÇERSİZ
```

### 14.2 Ses senaryoları

```
[ ] 15 dakikalık kesintisiz seans
[ ] 25 dakikalık seans → 3 oturum devri, kesinti yok
[ ] Ekran kapalıyken devam
[ ] Uygulama arka plandayken devam
[ ] Telefon geldi → reddedildi → otomatik devam
[ ] Telefon geldi → açıldı → duraklat → devam sorusu
[ ] AirPods bağlandı/koptu
[ ] Kulaklık çıkarıldı → DURAKLA
[ ] Siri açıldı → duraklat → devam
[ ] Uçak modu → yeniden bağlanma
[ ] WiFi → mobil veri geçişi
[ ] Barge-in: Max konuşurken konuş → anında sussun
[ ] Düşük pil modunda
```

### 14.3 Ölçüm

```
[ ] p50 ve p95 gecikme (hedef p95 < 800 ms)
[ ] 15 dk seansta pil tüketimi (hedef < %8)
[ ] Kare hızı 30 FPS sabit
[ ] Bellek sızıntısı yok (30 dk kullanım)
[ ] Uygulama boyutu < 50 MB
[ ] Soğuk açılış < 2 sn
```

### 14.4 Auth ve veri

```
[ ] OTP e-postası 30 saniye içinde geliyor
[ ] Kod ile giriş çalışıyor
[ ] Oturum uygulama kapatılıp açılınca duruyor
[ ] Bir hafta sonra hâlâ girişli
[ ] RLS sızıntı testi geçiyor (§9.4)
[ ] Devralma sonrası hafıza tam (§8.5)
[ ] Hesap silme gerçekten siliyor
[ ] Veri dışa aktarma çalışıyor
```

---

## 15. SIRA

```
HAFTA 1 — temel
  [ ] Yedek + tag (§0.3)
  [ ] packages/core çıkarımı — web hâlâ çalışıyor
  [ ] Expo projesi, dev build, cihazda çalışıyor
  [ ] §2.1 kütüphane doğrulamaları  ← İLK GÜN
  [ ] Tasarım token'ları TS'e

HAFTA 2 — ses hattı  ⚠ EN KRİTİK
  [ ] Mikrofon PCM yakalama
  [ ] WebSocket bağlantısı (mevcut mantık)
  [ ] PCM oynatma + kuyruk
  [ ] Ses oturumu (iOS + Android)
  [ ] Barge-in
  [ ] Gecikme ölçümü
  ÇIKIŞ: 5 dakikalık gerçek konuşma, cihazda

HAFTA 3 — /call ve iz
  [ ] Skia iz bileşeni, beş mod
  [ ] /call ekranı
  [ ] Arka plan sesi
  [ ] Kesinti yönetimi
  [ ] Oturum devri testi
  [ ] Kayıt + yükleme
  ÇIKIŞ: 25 dakikalık seans, arka planda, kesintisiz

HAFTA 4 — auth ve veri
  [ ] Resend + SMTP
  [ ] OTP akışı
  [ ] SecureStore oturum
  [ ] RLS politikaları, tüm tablolar
  [ ] Sızıntı testi (§9.4)
  [ ] Edge Function JWT + cron secret
  [ ] MEVCUT VERİ DEVRALMA (§8)  ← dikkatli
  ÇIKIŞ: giriş yapılıyor, hafıza tam, seans çalışıyor

HAFTA 5 — ekranlar
  [ ] Ana ekran, /call/done
  [ ] Onboarding + izinler + tadımlık
  [ ] Paywall + RevenueCat
  [ ] Raporlar, ilerleme, ayarlar

HAFTA 6 — yayına hazırlık
  [ ] App Store Connect, görseller, video
  [ ] Gerçek cihaz test matrisi
  [ ] Pil ve gecikme ölçümü
  [ ] TestFlight iç test
  [ ] App Review gönderimi
```

**Hafta 2'nin çıkış koşulu geçilmeden hafta 3'e geçme.** Ses hattı
çalışmıyorsa geri kalan her şey boşa.

---

## 16. RİSKLER

| Risk | Etki | Olasılık | Azaltma |
|---|---|---|---|
| **PCM yakalama/oynatma kütüphanesi yetmez** | Ses hattı çalışmaz | Orta | §2.1 ilk gün doğrula, üç alternatif hazır |
| **Gecikme 800 ms'i aşar** | Sohbet hissi ölür | **Yüksek** | Tampon ayarı → parça boyutu → WebRTC |
| **Echo cancellation yok, Max kendini duyar** | Sürekli kendini keser | Orta | `mode: .voiceChat` — atlanması kolay |
| **Arka planda uygulama öldürülüyor** | Seans kaybı | Orta | 30 sn parça yükleme, kısmi kayıt |
| **Veri devralma bozulur** | Hafıza kaybı | Düşük ama **kritik** | §8 prosedürü, transaction, yedek |
| **RLS eksik kalır** | Veri sızıntısı | Orta | §9.4 test CI'da |
| **Guideline 4.2 red** | 1-2 hafta kayıp | Düşük | Native ses + push + arka plan |
| **Almanca uzun kelimeler taşar** | Rapor ekranı kırılır | Orta | Kısa etiket + soft hyphen |
| **Skia performansı yetmez** | İz takılır | Düşük | 30 FPS, shared value, arka planda dur |
| **OTP e-postaları spam'e düşer** | Kimse giriş yapamaz | Orta | SPF + DKIM + alan adı doğrulama |
| **Pil %12+ çıkar** | Kullanıcı seansı kısaltır | Orta | Ölç, FPS düşür, arka planda render dur |
| **Ses maliyeti tahminden yüksek** | Marj erir | Orta | `usage_ledger` ilk günden, kota |

---

## 17. YAPILMAYACAKLAR

| Şey | Neden |
|---|---|
| Capacitor ile PWA sarmalama | Guideline 4.2 red riski |
| Web sürümünü silmek | Geri dönüş yolu |
| AsyncStorage'da oturum | Şifrelenmemiş |
| `EXPO_PUBLIC_` ile gizli anahtar | Pakete gömülüyor |
| user_id'yi gövdeden okumak | Kimlik sahteciliği |
| RLS'siz tablo | Veri sızıntısı |
| `with check` olmadan politika | Başkası adına yazma |
| Eski `profiles` satırını hemen silmek | Geri dönüş yok |
| Stripe ile abonelik (iOS) | Guideline 3.1.1 red |
| Ses hattını simülatörde test etmek | Sonuç geçersiz |
| SVG ile iz çizmek | Performans yetmez |
| Ses için ikinci mikrofon açmak | Aynı akıştan hem gönder hem kaydet |
| `fontWeight` ile özel font | RN'de güvenilmez, ayrı dosya |
| Hafta 2 çıkış koşulunu atlamak | Ses çalışmazsa gerisi boşa |

---

## 18. SON NOT

Bu geçişin zor kısmı **tek bir yerde toplanmış: ses hattı.** Backend
%100 korunuyor, protokol mantığı taşınıyor, UI düz iş.

Hafta 2'nin sonunda cihazda 5 dakikalık gerçek bir konuşma yapabiliyorsan
projenin en riskli kısmı bitmiş demektir.

Ve §8 (veri devralma) — o adımı yorgunken yapma. Yedek al, sayıları yaz,
transaction içinde çalış, doğrula, sonra commit et.

Kullanıcının günlerce biriktirdiği hafıza, bu projede yeri
doldurulamayacak tek şey.
