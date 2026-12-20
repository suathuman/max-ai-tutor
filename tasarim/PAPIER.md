# PAPIER — palet uygulama görevi

**Claude Code için. `MAX-DESIGN.md` §6.1'i geçersiz kılar.**
Karar: Papier (açık, sıcak kağıt). 2026-07-30

---

## 1. Karar ve neyi çözmesi gerektiği

Seçilen yüz: **Papier** — `--ground: #EFEAE0`, sıcak kağıt. Defter, editoryal,
sakin. Ana ekranda göründüğü hal onaylandı.

Ama açık palet iki gerçek sorun doğuruyor. İkisi de çözüldü, ikisini de
uygulamak zorunlu:

### Sorun 1 — gece kullanımı ve pil

`MAX.md` §1'de karanlık arayüzü şunlarla gerekçelendirmiştim: gece yatakta
kullanım, wake lock yüzünden **15 dakika yanık kalan ekran**, ve OLED'de
siyah pikselin pil harcamaması. Papier bu üç faydayı da kaybediyor. Yatakta
saat 22:30'da 15 dakika boyunca kağıt beyazı bir ekran gerçekten rahatsız
eder ve pil tüketimi belirgin artar.

**Çözüm: iki yüz.**

```
GÜNDÜZ YÜZÜ  (tüm ekranlar)   PAPIER    açık, sıcak kağıt
KONUŞMA YÜZÜ (/call)          ESPRESSO  koyu, sıcak kahve
```

İkisi **aynı hue ailesi**, farklı parlaklık kaydı. Yani bu bir tema
değişimi değil — aynı tasarımın kısılmış hali. "Lamba kısıldı, şimdi
konuşuyoruz."

Ve bu zaten `MAX-DESIGN.md` §11.2'deki bağlantı sekansında vardı: orada
zemin geçişi `--ground → #000` diye yazılıydı. Şimdi hedef siyah değil,
Espresso zemini. **Yani inconsistency değil, signature moment'in
tamamlanması.** Kağıt karartılır, iz merkeze kayar, hat açılır.

Seans bitince `/call/done` ekranı Papier'e geri döner — sayfa tekrar açılır.

### Sorun 2 — `--max` ve `--you` artık metin rengi değil

Papier'de `--you` (#3C8C95) kontrastı **3.26:1**. UI bileşeni / dolgu eşiğini
(3:1) geçiyor, metin eşiğini (4.5:1) geçmiyor.

Sebep matematiksel, tercih değil: açık zeminde bir rengin aynı anda
(a) 4.5:1 kontrast, (b) diğer sesten ≥45 gri ayrım, (c) `--ink`'ten ≥35 gri
uzaklık koşullarını sağlaması imkânsız. Pencere 38 puan, ihtiyaç 45.

**Kural: Papier yüzünde `--max` ve `--you` yalnız dolgu ve çizgidir.**
İzin gövdesi, bar dolgusu, merdiven noktası, aktif segment çizgisi: evet.
Metin rengi: hayır.

Espresso yüzünde (`/call`) bu kısıt yok — orada ikisi de 4.5'i geçiyor. Ama
tutarlılık için aynı kuralı uygula: iki yüzde de bu renkler dolgu.

---

## 2. Token dosyası — `styles/tokens.css`'i bununla değiştir

