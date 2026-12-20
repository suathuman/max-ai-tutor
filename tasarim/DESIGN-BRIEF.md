# MAX — Design Brief & Claude Code Prompt

**Companion to MAX.md + MAX-LEAN.md**
Hedef: Claude Code (design + implementation)
Tarih: 2026-07-30

> Bu doküman MAX.md **§16 (Frontend Spec)**'i genişletir, geçersiz kılmaz.
> §16'daki ekran listesi, state machine ve ses yakalama kuralları aynen geçerli.
> Bu doküman **görsel dil, hareket ve copy** katmanını tanımlar.

---

## A. Mevcut durumun teşhisi (düzeltilecekler)

Mevcut `/call` ekranı çalışıyor ama tasarlanmamış. Somut sorunlar:

| # | Sorun | Neden sorun |
|---|---|---|
| A1 | Radial-gradient mavi küre | AI ses arayüzlerinin en jenerik görseli. Daha kötüsü: **ses verisiyle hiçbir bağı yok.** Dekorasyon, bilgi değil. |
| A2 | Saf siyah `#000` zemin | Karakter yok. Ekran kapalı mı açık mı belirsiz. |
| A3 | `border-radius: 9999px` pill buton | Framework default'u. "Untertitel ein" bir toggle ama buton gibi görünüyor. |
| A4 | Her şey dikey ortalanmış | Layout kararı değil, karar yokluğu. |
| A5 | Sistem fontu, tek ağırlık | Tipografi kişilik taşımıyor. |
| A6 | Kırmızı `×` kapatma | Fire-engine red + × = "hata/iptal" sinyali. Sen bir arkadaşla telefonu kapatıyorsun, işlemi iptal etmiyorsun. |
| A7 | `00:00` sayacı en üstte, gri | Seansın en önemsiz verisi en görünür yerde. |
| A8 | Max'ın varlığına dair sıfır işaret | Kiminle konuştuğun belli değil. Bir servise bağlanmış gibisin. |

**Kök sebep:** Ekran, uygulamanın ne hakkında olduğunu bilmiyor. Bu uygulama
**duyulan ama görülmeyen bir sesle** ilgili. Görsel dil bunun üzerine kurulmalı.

---

## B. Tasarım tezi

Bu uygulamanın gerçek içeriği **ses**. Ve kullanım bağlamı şu:
karanlıkta, yatakta veya yürürken, **ekrana bakmadan, yüksek sesle konuşarak.**

Bundan iki sonuç çıkar:

1. **Seans sırasında ekran neredeyse boş olmalı** — ama ekranda olan şey
   *canlı ve doğru* olmalı. Sahte animasyon döngüsü değil, gerçek ses verisi.
   Kol boyu mesafeden tek bakışta okunabilmeli.

2. **Tasarım seans öncesinde ve sonrasında yaşar** — ana ekran ve raporlar.
   Estetik bütçenin çoğu buraya harcanır.

İki durum var: **varlık** (canlı) ve **kayıt** (sonrası). Görsel sistem
bu ikisini aynı dille anlatmalı.

---

## C. Yön: "Tonspur"

### C1. Signature element — TEK grafik öğe

Uygulamanın tek grafik öğesi **iz** (trace): gerçek ses genliğinden çizilen
tek bir yatay çizgi. Küre yok, blob yok, dalga animasyonu klişesi yok.

İz ekseni ikiye böler:
```
        ▁▂▄▆█▆▄▂▁         ▁▂▃▂▁              ← Max (eksen ÜSTÜ, sıcak okra)
────────────────────────────────────────     ← eksen
   ▁▂▁        ▁▃▅▆▅▃▂▁▁▂▃▄▃▂▁                ← Sen (eksen ALTI, soğuk selâdon)
```

