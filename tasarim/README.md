# MAX — UI dosyaları

Sisteme dokunmuyor. Şema, API, pipeline bağımlılığı **yok**.
Sadece token'lar + iki bileşen + bir preview sayfası.

```
styles/tokens.css                      design system (§C2, §C3, §D)
lib/fonts.ts                           next/font kurulumu
components/ScoreBar/ScoreBar.tsx        barlar (§K3)
components/ScoreBar/ScoreBar.css
components/LevelLadder/LevelLadder.tsx  seviye merdiveni (§K4)
components/LevelLadder/LevelLadder.css
app/preview/page.tsx                    hemen görmek için, sonra sil
```

## Kurulum — 3 adım

**1.** Dosyaları kopyala (klasör yapısı korunacak şekilde).

**2.** `app/layout.tsx`:

```tsx
import { fontVars } from '@/lib/fonts';
import '@/styles/tokens.css';

export default function RootLayout({ children }) {
  return (
    <html lang="tr" className={fontVars}>
      <body>{children}</body>
    </html>
  );
}
```

**3.** `npm run dev` → `/preview`

Mevcut global CSS'in varsa `tokens.css`'i **ondan sonra** import et,
yoksa `body` kuralları ezilir.

## Tailwind kullanıyorsan

Bileşenler Tailwind'e bağlı değil, düz CSS. İkisi yan yana çalışır.
Token'ları utility olarak da istersen:

```js
// tailwind.config.ts
theme: {
  extend: {
    colors: {
      ground: 'var(--ground)',
      surface: 'var(--surface)',
      'surface-raised': 'var(--surface-raised)',
      hairline: 'var(--hairline)',
      max: 'var(--max)',
      you: 'var(--you)',
      ink: 'var(--ink)',
      'ink-muted': 'var(--ink-muted)',
      'ink-faint': 'var(--ink-faint)',
      sever: 'var(--sever)',
    },
    fontFamily: {
      sans: 'var(--font-sans)',
      mono: 'var(--font-mono)',
    },
  },
}
```

`bg-[#D9A05B]` gibi arbitrary value yazma — token'ı bypass eder.

## LevelLadder — ölçek

`level_numeric` sürekli, **1.0 – 7.0**:

```
1.0 = A1 başı    4.0 = B2 başı
2.0 = A2 başı    5.0 = C1 başı
3.0 = B1 başı    6.0 = C2 başı
                 7.0 = ölçek sonu
```

Altı eşit bant → konum% = `(v - 1) / 6 * 100`

DB'de `level_numeric` 1.0–6.0 olarak tanımlıydı. Merdiven 7.0'a kadar
çiziyor çünkü 6.0 C2'nin **başlangıcı** — C2 bandının bir genişliği
olması lazım, yoksa en üst seviye tek bir noktaya sıkışır.

```tsx
<LevelLadder
  asOf="30.07."
  assessedOn="01.07."
  tracks={[
    { label: 'PRODUKTION', note: 'konuşurken ürettiğin', value: 3.4, previous: 3.1 },
    { label: 'VERSTEHEN',  note: 'duyduğunda anladığın', value: 4.2, previous: 4.0 },
    { label: 'MUNDART',    note: 'Züridütsch anlama',    value: null,
      lockedNote: 'noch nicht dabei' },
  ]}
/>
```

`value: null` → kilitli. Kilit ikonu yok, "premium" hissi yok — sadece
soluk. MAX-DIALEKT §V10.

## ScoreBar — `targetBand` en önemli prop

```tsx
<ScoreBar label="FLUSS" value={68} rollingAvg={64} targetBand={[55, 75]} />
```

`targetBand` kullanıcının **kendi seviyesi** için beklenen aralık
(MAX.md §12.2'deki `BANDS` tablosundan). B1 için `[55, 75]`.

Bunu geçmek isteyip 0–100 çıplak bar bırakırsan bileşenin tek anlamı
kaybolur: 68 sayısı "100 değil" diye okunur ve moral bozar. Bandın
içinde olmak hedeftir.

Hata kategorileri için:

```tsx
<ScoreBar label="ARTIKEL · GENUS" value={80} variant="error" displayValue="4×" />
```

`variant="error"` → okra (`--max`). **Kırmızı değil.** Kırmızı sadece
`--sever`: telefonu kapatma, veri silme.

## Yaptığım varsayımlar

| Konu | Varsayım | Değişmesi gerekirse |
|---|---|---|
| Font | Instrument Sans + Geist Mono (next/font/google) | Uncut Sans alırsan `next/font/local`'a geç, CSS değişken adını koru |
| Yol takma adı | `@/` → proje kökü | import yollarını düzelt |
| React | Client component (mount animasyonu için) | animasyonu atarsan `'use client'` kalkabilir |
| Renk fonksiyonu | `color-mix()` | Çok eski tarayıcı desteği gerekirse sabit hex'e çevir |

## Yapılmayanlar

- **Trace (iz) bileşeni** — Web Audio'ya dokunuyor, sistem tarafı. İstersen ayrıca.
- `/progress` sayfasının geri kalanı (iz yığını, trend çizgileri, hata profili blokları)
- Veri bağlantısı — bileşenler saf, prop alıyor

## Kontrol listesi

```
[ ] tokens.css import edildi, global CSS'ten SONRA
[ ] fontVars <html> className'inde
[ ] /preview açılıyor, üç iz görünüyor
[ ] 390px genişlikte taşma yok
[ ] Sistem ayarından "reduce motion" aç → nokta animasyonu durmalı
[ ] Tab ile gez → focus görünür
[ ] Kodda --max/--you dışında renkli hex yok
```