```css
/* ============================================================
   MAX — design tokens
   Two faces, one hue family:
     PAPIER   (:root)                  warm paper, all screens
     ESPRESSO ([data-surface='call'])  dimmed, the call screen only
   Never hardcode a hex outside this file.
   ============================================================ */

:root {
  /* ── PAPIER — gündüz yüzü ───────────────────────────────── */
  --backdrop:        #E4DFD4;
  --ground:          #EFEAE0;
  --surface:         #F6F2EA;
  --surface-raised:  #FBF8F2;   /* lighter than ground → reads as raised */
  --hairline:        #D2CCBE;

  --ink:             #1E1C18;   /* 14.19:1 */
  --ink-muted:       #6A6459;   /*  4.89:1 — dimmest legal text */
  --ink-faint:       #A39C8E;   /*  2.27:1 — STRUCTURAL ONLY, never text */

  /* Fill / stroke only. Never a text colour. See §1 problem 2. */
  --max:             #694517;   /*  7.11:1 · greyscale  78 */
  --you:             #3C8C95;   /*  3.26:1 · greyscale 128 */
  --max-dim:         #A08A63;
  --you-dim:         #8FB2B6;

  --sever:           #96331F;   /*  6.28:1 — frame/icon, label stays --ink */
  --selection:       #CFE3E4;   /* --ink on this = 12.77:1 */

  /* Trace opacity — differs per face, see §4.3 */
  --ghost-opacity:   0.32;
  --stack-opacity:   1;

  color-scheme: light;

  /* ── type / space / motion — unchanged ──────────────────── */
  --font-sans: var(--font-display), -apple-system, BlinkMacSystemFont,
               'Segoe UI', sans-serif;
  --font-mono: var(--font-data), ui-monospace, 'SF Mono', Menlo, monospace;

  --t-display: 2.25rem;  --t-title: 1.5rem;  --t-body: 1rem;
  --t-label: 0.8125rem;  --t-micro: 0.6875rem;
  --lh-tight: 1.10;      --lh-snug: 1.35;    --lh-normal: 1.55;
  --track-label: 0.06em; --track-tight: -0.02em;

  --s-1: 0.25rem; --s-2: 0.5rem; --s-3: 0.75rem; --s-4: 1rem;
  --s-6: 1.5rem;  --s-8: 2rem;   --s-12: 3rem;   --s-16: 4rem;

  --r-1: 1px; --r-2: 2px; --r-3: 4px;

  --ease: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-in: cubic-bezier(0.4, 0, 1, 1);
  --d-instant: 90ms; --d-fast: 180ms; --d-base: 240ms;
  --d-slow: 320ms;   --d-signature: 380ms;

  --backdrop-frame: #E4DFD4;
  --frame-w: 402px; --frame-h: 874px; --frame-r: 40px;
  --chrome-h: 44px; --gutter: var(--s-4);
}

/* ── ESPRESSO — konuşma yüzü. /call ekranı, başka hiçbir yer. ──
   Same warm hue family, dimmed register. Not a theme switch. */
[data-surface='call'] {
  --ground:          #14100D;
  --surface:         #1D1813;
  --surface-raised:  #26201A;
  --hairline:        #332B23;

  --ink:             #EDE7DE;   /* 15.40:1 */
  --ink-muted:       #8A8177;   /*  4.94:1 */
  --ink-faint:       #544D44;   /*  2.27:1 — structural only */

  --max:             #B5853A;   /*  5.75:1 · greyscale 140 */
  --you:             #97CEC4;   /* 10.76:1 · greyscale 194 */
  --max-dim:         #79582A;
  --you-dim:         #5C8079;

  --sever:           #BE5540;   /*  4.11:1 — frame/icon only */
  --selection:       #33291D;

  --ghost-opacity:   0.20;
  --stack-opacity:   1;

  color-scheme: dark;
}

*, *::before, *::after { box-sizing: border-box; }

html {
  background: var(--backdrop);
  -webkit-text-size-adjust: 100%;
  overflow-wrap: break-word;
}

body {
  margin: 0;
  background: var(--backdrop);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: var(--t-body);
  line-height: var(--lh-normal);
  text-rendering: optimizeLegibility;
  overscroll-behavior: none;
  /* NO -webkit-font-smoothing here. See §4.1 — it thins dark-on-light
     text on macOS. It is applied only on the dark call face below. */
}

[data-surface='call'] {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

.mono, [data-numeric] {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum' 1;
}

.label {
  font-family: var(--font-mono);
  font-size: var(--t-label);
  letter-spacing: var(--track-label);
  color: var(--ink-muted);
}
.label:lang(de), .label:lang(en) { text-transform: uppercase; }
.label:lang(tr) { text-transform: none; letter-spacing: 0.04em; }

.micro {
  font-family: var(--font-mono);
  font-size: var(--t-micro);
  letter-spacing: var(--track-label);
  color: var(--ink-muted);
}

::selection { background: var(--selection); color: var(--ink); }
::-moz-selection { background: var(--selection); color: var(--ink); }
:root { caret-color: var(--you); }
::placeholder { color: var(--ink-muted); opacity: 1; }

:where(a, button, [role='button'], input, select, textarea,
       [tabindex]:not([tabindex='-1'])):focus-visible {
  outline: 2px solid var(--sever);
  outline-offset: 2px;
  border-radius: var(--r-2);
}
:focus:not(:focus-visible) { outline: none; }

.sr-only {
  position: absolute; width: 1px; height: 1px;
  padding: 0; margin: -1px; overflow: hidden;
  clip-path: inset(50%); white-space: nowrap; border: 0;
}

.safe-b { padding-bottom: max(var(--s-6), env(safe-area-inset-bottom)); }
.safe-t { padding-top: max(var(--s-4), env(safe-area-inset-top)); }

/* Physical 1px hairline — on light grounds a 2-device-pixel line reads
   noticeably heavier than on dark. This matters more here than before. */
.hairline-t { border-top: 1px solid var(--hairline); }
@media (min-resolution: 2dppx) { .hairline-t { border-top-width: 0.5px; } }

@media (prefers-reduced-motion: reduce) {
  :root {
    --d-instant: 0ms; --d-fast: 0ms; --d-base: 0ms;
    --d-slow: 0ms; --d-signature: 0ms;
  }
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}

@media (prefers-contrast: more) {
  :root { --ink-muted: #514C43; --hairline: #B8B1A1; }
  [data-surface='call'] { --ink-muted: #9AA3A0; --hairline: #3A4245; }
}

@media (forced-colors: active) {
  :root { --hairline: CanvasText; }
  .sb__fill, .sb__band { forced-color-adjust: none; }
}
```