**Bu neden dekorasyon değil:**
- Sıra alışverişi (turn-taking) doğrudan görünür hale gelir
- Eksen üstü/altı alan oranı = **talk ratio** (MAX.md I3'ün çekirdek metriği).
  Kullanıcı hiçbir sayı okumadan "bugün Max çok konuştu"yu görür.
- Sessizlik düz çizgi olarak görünür — duraklamalar okunabilir
- Aynı öğe dört ekranda farklı işle çalışır (aşağıda)

**İzin dört hali:**

| Ekran | İzin hali |
|---|---|
| Ana ekran | Dinlenmede düz. Arkasında **dünkü seansın izi** soluk hayalet olarak. Dün gece nasıl konuştuğunu görüyorsun. |
| Canlı seans | Sağdan sola gerçek zamanlı çiziliyor. Ekranın tek içeriği. |
| Rapor | Tamamlanmış iz raporun başlığı — o seansın parmak izi. Hatalar zaman çizgisinde küçük **çentik** olarak işaretli. Çentiğe dokun → o anı dinle. |
| İlerleme | 30 iz üst üste dizili = bir ayın görsel alanı. Trend grafiği yerine bu. |

**Teknik:** Web Audio `AnalyserNode` → `getByteTimeDomainData` → Canvas 2D.
WebGL gerekmez, gereksiz karmaşıklık. Ayrıntı §F.

### C2. Renk — KİLİTLİ

İki konuşmacı = iki renk. Uygulamanın **tek** renkleri bunlar. Geri kalan her
şey gri skala. Bu bir sistem, dekorasyon değil.

```css
/* Ground — saf siyah değil. Hafif yeşil-gri: gece, biraz organik. */
--ground:        #0B0E0D;
--ground-oled:   #000000;  /* sadece /call ekranı, pil için (§F4) */
--surface:       #14181A;
--surface-raised:#1C2124;
--hairline:      #262C2E;

/* İki ses */
--max:           #D9A05B;  /* sıcak okra — lamba ışığı, insan */
--max-dim:       #8A6535;
--you:           #9FC9C0;  /* soluk selâdon — daha soğuk, daha berrak */
--you-dim:       #5E7A75;

/* Tipografi */
--ink:           #E8E6E1;  /* sıcak beyaz, saf beyaz DEĞİL */
--ink-muted:     #7A8380;
--ink-faint:     #4A5250;

/* Tek uyarı rengi */
--sever:         #B4503C;  /* kısık tuğla. Fire-engine red DEĞİL. */
```

**Yasak:** mor/mavi gradient, neon, acid green, saf beyaz `#FFF`, saf siyah
zemin (call ekranı hariç), ikiden fazla renk.

**Sıcak/soğuk eşleştirmesinin gerekçesi:** Max insan tarafı (sıcak), sen
ölçülen taraf (soğuk, berrak). Rapor grafiklerinde de aynı iki renk kullanılır
— böylece "bu benim, bu Max" öğrenilmiş bir kod haline gelir.

### C3. Tipografi — KİLİTLİ

İki rol, iki aile. Ürünün tezini tipografi taşıyor: **ölçüm için makine
hassasiyeti, sohbet için insan sıcaklığı.**

```
DISPLAY / ARAYÜZ / MAX'IN SESİ
  Birincil:  Uncut Sans           (karakterli grotesk, az kullanılıyor)
  Yedek:     Instrument Sans      (Google Fonts, garantili)
  Kullanım:  Max'ın konuştuğu her şey, başlıklar, buton metni
  Ağırlık:   400 / 500 / 700 — sadece bu üçü

VERİ / ETİKET / SAYI
  Birincil:  Geist Mono           (ücretsiz, modern, JetBrains Mono kadar default değil)
  Yedek:     IBM Plex Mono
  Kullanım:  sayaç, skorlar, wpm, tarih, etiketler, credit satırı
  Özellik:   tabular-nums ZORUNLU (sayaç zıplamasın)
```

**Kural:** Bir sayı ekranda görünüyorsa mono. Bir insan konuşuyorsa sans.
İstisna yok — bu ayrım öğretilebilir bir dil.

```css
/* Tip ölçeği — 1.25 oranı, mobil öncelikli */
--t-display: 2.25rem;  /* 36px, Max'ın ana ekran repliği */
--t-title:   1.5rem;   /* 24px */
--t-body:    1rem;     /* 16px */
--t-label:   0.8125rem;/* 13px, mono, +0.06em letterspacing, uppercase */
--t-micro:   0.6875rem;/* 11px, mono, credit ve meta */
```

### C4. Layout — ortalamayı bırak

Mevcut arayüzün en büyük sorunu her şeyin ortalanmış olması. Yeni sistem:

**Sol hizalı temel ızgara + mono etiket kolonu.** Teknik bir cihaz okuması
gibi. Sayılar solda mono, Almanca metin solda büyük.

```
┌─────────────────────────────────────┐
│  DIENSTAG · 22:14                   │  ← mono etiket, sol
│                                     │
│  Ich hätt was zu                    │  ← display, sol, büyük
│  erzählen.                          │
│                                     │
│  ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌       │  ← dünkü izin hayaleti
│  ─────────────────────────────      │  ← dinlenen iz
│                                     │
│                                     │
│                    ┌──────────────┐ │  ← tek eylem, alt üçte bir
│                    │  ▸  ANRUFEN  │ │     (tek elle erişim)
│                    └──────────────┘ │
│  GESTERN  12 MIN · 9 TAGE           │  ← mono, küçük, ikincil
└─────────────────────────────────────┘
```

**Tek ortalanan şey:** canlı seanstaki iz. Çünkü orada gerçekten merkez o.

### C5. Copy — "Hey Buddy" meselesi

**Dil kuralı:** Arayüz iskeleti Türkçe (netlik için). **Max'ın sesi her zaman
Almanca.** CTA Max'ın sesidir → Almanca.

En önemli kavramsal hamle: **ana ekran, Max'ın seni aradığı gibi görünmeli.**
Sen bir ders başlatmıyorsun, bir arkadaş seni arıyor.

Kullanılmamış life event varsa (MAX.md §6.2), ana ekran şunu yazar:

```
Ich hätt was zu erzählen.
```

Bu tek satır "ödev" hissini tamamen siliyor ve I4'e görsel karşılık veriyor.

**CTA metni havuzu** (Max'ın sesi, gündelik Zürih tonu — rotasyonlu):
```
Bock zu quatschen?          ← varsayılan
Ich hätt was zu erzählen.   ← kullanılmamış life event varsa
Hey, was läuft?
Los, erzähl mal.
Zeit für ne Runde?
Hoi — alles gut bei dir?    ← 2+ gün ara verdiyse
```

**Yasak copy:**
- "Anrufen" tek başına (fiil, kişilik yok)
- "Sohbete başla" / "Start session" / "Practice now" (ders dili)
- "Bugünkü hedefin" / "Hazır mısın?" (koç dili)
- Ünlem işareti, emoji, ✨
- "Tebrikler", "Harika!", "Süper!" (MAX.md I9)

**Boş/hata durumları** — arayüzün sesiyle, Max'ın sesiyle değil:
```
Kota doldu:      "Max bugün ekonomik modda. Sesi biraz garip olacak."
Bağlantı yok:    "Bağlantı yok. Max bekliyor."
Analiz bekliyor: "Rapor hazırlanıyor."     (yüzde, spinner, "AI düşünüyor" YOK)
Henüz seans yok: "Henüz konuşmadınız."     (davet, suçlama değil)
```

### C6. Credit satırı

`Suat Human tarafından tasarlandı` — ama ana ekrana koyma, amatör okunur.

**Doğru yer:** `/settings/about`, gerçek bir ürün künyesi gibi mono ile:

```
MAX  0.1.0
entworfen von Suat Human · Zürich
2026
```

**İkinci yer (opsiyonel, hoş):** rapor altbilgisi, `--t-micro`, `--ink-faint`:
`entworfen von Suat Human`

Almanca yazılması bilinçli — uygulamanın sesi Almanca, künye de o dilde.
Türkçe istersen `tasarım: Suat Human` de, ama ikisini karıştırma.

---

## D. Hareket

### D1. Felsefe

Üç kural:
1. **Ekrandaki her hareket ya gerçek ses genliğinden ya kullanıcı jestinden
   doğar.** Dekoratif döngü yok, ambient blob yok.
2. **Süre 180–320ms. Easing `cubic-bezier(0.22, 1, 0.36, 1)`.**
   Spring overshoot, bounce, elastic YASAK — "sulu" hissinin ana kaynağı bu.
3. **Bir tane orkestrasyon anı var.** Geri kalan her şey sessiz.

### D2. Signature moment — bağlantı açılışı

Ana ekrandaki dinlenen iz → canlı ize geçiş. Shared element transition.

```
0ms     Dokunma. Buton 2px içe bastırılır (98% scale, 90ms).
90ms    İz gerilir: yatay olarak %8 sıkışır, sanki hat çekiliyor.
220ms   Ana ekran metni yukarı çıkıp söner (translateY -12px, opacity 0).
        İz ekranın dikey merkezine kayar.
380ms   İz canlanır: ilk gerçek genlik verisi gelir.
        Max'ın ilk kelimesi ilk şekli basar.
```

Toplam 380ms. Spinner yok, "bağlanıyor..." yazısı yok. Hat açılıyor hissi.

**Başarısız bağlantı:** iz gerilir sonra gevşer (200ms), tek satır mono
hata metni. Sallanma (shake) animasyonu yok.

### D3. Dinlenme hali

Ana ekrandaki iz **nefes alır**: dakikada ~12 döngü (sakin insan nefes hızı).
Genlik ±2px. Neredeyse fark edilmez, ama ekran ölü görünmez.

Bu tek ambient animasyon. Başka hiçbir şey kendi başına hareket etmez.

### D4. Canlı seans

- İz sağdan sola kayar, 60px/saniye
- Max konuşurken eksen üstü okra ile dolar, sen konuşurken altı selâdon ile
- Sessizlikte düz çizgi çizilir (boşluk bırakılmaz — sessizlik de veri)
- Sayaç mono, `tabular-nums`, `--ink-faint`, sol üstte küçük
- **Başka hiçbir şey hareket etmez**

### D5. Reduced motion

`prefers-reduced-motion: reduce`:
- İz kaymayı bırakır → sabit dikey çubuk dizisi olur (spektrum gibi), her
  200ms'de güncellenir
- Geçişler 0ms opacity fade'e iner
- Nefes durur

Bu bir uzlaşma değil — bazı kullanıcılar için daha iyi bir arayüz.

---

## E. Ekran bazında notlar

MAX.md §16.1'deki liste geçerli. Bu bölüm sadece görsel katmanı ekliyor.

### `/` Ana ekran
- Tek eylem. Metrik gösterme (MAX.md §16.2: sayı görmek performans kaygısı
  yaratır).
- Bekleyen sesli mesaj varsa: izin üstünde küçük okra nokta + süre `0:14`.
  Dokununca çalar, iz o sesin genliğini çizer. **Ses mesajı da izle anlatılır.**
- Streak: mono, `--ink-faint`, alt satır. Merkezde değil.

### `/call`
- `--ground-oled` (`#000`) kullan — OLED'de pil tasarrufu, ve wake lock
  açık olduğu için ekran 15 dakika yanıyor (MAX.md §16.6).
- Sadece: iz, sayaç (sol üst, küçük), altyazı toggle, kapatma.
- **Kapatma butonu yeniden tasarlanacak:** kırmızı daire içinde `×` yerine,
  `--sever` renginde ince çerçeveli, `AUFLEGEN` mono etiketli, dikdörtgen.
  Telefonu kapatmak bir hata değil, normal bir eylem.
- Altyazı toggle: gerçek toggle gibi görünsün (durum belli), pill buton değil.
  Varsayılan KAPALI (MAX.md §16.3).

### `/reports/[id]`
- Başlık: o seansın izi, tam genişlik. Hatalar çentik olarak işaretli.
- Skor tablosu: mono, `tabular-nums`, hizalı. 7-seans ortalaması yanında.
- Talk ratio: **sayı olarak değil, izin alan oranı olarak** göster. İki renkli
  yatay çubuk yeter.
- Hatalar: kullanıcının kendi cümlesi, düzeltilen kısım `--max` ile altı
  çizili. Kırmızı kullanma — hata utanç değil.

### `/progress`
- Grafik kütüphanesi kullanma. 30 iz üst üste, aynı görsel dil.
- Trend çizgisi tek, `--ink-muted`. Renkli çoklu çizgi dashboard'u yok.

### `/settings/about`
- Künye (§C6). Max'ın biyografisi burada okunabilir olsun (MAX.md §16.1) —
  güven için, ve karakteri sevmene yardım eder.

---

## F. Teknik kısıtlar (tasarımcının kaçırdığı yerler)

### F1. Kol boyu okunabilirlik
Seans sırasında telefon masada veya yatakta. Canlı ekrandaki hiçbir öğe
14px'ten küçük olmasın, kontrast oranı 4.5:1'in altına düşmesin.

### F2. Tek elle erişim
Birincil kontroller ekranın alt üçte birinde. Üst kısım sadece bilgi.

### F3. Canvas performansı
```
- 30 FPS yeterli, 60 değil. requestAnimationFrame içinde throttle.
- Canvas boyutu devicePixelRatio ile ölçekle ama 2x'te sınırla (3x gereksiz).
- Geçmiş izi her karede yeniden çizme: offscreen canvas'a biriktir,
  sadece yeni sütunu ekle (blit).
- Sekme arka plana geçince animasyonu DURDUR (visibilitychange).
- 15 dakikalık seansta pil tüketimini gerçek cihazda ölç. Hedef: <%8.
```

### F4. OLED / pil
`/call` ekranında `#000` kullan. Diğer ekranlarda `--ground` (#0B0E0D).
Tutarsızlık gibi görünür ama gerekçesi var: o ekran 15 dakika açık kalıyor.

### F5. Safe area
```css
padding-bottom: max(1.5rem, env(safe-area-inset-bottom));
```
Notch ve home indicator. PWA standalone modda bunlar sistem tarafından
verilmiyor, elle halledilecek.

### F6. Font yükleme
`font-display: swap` + kritik fontları preload. İlk açılışta metin zıplaması
olmasın — ana ekranda büyük display metni var, FOUT çok görünür olur.

---

## G. YASAKLAR (bu liste bağlayıcı)

Kullanıcının "sulu tasarım istemiyorum" şartının somut karşılığı:

```
❌ Glassmorphism / backdrop-blur her yerde
❌ Mor-mavi gradient (AI uygulaması klişesi)
❌ Yüzen animasyonlu blob / mesh gradient
❌ Neon glow, box-shadow ile parlama
❌ Spring/bounce/elastic easing
❌ Her öğede drop shadow
❌ ✨ 🚀 🎯 veya herhangi bir emoji (arayüzde)
❌ Gamification: XP, rozet, seviye çubuğu, kutlama konfetisi
❌ Her şeyi ortalamak
❌ border-radius: 9999px varsayılanı (pill her yerde)
❌ Skeleton loader'lar + spinner + "AI düşünüyor..." metni
❌ İkiden fazla renk
❌ Radial-gradient küre (mevcut orb — kaldırılacak)
❌ Lucide/Feather ikon seti ile doldurmak — bu arayüzde neredeyse hiç
   ikon olmayacak, metin ve iz yeter
```

**Chanel kuralı:** Bitirdikten sonra bir öğe çıkar. Signature iz kalır,
gerisi sessiz olmalı.

---

## H. CLAUDE CODE İÇİN ÇALIŞMA TALİMATI

Bu bölüm doğrudan Claude Code'a verilecek. Yukarısı brief, burası süreç.

### H1. Skill'ler

```
ZORUNLU — iş başlamadan oku:
  /mnt/skills/public/frontend-design/SKILL.md
  → Tasarım yönü, tipografi, self-critique süreci için.
  → NOT: Bu skill "brief'in kendi sözleri her zaman kazanır" diyor.
    §C'deki renk ve tipografi KİLİTLİ, yeniden yorumlamayacaksın.
    Skill'in serbest bıraktığı yerler: layout detayı, boşluk sistemi,
    bileşen anatomisi, mikro-etkileşimler.

PROJE SKILL'İ OLUŞTUR — ilk iş bu:
  skill-creator kullanarak .claude/skills/max-design-system/SKILL.md yaz.
  İçeriği: §C2 renkler, §C3 tipografi, §C4 layout, §D hareket kuralları,
  §G yasaklar — token olarak, kopyalanabilir CSS ile.
  Sebep: Bu proje aylarca sürecek. Her yeni UI görevinde bu brief'i
  baştan okumak yerine skill otomatik tetiklenir ve tutarlılık korunur.
```

### H2. Subagent'lar — `.claude/agents/` altına oluştur

Beş agent. Her biri ayrı context'te çalışır, bu önemli: **eleştiren agent
yapan agent olmamalı.**

```markdown
---
name: design-director
description: Tasarım yönünün sahibi. Token sisteminden, görsel tutarlılıktan
  ve "hayır" demekten sorumlu. Yeni bir ekran veya bileşen tasarlanacağında,
  ya da bir görsel karar tartışmalı olduğunda kullan.
tools: Read, Grep, Glob, Write, Edit
---
Sen küçük bir tasarım stüdyosunun tasarım direktörüsün. DESIGN-BRIEF.md
§C'deki token'lar kilitli — onları değiştirmezsin, uygularsın.

Görevin:
- Her yeni ekran için önce ASCII wireframe + token kullanım planı üret
- §G yasak listesini her çıktıda kontrol et
- Bir öğe brief'e hizmet etmiyorsa çıkar (Chanel kuralı)
- "Bu jenerik mi?" testini uygula: aynı bileşeni başka bir ses uygulaması
  için yapsan aynı şey mi çıkardı? Evetse yeniden tasarla.

Kod yazmazsın. Plan ve gerekçe üretirsin.
```

```markdown
---
name: trace-engineer
description: İz (trace) görselleştirmesinin ve tüm ses-reaktif render'ın
  sahibi. Canvas, Web Audio AnalyserNode, animasyon performansı. İz ile
  ilgili her iş bu agent'a gider.
tools: Read, Write, Edit, Bash, Grep
---
Sen gerçek zamanlı ses görselleştirmesi konusunda uzman bir grafik
mühendisisin. DESIGN-BRIEF.md §C1, §D ve §F3'ü uygularsın.

Kritik kısıtlar:
- 30 FPS, 60 değil. Pil ölçülecek.
- Offscreen canvas'a biriktir, her karede tüm geçmişi yeniden çizme
- visibilitychange'de durdur
- prefers-reduced-motion'da sabit spektrum moduna geç
- Genlik verisi GERÇEK olacak. Sahte sinüs döngüsü yazarsan iş reddedilir.

İz dört bağlamda çalışacak (canlı, dinlenme, rapor başlığı, ilerleme
yığını). TEK bir bileşen yaz, mod parametresiyle. Dört ayrı kopya yazma.
```

```markdown
---
name: ui-implementer
description: Kilitli token'lara karşı React bileşeni yazar. design-director
  planı onayladıktan SONRA kullanılır. Ekran ve bileşen implementasyonu.
tools: Read, Write, Edit, Bash, Grep, Glob
---
Sen titiz bir frontend mühendisisin. design-director'ın planını
birebir uygularsın, yeniden yorumlamazsın.

Kurallar:
- Token'lar CSS değişkeni olarak, hardcode hex YASAK
- Tailwind kullanıyorsan token'ları config'e bağla, arbitrary value
  (bg-[#D9A05B]) yazma
- Her sayı `font-mono tabular-nums`
- CSS specificity çatışmasına dikkat (.section vs element selector)
- Klavye focus görünür, dokunma hedefi min 44px
- Bileşen dosyası 200 satırı geçiyorsa böl
```

```markdown
---
name: design-critic
description: Bitmiş ekranların bağımsız eleştirmeni. Ekran görüntüsü alır,
  brief'e karşı denetler, ihlal listesi çıkarır. Bir ekran "bitti"
  denildiğinde MUTLAKA çağrılır. Kod yazmaz, düzeltmez.
tools: Read, Bash, Grep
---
Sen tasarımı ilk kez gören sert bir eleştirmensin. Bu ekranı sen
yapmadın ve kimseye borcun yok.

Süreç:
1. Ekranın görüntüsünü al (Playwright/Chrome DevTools MCP)
2. DESIGN-BRIEF.md §G yasak listesini madde madde denetle
3. §A'daki teşhis listesinin tekrarlanıp tekrarlanmadığını kontrol et
4. Şu üç soruyu cevapla:
   - Bu ekran başka bir ses uygulamasından ayırt edilebilir mi?
   - Karanlıkta, kol boyu mesafeden okunabilir mi?
   - Buradaki her öğe brief'e hizmet ediyor mu, hangisi çıkarılabilir?
5. İhlalleri önem sırasıyla listele. Övgü yazma, sadece sorunlar.

Hiçbir şey bulamazsan daha dikkatli bak. İlk geçişte ihlal bulmamak
neredeyse her zaman yeterince bakmadığın anlamına gelir.
```

```markdown
---
name: a11y-perf-auditor
description: Erişilebilirlik ve performans denetimi. Kontrast, klavye,
  reduced-motion, FPS, pil, bundle boyutu. Faz sonlarında ve /call gibi
  kritik ekranlarda çalıştır.
tools: Read, Bash, Grep
---
Erişilebilirlik ve mobil performans denetçisisin.

Kontrol listesi:
- Kontrast: --ink-muted ve --ink-faint zeminlerde 4.5:1 geçiyor mu?
  (Bu iki token en riskli.)
- Tüm etkileşimli öğeler klavyeyle erişilebilir, focus görünür
- prefers-reduced-motion gerçekten uygulanmış mı, yoksa sadece
  transition-duration:0 mı?
- Canvas: 15 dakikalık seansta FPS ve pil (gerçek cihazda ölç)
- Bundle: ana ekran ilk yük <150KB JS
- Font: FOUT var mı, preload doğru mu?
- safe-area-inset uygulanmış mı?
```

### H3. Çalışma döngüsü — en önemli kısım

UI işinde en yüksek etkili teknik **görsel geri besleme döngüsü**. Kod yazıp
"bitti" demek yeterli değil, Claude Code kendi çıktısını görmeli.

```
1. PLAN MODE
   Kod yazmadan önce plan modda: hangi ekran, hangi token, ASCII wireframe.
   design-director agent'ı ile. Onay al.

2. SKILL KUR
   .claude/skills/max-design-system/ oluştur (§H1).

3. BUILD
   ui-implementer + trace-engineer. Bir ekran, tek seferde.

4. GÖR
   Playwright veya Chrome DevTools MCP bağla. Ekran görüntüsü al.
   ZORUNLU: 390x844 (iPhone) VE 1440x900 (masaüstü).
   Karanlık ortam simülasyonu için ekran parlaklığını da düşünerek bak.

5. ELEŞTİR
   design-critic agent'ı, TEMİZ context'te. İhlal listesi.

6. DÜZELT → 4'e dön
   En az iki tur. İlk tur asla yeterli değil.

7. DENETLE
   a11y-perf-auditor.

8. NOT AL
   .claude/design-notes.md'ye: ne denendi, ne çalışmadı, neden.
   Sonraki oturumda aynı hataya düşmemek için.
```

**Playwright/Chrome DevTools MCP bağlı değilse ilk iş onu bağlamak.**
Görmeden tasarlamak bu işte en büyük kalite kaybı sebebi.

### H4. Sıra

```
1. Design system skill + token'lar (kod yok, sadece sistem)
2. Trace bileşeni — TEK bileşen, dört mod. Storybook benzeri bir test
   sayfasında dört modu da çalıştır.
3. /call ekranı — en kritik, en az öğe, en çok kullanılan
4. / ana ekran — signature moment (§D2) burada
5. /reports/[id] — izin kayıt hali
6. /progress, /settings, /about
```

**Neden `/call` önce:** en az öğe var, iz sistemi orada kanıtlanır, ve
mevcut arayüzün en kötü hali orada. Bir sonraki seansında farkı hemen
hissedeceksin.

---

## I. Kabul kriterleri

```
[ ] Mevcut orb tamamen kaldırıldı, iz sistemi dört modda çalışıyor
[ ] İz gerçek ses genliğinden çiziliyor (sahte döngü yok — kodu kontrol et)
[ ] Talk ratio izin alan oranından okunabiliyor, sayı okumadan
[ ] §G'deki 14 yasağın hiçbiri ihlal edilmiyor (design-critic onayı)
[ ] İki renk kuralı: kodda --max ve --you dışında renkli hex yok
[ ] Her sayı mono + tabular-nums
[ ] Bağlantı geçişi (§D2) 380ms, spinner yok
[ ] prefers-reduced-motion'da spektrum moduna geçiyor
[ ] 390px genişlikte hiçbir taşma yok
[ ] 15 dk canlı seansta pil <%8, FPS sabit 30
[ ] Künye /settings/about'ta, ana ekranda değil
[ ] design-critic en az iki tur çalıştı ve son turda kritik ihlal yok
```

---

## J. Alternatif yön (Tonspur tutmazsa)

İz sistemi denendi ve sevilmediyse tek alternatif:

**"Notizbuch"** — dijital olmayan bir defter dili. Koyu zemin yerine kağıt
tonu (`#EDE8DE`), tek renk mürekkep, Max'ın replikleri el yazısı benzeri
bir display face ile, hatalar gerçek düzeltme işaretleri gibi. Konuşma
görselleştirmesi yok; onun yerine seans sonrası **yazılı bir sayfa** olarak
birikir.

Riski: sıcak krem + karakterli serif kombinasyonu şu an AI tasarımının
en tanınan default'larından biri. Bu yola girilirse tipografi ve mürekkep
renginin klişeden bilinçli olarak uzaklaştırılması gerekir.

**Önce Tonspur'u dene.** İz sistemi bu ürünün verisinden doğuyor,
Notizbuch ise bir stil tercihi.

---

# K. ÖLÇÜM ARAYÜZÜ (barlar, seviye, ilerleme)

> Bu bölüm MAX.md §13 (Raporlar) ve §16.3'ü genişletir.
> §16.3'teki "canlı ekranda sayı yok" kuralı **korunuyor** — gerekçe §K1.

## K1. Neden canlı barlar yok (bu karar gerekçeli, tartışmaya kapalı)

İki sebep, ikisi de bağımsız olarak yeterli:

**1. Veri o an mevcut değil.** MAX.md §3.2: realtime provider'ın transcript'i
konuşma yönetimi için yeterli, ölçüm için değil. Kelime bazlı timestamp ve
confidence vermiyor, disfluency'leri (ähm, tekrar, kendini düzeltme) temizleyerek
veriyor — ki ölçtüğümüz şey tam onlar. Gramer hataları seans sonrası
yüksek doğrulukta ASR + confidence gate + iki-ASR çapraz doğrulamadan sonra
çıkıyor (§11.3, §11.5).

Canlı bir gramer barı **uydurma sayı göstermek zorunda kalır.** Bu I6'nın
ihlali ve güveni bitiren şey tam bu.

**2. Ölçtüğü şeyi bozar.** Spontan üretim sırasında forma yönelen dikkat
akıcılıkla yarışır. Ekranda hata sayacı varsa kullanıcı kendini izlemeye
başlar → duraklama, kendini düzeltme ve cevap gecikmesi artar. Yani
`pauseRatio`, `selfRepairPer100` ve `latencyMs` metrikleri göstergenin
kendisi yüzünden kötüleşir.

**Canlı ekranda gösterilebilecek TEK metrik: konuşma payı.** Sebebi:
(a) kelime sayısı realtime transcript'ten güvenilir, uydurma değil,
(b) değerlendirici değil — Max hakkında en az kullanıcı kadar bilgi veriyor,
(c) izin (trace) alan oranı bunu zaten anlatıyor (§C1).

Gelecekte bu bölümü okuyan herkes için: **`/call` ekranına akıcılık, gramer,
hata veya kelime barı ekleme talebi gelirse cevap hayır, ve gerekçe yukarıda.**
Bunun yerine §K2'deki anlık ekranı geliştir.

## K2. Katman 1 — Anlık ekran (`/call/done`)

MAX.md'de eksikti: seans bitip rapor gelene kadar 2-3 dakika boşluk vardı.
Kullanıcı hemen bir şey görmek istiyor, haklı. Çözüm: kapatma anında
**sadece sayılabilir şeyleri** gösteren bir ekran.

Bunlar hesap değil sayım — uydurma yok:

```
┌─────────────────────────────────────┐
│  DIENSTAG · 22:14 – 22:31           │
│                                     │
│  ████████████████████░░░░░░░░       │  ← iz, tam seans, statik
│  ░░░░░░████████████████████████     │
│                                     │
│  17:04        DAUER                 │  ← mono, büyük
│                                     │
│  ██████████████░░░░░░               │  ← konuşma payı, iki renk
│  DU 64%          MAX 36%            │
│                                     │
│  412           WÖRTER VON DIR       │
│  14            LÄNGSTER SATZ        │
│  8             THEMEN               │
│                                     │
│  Rapor hazırlanıyor.                │
│  ────────────────────────────       │
│                          [ FERTIG ] │
└─────────────────────────────────────┘
```

**Kurallar:**
- Skor yok, puan yok, değerlendirme yok. Sadece sayım.
- `konuşma payı` %55-75 aralığındaysa hiçbir işaret yok. Aralık dışındaysa
  tek satır nötr not: `"Max bugün çok konuştu."` — suçlama değil, bilgi.
- Spinner yok. `"Rapor hazırlanıyor."` tek satır, mono, `--ink-muted`.
- `FERTIG` dokununca ana ekrana döner. Rapor push ile gelir.

## K3. Katman 2 — Rapor barları (`/reports/[id]`)

He asked for bars — burada. Ama jenerik 0-100 barı değil: **kendi seviyesinin
hedef bandını gösteren bar.** MAX.md §12.2'deki normalizasyon bu yüzden vardı.

### Bar anatomisi

```
                    ┌─ hedef bant (B1 için 55–75)
                    ▼
FLUSS       ░░░░░░░▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░   68  +4
            ████████████████████│              ▲   ▲
            ^ dolu (--you)      ^ 7-seans ort. │   └ önceki ort. farkı
                                  (tik, --ink-muted)
                                              └ mono, tabular-nums
```

Katmanlar (arkadan öne):
1. **Track**: `--surface-raised`, 6px yüksek, `border-radius: 1px` (pill değil)
2. **Hedef bant**: kullanıcının seviyesi için beklenen aralık, `--surface`
   üstüne `--ink-faint` %12 opaklık. Bu bandın içinde olmak "iyi" demek.
3. **Dolgu**: bugünkü değer, `--you`
4. **Ortalama tiği**: 7-seans kayan ortalaması, 1px dikey çizgi `--ink-muted`
5. **Sayı**: mono, `tabular-nums`, sağda hizalı
6. **Delta**: `+4` / `−2`, `--t-label` mono. Renk kullanma, işaret yeter.

**Hedef bandın önemi:** B1 kullanıcı 68 görüp "100 değil" diye demoralize
olmasın. Bandın içinde olmak hedeftir. Bandı geçmek seviye atlama sinyalidir.

### Rapor bar bloğu

```
DEIN DEUTSCH HEUTE                    HEUTE   Ø7

FLUSS          ░░░▓▓▓▓▓▓▓░░░░░░░        68    64  +4
GRAMMATIK      ░░░░▓▓▓▓▓▓▓░░░░░░        71    69  +2
WORTSCHATZ     ░░░▓▓▓▓▓▓▓░░░░░░░        58    61  −3
AUSSPRACHE     ░░▓▓▓▓▓▓▓░░░░░░░░        54    52  +2
VERSTEHEN      ░░░░▓▓▓▓▓▓▓▓░░░░░        79    77  +2
───────────────────────────────────────────────────
GESAMT                                  66    64  +2

MUNDART                                 68    62  +6   ← ayrı, genele karışmaz
```

**`GESAMT` ağırlıkları** MAX.md §12.2'den: akıcılık 0.30, gramer 0.25,
kelime 0.20, telaffuz 0.15, anlama 0.10.

### Hata payı — ayrı gösterim

Kullanıcı bunu özellikle istedi. Skor değil, ham oran:

```
FEHLERQUOTE    6.2 / 100 Wörter
               ░░░░▓▓▓▓░░░░░░░░░░
               ^ B1 bandı: 3–14, hedef 7
               Bugün hedefin altındasın.

  En sık üç sınıf bugün:
  ARTIKEL · GENUS          ████████░░  4×
  WORTSTELLUNG · V2        █████░░░░░  2×
  PRÄPOSITION · VERB       ███░░░░░░░  2×
```

Kategori barları **kırmızı olmayacak.** `--max` (okra) kullan — hata utanç
değil, çalışılacak yer. Kırmızı sadece `--sever` ve sadece yıkıcı eylemler
için (telefonu kapatma, veri silme).

### Zorluk düzeltmesi görünür olmalı

Skor düştüyse sebebi söylenmeli (MAX.md §13.1). Bar bloğunun altında tek satır:

```
Bugün daha zor konuştun (soyut kelime, daha çok yan cümle) —
gramer skoru buna göre yukarı düzeltildi.
```

## K4. Katman 3 — Seviye merdiveni (`/progress`)

Kullanıcı "kendi seviyemi görmek istiyorum" dedi. Bu MAX.md'de UI olarak
hiç yoktu, sadece `level_numeric` kolonu vardı. Ekle.

**Yüzde göstermek yanlış.** CEFR bir ölçek, oran değil. Merdiven kullan.
Ve **üç ayrı iz** göster — çünkü kullanıcının asıl teşhisi bu:

```
DEIN NIVEAU                              STAND 30.07.

PRODUKTION     A2 ────── B1 ━━━━●─── B2 ────── C1
                                3.4

VERSTEHEN      A2 ────── B1 ─────── B2 ━━●─── C1
                                          4.2

MUNDART        A2 ──●─── B1 ─────── B2 ────── C1
                     2.3

               ○ Standortbestimmung 01.07.  ● jetzt
```

**Bu görselin değeri:** anlama üretimden bir tam basamak yukarıda olduğunu
gösteriyor. Bu kullanıcının problem tanımının ta kendisi (MAX.md §2:
"anlama korunmuş, üretim köreldi"). Aradaki boşluğu görmek, sorunun
bilgi eksikliği değil **erişim/geri getirme** olduğunu anlatıyor — bu
motive edici, çünkü çözümü belli: daha çok konuşmak.

**İki işaret:** boş daire son aylık Standortbestimmung (§10.4), dolu daire
şu anki sürekli tahmin. İkisi çelişirse gösterilir ve söylenir —
MAX.md §13.3/3 bunu zaten şart koşuyordu.

### İlerleme ekranının geri kalanı

```
1. Seviye merdiveni (yukarıdaki)
2. İz yığını — 30 seans üst üste (§C1). Grafik kütüphanesi yok.
3. Beş alt-skor trendi: tek renkli ince çizgiler, --ink-muted,
   bugünkü seçili olan --you. Çoklu renkli dashboard YOK.
4. Hata profili — tam liste, durum bazında gruplu:

   GESCHLOSSEN        ← en motive edici blok, en üstte
   ✓ VERB · AUX HABEN/SEIN        14 gün temiz
   ✓ NOUN · PLURAL                21 gün temiz

   BESSER WERDEND
   ↗ ARTIKEL · GENUS              12× → 5× (son 14 gün)

   HARTNÄCKIG
   • WORTSTELLUNG · V2            3 aydır devam
   • PRÄPOSITION · VERB           2 aydır devam

5. Aktif kelime hazinesi: passive → active geçen SRS item sayısı,
   tek sayı + trend.
```

`GESCHLOSSEN` bloğu en üstte olacak. MAX.md §13.3'te aylık raporun asıl
değeri olarak işaretlemiştim — "artık bunu yapmıyorsun" listesi, en güçlü
motivasyon kaynağı. İlerleme ekranında da öyle.

## K5. Opt-in canlı konuşma payı

§K1 gereği canlı ekranda tek meşru gösterge bu. Varsayılan **kapalı**.

```
Ayarlar → Seans
  ☐ Seans sırasında konuşma payını göster
     Ekranın üstünde ince bir çizgi. Sayı yok.
```

Açıksa: `/call` ekranının en üst kenarında 2px yüksek bar, iki renkle
bölünmüş, kenardan kenara. Sayı yok, etiket yok, animasyon yok — oran
değişince 400ms'de yumuşak geçiş.

**Bu listeye başka hiçbir şey eklenmeyecek.** Gerekçe §K1.

## K6. Kabul kriterleri (§I'ya ek)

```
[ ] /call ekranında hiçbir skor, hata veya gramer göstergesi YOK
[ ] /call/done ekranı sadece sayım gösteriyor, skor göstermiyor
[ ] Rapor barları hedef bandını gösteriyor, çıplak 0-100 değil
[ ] 7-seans ortalama tiği her barda var
[ ] Hata kategorileri --max ile, kırmızı DEĞİL
[ ] Seviye merdiveni üç ayrı iz gösteriyor (üretim / anlama / Mundart)
[ ] Seviye yüzde olarak gösterilmiyor
[ ] Mundart skoru genel skora karışmıyor, ayrı satır
[ ] GESCHLOSSEN bloğu ilerleme ekranının en üstünde
[ ] Grafik kütüphanesi kullanılmadı (recharts/chart.js yok)
[ ] Tüm sayılar mono + tabular-nums, bar geçişleri 200-320ms
[ ] Canlı konuşma payı varsayılan KAPALI
```