**Not — focus ring rengi değişti.** Eskiden `--you` idi. Papier'de `--you`
zemine karşı 3.26:1; odak göstergesi için 3:1 sınırda kalıyor ve kağıt
üzerinde soluk görünüyor. `--sever` (#96331F, 6.28:1) kullanılıyor — yıkıcı
eylem çağrışımı yapmıyor çünkü odak halkası bir eylem değil, bir konum
işareti, ve tek güçlü kontrastlı renk o.

---

## 3. Mevcut kodda değişecekler — sırayla

```
[ ] P1  styles/tokens.css        → §2'deki blokla tamamen değiştir
[ ] P2  styles/palettes.css      → SİL. Altı palet üründe tutulmaz.
                                    İki renk bilgi taşıyor, tema tercihi değil.
[ ] P3  app/layout.tsx           → <html lang="tr"> kalır, gövde arka planı
                                    artık --backdrop (açık). Kontrol et.
[ ] P4  /call ekranı             → kök öğesine data-surface="call"
                                    (MAX-DESIGN.md §6.7.7'deki Shell zaten
                                    surface prop'unu geçiriyor — sadece
                                    Shell'e surface="call" verildiğini doğrula)
[ ] P5  LevelLadder.css          → .ll__band rengi --you İSE --ink yap.
                                    "B1" bir METİN. --you artık metin değil.
[ ] P6  LevelLadder.css          → .ll__dot arkasındaki halka:
                                    box-shadow: 0 0 0 3px var(--ground)
                                    açık zeminde de doğru çalışır, dokunma.
[ ] P7  Trace bileşeni           → ghost/stack opaklıkları artık token:
                                    var(--ghost-opacity) / var(--stack-opacity)
                                    Sabit .18 ve .75 değerlerini kaldır. §4.3
[ ] P8  Tüm bileşenler           → grep: --max veya --you bir color:
                                    özelliğinde kullanılmış mı? Varsa --ink yap.
                                    İzin verilenler: background, fill, stroke,
                                    border-color, text-decoration-color
[ ] P9  Tüm bileşenler           → grep: box-shadow. İzin verilen tek yer
                                    .ll__dot halkası. Başka varsa sil. §4.2
[ ] P10 next.config.js           → devIndicators: false (hâlâ gerekli)
```

`P8` için tam komut:

```bash
grep -rn "color:\s*var(--\(max\|you\))" app components styles
grep -rn "box-shadow" app components styles
grep -rn "#[0-9A-Fa-f]\{6\}" app components   # tokens.css dışında hex olmayacak
```

---

## 4. Açık palete özgü zanaat düzeltmeleri

Bunlar koyu paletten geçerken **kolayca kaçırılır** ve arayüzü amatör
gösterir.

### 4.1 Font yumuşatma — kaldırıldı

`-webkit-font-smoothing: antialiased` macOS'ta metni **inceltir**. Bu, açık
metin koyu zemin üzerindeyken doğru bir düzeltmedir (orada metin optik olarak
kalın görünür). Koyu metin açık zemindeyken ise ters çalışır: metin zaten
optik olarak ince görünür, `antialiased` onu daha da inceltir ve tipografi
cılız durur.

```
:root (Papier)            → font-smoothing YOK, sistem varsayılanı
[data-surface='call']     → antialiased AÇIK (koyu zemin, doğru yer)
```

§2'deki token dosyasında uygulandı. Kaldırma.

### 4.2 Gölge yasağı artık daha da kritik

Açık zeminde gölge eklemek çok daha cazip görünür — ve sistemi anında
bozar. `MAX-DESIGN.md` §5.2'deki materyal felsefesi aynen geçerli:

```
Yükseklik üç araçla anlatılır:
  1. Zemin kayması   --ground → --surface → --surface-raised
                      Papier'de raised, ground'dan DAHA AÇIK (#FBF8F2)
  2. Hairline         1px --hairline (retina'da 0.5px)
  3. Boşluk           en güçlü araç
```

`box-shadow` yalnızca `.ll__dot`'un ayırıcı halkasında (`0 0 0 3px
var(--ground)`) — o bir gölge değil, noktayı çizgiden ayıran bir maske.

### 4.3 İz opaklıkları — açık ve koyu zeminde ters çalışıyor

Koyu zeminde opaklığı düşürmek rengi zemine (siyaha) yaklaştırır.
Açık zeminde ise beyaza yaklaştırır. Aynı sayı iki yüzde aynı sonucu
vermiyor. Ölçülmüş:

| | ghost `.18` | ghost `.32` |
|---|---|---|
| Papier `--max` | 1.32:1 — neredeyse görünmez | 1.67:1 ✓ |
| Papier `--you` | 1.21:1 — görünmez | 1.41:1 ✓ |
| Espresso `--max` | 1.27:1 | (fazla belirgin) |

Bu yüzden token: `--ghost-opacity` → Papier `.32`, Espresso `.20`.

**Ve `stack` modu artık tam opaklık (1), `.75` değil.** Sebep: Papier'de
`.75` uygulandığında `--you` 2.34:1'e düşüyor ve iki ses arası gri ayrım
50'den 39'a iniyor — 18px yüksekliğindeki bir liste satırında okunmaz hale
geliyor. Tam opaklıkta ayrım 50 kalıyor.

```
MAX-DESIGN.md §6.1.4'te "stack → opacity .75" yazıyordu. DÜZELTİLDİ: 1.
```

### 4.4 Display tipografisi

Koyu metin açık zeminde optik olarak daha ince görünür. Ana ekranın 36px
display satırı için:

```css
.home__display {
  font-weight: 500;          /* 400 değil — açık zeminde 400 cılız durur */
  letter-spacing: -0.02em;   /* değişmedi */
  text-wrap: balance;
  max-width: 20ch;
}
```

Gövde metni 400'de kalır. Ağırlık listesi hâlâ 400/500/700 — dördüncü
ağırlık eklemek yok.

### 4.5 Hairline kalınlığı

Açık zeminde 2 fiziksel piksellik bir çizgi, koyu zemindekinden belirgin
şekilde daha kaba görünür. `@media (min-resolution: 2dppx)` altındaki
`0.5px` kuralı artık opsiyonel değil.

### 4.6 `/call` geçişi — signature moment tamamlandı

`MAX-DESIGN.md` §11.2'deki bağlantı sekansı aynı, tek fark zemin hedefi:

```
  0ms   Dokunma. CallButton scale(.98). Haptik: light.
 90ms   İz gerilir (scaleX .92) — hat çekiliyor.
220ms   Ana ekran metni yukarı çıkıp söner.
        İz dikey merkeze kayar.
        ZEMİN GEÇİŞİ BAŞLAR: Papier → Espresso (#EFEAE0 → #14100D)
        --d-signature (380ms) boyunca, --ease
        Aynı anda --ink, --max, --you de geçiş yapar
380ms   İz canlanır, ilk genlik verisi. Max'ın ilk kelimesi.
        Haptik: success.
```

Bu geçiş `data-surface="call"` attribute'ünün eklenmesiyle tetiklenir ve
CSS custom property geçişi olduğu için **`@property` kaydı gerekir**, yoksa
renkler anında sıçrar:

```css
@property --ground { syntax: '<color>'; inherits: true; initial-value: #EFEAE0; }
@property --ink    { syntax: '<color>'; inherits: true; initial-value: #1E1C18; }
@property --max    { syntax: '<color>'; inherits: true; initial-value: #694517; }
@property --you    { syntax: '<color>'; inherits: true; initial-value: #3C8C95; }

.frame { transition: --ground var(--d-signature) var(--ease),
                     --ink    var(--d-signature) var(--ease); }
```

`@property` desteklenmiyorsa geçiş anında olur — kabul edilebilir bozulma,
fallback yazma.

Seans bitince `/call/done` Papier'e döner: aynı geçiş, ters yön, `--d-base`.

---

## 5. Kabul kriterleri

```
[ ] Ana ekran Papier zeminde, ekran görüntüsü 402×874 çerçevede alındı
[ ] /call ekranı Espresso zeminde, geçiş 380ms'de yumuşak (sıçrama yok)
[ ] /call/done Papier'e geri dönüyor
[ ] Kodda tokens.css dışında HİÇBİR hex literal yok
[ ] --max ve --you hiçbir yerde color: özelliğinde kullanılmıyor
[ ] .ll__band metni --ink (--you değil)
[ ] box-shadow yalnız .ll__dot halkasında
[ ] ghost izi Papier'de görünüyor (--ghost-opacity .32)
[ ] stack izi tam opaklıkta, liste satırında iki ses ayırt edilebiliyor
[ ] palettes.css silindi
[ ] body font-smoothing YOK, [data-surface=call] içinde VAR
[ ] Retina'da hairline 0.5px
[ ] color-scheme: light kökte, dark /call'da → sistem kaydırma çubukları
    ve form öğeleri doğru boyanıyor
[ ] Gri ekran görüntüsü alındı: izin iki yarısı ayırt edilebiliyor
[ ] prefers-contrast: more açıkken ink-muted okunuyor
[ ] 15 dk /call seansında pil ölçüldü — Espresso yüzü sayesinde <%8
```

---

## 6. Yapılmayacaklar

```
✗ Tema değiştirici / açık-koyu toggle
  İki yüz bir tercih değil, iki bağlam. Kullanıcı seçemez.
✗ palettes.css'i üründe tutmak
✗ Espresso'yu /call dışında bir yerde kullanmak
✗ Papier'i /call'da kullanmak (gece + pil, §1)
✗ Gölge eklemek (§4.2)
✗ --max veya --you'yu metin rengi yapmak (§1 sorun 2)
✗ Üçüncü bir renk eklemek
✗ Kağıt dokusu / noise / grain overlay
  Kağıt hissi renkten ve boşluktan gelir, dokudan değil. Doku dosya
  boyutu ekler, retina'da moiré yapar ve anında ucuz görünür.
```
