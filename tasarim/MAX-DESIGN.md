# MAX — Design Specification

**Tek dosya, kendi kendine yeten. Başka dokümana bakmaya gerek yok.**

Ürün: sesli Almanca sohbet arkadaşı · Kullanıcı: Suat, 19, Au/Wädenswil ZH
Hedef okuyucu: Claude Code (design + implementation)
Sürüm: **3.0** · 2026-07-30

> **v3.0'da eklenen / değişen**
> - **§0.3 SERT KAPI** — 12 madde. Bunlar düzeltilmeden başka işe geçilmez.
> - **§0.4 Teşhis** — mevcut ekranın madde madde analizi.
> - **§6.7 APP SHELL** — yeni ve en önemli bölüm. Uygulamanın "web sayfası"
>   değil "uygulama" gibi görünmesinin mekaniği. Masaüstünde cihaz çerçevesi,
>   izgara motoru, sabit krom + kayan içerik, boşluk tavanı.
> - **§6.8 Zanaat detayları** — fiziksel 0.5px hairline, `text-wrap`,
>   optik hizalama, 4px ızgara uyumu.
> - **§10.2 yeniden yazıldı** — piksel kesin ana ekran, tam CSS ile.
> - **§15.2 düzeltildi** — display satırı ile CTA arasındaki ses hiyerarşisi.
>   Önceki sürüm ikisine de kişilik yükleyip çakışma yaratıyordu.

---

## 0. Bu dosyayı nasıl kullan

### 0.1 Sıra

Bu bir ilham panosu değil, uygulama sözleşmesi. Sıra:

1. **§3 ve §4'ü oku.** Bunlar ihlal edilemez. Bir karar bunlardan biriyle
   çelişiyorsa karar yanlıştır, kural değil.
2. **§6'daki token'ları kur.** Kod yazmadan önce. Token yoksa bileşen yok.
3. **§8'i uygula: iz.** Signature öğe. Diğer her şeyden önce bu çalışmalı.
4. **§9 → §10:** bileşenler, sonra ekranlar. Ters sırada yapma.
5. **§21'deki QA protokolünü çalıştır.** Her ekran için, istisnasız.

**Belirsizlik varsa:** §22'ye bak. Orada da yoksa en sade çözümü seç,
`DESIGN-NOTES.md`'ye tek satır yaz, devam et. Durup sorma.

**Bu dosyada "kilitli" yazan yerler yeniden yorumlanmaz.** Serbest bırakılan
yerler açıkça "senin kararın" diye işaretli. Aradaki her şey: gerekçesini
oku, gerekçe hâlâ geçerliyse uygula.

### 0.2 Dil kuralı (tüm dosya boyunca geçerli)

| Nerede | Dil |
|---|---|
| Kod, identifier, CSS değişkeni, dosya adı, commit | İngilizce |
| Max'ın konuştuğu/yazdığı her şey | Almanca (Hochdeutsch + Helvetismen) — **`ss`, asla `ß`** |
| Arayüz metni, hata mesajı, ayar açıklaması, rapor | Türkçe |
| Kod yorumu | İngilizce |

---

### 0.3 SERT KAPI — bunlar düzeltilmeden başka hiçbir işe geçilmez

Mevcut uygulamada bu 12 madde ihlal ediliyor. Hepsi "kalite" değil,
"çalışıyor mu" seviyesinde. Yeni ekran yapma, bunları bitir.

```
[ ] G1   APP SHELL kur (§6.7). Uygulama 2560px'e yayılmayacak.
         Masaüstünde 402×874 çerçeve içinde render edilecek.
[ ] G2   İZ görünür olacak (§8). Şu an hiç yok — ve iz bu ürünün
         TÜM görsel kimliği. idle ve ghost modları HİÇBİR ses verisi
         gerektirmiyor (§8.9), yani "audio hazır değil" bir mazeret değil.
[ ] G3   BAYRAK EMOJİLERİ kaldırılacak (D11, §9.3). Windows'ta bozuk
         render ediliyor, ve emoji bu arayüzde yasak.
[ ] G4   BOŞLUK TAVANI: bir ekranda --s-12 (48px)'ten büyük hiçbir
         dikey boşluk yok — tek istisna içerik bloğu ile dock arası (§6.7.4).
         Şu an ~600px'lik iki void var.
[ ] G5   HAIRLINE'lar içerik kolonuna hizalı, tam genişlik DEĞİL (§6.7.5).
[ ] G6   SEGMENTED CONTROL tek bir kontrol gibi görünecek: paylaşılan
         çerçeve, iç ayırıcı, boşluksuz (§9.3). Şu an iki ayrı kutu.
[ ] G7   YARIÇAP: --r-2 (2px). Şu an ~8px. Toggle track tek istisna.
[ ] G8   CTA içerik kolonu genişliğinde, 56px yüksek, dock içinde.
         Şu an 120px, sağ alt köşede yüzüyor.
[ ] G9   HİÇBİR METİN KIRPILMAYACAK. "Schweizerdeutsch" etiketinin
         ilk harfi kesilmiş durumda.
[ ] G10  DISPLAY satırı ile CTA metni AYNI OLMAYACAK (§15.2).
         Şu an ikisi de "Bock zu quatschen?" diyor.
[ ] G11  body ve html zemini --backdrop olacak, --ground değil.
         Şu an ekranın üstünde açık gri bir şerit görünüyor.
[ ] G12  Next.js dev indicator'ı arayüzle çakışmayacak
         (`devIndicators: false` veya konumu değiştir).
```

`design-critic` agent'ı ilk turda **yalnız bu 12 maddeyi** denetler.
Hepsi geçmeden estetik tartışmasına girmez.

### 0.4 Teşhis — mevcut ekran neden "uygulama" gibi durmuyor

Ekran görüntüsünde renkler ve tipografi doğru. Sorun bunlar değil.
Sorun: **ekran bir doküman gibi davranıyor, bir uygulama gibi değil.**

| # | Gözlem | Kök sebep | Çözüm |
|---|---|---|---|
| 1 | İçerik 2560px'e yayılmış; tarih sol üst uçta, CTA sağ alt uçta, aralarında ~2400px | Genişlik kısıtı yok. `space-between` tam genişlikte | §6.7.2 çerçeve |
| 2 | "Bock zu quatschen?" üstünde ~600px, altında ~600px boşluk | Dikey kompozisyon `space-between` ile dağıtılmış, gruplanmamış | §6.7.4 sahne izgarası |
| 3 | İz yok | Muhtemelen Web Audio'ya bağımlı sanıldı | §8.9 — idle/ghost ses gerektirmez |
| 4 | Hairline 2560px boyunca uzuyor, tarayıcı çizgisi gibi duruyor | Tam genişlik kapsayıcıya kenar verilmiş | §6.7.5 |
| 5 | Bayrak emojileri | D11 uygulanmamış | §9.3 mono etiket |
| 6 | "Schweizerdeutsch" ilk harfi kırpık, üzerinde "N" badge'i | Dev indicator çakışması + taşma | G9, G12 |
| 7 | İki varyant butonu ayrı kutular, aralarında boşluk | Segmented control değil, iki buton | §9.3 |
| 8 | CTA 120px, sağ alt köşede yüzüyor, "▸ ANRUFEN" | Dock yok, CTA serbest konumlanmış | §6.7.3 + §9.2 |
| 9 | Yarıçaplar ~8px | `--r-2` uygulanmamış | G7 |
| 10 | Ekranın en üstünde açık gri şerit | body zemini ≠ shell zemini | G11 |
| 11 | CTA metni display satırıyla aynı | v2.0'daki copy hiyerarşisi belirsizdi — **benim hatam** | §15.2 düzeltildi |
| 12 | Display 36px, 2560px tuvalde kaybolmuş | Çerçeve olmadığı için ölçek referansı yok | §6.7.2 |

**Tek cümlelik teşhis:** eksik olan şey bir görsel fikir değil — eksik olan
**app shell**. Çerçeve kurulunca 12 maddenin 7'si kendiliğinden düzelir.

---

## 1. Kullanım bağlamı — tasarımın gerçek kısıtları

Bir arayüzü kim, nerede, hangi halde kullanıyor bilinmeden tasarlanamaz.

```
KİM      19 yaşında, Zürih bölgesi. Girişimci: e-ticaret, Shopify, Meta Ads,
         otomasyon. Aynı zamanda Lehrstelle arıyor.
         Teknik olarak yetkin — Next.js, Tailwind, agent mimarileri biliyor.
         İletişimde direkt, laf kalabalığı sevmez, aşırı pozitif tondan
         nefret eder, çocuk muamelesinden nefret eder.
         Yani: fazla açıklayan, fazla kutlayan, fazla el tutan bir arayüz
         bu kullanıcıyı kaybeder.

NE       Almancası köreldi. Anlama korunmuş, üretim gitmiş. B1 civarı.
         Konuşurken takılıyor, kelime arıyor, cümle ortasında duruyor.
         Uygulamanın işi: her gün onu konuşturmak. Tek metrik bu.

NEREDE   Yatakta, mutfakta, yürürken, gölde. Telefon. Karanlık.
         Ekrana bakmadan, yüksek sesle konuşarak.
         Bazen tek elle, bazen telefon masada.

NE ZAMAN 20:00–23:00 arası, günde 10–20 dakika. Her gün.
         Yani ekran gece kullanılıyor ve wake lock yüzünden 15 dakika
         boyunca yanık kalıyor.

RUH HALİ Bu bir ödev değil, bir alışkanlık olmalı. Kullanıcı yorgun,
         günün sonunda, ve "çalışmak" istemiyor — konuşmak istiyor.
         Arayüz performans kaygısı yaratırsa kullanıcı konuşmayı bırakır.
```

**Bu bağlamdan çıkan dört tasarım sonucu:**

1. **Karanlık arayüz zorunlu, estetik tercih değil.** Gece kullanımı +
   15 dakika yanık ekran + OLED pil.
2. **Seans sırasında ekran neredeyse boş olmalı.** Ekrana bakılmıyor.
   Ekranda olan şey kol boyu mesafeden, tek bakışta okunmalı.
3. **Tasarımın yaşadığı yer seans öncesi ve sonrası.** Estetik bütçenin
   %80'i ana ekran, rapor ve ilerleme ekranlarına gider.
4. **Hiçbir yerde performans kaygısı üretilmeyecek.** Sayılar seans
   sırasında ve ana ekranda görünmez. Bu bir invariant (§3).

---

## 2. Tasarım tezi

> **Bu uygulamanın içeriği duyulan ama görülmeyen bir sestir.
> Görsel dil, sesin kendisinden türetilir — dekorasyondan değil.**

İki hal var, tasarım sistemi ikisini aynı dille anlatır:

| Hal | Ne | Görsel karşılık |
|---|---|---|
| **Varlık** | Şu an konuşuluyor | Canlı iz — gerçek genlikten çizilen |
| **Kayıt** | Konuşulmuş, ölçülmüş | Donmuş iz — o seansın parmak izi |

Ürünün ikinci tezi tipografide taşınır:

> **Ölçüm için makine hassasiyeti, sohbet için insan sıcaklığı.**

Her sayı monospace. Her insan sesi sans. İstisna yok. Bu ayrım
öğretilebilir bir dildir — kullanıcı üçüncü seansta "mono görüyorum,
bu ölçüm" diye okumaya başlar.

---

## 3. İhlal edilemez kurallar (INVARIANTS)

Her PR bunlara karşı denetlenir. Bir tanesini bile geçen kod merge edilmez.

| # | Kural | Neden | Nasıl denetlenir |
|---|---|---|---|
| **D1** | `/call` ekranında **hiçbir skor, puan, hata işareti veya değerlendirme** görünmez. | Konuşurken forma yönelen dikkat akıcılıkla yarışır. Gösterge ölçtüğü şeyi bozar. Ayrıca o veri o an mevcut değil (§13.1). | Kod taraması + görsel QA |
| **D2** | Ana ekranda **hiçbir metrik yoktur.** | Uygulamayı açar açmaz puan görmek performans kaygısı yaratır; kaygı konuşmayı bozar. | Görsel QA |
| **D3** | Skorlar **tek seans üzerinden gösterilmez**, 7 seanslık kayan ortalama ile birlikte gösterilir. | Tek seans gürültüsü demotive eder. | Bileşen API'si `rollingAvg` zorunlu |
| **D4** | Skor barları **kullanıcının kendi seviyesi için hedef bandı** gösterir, çıplak 0–100 değil. | B1 kullanıcı 68'i "100 değil" diye okur ve moral bozar. Bant içinde olmak hedeftir. | `targetBand` prop zorunlu |
| **D5** | **İki renk kuralı.** `--max` ve `--you` dışında hiçbir renk yoktur. Geri kalanı gri skala + `--sever` (yalnız yıkıcı eylem). | Renk bilgi taşır: sıcak = Max, soğuk = sen. Üçüncü renk sistemi bozar. | Lint: hex literal yasağı |
| **D6** | **Kaçırılan gün için suçlayıcı hiçbir şey yok.** Streak affedicidir, bildirim suçlamaz. | Suçluluk = uninstall. | Copy review |
| **D7** | **Kutlama yok.** Konfeti, rozet, XP, seviye çubuğu, "Tebrikler!" yok. | Kullanıcı aşırı pozitif tondan nefret ediyor. Ve dil öğrenmek bir oyun değil. | Copy review + §4 |
| **D8** | Ekrandaki her hareket **ya gerçek ses genliğinden ya kullanıcı jestinden** doğar. | Dekoratif animasyon "AI üretimi" hissinin ana kaynağı. | Kod incelemesi: sahte sinüs döngüsü = red |
| **D9** | **Spinner ve skeleton yok.** Bekleme hali izin dinlenme haliyle anlatılır (§8.7). | Spinner jenerik ve bilgi taşımıyor. | Kod taraması |
| **D10** | Uygulama **kullanıcıyı Almanca konuşması için övmez**, dil seviyesi hakkında yorum yapmaz — ölçüm ekranları dışında. | Övgü çocuk muamelesidir; ayrıca sohbet ile ders arasındaki duvarı yıkar. | Copy review |
| **D11** | Emoji yoktur. Arayüzde, bildirimde, raporda, hiçbir yerde. | Ürünün tonu kuru ve hassas. Emoji o tonu anında bozar. Ayrıca bayrak emojileri Windows'ta bozuk render edilir. | Lint: emoji regex |
| **D12** | Erişilebilirlik tabanı: klavye ile tam gezinti, görünür focus, `prefers-reduced-motion` gerçekten uygulanmış, dokunma hedefi ≥44px. | Duyurulmayan kalite tabanı. | §16 denetimi |

---

## 4. YASAKLAR

Kullanıcının "sulu tasarım istemiyorum" şartının somut karşılığı. Her
maddenin gerekçesi var; gerekçesiz yasak, yasak değil tercihtir.

| Yasak | Neden |
|---|---|
| ❌ Glassmorphism / her yerde `backdrop-filter: blur` | 2021 trendi, artık bir tell. Ayrıca mobilde pahalı ve 15 dk canlı ekranda pil yakar. |
| ❌ Mor–mavi gradient | AI uygulaması klişesinin bir numarası. |
| ❌ Yüzen animasyonlu blob, mesh gradient | Dekorasyon, bilgi taşımıyor → D8 ihlali. |
| ❌ Neon glow, `box-shadow` ile parlama | Karanlık arayüzde göz yorar, gece kullanımına aykırı. |
| ❌ Spring / bounce / elastic easing | "Sulu" hissinin doğrudan kaynağı. Overshoot bu üründe hiçbir şeyi anlatmıyor. |
| ❌ Her öğede `drop-shadow` | §5.2: bu sistemde yükseklik gölgeyle değil, zemin kaymasıyla ve hairline ile anlatılır. |
| ❌ `border-radius: 9999px` varsayılanı | Framework default'u. Bu sistemde yarıçap 1–4px. |
| ❌ Gamification: XP, rozet, lig, avatar, konfeti | D7. |
| ❌ ✨ 🚀 🎯 veya herhangi bir emoji | D11. |
| ❌ Her şeyi dikey ortalamak | Karar değil, karar yokluğu. §6.3'te ızgara var. |
| ❌ Spinner, skeleton loader, "AI düşünüyor…" | D9. |
| ❌ İkiden fazla renk | D5. |
| ❌ Radial-gradient küre / orb | AI ses arayüzlerinin en jenerik görseli, ve ses verisiyle bağı yok. Bu üründe **kaldırıldı**, geri gelmeyecek. |
| ❌ Lucide/Feather ikon setiyle arayüzü doldurmak | Bu arayüzde neredeyse hiç ikon yok. §9.13. |
| ❌ Grafik kütüphanesi (recharts, chart.js, d3) | Tüm veri görselleştirmesi iz sistemiyle ve barlarla yapılır. Kütüphane hem bundle şişirir hem görsel dili bozar. |
| ❌ Kırmızı = hata | Bir dil hatası bir arıza değil. Kırmızı (`--sever`) yalnız telefonu kapatma ve veri silme. |
| ❌ Sıcak krem zemin + karakterli serif + terracotta aksan | Şu anda AI tasarımının en tanınan default'u. Bu ürün karanlık; oraya kaçma. |
| ❌ Tek parlak asit-yeşil/vermilion aksan + siyah zemin | Aynı sebep. Bu sistemin iki rengi var ve ikisi de konuşmacıları temsil ediyor — dekoratif aksan değil. |

**Chanel kuralı:** bir ekranı bitirdikten sonra bir öğe çıkar. İz kalır,
gerisi sessiz olmalı.

---

## 5. Yön: "Tonspur"

### 5.1 Signature öğe — iz (trace)

Uygulamanın **tek** grafik öğesi. Küre yok, dalga klişesi yok, blob yok.

Gerçek ses genliğinden çizilen tek bir yatay iz. Eksen konuşmacıları böler:

```
             ▁▂▄▆█▆▄▂▁            ▁▂▃▂▁                  ← Max   (üst, okra)
  ───────────────────────────────────────────────────    ← eksen
     ▁▂▁          ▁▃▅▆▅▃▂▁▁▂▃▄▃▂▁                        ← sen   (alt, selâdon)
```

**Bunun dekorasyon olmamasının dört sebebi:**

1. **Sıra alışverişi doğrudan görünür.** Kim ne zaman konuştu, tek bakışta.
2. **Eksen üstü/altı alan oranı = konuşma payı.** Ürünün çekirdek metriği
   (kullanıcı %60–70 konuşmalı) hiçbir sayı okunmadan görülür. D2'yi
   ihlal etmeden ölçüm iletir.
3. **Sessizlik düz çizgi olarak görünür.** Duraklamalar, takılmalar okunabilir.
4. **Aynı öğe beş bağlamda çalışır** — tek bileşen, mod parametresiyle:

| Bağlam | İzin hali |
|---|---|
| Ana ekran | Dinlenmede düz, yavaş nefes alıyor. Arkasında **dünkü seansın izi** soluk hayalet olarak: dün gece nasıl konuştuğunu görüyorsun. |
| Canlı seans | Sağdan sola gerçek zamanlı çiziliyor. Ekranın tek içeriği. |
| Rapor başlığı | Tamamlanmış iz, o seansın parmak izi. Hatalar zaman çizgisinde **çentik**. Çentiğe dokun → o anı dinle. |
| İlerleme | 30 iz üst üste dizili — bir ayın görsel alanı. Grafik kütüphanesi yerine bu. |
| **Bekleme hali** | Spinner yerine iz. Düz çizgi, nefes alıyor, veri gelince canlanıyor (§8.7). |

Tam teknik spesifikasyon §8'de.

### 5.2 Materyal felsefesi — gölge yok

Bu sistemde **hiçbir öğede `box-shadow` yoktur** (tek istisna: izin
noktası, ki o da gölge değil zemin rengiyle çizilmiş bir halka — noktanın
çizgiden ayrılması için).

Yükseklik ve ayrım üç araçla anlatılır:

```
1. ZEMİN KAYMASI    --ground → --surface → --surface-raised
                     Üç kademe. Daha fazlası yok.
2. HAIRLINE          1px --hairline. Bölme, gruplama, sınır.
3. BOŞLUK            §6.3'teki ölçek. En güçlü araç bu.
```

Gerekçe: gölge sahte bir ışık kaynağı varsayar. Bu arayüz karanlıkta,
kendi kendine ışıyan bir ekranda yaşıyor. Işık kaynağı ekranın kendisi.
Gölge eklemek yalan bir fizik kurar ve karanlık zeminde çamur yapar.

**Sonuç:** bu sistem "flat" değil, **hassas**. Fark, boşluk ve hizalama
disiplininde. Minimal yön hassasiyet ister; süsleme onu kurtarmaz.

### 5.3 Marka nesnesi: ikon, splash, künye

**Uygulama ikonu:** iz. Kare içinde, ortada, tek bir yatay iz — eksen
üstünde bir okra tepe, altında bir selâdon tepe. Zemin `--ground`.
Harf yok, logo yok, gradient yok.

```
┌─────────────┐
│             │
│      ▄      │   üst tepe   --max
│  ─────────  │   eksen      --ink-muted, 1.5px
│    ▄▄       │   alt tepe   --you
│             │
└─────────────┘
```

Neden işe yarıyor: ana ekranda gördüğü şeyin ta kendisi. Uygulamayı
tanıması için ikonla arayüz arasında çeviri gerekmiyor.

**Splash / ilk boya:** `--ground` zemin, ortada iz, düz. Font yüklenene
kadar hiçbir metin gösterilmez (FOUT'u önlemek için, §7.5).

**Künye:** ana ekranda **değil** — orada amatör okunur. Yeri `/about`,
gerçek bir ürün künyesi gibi, mono:

```
MAX  0.1.0
entworfen von Suat Human · Zürich
2026
```

Almanca yazılıyor çünkü uygulamanın sesi Almanca. İkinci ve son yer:
rapor altbilgisi, `--t-micro`, tek satır — `entworfen von Suat Human`.
Üçüncü bir yere koyma.

---

## 6. Token sistemi

**Kilitli.** Bu bölümdeki hiçbir değer yeniden yorumlanmaz. Yeni bir değer
gerekiyorsa tasarım yanlıştır, token dosyası değil.

### 6.1 Renk

```
GROUND — saf siyah değil. Hafif yeşil-gri döküm: gece, biraz organik.
  --ground          #0B0E0D
  --ground-oled     #000000    ← YALNIZ /call. Gerekçe: wake lock ile ekran
                                  15 dk yanık kalıyor; OLED'de siyah = pil.
  --surface         #14181A
  --surface-raised  #1C2124
  --hairline        #262C2E

İKİ SES — uygulamanın tek renkleri.
  --max             #D9A05B    sıcak okra · lamba ışığı · insan
  --max-dim         #8A6535    ← metin DEĞİL (§6.1.1)
  --you             #9FC9C0    soluk selâdon · daha soğuk, daha berrak
  --you-dim         #5E7A75    ← metin DEĞİL

INK
  --ink             #E8E6E1    sıcak beyaz. Saf #FFF asla.
  --ink-muted       #7A8380    ikincil metin — okunabilir en sönük ton
  --ink-faint       #4A5250    ← METİN DEĞİL. Yapısal/dekoratif. (§6.1.1)

YIKICI EYLEM — tek uyarı rengi
  --sever           #B4503C    kısık tuğla. Fire-engine red değil.
                               Yalnız: telefonu kapatma, veri silme,
                               hesap silme. Hata gösterimi için DEĞİL.
```

#### 6.1.1 Hesaplanmış kontrast — bu tablo bağlayıcı

WCAG 2.1 oranları, ölçülmüş (hesaplanmış, tahmin değil):

| Ön | `--ground` | `--ground-oled` | `--surface` | `--surface-raised` |
|---|---|---|---|---|
| `--ink` | **15.55** | 16.84 | 14.33 | 13.03 |
| `--ink-muted` | **4.97** | 5.39 | 4.58 | 4.17 △ |
| `--ink-faint` | 2.41 ✗ | 2.61 ✗ | 2.22 ✗ | 2.02 ✗ |
| `--you` | **10.70** | 11.59 | 9.86 | 8.97 |
| `--max` | **8.43** | 9.13 | 7.77 | 7.06 |
| `--sever` | 3.84 △ | 4.15 △ | 3.53 △ | 3.21 △ |
| `--you-dim` | 4.17 △ | 4.52 | 3.84 △ | 3.49 △ |
| `--max-dim` | 3.69 △ | 3.99 △ | 3.40 △ | 3.09 △ |

`✗` = 4.5 ve 3.0'ın ikisini de geçemiyor · `△` = yalnız ≥3.0 (büyük metin
veya UI bileşeni) · kalın = tüm metin boyutlarında geçerli

**Bundan çıkan üç sert kural:**

1. **`--ink-faint` hiçbir metinde kullanılmaz.** 2.41:1. Yalnız: ölçek
   çentikleri, devre dışı işaretler, hairline vurgusu, ayırıcı noktalar.
   → **Bu zeminde yalnızca iki okunabilir ink kademesi vardır.** Üç kademeli
   ink rampası bir alışkanlık, gereklilik değil. Kabul et ve iki ile çalış.

2. **`--sever` metin rengi olarak kullanılmaz** (3.84). Yıkıcı kontrolün
   çerçevesi/ikonu `--sever`, **etiketi `--ink`**. Yan fayda: bu daha iyi
   tasarım — "AUFLEGEN" bir hata mesajı değil, normal bir eylem.

3. **`--max-dim` / `--you-dim` yalnız dolgu ve çizgi**, asla metin.

> ### ⚠️ MIGRATION — mevcut koda uygulanacak
> Daha önce üretilen `tokens.css` / `LevelLadder.css` / `ScoreBar.css`
> içinde `--ink-faint` metin için kullanılmıştı. Şunlar `--ink-muted`
> olacak:
> - `.micro` sınıfı (künye satırı, meta)
> - `.ll__scalelabel` (A1…C2 ölçek etiketleri)
> - `.ll__num` (merdiven sayıları)
> - `.ll__locked` (kilitli iz notu)
> - `.pv__sub`, `.pv__credit`
> `--ink-faint` yalnız `.ll__prev` çerçevesi ve `.ll__seg` gibi yapısal
> yerlerde kalır.

#### 6.1.2 Renk semantiği — hangi renk neyi anlatır

```
--you    kullanıcı hakkında olan her şey:
         izin alt yarısı, skor bar dolgusu, seviye merdiveni noktası,
         konuşma payı kendi dilimi, focus ring
--max    Max hakkında olan her şey + hata kategorileri:
         izin üst yarısı, Max'ın ses mesajı göstergesi, hata bar dolgusu,
         recast vurgusu (raporda düzeltilen kısmın altı)
--ink    birincil metin, yıkıcı kontrol etiketi
--sever  YALNIZ: kapatma kontrolünün çerçevesi, "sil" onay çerçevesi
```

**Hata kategorisi barları neden `--max`?** Kırmızı bir arıza sinyali.
Bir dil hatası arıza değil, çalışılacak yer. Ayrıca hatalar Max'la
konuşurken ortaya çıkıyor — sıcak renk o bağlamı taşıyor.

### 6.2 Tipografi ölçeği

```
--t-display   2.25rem  36px   Max'ın ana ekran repliği. Tek kullanım yeri.
--t-title     1.5rem   24px   ekran başlığı, büyük sayı
--t-body      1rem     16px   nesir, ayar açıklaması, rapor gövdesi
--t-label     0.8125rem 13px  mono, uppercase, +0.06em — veri etiketi
--t-micro     0.6875rem 11px  mono, künye, meta

--lh-tight    1.10   display ve title
--lh-snug     1.35   kısa nesir
--lh-normal   1.55   okunacak nesir (rapor gövdesi)
--track-label 0.06em uppercase mono etiketler
--track-tight -0.02em display (36px'te gerekli, küçükte değil)
```

**Beş kademe. Altıncı yok.** Bir boyut eksikse ölçek yanlış değil, hiyerarşi
yanlış kurulmuş.

### 6.3 Boşluk ve ızgara

```
4px taban. Ritm 8px.

--s-1   4px    ikon-metin arası, çentik payı
--s-2   8px    satır içi öğeler arası
--s-3   12px   etiket–değer arası
--s-4   16px   bileşen içi dolgu, sayfa yatay kenar
--s-6   24px   bileşenler arası
--s-8   32px   blok arası
--s-12  48px   bölüm arası — EKRAN İÇİ TAVAN (§6.7.4)
--s-16  64px   yalnız sahne içeriği ↔ dock arası
```

**Izgara — genişlik kısıtı `max-width` ile değil, çerçeve ile sağlanır:**

```
Mobil (< 60rem)     shell = 100dvw × 100dvh, yatay kenar --gutter (16px)
Masaüstü (≥ 60rem)  shell = 402 × 874 çerçeve içinde, ortalanmış (§6.7.2)
                    yatay kenar aynı --gutter

→ Tek yatay kenar değeri var: --gutter. İçerik kolonu 402−32 = 370px.
  Ayrı bir --content-max token'ına gerek yok; çerçeve zaten kısıt.
  Çok kolonlu düzen YOK. Bu bir telefon uygulaması.
```

**Hizalama disiplini — bu bölüm minimal yönün can damarı:**

- Tüm metin **sol hizalı**. Ortalanan tek şey: canlı seanstaki iz.
- Mono etiketler bir **sol kolonda hizalanır** (teknik cihaz okuması gibi).
- Sayılar **sağa hizalı**, `tabular-nums` ile — sütun kayması yasak.
- Dikey ritim: her blok `--s-8`'in katı yükseklikte oturur.
- Optik hizalama: mono ve sans yan yana geldiğinde baseline hizalanır
  (`align-items: baseline`, asla `center`).

### 6.4 Kenar, yarıçap, katman

```
--r-1  1px   bar track, iz gövdesi
--r-2  2px   düğme, kontrol
--r-3  4px   sheet, kart (nadiren)
       ← Daha büyüğü yok. 9999px kesinlikle yok (§4).

--stroke-1  1px solid var(--hairline)     bölme
--stroke-2  1px solid var(--ink-faint)    vurgulu bölme (nadir)

Z-INDEX — beş kademe, ara değer yok
  0    sayfa akışı
  10   yapışkan başlık (yalnız /reports listesi)
  20   canlı seans üst çubuğu
  30   sheet / modal arkaplanı
  40   sheet / modal
  50   izin ve kritik durum bildirimi
```

`--ink-faint`'in `--stroke-2`'de kullanımı meşru: çizgi metin değil.

### 6.5 Hareket token'ları

```
--ease            cubic-bezier(0.22, 1, 0.36, 1)   tek easing. Başkası yok.
--ease-in         cubic-bezier(0.4, 0, 1, 1)       yalnız çıkış/söndürme

--d-instant   90ms    bastırma geri bildirimi
--d-fast      180ms   durum değişimi (toggle, focus)
--d-base      240ms   giriş/çıkış
--d-slow      320ms   bar dolgusu, nokta kayması
--d-signature 380ms   YALNIZ bağlantı sekansı (§11.2)
```

**Spring, bounce, elastic token'ı yoktur** ve eklenmeyecek (§4).

### 6.6 Tam token dosyası

```css
/* styles/tokens.css
   MAX design tokens. Single source of truth.
   Never hardcode a hex value outside this file. */

:root {
  /* ground */
  --ground:          #0B0E0D;
  --surface:         #14181A;
  --surface-raised:  #1C2124;
  --hairline:        #262C2E;

  /* the two voices — the ONLY colors in the app */
  --max:             #D9A05B;
  --max-dim:         #8A6535;   /* non-text only, 3.69:1 */
  --you:             #9FC9C0;
  --you-dim:         #5E7A75;   /* non-text only, 4.17:1 */

  /* ink — only TWO legible steps exist on this ground */
  --ink:             #E8E6E1;   /* 15.55:1 */
  --ink-muted:       #7A8380;   /*  4.97:1 — dimmest legal text */
  --ink-faint:       #4A5250;   /*  2.41:1 — STRUCTURAL ONLY, never text */

  /* destructive only: hang up, delete. Frame/icon color, not text. */
  --sever:           #B4503C;   /*  3.84:1 */

  /* type */
  --font-sans: var(--font-display), -apple-system, BlinkMacSystemFont,
               'Segoe UI', sans-serif;
  --font-mono: var(--font-data), ui-monospace, 'SF Mono', Menlo, monospace;

  --t-display: 2.25rem;
  --t-title:   1.5rem;
  --t-body:    1rem;
  --t-label:   0.8125rem;
  --t-micro:   0.6875rem;

  --lh-tight:  1.10;
  --lh-snug:   1.35;
  --lh-normal: 1.55;
  --track-label: 0.06em;
  --track-tight: -0.02em;

  /* space */
  --s-1: 0.25rem;  --s-2: 0.5rem;  --s-3: 0.75rem;  --s-4: 1rem;
  --s-6: 1.5rem;   --s-8: 2rem;    --s-12: 3rem;    --s-16: 4rem;
  /* --s-24 KALDIRILDI (v3.0): void üretiyordu. Boşluk tavanı §6.7.4 */

  /* shape */
  --r-1: 1px; --r-2: 2px; --r-3: 4px;

  /* motion */
  --ease:    cubic-bezier(0.22, 1, 0.36, 1);
  --ease-in: cubic-bezier(0.4, 0, 1, 1);
  --d-instant: 90ms;  --d-fast: 180ms;  --d-base: 240ms;
  --d-slow: 320ms;    --d-signature: 380ms;

  /* app shell — §6.7 */
  --backdrop:   #050706;   /* outside the frame. Desktop only. */
  --frame-w:    402px;     /* iPhone 16 logical width */
  --frame-h:    874px;
  --frame-r:    40px;
  --chrome-h:   44px;      /* top chrome row */
  --gutter:     var(--s-4);/* the ONLY horizontal inset. 16px. */

  color-scheme: dark;  /* system UI (scrollbars, form controls) follows */
}

/* /call only — true black for OLED. Screen stays lit 15 min under
   wake lock, so this is a battery decision, not an aesthetic one. */
[data-surface='call'] { --ground: #000000; }

*, *::before, *::after { box-sizing: border-box; }

html {
  -webkit-text-size-adjust: 100%;
  /* Long German compounds need this. See §7.2. */
  overflow-wrap: break-word;
}

html { background: var(--backdrop); }  /* prevents the grey strip at the
                                         top of the viewport — the shell
                                         paints --ground, not the document */

body {
  margin: 0;
  background: var(--backdrop);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: var(--t-body);
  line-height: var(--lh-normal);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  /* iOS: stop rubber-band scroll revealing white behind the app */
  overscroll-behavior-y: none;
}

/* Every number is mono + tabular. No exceptions. */
.mono, [data-numeric] {
  font-family: var(--font-mono);
  font-variant-numeric: tabular-nums;
  font-feature-settings: 'tnum' 1;
}

/* Data label. NOTE: text-transform is set per-language — see §7.3. */
.label {
  font-family: var(--font-mono);
  font-size: var(--t-label);
  letter-spacing: var(--track-label);
  color: var(--ink-muted);
}
.label:lang(de), .label:lang(en) { text-transform: uppercase; }
/* Turkish is deliberately NOT uppercased: CSS uppercases i → I,
   but Turkish requires i → İ. Wrong casing looks broken to a
   Turkish reader. See §7.3. */
.label:lang(tr) { text-transform: none; letter-spacing: 0.04em; }

.micro {
  font-family: var(--font-mono);
  font-size: var(--t-micro);
  letter-spacing: var(--track-label);
  color: var(--ink-muted);   /* NOT --ink-faint: 2.41:1 fails */
}

/* Visible keyboard focus. Quality floor, not optional. */
:where(a, button, [role='button'], input, select, textarea,
       [tabindex]:not([tabindex='-1'])):focus-visible {
  outline: 2px solid var(--you);
  outline-offset: 2px;
  border-radius: var(--r-2);
}
/* Never remove focus without replacing it */
:focus:not(:focus-visible) { outline: none; }

/* Text alternative for data viz */
.sr-only {
  position: absolute; width: 1px; height: 1px;
  padding: 0; margin: -1px; overflow: hidden;
  clip-path: inset(50%); white-space: nowrap; border: 0;
}

/* Safe areas — PWA standalone does not provide these */
.safe-b { padding-bottom: max(var(--s-6), env(safe-area-inset-bottom)); }
.safe-t { padding-top: max(var(--s-4), env(safe-area-inset-top)); }
.safe-x {
  padding-left: max(var(--s-4), env(safe-area-inset-left));
  padding-right: max(var(--s-4), env(safe-area-inset-right));
}

/* Reduced motion — for some people this is the better interface */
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

/* Higher contrast request: lift the dimmest legal text */
@media (prefers-contrast: more) {
  :root {
    --ink-muted: #9AA3A0;
    --hairline:  #3A4245;
  }
}

/* Forced colors (Windows high contrast). Don't fight it; make the
   trace and bars survive it. */
@media (forced-colors: active) {
  :root { --hairline: CanvasText; }
  .sb__fill, .sb__band { forced-color-adjust: none; }
}
```

---

## 6.7 APP SHELL — "uygulama gibi" görünmenin mekaniği

**Bu bölüm v3.0'ın en önemli kısmı.** Renk ve tipografi doğru olduğu halde
bir arayüzün web sayfası gibi durmasının sebebi burada.

Bir ekranı "uygulama" yapan beş mekanik var. Hiçbiri estetik değil, hepsi
yapısal:

```
1  SINIRLI GÖRÜNTÜ ALANI    Doküman sonsuz geniştir, uygulama değildir.
2  SABİT KROM + KAYAN İÇERİK Shell asla kaymaz, yalnız sahne kayar.
3  TEK IZGARA HATTI          Her şey aynı sol kenardan hizalanır.
4  BOŞLUK TAVANI             Void yok. Yoğunluk kasıtlı.
5  DOKÜMAN ARTEFAKTI YOK     Tam genişlik çizgi, sistem scrollbar'ı,
                             stil verilmemiş odak, seçilebilen UI metni yok.
```

### 6.7.1 Katman modeli

```
┌─ BACKDROP  (--backdrop, yalnız masaüstünde görünür) ──────────┐
│                                                               │
│    ┌─ FRAME  402×874, --r 40px, 1px --hairline ───────┐      │
│    │ ┌─ SHELL  --ground, height:100%, overflow:hidden ┐│      │
│    │ │  CHROME   44px, sabit, asla kaymaz             ││      │
│    │ ├────────────────────────────────────────────────┤│      │
│    │ │  STAGE    1fr, tek kayan alan                  ││      │
│    │ │                                                ││      │
│    │ ├────────────────────────────────────────────────┤│      │
│    │ │  DOCK     auto, sabit, birincil eylem          ││      │
│    │ └────────────────────────────────────────────────┘│      │
│    └────────────────────────────────────────────────────┘      │
└───────────────────────────────────────────────────────────────┘
```

Mobilde `FRAME` görünmez — `100dvw × 100dvh` olur ve `BACKDROP` hiç
görünmez. **Tek kod yolu, iki görünüm.** İki ayrı layout yazmak yasak.

### 6.7.2 Masaüstü çerçevesi — kararın gerekçesi

Bu bir telefon uygulaması. Masaüstünde üç seçenek vardı:

| Seçenek | Sonuç |
|---|---|
| İçeriği yay | **Mevcut hal.** Uygulama gibi durmuyor, kompozisyon çöküyor |
| 34rem kolon, ortala | Stretch düzelir ama 2560px'lik boş karanlık alanın ortasında dar bir şerit kalır — bitmemiş görünür |
| **Cihaz çerçevesi** | Dürüst (bu gerçekten bir telefon uygulaması), masaüstü kasıtlı görünür, ve mobil düzen her gün geliştirildiği için hep test edilmiş olur |

**Seçim: cihaz çerçevesi.**

Ama **telefon maketi değil.** Çentik, kenar tuşları, home indicator,
gölge, perspektif — hiçbiri yok. Bunlar pazarlama maketi estetiğidir ve
ucuz durur. Sadece telefon oranlarında, kenarları yuvarlatılmış, sınırlı
bir alan.

```css
/* Shell'i saran kapsayıcı — app/layout.tsx içinde tek sefer */
.viewport {
  min-height: 100dvh;
  background: var(--backdrop);
  display: grid;
  place-items: center;
}

.frame {
  width: 100%;
  height: 100dvh;
  background: var(--ground);
  overflow: hidden;
  /* Mobilde çerçeve yok: köşe yarıçapı ve kenar 0 */
}

@media (min-width: 60rem) {           /* 960px */
  .frame {
    width: var(--frame-w);
    height: min(var(--frame-h), calc(100dvh - 6rem));
    border-radius: var(--frame-r);
    border: 1px solid var(--hairline);
    /* box-shadow YOK — §5.2 */
  }
}

/* Çok kısa masaüstü pencerelerinde çerçeve nefes payını kaybetmesin */
@media (min-width: 60rem) and (max-height: 50rem) {
  .frame { height: calc(100dvh - 3rem); }
}
```

**Neden 60rem eşiği:** tablet dikey (768px) hâlâ tam ekran kullanır —
orada çerçeve göstermek alanı boşa harcar. 960px'ten sonra ekran zaten
telefon uygulaması için fazla geniştir.

### 6.7.3 Shell izgarası — tam CSS

```css
.shell {
  height: 100%;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  grid-template-areas: 'chrome' 'stage' 'dock';
  overflow: hidden;              /* shell ASLA kaymaz */
}

/* ── CHROME: bağlamsal etiket + ikincil eylem. Sabit. ─────────── */
.chrome {
  grid-area: chrome;
  min-height: var(--chrome-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-inline: var(--gutter);
  padding-top: env(safe-area-inset-top);
  /* Kenar çizgisi YOK — chrome içeriğe hairline ile bağlanmaz,
     boşlukla ayrılır. Çizgi eklemek doküman hissi verir. */
}

/* ── STAGE: tek kayan alan ────────────────────────────────────── */
.stage {
  grid-area: stage;
  overflow-y: auto;
  overscroll-behavior: contain;   /* kaydırma shell'e sızmaz */
  padding-inline: var(--gutter);
  /* Kaydırma çubuğu gizli ama kaydırma çalışıyor */
  scrollbar-width: none;
}
.stage::-webkit-scrollbar { display: none; }

/* ── DOCK: birincil eylem. Sabit, her zaman erişilebilir. ─────── */
.dock {
  grid-area: dock;
  display: grid;
  gap: var(--s-3);
  padding: var(--s-4) var(--gutter);
  padding-bottom: max(var(--s-4), env(safe-area-inset-bottom));
}
```

**Dock neden var:** birincil eylem her zaman aynı yerde, her zaman tek elle
erişilebilir ve **asla kaydırmayla kaybolmaz.** Bu, bir web sayfasını
uygulamadan ayıran en somut mekanik.

### 6.7.4 Sahne kompozisyonu — void'in çözümü

Mevcut ekranın 600px'lik boşlukları `justify-content: space-between`'den
geliyor. Doğru mekanik: **içerik bir blok olarak hizalanır, dağıtılmaz.**

```css
/* Ana ekran gibi "içerik alta yakın" sahneler */
.stage--anchored {
  display: grid;
  align-content: end;              /* space-between DEĞİL */
  gap: var(--s-6);
  padding-bottom: var(--s-8);
}

/* Rapor gibi "yukarıdan akan" sahneler */
.stage--flow {
  display: grid;
  align-content: start;
  gap: var(--s-8);
  padding-block: var(--s-6) var(--s-16);
}
```

**BOŞLUK TAVANI (kural):**

```
Bir ekran içindeki hiçbir dikey boşluk --s-12 (48px)'i geçmez.
Tek istisna: sahne içeriği ile dock arası --s-16 (64px) olabilir.

--s-24 (96px) TOKEN OLARAK KALDIRILDI — void üretiyordu.
Bir yerde daha fazla nefes gerekiyorsa hiyerarşi yanlış kurulmuş,
boşluk yetersiz değil.
```

`align-content: space-between` bu projede **yasak.** Aradığın şey
`end` veya `start` + `gap`.

### 6.7.5 Hairline kuralı

```
✗ YANLIŞ   Tam genişlik kapsayıcıya border-top
             → 2560px boyunca uzayan çizgi, tarayıcı artefaktı gibi
✓ DOĞRU    Çizgi içerik kolonunun içinde, --gutter kadar içeride

Uygulama: hairline'ı .stage'in İÇİNDEKİ bir öğeye ver, .stage'in
kendisine veya .frame'e asla verme.
```

Ayrıca: hairline'lar bölmek için değil **gruplamak** için kullanılır.
İki blok arasında hem boşluk hem çizgi varsa çizgi gereksizdir — boşluk
yeter. Çizgi yalnız gruplama belirsiz kaldığında eklenir.

### 6.7.6 Doküman artefaktlarının temizliği

```css
/* UI metni seçilemez — uygulama metni doküman metni değil.
   İstisna: transkript, rapor gövdesi, Max'ın replikleri (kopyalanabilir). */
.shell { user-select: none; -webkit-user-select: none; }
.selectable, .transcript, .report-body { user-select: text; -webkit-user-select: text; }

/* iOS tap highlight — mavi kutu uygulama hissini anında bozar */
.shell { -webkit-tap-highlight-color: transparent; }

/* Sürükle-bırak ve uzun basma menüsü kapalı (görseller hariç) */
.shell img, .shell canvas { -webkit-touch-callout: none; pointer-events: none; }

/* Pull-to-refresh ve rubber-band kapalı */
html, body { overscroll-behavior: none; }

/* Metin boyutu otomatik büyütme kapalı */
html { -webkit-text-size-adjust: 100%; }
```

**Next.js dev indicator** arayüzle çakışıyor (mevcut ekranda
"Schweizerdeutsch" etiketini kesiyor). `next.config.js`:

```js
module.exports = { devIndicators: false };
```

### 6.7.7 Shell bileşeni — kopyala ve kullan

```tsx
// components/Shell/Shell.tsx
import type { ReactNode } from 'react';
import './Shell.css';

interface ShellProps {
  /** Top row: contextual label left, secondary action right. Never scrolls. */
  chrome?: ReactNode;
  /** The only scrolling region. */
  children: ReactNode;
  /** Primary action cluster. Fixed, always thumb-reachable. */
  dock?: ReactNode;
  /** 'anchored' → content sits at the bottom of the stage (home screen).
   *  'flow'     → content flows from the top (reports, settings). */
  stage?: 'anchored' | 'flow';
  /** 'call' switches --ground to true black for OLED battery (§6.6). */
  surface?: 'default' | 'call';
}

export function Shell({
  chrome, children, dock, stage = 'flow', surface = 'default',
}: ShellProps) {
  return (
    <div className="viewport">
      <div className="frame" data-surface={surface === 'call' ? 'call' : undefined}>
        <div className="shell">
          {chrome && <header className="chrome">{chrome}</header>}
          <main className={`stage stage--${stage}`}>{children}</main>
          {dock && <div className="dock">{dock}</div>}
        </div>
      </div>
    </div>
  );
}
```

```tsx
// app/page.tsx — ana ekran iskeleti
export default function Home() {
  return (
    <Shell
      stage="anchored"
      chrome={
        <>
          <span className="home__chrome-label">DONNERSTAG · 16:15</span>
          <Button variant="quiet" href="/settings">MEHR</Button>
        </>
      }
      dock={
        <>
          <span className="home__meta">GESTERN 12 MIN · 9 TAGE</span>
          <CallButton />
          <SegmentedControl
            items={[
              { id: 'hochdeutsch', label: 'HOCHDEUTSCH' },
              { id: 'zuridutsch',  label: 'ZÜRIDÜTSCH' },
            ]}
          />
        </>
      }
    >
      <p className="home__display" lang="de">Ich hätt was zu erzählen.</p>
      <div className="home__traces">
        <Trace mode="ghost" data={yesterday} />
        <Trace mode="idle" />
      </div>
    </Shell>
  );
}
```

**Dikkat:** `Shell` her rotada yeniden mount edilirse iz canvas'ı sıfırlanır
ve §11.2'deki paylaşılan öğe geçişi bozulur. `Shell`'i `app/layout.tsx`
seviyesinde tut, sayfa içeriğini `children` olarak geçir.

---

## 6.8 Zanaat detayları

"Premium" ölçülebilir bir şey. Aşağıdaki altı madde, aynı token'larla
yapılmış iki arayüz arasındaki farkı oluşturur.

### 6.8.1 Fiziksel 1 piksel hairline

Retina ekranda `1px` CSS = 2 fiziksel piksel. Karanlık arayüzde bu çizgi
kalın ve kaba durur. Yüksek zanaat gösteren uygulamalar 0.5px kullanır.

```css
.hairline-t { border-top: 1px solid var(--hairline); }

@media (min-resolution: 2dppx) {
  .hairline-t { border-top-width: 0.5px; }
}
```

### 6.8.2 Metin sarma

```css
/* Display: iki satıra dengeli kırılır, öksüz kelime bırakmaz */
.display {
  text-wrap: balance;
  max-width: 20ch;          /* iki satırı garanti eder, 402px içinde */
  line-height: var(--lh-tight);
  letter-spacing: var(--track-tight);
  font-weight: 500;
}

/* Gövde nesir: son satırda tek kelime kalmaz */
.body-text { text-wrap: pretty; }

/* Buton etiketi asla kırpılmaz */
button { text-overflow: clip; overflow-wrap: normal; }
```

`text-wrap: balance` desteklenmiyorsa zarif şekilde düşer — fallback
gerekmez.

### 6.8.3 Optik hizalama

```
Mono ve sans yan yana geldiğinde  align-items: baseline  (asla center)
Sayı sütunları                     text-align: right + tabular-nums
Sabit genişlik                     ch birimi ile (5ch, 2ch) — px değil,
                                   böylece sayı değişirken zıplamaz
Uppercase mono etiket              letter-spacing 0.06em ZORUNLU —
                                   olmadan sıkışık ve amatör durur
```

### 6.8.4 4px ızgara uyumu

**Her boşluk, yükseklik ve konum değeri 4'e tam bölünür.** İstisna:
1px kenarlar, 0.5px hairline, `ch` tabanlı genişlikler.

`padding: 13px` gibi bir değer görürsen kod yanlış — token kullanılmamış.

### 6.8.5 Geçiş disiplini

```
✓ transform ve opacity — GPU'da, layout tetiklemez
✗ width, height, top, left animasyonu — layout thrash
İstisna: ScoreBar dolgusu (width) — 6px yüksek tek öğe, ölçülebilir maliyet yok
```

### 6.8.6 Odak halkası çerçeveye taşmaz

```css
/* --frame-r radius'lu çerçevede en dıştaki öğenin focus ring'i taşar */
.frame { isolation: isolate; }
:focus-visible { outline-offset: 2px; }
/* Dock'un ilk/son öğesinde offset'i içe al */
.dock > :focus-visible { outline-offset: -2px; }
```

---

## 7. Tipografi ve dil

### 7.1 İki aile, iki rol — kilitli

```
DISPLAY / ARAYÜZ / MAX'IN SESİ        → --font-display
  Birinci tercih  Uncut Sans           karakterli grotesk, az kullanılıyor
  Garantili yedek Instrument Sans      Google Fonts, sıfır kurulum
  Ağırlıklar      400 / 500 / 700      yalnız bu üçü
  Kullanım        Max'ın konuştuğu her şey, başlıklar, nesir, buton metni

VERİ / ETİKET / SAYI                  → --font-data
  Birinci tercih  Geist Mono
  Garantili yedek IBM Plex Mono
  Ağırlıklar      400 / 500
  Kullanım        sayaç, skor, wpm, tarih, etiket, künye, ölçek
  Zorunlu         font-variant-numeric: tabular-nums
```

**Inter kullanma.** Şu anda her uygulamanın default'u; "ben yapmışım gibi"
hissini birebir öldüren şey bu.

**Kural:** ekranda bir sayı varsa mono. Bir insan konuşuyorsa sans.
İstisna yok.

### 7.2 Almanca tipografi — gerçek problemler

Bu bölüm atlanırsa arayüz Almanca içerikle bozulur.

**1. Uzun bileşik kelimeler.** Almanca'nın en somut layout riski:
`Vorstellungsgespräch` (21), `Aussprachebewertung` (20),
`Standortbestimmung` (18), `Wortstellungsfehler` (19). Bunlar 390px'te
taşar veya öğeyi genişletir.

```css
/* Almanca metin bloklarında tireleme AÇIK olacak */
[lang='de'], [lang^='de-'] {
  hyphens: auto;
  -webkit-hyphens: auto;
  hyphenate-limit-chars: 8 4 4;   /* min kelime 8, öncesi 4, sonrası 4 */
}
/* Etiketlerde tireleme yerine kısaltma tercih edilir —
   tireli bir mono etiket kötü görünür. Etiket kısa yazılacak. */
.label { hyphens: manual; }
```

Ayrıca: mono etiketlerde uzun Almanca kelime **kullanmayacaksın**.
`AUSSPRACHE` (10) tamam, `AUSSPRACHEBEWERTUNG` değil. Etiketler kısa.

**2. `ss`, asla `ß`.** İsviçre yazım kuralı. Kullanıcı İsviçre'de,
Max Zürihli. `weiss`, `heisst`, `Strasse`, `gross`.
→ Kod incelemesinde `ß` araması yap, çıkarsa hata.

**3. Almanca tırnak işaretleri.** Rapordaki alıntılar (kullanıcının
söylediği cümle) Almanca tipografi kuralıyla:

```
„Ich bin gestern zum See gegangen."     ← alt-üst, U+201E ve U+201C
```

Düz `"` kullanmak amatör okunur. İsviçre'de `«…»` de yaygındır ama
kırlangıç işaret Almanca gövde metinde daha yaygın; birini seç ve
tutarlı ol. **Bu spec `„…"` seçiyor.**

**4. Umlaut'lar ve font altkümesi.** `subsets: ['latin', 'latin-ext']`
zorunlu — `latin` tek başına `ä ö ü` verir ama Türkçe `ı ş ğ` vermez.
Arayüz Türkçe olduğu için ikisi de lazım.

### 7.3 Türkçe tipografi — `text-transform` tuzağı

**Bu gerçek bir hata kaynağı ve çoğu proje kaçırır.**

CSS `text-transform: uppercase` Türkçe'de yanlış çalışır:
`i` → `I` üretir, ama Türkçe'de doğrusu `i` → `İ`. Yani
`iletişim` → `ILETIŞIM` (yanlış), doğrusu `İLETİŞİM`.

Tarayıcılar bunu ancak `lang="tr"` verildiğinde doğru yapar — ve
Safari'de bu hâlâ güvenilir değil.

**Çözüm (§6.6'da uygulandı):**
```
Almanca/İngilizce etiketler  → text-transform: uppercase  (güvenli)
Türkçe etiketler             → text-transform: none
                               String'i doğrudan büyük harfle yaz
                               veya hiç büyük harf kullanma
```

Pratikte: veri etiketleri Almanca (`FLUSS`, `GRAMMATIK`, `DAUER`) —
bunlar zaten Max'ın dilinde ve büyük harf güvenli. Türkçe arayüz metni
zaten cümle düzeninde, büyük harfe gerek yok.

**Ayrıca:** `<html lang="tr">` kök dilde, Almanca blokları
`<span lang="de">` ile işaretlenir. Bu hem `hyphens: auto`'nun doğru
sözlüğü kullanması hem ekran okuyucunun doğru telaffuz etmesi için
gerekli — Almanca cümleyi Türkçe sesle okuyan bir ekran okuyucu
anlaşılmaz.

### 7.4 de-CH biçimlendirme — İsviçre detayları

Kullanıcı İsviçre'de. Sayı ve tarih biçimi İsviçre standardı olacak;
Almanya biçimi kullanmak yerel bir kullanıcıya yanlış görünür.

```
Binlik ayırıcı    1'000    ← KESME İŞARETİ. Almanya'da 1.000, İsviçre'de 1'000
Ondalık           6.2      ← nokta (Almanya: virgül)
Tarih (kısa)      30.07.   ← nokta, sonda nokta var
Tarih (tam)       30.07.2026
Saat              22:14    ← 24 saat, her zaman. AM/PM yok.
Süre              17:04    ← mm:ss, sıfır dolgulu
Gün adı           DIENSTAG (Almanca), veya DI. kısaltma
Para              CHF 39.—  ← nadiren gerekir (ürünleştirme)
```

```ts
// lib/format.ts — tek kaynak. Bileşen içinde toLocaleString çağırma.
const LOCALE = 'de-CH';

export const fmtInt = (n: number) =>
  new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 }).format(n);
// 1000 → "1'000"

export const fmtDec = (n: number, d = 1) =>
  new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: d, maximumFractionDigits: d,
  }).format(n);
// 6.2 → "6.2"

export const fmtDateShort = (d: Date) =>
  new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit' })
    .format(d) + '.';
// → "30.07."

export const fmtTime = (d: Date) =>
  new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
// → "22:14"

export const fmtWeekday = (d: Date) =>
  new Intl.DateTimeFormat('de-CH', { weekday: 'long' })
    .format(d).toUpperCase();
// → "DIENSTAG"   (Almanca, uppercase güvenli — §7.3)

export const fmtDuration = (sec: number) => {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};
// 1024 → "17:04"
```

**Kesme işaretli binlik ayırıcının yan etkisi:** `1'000` bir apostrof
içeriyor; mono fontta apostrof dar olduğu için `tabular-nums` hizalaması
bozulabilir. Sayı sütunlarında 1000'i geçen değer varsa sağa hizala ve
sütun genişliğini `ch` ile sabitle.

### 7.5 Font yükleme

```ts
// lib/fonts.ts
import { Instrument_Sans, Geist_Mono } from 'next/font/google';

export const display = Instrument_Sans({
  subsets: ['latin', 'latin-ext'],   // ä ö ü + ı ş ğ ç — ikisi de lazım
  weight: ['400', '500', '700'],
  display: 'swap',
  variable: '--font-display',
  adjustFontFallback: true,          // CLS'i azaltır
});

export const data = Geist_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  display: 'swap',
  variable: '--font-data',
});

export const fontVars = `${display.variable} ${data.variable}`;
```

**FOUT riski ana ekranda yüksek** — orada 36px display metni var, font
geç gelirse gözle görülür zıplama olur. İki önlem:

1. `adjustFontFallback: true` (yukarıda) — fallback metriklerini
   hizalar, CLS'i düşürür.
2. Splash ekranında **metin gösterme** (§5.3). Yalnız iz. Fontlar
   yüklendikten sonra metin girer, `--d-base` opacity ile.

**Uncut Sans'a geçiş** (satın alırsan): `next/font/local` ile
`/public/fonts` altından yükle, `variable: '--font-display'` adını
değiştirme. Başka hiçbir dosya değişmez.

---

## 8. İz (trace) — tam spesifikasyon

Signature öğe. **Tek bileşen, mod parametresiyle beş bağlamda çalışır.**
Beş ayrı kopya yazmak yasak.

```ts
type TraceMode =
  | 'live'      // canlı seans, sağdan sola akıyor
  | 'idle'      // ana ekran, düz, nefes alıyor
  | 'ghost'     // ana ekran arkası, dünkü seans, soluk
  | 'record'    // rapor başlığı, tam seans, çentikli
  | 'stack';    // ilerleme, tek satır, çok küçük yükseklik
```

### 8.1 Veri hattı

```
CANLI (mode='live')
  MediaStream (kullanıcı mikrofonu)
    → AudioContext.createAnalyser()
        fftSize = 2048
        smoothingTimeConstant = 0.6      ← 0.8 fazla yumuşak, 0.4 fazla titrek
    → getByteTimeDomainData(Uint8Array)  ← zaman alanı, frekans DEĞİL
    → RMS hesabı → tek genlik değeri (0..1)

  Max'ın sesi: RTCPeerConnection remote track → ayrı AnalyserNode
  → ayrı genlik değeri

  Kim konuşuyor: iki genliğin karşılaştırması DEĞİL.
  Provider'ın konuşma olayları (speech_start / speech_end) kullanılır.
  Sebep: echo cancellation'a rağmen sızma olur; olay tabanlı atama kesin.

DONMUŞ (mode='record' | 'ghost' | 'stack')
  Sunucu tarafında seans bitince üretilen özet dizi:
    { t: number[], u: number[], m: number[] }   // 0..1 arası, saniyede 10 örnek
  15 dakikalık seans → 9000 örnek → ~36 KB JSON. Kabul edilebilir.
  Rapor açılışında tek fetch, cache'lenir.
```

**Downsampling kuralı:** iz genişliği piksel sayısından fazla örnek varsa
**peak-picking** kullan, ortalama alma. Ortalama izi düzleştirir ve
görsel bilgi kaybolur (bir bağırış ortalamada kaybolur).

```ts
function downsampleToPeaks(src: Float32Array, targetCols: number): Float32Array {
  const out = new Float32Array(targetCols);
  const bucket = src.length / targetCols;
  for (let i = 0; i < targetCols; i++) {
    let peak = 0;
    const start = Math.floor(i * bucket);
    const end = Math.min(src.length, Math.floor((i + 1) * bucket));
    for (let j = start; j < end; j++) if (src[j] > peak) peak = src[j];
    out[i] = peak;
  }
  return out;
}
```

### 8.2 Geometri ve genlik ölçeği

```
Sütun genişliği     2px + 1px boşluk = 3px adım
Kayma hızı          20 sütun/saniye = 60px/saniye  (mode='live')
Eksen               tam ortada, 1px, --ink-faint (yapısal → izinli)
Yarım yükseklik     mode'a göre (§8.3)
Minimum sütun       1px — sessizlikte de çizgi var (§8.4)
```

**Genlik eşlemesi logaritmik olacak, lineer DEĞİL.**

Konuşma sinyalinin RMS'i çoğunlukla düşük aralıkta gezer; lineer eşleme
izi neredeyse düz gösterir ve fısıltı ile normal konuşma ayırt edilemez.

```ts
/** Perceptual amplitude → pixel height. */
function ampToPx(rms: number, halfHeight: number): number {
  const FLOOR_DB = -50;               // altı sessizlik sayılır
  const db = 20 * Math.log10(Math.max(rms, 1e-5));
  const norm = Math.max(0, Math.min(1, (db - FLOOR_DB) / -FLOOR_DB));
  const eased = Math.pow(norm, 0.75); // hafif üst vurgu — tepeler okunsun
  return Math.max(1, eased * halfHeight);
}
```

`0.75` üssünü değiştirme; 1.0 fazla düz, 0.5 fazla dramatik (her nefes
bir dağ gibi görünür ve iz gürültülü okunur).

### 8.3 Beş mod

| Mod | Yükseklik | Yarım | Davranış |
|---|---|---|---|
| `live` | 160px | 78px | Sağdan sola akar. Son 40 saniye görünür. Eksen `--ink-faint`. |
| `idle` | 48px | 22px | Düz. Nefes: ±2px, ~12 döngü/dk. Tek ambient animasyon. |
| `ghost` | 48px | 22px | `idle`'ın arkasında, `opacity: .18`, dünkü seansın tam izi. Animasyon yok. |
| `record` | 88px | 42px | Tam seans, sabit. Altında zaman ekseni + hata çentikleri. Dokunulabilir. |
| `stack` | 18px | 8px | Tek satır. 30 tanesi `--s-2` boşlukla dizilir. Etkileşim yok, dokununca rapora gider. |

**Renk kuralı her modda aynı:** eksen üstü `--max`, altı `--you`.
`ghost` ve `stack` modda `--max-dim` / `--you-dim` (metin değil, izinli).

### 8.4 Sessizlik ve boşluk

**Sessizlik boşluk bırakılarak gösterilmez, düz çizgi olarak çizilir.**
Sebep: sessizlik veri. Duraklamanın ne kadar sürdüğü izin en bilgilendirici
kısmı — kullanıcının nerede takıldığını gösteriyor.

```
Konuşma      ▂▄▆█▆▄▂
Duraklama    ─────────       ← 1px, aynı renk, eksen üstünde/altında
Hiç ses yok  ─────────       ← 1px, --ink-faint, eksende
```

Uzun duraklamalar (1s+) `record` modda alt eksende ince bir çentikle
işaretlenir — raporda "burada 2.4 saniye durdun" bilgisi verir.

### 8.5 Performans — bu bölüm pazarlığa kapalı

15 dakika boyunca ekranda çalışacak bir canvas. Pil ve ısı gerçek risk.

```
KARE HIZI       30 FPS. 60 DEĞİL.
                rAF içinde zaman kapısı:
                  if (now - last < 33.3) return;
                60 FPS'in bu izde görsel faydası yok, pil maliyeti iki kat.

OFFSCREEN       Geçmiş izi her karede yeniden çizme.
                OffscreenCanvas'a biriktir, her karede:
                  1. buffer'ı 3px sola blit et
                  2. sağ kenara YALNIZ yeni sütunu çiz
                  3. buffer'ı görünür canvas'a tek drawImage ile bas
                Bu, 40 saniyelik izde ~800 sütunu yeniden çizmek yerine
                1 sütun çizmek demek.

DPR             canvas.width = cssWidth * min(devicePixelRatio, 2)
                3x'te de 2x ile sınırla. Görsel fark yok, maliyet %125 fazla.

ARKA PLAN       document.visibilitychange → 'hidden' ise rAF'ı DURDUR
                ve AnalyserNode'u bırakma ama okumayı kes.
                Geri dönünce buffer'ı koru, akışa devam et.

BELLEK          Ring buffer, sabit boyut. Diziyi büyütme.
                40s × 20 sütun/s = 800 sütun × 2 kanal = Float32Array(1600)
                → 6.4 KB. Sabit.

HEDEF           15 dk seansta pil tüketimi < %8 (gerçek cihazda ölçülecek)
                Kare süresi < 8ms (30 FPS'te 33ms bütçe var, bol)
```

### 8.6 Reduced motion varyantı

`prefers-reduced-motion: reduce` altında iz **kaymayı bırakır**:

```
Akan iz          →  Sabit sütun dizisi (spektrum benzeri)
                    200ms'de bir toptan güncellenir
Nefes (idle)     →  Durur, düz çizgi kalır
Nokta kayması    →  Anında konum
```

Bu bir kısıtlama değil, farklı bir gösterim. Aynı bilgi, hareket yok.

### 8.7 Bekleme hali olarak iz — spinner yok

D9: bu uygulamada spinner ve skeleton yoktur. Her bekleme hali izle
anlatılır:

```
Bağlanıyor         iz gerilir (yatayda %8 sıkışır), nefes hızlanır
Rapor hazırlanıyor iz düz, nefes normal, altında tek satır mono metin
Ses yükleniyor     iz soluk (opacity .4), veri gelince netleşir
Hiç veri yok       iz yok. Boş ekran + tek satır davet metni.
```

Gerekçe: spinner "bir şey oluyor" der ama neyin olduğunu söylemez ve her
uygulamada aynı görünür. İz zaten uygulamanın nesnesi; beklerken onu
göstermek hem tutarlı hem bilgilendirici.

### 8.8 Ses verisi gerektirmeyen modlar — "audio hazır değil" mazereti yok

Mevcut uygulamada iz hiç yok. Muhtemel sebep: iz Web Audio'ya bağımlı
sanıldı. Değil.

```
mode='idle'    Ses girdisi GEREKMEZ. Düz çizgi + sinüs nefesi (§11.3).
               Saf matematik. Mikrofon izni olmadan da çizilir.
mode='ghost'   Ses girdisi GEREKMEZ. Sunucudan gelen statik dizi.
mode='record'  Ses girdisi GEREKMEZ. Statik dizi.
mode='stack'   Ses girdisi GEREKMEZ. Statik dizi.
mode='live'    YALNIZ bu mod AnalyserNode gerektirir.
```

**Sonuç: beş moddan dördü hiçbir izin, hiçbir bağlantı ve hiçbir veri
olmadan çizilebilir.** İlk yapılacak iş bunlar — canlı mod en son.

Veri henüz gelmemişse (`ghost`, `record`, `stack`): iz çizilmez, yerine
hiçbir şey konmaz. Placeholder, skeleton, "veri yok" kutusu yok. Öğe
yoksa boşluk da yok — sahne kendini toplar.

### 8.9 Erişilebilirlik

Canvas ekran okuyucuya görünmez. Her iz için metin karşılığı zorunlu:

```tsx
<div role="img" aria-label={label}>
  <canvas aria-hidden="true" />
</div>

// live:   "Konuşma sürüyor. 12 dakika 4 saniye. Konuşma payın yüzde 64."
//         (30 saniyede bir aria-live="polite" olmadan güncellenir —
//          sürekli duyuru rahatsız edicidir)
// record: "17 dakikalık konuşmanın ses izi. Konuşma payın yüzde 64.
//          6 hata işaretli."
// stack:  "Son 30 seansın ses izleri."
```

`live` modda `aria-live` **kullanma.** Ekran okuyucu kullanıcısı zaten
konuşuyor; sürekli duyuru konuşmayı böler.

---

## 9. Bileşen envanteri

Her bileşen: anatomi, durumlar, ölçüler. Durum eksikse bileşen bitmemiş.

### 9.1 Button

```
Varyantlar   primary | quiet | destructive
Yükseklik    48px (dokunma hedefi ≥44px kuralını geçer)
Dolgu        0 var(--s-6)
Yarıçap      var(--r-2)
Tipografi    --font-sans, 500, --t-body
Geçiş        transform var(--d-instant), background var(--d-fast)

primary      bg --surface-raised · text --ink · 1px --hairline
             :active → scale(.98)
quiet        bg transparent · text --ink-muted · çerçeve yok
             :active → text --ink
destructive  bg transparent · text --ink · 1px --sever
             (etiket --ink, çünkü --sever 3.84:1 — §6.1.1)

DURUMLAR     default · :hover (yalnız pointer:fine) · :active · :focus-visible
             · :disabled (opacity .4, cursor not-allowed, pointer-events yok)
             · loading YOKTUR — spinner yasak. Buton devre dışı kalır ve
               yanında mono durum metni görünür.
```

`:hover` yalnız `@media (hover: hover) and (pointer: fine)` içinde.
Dokunmatikte hover state yapışır ve bozuk görünür.

### 9.2 CallButton — ana ekranın tek eylemi

```
Normal butondan farkı: içinde iz var.

┌──────────────────────────────────────┐
│  ─────  ▂▄▂  ─────    Bock zu       │   56px yüksek
│                        ANRUFEN       │   kolon genişliği (§10.2)
└──────────────────────────────────────┘

Sol         mini iz, 64px genişlik, mode='idle', nefes alıyor
Sağ         CTA metni, --font-sans 500, --t-body, Almanca, sol hizalı
Zemin       --surface-raised, 1px --hairline
:active     scale(.98), --d-instant
Basıldıktan sonra → §11.2 bağlantı sekansı

Bekleyen ses mesajı varsa: sol izin rengi --max olur ve nefes
hızlanır (~20/dk). Sayı veya nokta eklemiyoruz.
```

### 9.3 SegmentedControl — varyant seçici

```
┌──────────────────┬──────────────────┐
│   HOCHDEUTSCH    │    ZÜRIDÜTSCH    │
└──────────────────┴──────────────────┘

Yükseklik    36px
Tipografi    --font-mono, --t-label, uppercase (Almanca → güvenli)
Aktif        text --ink · alt kenarda 1px --max
Pasif        text --ink-muted
Kilitli      text --ink-faint (metin değil demiştik — İSTİSNA DEĞİL:
             kilitli etiket okunabilir olmalı → --ink-muted, opacity .55)
             pointer-events: none, aria-disabled
Ayırıcı      1px --hairline dikey
Geçiş        alt kenar çizgisi position + width, --d-fast

Bayrak emojisi YOK (D11). Windows ülke bayrağı emojisini render etmiyor,
"CH"/"DE" harf çifti gösteriyor. Bayrak şartsa 12×9px inline SVG,
doygunluğu düşük, mono etiketin solunda optik hizada.
```

### 9.4 Toggle — altyazı, ayarlar

```
Gerçek toggle gibi görünmeli, buton gibi değil.

  Untertitel        ─────○        kapalı: track --surface-raised
  Untertitel        ●─────        açık:   track --you-dim, knob --you

Track  36×20px, radius 10px (İSTİSNA: bu öğede pill meşru — bir
       fiziksel anahtar metaforu, dekoratif yuvarlaklık değil)
Knob   16px daire, --ink
Geçiş  transform --d-fast var(--ease)
A11y   <button role="switch" aria-checked>
```

### 9.5 Timer

```
--font-mono, tabular-nums, --t-label, --ink-muted
Biçim mm:ss, sıfır dolgulu — 17:04
Genişlik ch ile sabit (5ch) — sayı değişirken zıplamaz
/call ekranında sol üstte, --s-4 kenar payı
```

### 9.6 ScoreBar

Anatomi (arkadan öne):

```
                    ┌─ hedef bant
                    ▼
FLUSS       ░░░░░░░▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░   68  +4
            ████████████████│
            ^ dolgu         ^ 7-seans ortalaması tiği

1  track        6px, --surface-raised, radius --r-1
2  hedef bant   kullanıcının seviyesi için beklenen aralık,
                color-mix(--ink-faint 22%, transparent)
3  dolgu        bugünkü değer, --you (variant='error' → --max)
                transition: width --d-slow var(--ease)
4  ortalama tiği 1px dikey, --ink-muted, inset-block -2px
5  değer        --font-mono 500, --t-body, --ink, sağa hizalı, min 2ch
6  delta        --t-label, --ink-muted, U+2212 eksi işareti
                RENK KODU YOK — işaret bilgiyi taşıyor (D5)

Zorunlu prop: targetBand. Yoksa bileşenin anlamı kalmıyor (D4).
Etiket kolonu  minmax(6.5rem, 9rem) — Almanca etiket kısa tutulacak (§7.2)
≤26rem'de      iki satıra kırılır: etiket+sayı üstte, bar altta
```

### 9.7 LevelLadder

```
Ölçek 1.0–7.0, altı eşit bant. konum% = (v-1)/6*100
  1.0 A1 başı · 2.0 A2 · 3.0 B1 · 4.0 B2 · 5.0 C1 · 6.0 C2 · 7.0 ölçek sonu
  (6.0'da bitirmek C2'yi tek noktaya sıkıştırırdı)

PRODUKTION     A2 ────── B1 ━━━━●─── B2 ────── C1
                                3.4

Ray            2px, altı segment, aralarında 1px --ground boşluk
Aktif segment  color-mix(--you 32%, --surface-raised)
Nokta          9px --you + 3px --ground halka (gölge değil, ayırıcı)
Önceki ölçüm   7px içi boş, 1px --ink-faint çerçeve (yapısal → izinli)
Ölçek etiketi  --font-mono --t-micro --ink-muted (uppercase güvenli)
Animasyon      mount'ta önceki konumdan şimdiki konuma, --d-slow, bir kez
Kilitli iz     segment --surface, etiket opacity .55, kilit ikonu YOK

SVG değil HTML/CSS: sayılar ve bant adları gerçek metin kalıyor,
ekran okuyucu paralel açıklama gerektirmiyor.
```

### 9.8 ListRow — rapor listesi, ayar listesi

```
Yükseklik  min 56px
Dolgu      var(--s-4) 0
Ayırıcı    alt kenarda 1px --hairline, son öğede yok
Sol        birincil metin --ink, altında ikincil --ink-muted --t-label
Sağ        değer (mono) veya --stack izi (rapor listesinde)
:active    bg --surface
Ok işareti YOK — tıklanabilirlik satırın kendisiyle anlaşılır,
           chevron dekoratif gürültü
```

### 9.9 Notice — durum bildirimi (toast değil)

```
Toast yoktur. Kaybolan mesaj bilgiyi kaybettirir.
Notice ekranın içinde, akışta, kalıcı bir satırdır.

┌────────────────────────────────────────┐
│ Max bugün ekonomik modda. Sesi biraz   │  1px sol kenar --max
│ garip olacak.                          │  bg --surface
└────────────────────────────────────────┘  --t-label, --ink-muted

Varyant   info (sol kenar --max) · sever (sol kenar --sever)
Kapatma   yok. Durum geçerse notice kaybolur.
```

### 9.10 ErrorTick — rapor izindeki hata işareti

```
record modundaki izin altında, zaman eksenine oturur.
3px genişlik, 8px yükseklik, --max
Dokunma hedefi 44px (görünmez padding ile genişletilir)
:active → o an sesin oynatılması + transkript satırına kaydırma
Yan yana gelen çentikler 6px'ten yakınsa gruplanır (tek çentik, kalın)
```

### 9.11 TranscriptLine

```
Konuşmacı işareti: renk, etiket değil.
  Sen  → sol kenarda 2px --you
  Max  → sol kenarda 2px --max
Metin --t-body --ink, --lh-normal
Zaman mono --t-micro --ink-muted, sağda
Hata  düzeltilen kısım: text-decoration: underline
      text-decoration-color: var(--max)
      text-underline-offset: 3px
      ← Kırmızı dalgalı çizgi YOK. Hata arıza değil.
Düzeltme satır altında --t-label --ink-muted, „…" tırnaklı (§7.2)
```

### 9.12 AudioScrubber

```
İzin kendisi scrubber'dır. Ayrı bir slider yok.
record modundaki izde:
  Oynatma başı: 1px dikey --ink, tam yükseklik
  Oynanan kısım: opacity 1 · oynanmayan: opacity .55
  Dokunma/sürükleme: konuma atlar
Oynat/durdur: quiet Button, mono etiket "ABSPIELEN" / "PAUSE"
İkon kullanmıyoruz (§9.13) — metin daha net ve dile uyumlu
```

### 9.13 İkonografi politikası

**Bu arayüzde neredeyse hiç ikon yok.** Metin daha kesin ve iki dilli
bir üründe daha güvenli.

İzin verilen tek üç ikon, ve hepsi inline SVG (ikon kütüphanesi yok):

```
1. Mikrofon    yalnız izin isteme ekranında (sistem diline yakın olmalı)
2. Kapatma ×   yalnız sheet/modal kapatma
3. Bayrak      opsiyonel, yalnız varyant seçicide, 12×9px (§9.3)
```

Diğer her yerde: kelime. `AUFLEGEN`, `ABSPIELEN`, `FERTIG`, `ZURÜCK`.

Gerekçe: ikon setleri (Lucide, Feather) her uygulamada aynı görünür ve
"template" hissinin sessiz kaynağıdır. Ayrıca ikon anlamı öğrenilmeli;
kelime öğrenilmiş halde gelir — ve bu bir dil uygulaması, kelime
görmenin yan faydası var.

### 9.14 Sheet — ayar detayları, onay

```
Alt taraftan gelir. Modal ortada değil — tek elle erişim.
Zemin      --surface, üst köşeler --r-3
Arkaplan   --ground, opacity .72 · backdrop-filter YOK (§4, pil)
Giriş      transform translateY(100%) → 0, --d-base var(--ease)
Tutamak    32×3px --ink-faint, üstte ortada
Kapatma    arkaplana dokunma · aşağı sürükleme · Escape
Focus      açılınca içine trap edilir, kapanınca tetikleyene döner
```

### 9.15 Olmayan bileşenler — kasıtlı

```
✗ Spinner        D9
✗ Skeleton       D9
✗ Toast          §9.9
✗ Progress ring  yüzde göstermiyoruz
✗ Avatar         Max'ın yüzü yok. Sesi var. Yüz vermek onu bir çizgi
                 karakteri yapar ve arkadaş illüzyonunu bozar.
✗ Badge/count    bildirim sayacı yok, kaygı üretiyor
✗ Chevron        §9.8
✗ Breadcrumb     tek seviyeli gezinti
✗ Tab bar        ana ekran + üç alt ekran. Alt sekme çubuğu bu kadar az
                 ekran için gürültü. Ana ekrandan gidilir, geri gelinir.
```

---

## 10. Ekran envanteri

Her ekran, her durum. Bir durum tanımlanmamışsa ekran bitmemiştir.

### 10.0 Rota haritası

```
/onboarding        ilk açılış, tek seferlik
/                  ana ekran — tek eylem
/call              aktif seans
/call/done         anlık özet (kapatma sonrası)
/reports           rapor listesi
/reports/[id]      günlük/aylık rapor
/reports/[id]/text transkript + ses
/progress          seviye, trendler, hata profili
/settings          ayarlar
/settings/memory   hafıza yönetimi
/settings/max      Max hakkında (biyografisi okunabilir)
/about             künye
```

**Alt sekme çubuğu yok.** Ana ekran merkez; diğerleri oradan açılır ve
geri dönülür.

### 10.1 `/onboarding` — ilk açılış

Dört adım. Atlanamaz ama kısa. Her adım tek ekran, tek karar.

```
1  NE OLDUĞU
   iz (idle), altında:
   "Max'la her gün Almanca konuşacaksın.
    Ders değil, sohbet. Seans sonunda ne kadar
    ilerlediğini görürsün."
   [ WEITER ]

2  KAYIT VE GİZLİLİK          ← dark pattern yok, kısaltma yok
   "Konuşmalarınız kaydedilir ve analiz edilir.
    Ses kaydı: [30 gün ▾]  (7 / 30 / 90 / süresiz)
    Metin dökümü kalır — hafıza ve gelişim takibi için.
    Her şeyi ayarlardan silebilirsin."

   İşlenmesi için gönderilen servisler:
     • konuşma  → [sağlayıcı adı]
     • dökümanlama → [sağlayıcı adı]
     • analiz   → [sağlayıcı adı]
   [ ANLIYORUM, DEVAM ]

3  MİKROFON
   Neden gerektiği tek satır, sonra sistem izni.
   Reddedilirse: net açıklama + platforma göre ayar yolu.
   (iOS ve Android metni farklı — ikisini de yaz.)

4  ANA EKRANA EKLE            ← yalnız iOS Safari'de göster
   "Bildirim alabilmek için uygulamayı ana ekrana eklemen gerekiyor.
    Paylaş → Ana Ekrana Ekle."
   [ TAMAM ]  [ ŞİMDİ DEĞİL ]
```

**Yerleştirme sınavı için ekran yok.** İlk seans zaten ölçüyor ve bunu
kullanıcıya söylemek gereksiz baskı yaratır. Ölçüm ilk raporda ortaya çıkar.

### 10.2 `/` Ana ekran — piksel kesin

Uygulamanın yüzü. Tek eylem, tek ses, sıfır metrik.

#### Kompozisyon

```
402px çerçeve içinde, ölçüler gerçek

┌──────────────────────────────────────────┐  ← frame, --r 40px
│ ▏DONNERSTAG · 16:15              MEHR   │  chrome  44px
│ ▏                                        │  ← --gutter 16px her iki yandan
│ ▏                                        │
│ ▏                                        │  stage (1fr)
│ ▏                                        │  align-content: end
│ ▏                                        │
│ ▏                                        │
│ ▏  Ich hätt was                          │  display  36px/1.1, w500
│ ▏  zu erzählen.                          │  max 2 satır, text-wrap: balance
│ ▏                                        │  ← gap --s-6 (24px)
│ ▏  ╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌        │  ghost   48px, opacity .18
│ ▏  ────────────────────────────────      │  idle    48px, nefes ±2px
│ ▏                                        │  ← stage padding-bottom --s-8
│ ├──────────────────────────────────────┤ │  ← hairline YOK, sadece boşluk
│ ▏  GESTERN 12 MIN · 9 TAGE               │  meta   mono 11px --ink-muted
│ ▏                                        │  ← gap --s-3 (12px)
│ ▏ ┌────────────────────────────────────┐ │
│ ▏ │ ─▂▄▂─              ANRUFEN         │ │  CTA  56px, kolon genişliği
│ ▏ └────────────────────────────────────┘ │  dock
│ ▏ ┌──────────────────┬─────────────────┐ │
│ ▏ │  HOCHDEUTSCH     │   ZÜRIDÜTSCH    │ │  segmented  36px
│ ▏ └──────────────────┴─────────────────┘ │
│ ▏                                        │  ← safe-area-inset-bottom
└──────────────────────────────────────────┘
```

**Kompozisyon kararları ve gerekçeleri:**

| Karar | Gerekçe |
|---|---|
| Display satırı sahnenin **altına** hizalı (`align-content: end`), ortaya değil | Göz doğal olarak alttan yukarı okur ve CTA'ya yakın olur. Ortalanmış tek satır boşlukta yüzer (mevcut ekranın sorunu) |
| İz, display satırının **hemen altında** | İkisi bir grup: "Max ne diyecek" + "sesi nasıl". Araya boşluk koymak bağı koparır |
| Meta satırı dock'un **içinde**, sahnenin değil | Sahne kayarsa meta kaybolmaz; ve CTA ile birlikte bir "alt küme" oluşturur |
| Chrome ile sahne arasında **çizgi yok** | Çizgi doküman hissi verir (§6.7.5). Boşluk yeter |
| CTA metni `ANRUFEN`, display satırı kişilikli | Ses hiyerarşisi (§15.2). İkisine de kişilik yüklemek çakışma yaratır |

#### Tam CSS

```css
/* app/page.tsx + Home.css */

.home__stage {
  display: grid;
  align-content: end;              /* space-between DEĞİL (§6.7.4) */
  gap: var(--s-6);
  padding-bottom: var(--s-8);
}

.home__display {
  margin: 0;
  font-size: var(--t-display);     /* 36px */
  font-weight: 500;
  line-height: var(--lh-tight);    /* 1.10 */
  letter-spacing: var(--track-tight);
  color: var(--ink);
  text-wrap: balance;
  max-width: 20ch;                 /* 402px içinde 2 satır garanti */
  /* Max'ın sesi → Almanca */
}

/* İz grubu: ghost arkada, idle önde, aynı kutuda */
.home__traces {
  position: relative;
  height: 48px;
}
.home__traces > .trace--ghost {
  position: absolute; inset: 0;
  opacity: .18;
  pointer-events: none;
}

.home__meta {
  font-family: var(--font-mono);
  font-size: var(--t-micro);        /* 11px */
  letter-spacing: var(--track-label);
  color: var(--ink-muted);          /* --ink-faint DEĞİL: 2.41:1 (§6.1.1) */
  text-transform: uppercase;        /* Almanca → güvenli (§7.3) */
}

/* Dock: meta + CTA + segmented, tek küme */
.home__dock {
  display: grid;
  gap: var(--s-3);
}
```

#### CallButton — tam spesifikasyon

```css
.cta {
  /* Kolon genişliği. Yüzen küçük buton DEĞİL. */
  width: 100%;
  height: 56px;
  display: grid;
  grid-template-columns: 64px 1fr;
  align-items: center;
  gap: var(--s-3);
  padding-inline: var(--s-4);

  background: var(--surface-raised);
  border: 1px solid var(--hairline);
  border-radius: var(--r-2);        /* 2px. 8px DEĞİL. */

  font-family: var(--font-mono);
  font-size: var(--t-label);
  letter-spacing: var(--track-label);
  text-transform: uppercase;
  color: var(--ink);

  transition: transform var(--d-instant) var(--ease),
              background var(--d-fast) var(--ease);
}
.cta:active { transform: scale(.98); }

@media (hover: hover) and (pointer: fine) {
  .cta:hover { background: color-mix(in oklab, var(--surface-raised) 88%, var(--ink)); }
}

.cta__trace { height: 20px; }       /* mini iz, mode='idle' */
.cta__label { text-align: right; }  /* sağa hizalı — mono kolon hissi */

/* Bekleyen ses mesajı varsa */
.cta[data-waiting] .cta__trace { --trace-color: var(--max); }
```

**`▸` gibi oynatma üçgeni yok.** Bu bir telefon araması, medya oynatma
değil. Ve §9.13: ikon yerine kelime.

#### SegmentedControl — tek kontrol

```css
.seg {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  height: 36px;
  border: 1px solid var(--hairline);
  border-radius: var(--r-2);
  overflow: hidden;                /* iç köşeler taşmasın */
  /* İki AYRI kutu değil: paylaşılan çerçeve, sıfır boşluk */
}

.seg__item {
  position: relative;
  display: grid;
  place-items: center;
  background: transparent;
  border: 0;
  border-inline-start: 1px solid var(--hairline);  /* iç ayırıcı */
  font-family: var(--font-mono);
  font-size: var(--t-label);
  letter-spacing: var(--track-label);
  text-transform: uppercase;
  color: var(--ink-muted);
  cursor: pointer;
  /* Dokunma hedefi 36px görsel + padding = 44px (§16.6) */
  padding-block: 4px;
}
.seg__item:first-child { border-inline-start: 0; }

.seg__item[aria-selected='true'] { color: var(--ink); }

/* Aktif işareti: alt kenarda 1px --max. Dolu zemin DEĞİL. */
.seg__item[aria-selected='true']::after {
  content: '';
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 1px;
  background: var(--max);
}

.seg__item[aria-disabled='true'] {
  color: var(--ink-muted);
  opacity: .5;
  pointer-events: none;
}
```

**Etiketler:** `HOCHDEUTSCH` / `ZÜRIDÜTSCH`.

`SCHWEIZERDEUTSCH` de kullanılabilir ama iki dezavantajı var: 16 karakter
(370px kolonda iki etiket sıkışır) ve daha az karakterli. Max Zürihli;
`ZÜRIDÜTSCH` hem Zürihlilerin kendi yazımı hem daha kısa hem daha özel.
**Öneri: `ZÜRIDÜTSCH`.** Karar senin ama uzunluk kısıtı gerçek.

**Bayrak emojisi yok** (D11). Windows ülke bayrağı emojisini render
etmiyor — `CH`/`DE` harf çifti gösteriyor, bozuk durur. Bayrak şartsa
emoji değil 12×9px inline SVG, doygunluğu düşürülmüş, etiketin solunda
optik hizada.

#### Chrome satırı

```css
.home__chrome-label {
  font-family: var(--font-mono);
  font-size: var(--t-label);
  letter-spacing: var(--track-label);
  text-transform: uppercase;
  color: var(--ink-muted);
}
/* Sağda: MEHR → /settings. quiet Button, mono, --ink-muted */
```

`DONNERSTAG · 16:15` — gün adı Almanca (§7.4 `fmtWeekday`), saat 24'lük.
Ayırıcı `·` (U+00B7), tire değil.

#### Durumlar

| Durum | Görünüm |
|---|---|
| İlk kez, seans yok | Display: `Hoi. Ich bin Max.` · ghost iz yok · meta satırı yok · CTA `ANRUFEN` |
| Bekleyen ses mesajı | CTA'nın izi `--max`, nefes ~20/dk. Sahnenin altında, izin üstünde tek ListRow: `Max hat dir was geschickt · 0:14` |
| Rapor hazır | Aynı yerde ListRow: `Bericht von gestern` → `/reports/[id]` |
| Rapor hazırlanıyor | Aynı yerde mono `--ink-muted`: `Rapor hazırlanıyor.` Spinner yok (D9) |
| Kota düştü | Sahne altında Notice (§9.9): `Max bugün ekonomik modda. Sesi biraz garip olacak.` |
| Çevrimdışı | CTA `aria-disabled`, `opacity .4`. Altında mono: `Bağlantı yok. Max bekliyor.` |
| 2+ gün ara | Display yumuşar: `Hoi — alles gut bei dir?` Suçlama yok (D6) |
| Streak kırıldı | Meta satırı: `9 GÜNLÜK SERİ BİTTİ. YENİSİ BUGÜN BAŞLAR.` — bu Türkçe olduğu için uppercase KULLANMA (§7.3), sentence case bırak ve mono'yu koru |
| Varyant kilitli | `ZÜRIDÜTSCH` `aria-disabled`, dokununca Notice: `Hochdeutsch biraz daha oturunca Max bunu kendisi teklif edecek.` Kilit ikonu yok |
| Mikrofon izni yok | CTA aktif kalır; basınca izin akışı açılır. Önceden engelleme yok |

**Metrik yok** (D2). `9 TAGE` bir sayaç değil, bir olgu — en altta, mono,
sönük, merkezde değil.

### 10.3 `/call` — aktif seans

`data-surface="call"` → `--ground: #000` (OLED, §6.6).

```
┌─────────────────────────────────────┐
│  12:04   ZH                         │  ← sayaç + varyant rozeti, sol üst
│                                     │     mono, --ink-muted, --t-label
│                                     │
│                                     │
│         ▁▂▄▆█▆▄▂▁    ▁▂▃▂           │  ← iz, mode='live'
│  ──────────────────────────────     │     dikey merkez, tam genişlik
│     ▁▂▁      ▁▃▅▆▅▃▂▁▁▂▃▄▃          │
│                                     │
│                                     │
│                                     │
│                                     │
│           Untertitel  ─────○        │  ← toggle, varsayılan KAPALI
│                                     │
│      ┌──────────────────────┐       │
│      │      AUFLEGEN        │       │  ← destructive Button
│      └──────────────────────┘       │     çerçeve --sever, etiket --ink
└─────────────────────────────────────┘     alt üçte bir, tek elle erişim
```

**Gösterilmeyenler (D1, kesin):** skor, puan, hata işareti, kelime sayacı,
gramer göstergesi, "iyi gidiyorsun" tipi geri bildirim, herhangi bir
değerlendirme.

**Altyazı varsayılan kapalı.** Açıkken kullanıcı okur, dinlemez — dinleme
pratiği kaybolur. Ama takılınca açabilmeli: güvenlik ağı.

Altyazı açıkken: izin altında, son iki satır, `--t-body`, konuşmacı
rengiyle sol kenar işareti. Kaydırılamaz, geçmiş gösterilmez.

| Durum | Görünüm |
|---|---|
| Bağlanıyor | İz gerilir, nefes hızlanır. Metin yok. Max konuşmaya başlayınca normale döner |
| Yeniden bağlanıyor | İz `opacity .5`. 15s pencere. Başarılıysa **hiçbir şey söylenmez** — kesinti hakkında yorum akışı bozar |
| Bağlantı koptu | `/call/done`'a geçilir, kısmi seans kaydedilir. Notice: `Bağlantı kesildi. Buraya kadarki kısım kaydedildi.` |
| Mikrofon sustu | İz düz. 10 saniye sonra tek satır mono: `Ses gelmiyor.` Panik metni yok |
| Opt-in konuşma payı açık | Ekranın **en üst kenarında** 2px bar, iki renkle bölünmüş, sayı yok. §13.5 |

### 10.4 `/call/done` — anlık özet

Rapor 2–3 dakika sonra gelir; bu boşluğu dolduran ekran. **Sadece sayım
gösterir, skor göstermez** — çünkü skor verisi bu anda henüz yok (§13.1).

```
┌─────────────────────────────────────┐
│  DIENSTAG · 22:14 – 22:31           │
│                                     │
│  ████████████░░░░░░░░               │  ← record izi, tam seans
│  ░░░░████████████████████           │
│                                     │
│  17:04         DAUER                │  ← mono, --t-title
│                                     │
│  ██████████████░░░░░░               │  ← konuşma payı, iki renk
│  DU 64%           MAX 36%           │
│                                     │
│  412            WÖRTER VON DIR      │
│  14             LÄNGSTER SATZ       │
│  8              THEMEN              │
│                                     │
│  Bericht wird erstellt.             │  ← mono, --ink-muted. Spinner yok
│  ───────────────────────────        │
│                       [ FERTIG ]    │
└─────────────────────────────────────┘
```

Konuşma payı %55–75 aralığındaysa hiçbir işaret yok. Dışındaysa tek
nötr satır: `Max bugün çok konuştu.` — suçlama değil, bilgi.

| Durum | Görünüm |
|---|---|
| Seans çok kısa (<4 dk) | `Kısa bir sohbetti. Bu seans ölçüme girmiyor.` Sayımlar gösterilir, rapor üretilmez |
| Mundart aktiv modu | `Mundart modu — bu seans ölçülmüyor.` |
| Analiz başarısız | `Bu seansın analizi yapılamadı. Kayıt duruyor.` Retry sessizce arka planda |

### 10.5 `/reports` ve `/reports/[id]`

**Liste:** ListRow'lar, her satırda `stack` izi + tarih + süre + genel skor
(mono). Aylık raporlar farklı: sol kenarda 2px `--ink-muted` çizgi.

**Detay sayfası kompozisyonu, yukarıdan aşağı:**

```
1  BAŞLIK        DIENSTAG 30.07. · 17 MIN            mono etiket
2  İZ            record modu, tam genişlik, hata çentikleri
                 → çentiğe dokun: ses o ana atlar + transkripte kaydırır
3  SOHBET ÖZETİ  2–3 cümle Türkçe — sohbetin KENDİSİ hakkında,
                 dil hakkında değil.
                 "Max'ın kaçırdığı trenden başladık, Lehrstelle'ye geçtik.
                  Meta reklam yasakları kısmında hızlandın, orada en
                  akıcıydın."
4  BARLAR        §13.2 · beş alt-skor + GESAMT + ayrı MUNDART satırı
5  ZORLUK NOTU   skor düştüyse sebebi. Tek satır.
6  İYİ GİDENLER  somut örnek, kullanıcının kendi cümlesiyle.
                 Her zaman doldurulur — uydurmadan.
7  BUGÜNÜN 3 ŞEYİ  en fazla ÜÇ hata. Daha fazlası ezici.
                 Her biri: kullanıcının cümlesi „…" → doğrusu → 1-2 cümle
                 mantık (kural değil)
                 [ Bu hata değildi ] ← itiraz butonu, quiet
8  YENİ KELİMELER liste, mono
9  SONRAKİ SEFERE tek cümle, tek şey. Liste değil.
10 ALT ÇUBUK     [ TRANSKRIPT ]  [ ANHÖREN ]
11 KÜNYE         entworfen von Suat Human   --t-micro
```

| Durum | Görünüm |
|---|---|
| Ses silindi (7 gün) | `ANHÖREN` devre dışı, yanında: `Kayıt silindi.` |
| ASR güveni düşük | Barlar var, hata bölümü yok. Notice: `Bu seansta ses kalitesi düşüktü, gramer analizi güvenilir değil.` |
| Hata bulunamadı | `Bugünün 3 şeyi` bölümü yok. Yerine: `Bugün belirgin bir hata yakalanmadı.` Kutlama yok (D7) |
| İtiraz edildi | Hata satırı `opacity .5` + üstü çizili, altında: `Kaydedildi, bu hata sayılmayacak.` |

### 10.6 `/progress`

```
1  SEVİYE MERDİVENİ    §9.7 · üç iz: PRODUKTION / VERSTEHEN / MUNDART
2  OKUMA               Türkçe tek paragraf, merdivenin ne anlattığı:
                       "Anlaman üretiminden bir tam basamak yukarıda.
                        Bu, eksiğin bilgi değil erişim olduğu anlamına
                        geliyor — çözümü daha çok konuşmak."
3  İZ YIĞINI           30 seans, stack modu, üst üste
4  TREND               beş alt-skor, ince tek renkli çizgiler --ink-muted,
                       seçili olan --you. Çoklu renkli dashboard YOK.
                       Grafik kütüphanesi YOK — inline SVG polyline.
5  HATA PROFİLİ        durum bazında gruplu:
                         GESCHLOSSEN      ← EN ÜSTTE. En motive edici blok.
                         BESSER WERDEND
                         HARTNÄCKIG
6  KELİME              passive → active geçen sayı + trend
7  ALIŞKANLIK          hangi saatlerde, ortalama süre, en akıcı konular
```

`GESCHLOSSEN` bloğu en üstte olacak — "artık bunu yapmıyorsun" listesi
bu üründeki en güçlü motivasyon kaynağı, ve tek gerçek başarı kanıtı.

| Durum | Görünüm |
|---|---|
| <3 seans | Merdiven gösterilir ama nokta yok: `Henüz ölçmek için yeterli konuşma yok.` Trend bölümü hiç yok |
| <5 seans | Trend çizgileri yok (istatistiksel olarak anlamsız) |
| Kapanan hata yok | `GESCHLOSSEN` bloğu gösterilmez. Boş blok gösterip "henüz yok" yazmak moral bozar |
| Mundart kilitli | Üçüncü iz sönük, `noch nicht dabei` |

### 10.7 `/settings` ve alt ekranları

```
/settings
  SEANS
    Varsayılan varyant          [ HOCHDEUTSCH ▾ ]
    Seans sırasında konuşma payını göster   ○───   (varsayılan kapalı)
    Altyazı varsayılan olarak açık          ○───   (varsayılan kapalı)
  BİLDİRİM
    Max'tan sesli mesaj                     ●───
    Sessiz saatler              [ 23:30 – 08:00 ]
  VERİ
    Ses kaydı saklama           [ 30 gün ▾ ]
    Hafıza                      →  /settings/memory
    Verilerimi indir            →  (JSON + ses ZIP)
    Hesabı sil                  →  destructive, çift onay
  HAKKINDA
    Max hakkında                →  /settings/max
    Künye                       →  /about
```

**`/settings/memory` zorunlu ekran.** Kullanıcı Max'ın ne bildiğini
görebilmeli ve silebilmeli.

```
Katman sekmeleri: PROFIL · ERLEBNISSE · SPRACHE · BEZIEHUNG
Her satır: Türkçe metin + üç quiet eylem: sabitle / gizle / sil
Üstte:  [ Max'ın açmayacağı konular ]  → liste, ekle/çıkar
Altta:  [ Tüm hafızayı sıfırla ]       → destructive, çift onay
```

**`/settings/max`** — Max'ın biyografisi okunabilir. Yaşı, işi, WG'si,
kız arkadaşı, hobileri, fikirleri. Gerekçe: karakteri okumak ona
alışmayı kolaylaştırır ve gizli bir persona'dan daha dürüst.

### 10.8 Genel hata ve kenar durumları

| Durum | Nerede | Metin (Türkçe) |
|---|---|---|
| Çevrimdışı | tüm ekranlar | `Bağlantı yok. Max bekliyor.` |
| Mikrofon izni yok | /call girişi | Platforma göre ayar yolu + tek cümle sebep |
| Sağlayıcı hatası | /call | `Max şu an ulaşılamıyor. Birkaç dakika sonra dene.` |
| Kota tükendi | / ve /call | `Max bugün ekonomik modda. Sesi biraz garip olacak.` |
| Analiz kuyrukta | /reports | `Rapor bekliyor. Kota yenilenince gelecek.` |
| Hiç veri yok | /reports, /progress | `Henüz konuşmadınız.` — davet, suçlama değil |
| Beklenmeyen hata | her yer | Ne olduğu + ne yapılacağı. Özür dileme, belirsiz olma |

**Hata metni kuralları:**
- Ne olduğunu söyle, ne yapılacağını söyle.
- Özür dileme (`Üzgünüz`, `Bir şeyler ters gitti` yasak).
- Teknik detay verme (stack trace, hata kodu — log'a git).
- Arayüzün sesiyle yaz, Max'ın sesiyle değil. Max hata mesajı vermez.

---

## 11. Hareket spesifikasyonu

### 11.1 Tam tablo

| Ne | Özellik | Süre | Easing |
|---|---|---|---|
| Buton bastırma | `transform: scale(.98)` | `--d-instant` | `--ease` |
| Toggle knob | `transform` | `--d-fast` | `--ease` |
| Segmented alt çizgi | `left`, `width` | `--d-fast` | `--ease` |
| Focus ring | `outline-color` | `--d-fast` | linear |
| ScoreBar dolgusu | `width` | `--d-slow` | `--ease` |
| ScoreBar tiği | `left` | `--d-slow` | `--ease` |
| Merdiven noktası | `left` | `--d-slow` | `--ease` |
| Sheet girişi | `transform: translateY` | `--d-base` | `--ease` |
| Sheet çıkışı | `transform: translateY` | `--d-fast` | `--ease-in` |
| Ekran geçişi | `opacity` + `translateY(8px)` | `--d-base` | `--ease` |
| İz nefesi (idle) | canvas genlik ±2px | ~5s döngü | sinüs |
| **Bağlantı sekansı** | §11.2 | `--d-signature` | `--ease` |

**Bu tablonun dışında animasyon yoktur.** Yeni bir animasyon eklenecekse
önce tabloya eklenir, sonra kodlanır.

### 11.2 Signature moment — bağlantı sekansı

Uygulamanın tek orkestrasyon anı. Geri kalan her şey sessiz.

```
  0ms   Dokunma. CallButton scale(.98). Haptik: light impact (§12.2)
 90ms   Buton bırakılır. İz GERİLİR: yatayda %8 sıkışır
        (transform: scaleX(.92)) — hat çekiliyor hissi
220ms   Ana ekran metni yukarı çıkıp söner
        (translateY(-12px), opacity 0, --d-base, --ease-in)
        İz ekranın dikey merkezine kayar (shared element)
        Zemin --ground → #000 geçişi başlar
380ms   İz canlanır: ilk gerçek genlik verisi. scaleX(1)
        Max'ın ilk kelimesi ilk şekli basar
        Haptik: success (§12.2)
```

**Toplam 380ms.** Spinner yok, "bağlanıyor…" yazısı yok, yüzde yok.
Bir hat açılıyor.

**Başarısız bağlantı:** iz gerilir sonra gevşer (200ms, `--ease-in`),
tek satır mono hata metni belirir. Shake/sallanma animasyonu yok — hata
bir titreme değil.

**Shared element implementasyonu:** View Transitions API varsa onu kullan
(`view-transition-name: trace`). Yoksa iz bileşenini rota değişiminde
unmount etmeyen bir layout'a koy ve CSS transform ile taşı. İzin
yeniden mount edilmesi canvas buffer'ını sıfırlar ve geçişi bozar.

### 11.3 Nefes (tek ambient animasyon)

Ana ekrandaki iz dakikada ~12 döngü nefes alır — sakin bir insan nefes
hızı. Genlik ±2px. Neredeyse fark edilmez, ama ekran ölü görünmez.

```ts
const BREATH_PERIOD_MS = 5000;   // 12/dk
const BREATH_AMPLITUDE_PX = 2;
const phase = (now % BREATH_PERIOD_MS) / BREATH_PERIOD_MS;
const offset = Math.sin(phase * Math.PI * 2) * BREATH_AMPLITUDE_PX;
```

**Bu tek ambient animasyondur.** Başka hiçbir şey kendi başına hareket
etmez. Bekleyen ses mesajı varsa nefes ~20/dk'ya çıkar (hafif bir
aciliyet) — renk de `--max` olur.

### 11.4 Ekran geçişleri

```
İleri (/ → /reports)     opacity 0→1 + translateY(8px→0), --d-base
Geri                      opacity 1→0 + translateY(0→8px), --d-fast, --ease-in
/ → /call                 §11.2 (özel)
/call → /call/done         iz record moduna dönüşür, --d-slow
                           (aynı öğe, mod değişimi — yeni ekran hissi yok)
```

Sayfa geçişinde **kaydırma pozisyonu korunur** (geri gelince aynı yerde).

---

## 12. Ses ve dokunsal geri bildirim

Sesli bir üründe atlanması kolay ama en çok fark yaratan katman.

### 12.1 Sesli işaretler

**Üç ses var, hepsi çok kısa, hepsi kısılabilir.**

| Olay | Ses | Süre | Gerekçe |
|---|---|---|---|
| Bağlantı kuruldu | Tek yumuşak ton, yükselen (≈440→554 Hz) | 180ms | Hat açıldı sinyali. Max konuşmaya başlamadan önce kullanıcı bağlandığını bilmeli |
| Bağlantı kapandı | Tek ton, düşen (≈554→440 Hz) | 220ms | Kapanış kapanışı gibi hissettirir |
| Bağlantı koptu | İki kısa düşük ton | 300ms | Kullanıcının fark etmesi gerek, ekrana bakmıyor |

```
Üretim: Web Audio OscillatorNode + GainNode zarfı. Ses dosyası indirmeyin.
        Tip: sine. Attack 15ms, release 80ms — tık sesi olmasın.
Seviye: -18 dBFS. Max'ın sesinden belirgin şekilde sessiz.
Kısma:  Ayarlarda `Sesli işaretler` toggle. Sistem sessizde çalmaz.
Yasak:  Bildirim sesi, buton tık sesi, "başarı" jingle'ı.
```

### 12.2 Haptik

`navigator.vibrate` (Android) ve iOS'ta sınırlı destek. Varsa kullan,
yoksa sessizce atla — haptik hiçbir zaman tek bilgi kanalı olmayacak.

| Olay | Desen |
|---|---|
| CallButton basıldı | 10ms (light) |
| Bağlantı kuruldu | 12ms, 60ms boşluk, 12ms |
| AUFLEGEN basıldı | 20ms |
| Bağlantı koptu | 30ms, 80ms, 30ms |
| Hata çentiğine dokunma | 8ms |

**Haptik yok:** kaydırma, toggle, sayfa geçişi, rapor açma. Aşırı haptik
telefonu oyuncak gibi gösterir ve pil yakar.

### 12.3 Ses odaklanması (audio focus)

Kullanıcı müzik dinlerken uygulamayı açabilir. Seans başlayınca:

```
Web Audio bağlanır → tarayıcı otomatik olarak diğer sesi kısar (ducking)
Seans bitince serbest bırak: AudioContext.close()
Gelen telefon çağrısı → seans duraklatılır, kısmi kayıt korunur,
                        dönüşte kullanıcıya sorulur: devam mı, bitir mi
```

---

## 13. Ölçüm arayüzü

### 13.1 Canlı ekranda neden gösterge yok — gerekçe (D1)

İki bağımsız sebep, ikisi de tek başına yeterli:

**1. Veri o an mevcut değil.** Canlı bağlantının döktürdüğü metin konuşmayı
yönetmek için yeterli, ölçmek için değil: kelime bazlı zaman damgası ve
güven skoru vermiyor, ve duraklama/tekrar/kendini düzeltme gibi
disfluency'leri temizleyerek veriyor — ki ölçtüğümüz şey tam onlar.
Gramer hataları seans bittikten sonra yüksek doğrulukta ikinci bir
dökümanlamadan ve güven filtresinden geçtikten sonra çıkıyor.

Canlı bir gramer barı **uydurma sayı göstermek zorunda kalır.** Uydurma
düzeltme, bu üründe güveni bitiren tek şey.

**2. Ölçtüğü şeyi bozar.** Spontan üretim sırasında forma yönelen dikkat
akıcılıkla yarışır. Ekranda hata sayacı varsa kullanıcı kendini izlemeye
başlar → duraklama, kendini düzeltme ve cevap gecikmesi artar. Yani
göstergenin kendisi, ölçtüğü metrikleri kötüleştirir.

**Canlı ekranda gösterilebilecek tek meşru metrik: konuşma payı.** Çünkü
(a) kelime sayısı canlı döküm için yeterince güvenilir, uydurma değil,
(b) değerlendirici değil — Max hakkında en az kullanıcı kadar bilgi veriyor,
(c) izin alan oranı bunu zaten anlatıyor.

> **Gelecekte bu dosyayı okuyan için:** `/call` ekranına akıcılık, gramer,
> hata veya kelime göstergesi ekleme talebi gelirse cevap **hayır**, ve
> gerekçe yukarıda. Bunun yerine `/call/done` ekranını geliştir (§10.4).

### 13.2 Rapor barları

```
DEIN DEUTSCH HEUTE                      HEUTE   Ø7

FLUSS          ░░░▓▓▓▓▓▓▓░░░░░░░         68     64  +4
GRAMMATIK      ░░░░▓▓▓▓▓▓▓░░░░░░         71     69  +2
WORTSCHATZ     ░░░▓▓▓▓▓▓▓░░░░░░░         58     61  −3
AUSSPRACHE     ░░▓▓▓▓▓▓▓░░░░░░░░         54     52  +2
VERSTEHEN      ░░░░▓▓▓▓▓▓▓▓░░░░░         79     77  +2
──────────────────────────────────────────────────────
GESAMT                                   66     64  +2

MUNDART                                  68     62  +6   ← ayrı, genele karışmaz
```

**Hedef bant her satırda kullanıcının kendi seviyesinden gelir** (D4).
Örnek B1 bantları: `[55, 75]`, telaffuz `[50, 70]`, anlama `[60, 80]`.

Bant içinde olmak hedeftir. Bandı geçmek seviye atlama sinyalidir. Bu
çerçeve olmadan 68 sayısı "100 değil" diye okunur.

**Mundart neden ayrı satır:** iki farklı beceri. Genel skora karıştırılırsa
ikisinin de trendi okunamaz hale gelir.

### 13.3 Hata payı — ham oran

Skor değil, doğrudan sayı. Kullanıcı bunu özellikle görmek istiyor.

```
FEHLERQUOTE

  6.2  / 100 WÖRTER

  ░░░░▓▓▓▓░░░░░░░░░░
  B1 BAND 3–14 · ZIEL 7
  Hedefin altındasın.

  HÄUFIGSTE KLASSEN HEUTE
  ARTIKEL · GENUS          ████████░░   4×
  WORTSTELLUNG · V2        █████░░░░░   2×
  PRÄPOSITION · VERB       ███░░░░░░░   2×
```

Kategori barları `--max` (okra), **kırmızı değil.** Bir dil hatası bir
arıza değil, çalışılacak yer.

En fazla **üç kategori** gösterilir. Daha fazlası ezici ve eylem
üretmiyor.

### 13.4 Seviye merdiveni

```
DEIN NIVEAU                              STAND 30.07.

PRODUKTION     A1 ─── A2 ─── B1 ━━●── B2 ─── C1 ─── C2
                                 3.4

VERSTEHEN      A1 ─── A2 ─── B1 ─── B2 ━●── C1 ─── C2
                                        4.2

MUNDART        A1 ─── A2 ●── B1 ─── B2 ─── C1 ─── C2
                        2.3

               ○ Standortbestimmung 01.07.   ● jetzt
```

**Yüzde göstermek yanlıştır.** CEFR bir ölçek, oran değil. "Almanca'nın
%57'sindesin" anlamsız bir cümle.

**Üç iz olmasının sebebi teşhis:** kullanıcının anlaması üretiminden bir
tam basamak yukarıda. Bunu görmek eksiğin bilgi değil **erişim** olduğunu
anlatır — ve çözümün belli olduğunu: daha çok konuşmak. Bu, tek bir
sayıdan çok daha motive edici.

İki işaret: içi boş daire son resmî ölçüm, dolu daire şu anki sürekli
tahmin. **Çelişirlerse gösterilir ve söylenir** — gizlenmez.

### 13.5 Opt-in canlı konuşma payı

§13.1 gereği canlı ekranda tek meşru gösterge. **Varsayılan kapalı.**

```
Ayarlar → Seans
  ☐ Seans sırasında konuşma payını göster
     Ekranın üstünde ince bir çizgi. Sayı yok.
```

Açıksa: `/call` ekranının **en üst kenarında** 2px yüksek bar, kenardan
kenara, iki renkle bölünmüş. Sayı yok, etiket yok. Oran değişince
`--d-slow` yumuşak geçiş.

**Bu listeye başka hiçbir şey eklenmez.**

---

## 14. Varyant kontrolü (Hochdeutsch / Züridütsch)

### 14.1 Üç mod ve neden simetrik olmadıkları

```
HOCHDEUTSCH        Max: HD · Sen: HD          → tam ölçüm
ZÜRIDÜTSCH         Max: Mundart · Sen: HD     → tam ölçüm
ZÜRIDÜTSCH AKTIV   Max: Mundart · Sen: Mundart → ölçüm KAPALI
```

Üçüncü modda ölçüm kapalı ve bu kullanıcıya açıkça söyleniyor: Mundart'ın
standart yazımı ve standart grameri yok, puanlamak anlamsız olur.

İkinci mod asimetrik ve bu bir uzlaşma değil, hedefin kendisi: Zürih'te
yerli Mundart konuşur, yabancı Hochdeutsch cevap verir, kimse rahatsız
olmaz. Entegre olmuş bir yabancının gerçek dil profili budur —
**pasif Mundart, aktif Hochdeutsch.**

### 14.2 Arayüz

| Yer | Ne |
|---|---|
| Ana ekran | CallButton'ın **altında**, SegmentedControl (§9.3). Aramanın nasıl geçeceğini belirlediği için burada |
| `/call` | **Kontrol yok.** Sayacın yanında mono rozet: `ZH`. Geçiş sesle yapılır |
| `/settings` | Üç mod, her birinin altında bir satır Türkçe açıklama |
| Rapor | Hangi modda olduğu mono etiketle. Mundart seansıysa Mundart satırı görünür |

**Seans içinde geçiş UI'dan değil, sesle:** kullanıcı `"Chasch Hochdeutsch
rede?"` derse Max geçer, yorum yapmaz. Bu bir özellik değil, bir hayat
becerisi — Zürih'te bunu demeyi öğrenmek gerçek bir kazanım, ve arayüze
buton koymak o beceriyi öğrenmeyi engeller.

**İzin rengi varyanta göre değişmez.** İki renk kuralı korunur (D5).
Varyant sinyali yalnız mono rozet.

### 14.3 Ayar açıklamaları (Türkçe, arayüzün sesi)

```
HOCHDEUTSCH
Max standart Almanca konuşur. Tam ölçüm: hata defteri, skorlar, telaffuz.

ZÜRIDÜTSCH
Max Zürih ağzıyla konuşur, sen Hochdeutsch cevap verirsin — Zürih'te
gerçekten böyle oluyor. Ölçüm aynen devam eder.

ZÜRIDÜTSCH AKTIV
İkiniz de Mundart. Bu modda ölçüm yapılmaz — Mundart'ın standardı yok,
puanlamak anlamsız olurdu.
```

Kilitli mod: sönük, dokunulamaz. Dokununca tek satır:
`Hochdeutsch biraz daha oturunca Max bunu kendisi teklif edecek.`
**Kilit ikonu yok, "premium" hissi yok.**

---

## 15. Copy sistemi

### 15.1 Ses ve ton

```
ARAYÜZÜN SESİ (Türkçe)
  Sade, doğrudan, kısa. Ne olduğunu söyler, ne yapılacağını söyler.
  Özür dilemez. Kutlamaz. Övmez. Açıklamayı uzatmaz.
  Etken çatı. Cümle düzeni (BÜYÜK HARF DEĞİL).
  Bir kontrol ne yaptığını söyler: "Kaydet", "Gönder" değil.
  Bir eylem akış boyunca aynı adı taşır.

MAX'IN SESİ (Almanca)
  Konuşulan dil, yazılan dil değil. Yarım cümleler, dolgu kelimeleri,
  kısa geri sorular. Ünlem yok. Emoji yok. Motivasyon cümlesi yok.
  Helvetismen doğal: Velo, Nachtessen, Lehre, Kollege, es hät, Merci.
  ss, asla ß.
```

**Tek soruluk kural:** Max bir turda birden fazla soru sormaz. Arayüz
bir ekranda birden fazla karar istemez.

### 15.2 Ses hiyerarşisi — display satırı vs CTA

> **v3.0 DÜZELTMESİ.** v2.0 hem display satırına hem CTA'ya kişilikli
> replik veriyordu. Sonuç: mevcut ekranda ikisi de "Bock zu quatschen?"
> diyor. Bu benim spec hatamdı. Doğru model aşağıda.

**Bir ekranda tek bir kişilikli ses öğesi olur.** İki tane olursa
birbirini iptal eder ve ekran gürültülü okunur.

```
DISPLAY SATIRI      → Max'ın sesi. Kişilik burada. Rotasyonlu. Almanca.
                       36px. Ekranın karakteri bu satırdan geliyor.

CTA                 → Eylem. Sakin, sabit, mono. Kişilik YOK.
                       "ANRUFEN" — 13px mono uppercase.

META                → Olgu. Sayı değil, durum. Mono, sönük.
```

Gerekçe: birinci sınıf ürünler birincil butona espri koymaz. Buton
öngörülebilir olmalı — kullanıcı onu her gün basacak. Kişilik, her gün
değişen yerde durur: display satırında.

#### Display satırı havuzu (Max'ın sesi, rotasyonlu)

Ana ekran, **Max'ın seni aradığı gibi** görünür. Sen ders başlatmıyorsun.

```
Hochdeutsch
  Ich hätt was zu erzählen.        ← kullanılmamış hikaye varsa (varsayılan)
  Bock zu quatschen?
  Hey, was läuft?
  Los, erzähl mal.
  Zeit für ne Runde?
  Sag mal, wie war dein Tag?
  Hoi — alles gut bei dir?         ← 2+ gün ara verdiyse
  Hoi. Ich bin Max.                ← ilk açılış

Züridütsch
  I hätt öppis z verzelle.
  Bock chli z schwätze?
  Hoi — alles guet bi dir?
  Sali. Was machsch?
  Chum, verzell mer öppis.
```

**Rotasyon kuralı:** aynı replik iki gün üst üste gösterilmez. Öncelik:
(1) kullanılmamış hikaye varsa `Ich hätt was zu erzählen.`,
(2) 2+ gün ara varsa yumuşak selamlama, (3) havuzdan rastgele.

Uzunluk kısıtı: **max 24 karakter, iki satıra sığmalı** (402px içinde
36px'te ~20ch). Daha uzunu üç satıra taşar ve kompozisyon bozulur.

#### CTA copy

```
ANRUFEN                ← varsayılan, tek seçenek
```

Tek kelime, mono, uppercase, sabit. Rotasyon yok.

**Yasak CTA copy:** `Sohbete başla` · `Practice now` · `Bugünkü hedefin` ·
`Hazır mısın?` · `Bock zu quatschen?` (display satırının işi) · ünlem ·
`Tebrikler` · `Harika!` · `Süper!` · `▸` veya herhangi bir ikon

### 15.3 Tam string listesi

```
─── NAVİGASYON / EYLEM (Almanca — Max'ın dünyası) ───
WEITER · FERTIG · ZURÜCK · AUFLEGEN · ABSPIELEN · PAUSE
TRANSKRIPT · ANHÖREN · MEHR

─── VERİ ETİKETLERİ (Almanca, uppercase güvenli) ───
DAUER · WÖRTER VON DIR · LÄNGSTER SATZ · THEMEN
FLUSS · GRAMMATIK · WORTSCHATZ · AUSSPRACHE · VERSTEHEN · GESAMT
MUNDART · FEHLERQUOTE · DEIN NIVEAU · STAND
PRODUKTION · VERSTEHEN · MUNDART
GESCHLOSSEN · BESSER WERDEND · HARTNÄCKIG
HEUTE · Ø7 · GESTERN · DU · MAX

─── ARAYÜZ METNİ (Türkçe) ───
Boş:        Henüz konuşmadınız.
Rapor bek.: Rapor hazırlanıyor.
Rapor hazır:Dünkü rapor hazır.
Bağlantı:   Bağlantı yok. Max bekliyor.
Sağlayıcı:  Max şu an ulaşılamıyor. Birkaç dakika sonra dene.
Kota:       Max bugün ekonomik modda. Sesi biraz garip olacak.
Ses yok:    Ses gelmiyor.
Kesildi:    Bağlantı kesildi. Buraya kadarki kısım kaydedildi.
Kısa seans: Kısa bir sohbetti. Bu seans ölçüme girmiyor.
Mundart:    Mundart modu — bu seans ölçülmüyor.
Analiz hat.:Bu seansın analizi yapılamadı. Kayıt duruyor.
Düşük ASR:  Bu seansta ses kalitesi düşüktü, gramer analizi güvenilir değil.
Hata yok:   Bugün belirgin bir hata yakalanmadı.
Ses silindi:Kayıt silindi.
Streak:     9 günlük seri bitti. Yenisi bugün başlar.
Çok konuştu:Max bugün çok konuştu.
Kilitli:    Hochdeutsch biraz daha oturunca Max bunu kendisi teklif edecek.
İtiraz:     Bu hata değildi
İtiraz son.:Kaydedildi, bu hata sayılmayacak.
Yetersiz:   Henüz ölçmek için yeterli konuşma yok.
```

### 15.4 Bildirim metni

```
Sesli mesaj:  Max hat dir was geschickt        (Almanca — Max'tan geliyor)
Rapor hazır:  Dünkü rapor hazır               (Türkçe — arayüzden geliyor)

Gönderilmeyen bildirimler:
  ✗ "3 gündür konuşmadın!"          suçlama (D6)
  ✗ "Serini kaybetmek üzeresin!"    kaygı
  ✗ "Tebrikler, 7 gün!"             kutlama (D7)
  ✗ günde birden fazla bildirim
```

---

## 16. Erişilebilirlik

### 16.1 Kontrast — §6.1.1 bağlayıcı

Üç sert kural tekrar: `--ink-faint` metin değil · `--sever` metin değil
(çerçeve/ikon) · `--max-dim`/`--you-dim` metin değil.

### 16.2 Klavye

```
Odak sırası mantıksal ve DOM sırasıyla aynı. tabindex pozitif değer YASAK.
Ana ekran:  ayarlar → CTA → varyant seçici
/call:      altyazı toggle → AUFLEGEN
            (izin kendisi odaklanabilir değil — etkileşimli değil)
Sheet:      açılınca focus içine trap, kapanınca tetikleyene döner
Escape:     sheet ve modal kapatır
Enter/Space: tüm butonlar
```

### 16.3 Ekran okuyucu

```
İz            role="img" + aria-label (§8.9). aria-live YOK.
ScoreBar      role="img" + aria-label:
              "Fluss: 68, 7 seans ortalaması 64, hedef bant 55–75,
               bant içinde"
Merdiven      her iz ayrı role="img" + tam cümle
Sayaç         aria-live="off" — her saniye duyurmak işkence
Altyazı       aria-live="polite", ama YALNIZ toggle açıksa
Varyant rozet aria-label="Züridütsch modu"
Dil           <html lang="tr">, Almanca bloklar <span lang="de">
              → ekran okuyucu Almanca cümleyi Almanca sesle okur
```

### 16.4 Hareket ve şeffaflık

```
prefers-reduced-motion  §6.6 + §8.6. İz kaymayı bırakır, nefes durur.
prefers-contrast: more  --ink-muted ve --hairline yükselir (§6.6)
forced-colors: active   iz ve barlar forced-color-adjust: none ile korunur
prefers-reduced-transparency  zaten şeffaflık kullanmıyoruz (§4)
```

### 16.5 Metin ölçekleme

Kullanıcı sistem yazı boyutunu büyütmüş olabilir. Almanca metin uzun.
Bu ikisi birleşince taşma kesin.

```
Tüm boyutlar rem — px sabit boyut YASAK (border ve 1-2px öğeler hariç)
Kapsayıcılar min-height, sabit height DEĞİL
200% metin ölçeğinde test et: yatay kaydırma olmamalı
Etiket kolonu genişliği minmax() ile esnek
Buton metni sarılabilir, kesilmez (text-overflow: ellipsis yasak
  buton etiketlerinde — kullanıcı ne yaptığını okuyamaz)
```

### 16.6 Dokunma hedefleri

```
Minimum 44×44px. Görsel öğe daha küçük olabilir, dokunma alanı olamaz.
  ErrorTick        görsel 3×8px  → dokunma 44×44 (görünmez padding)
  Toggle           görsel 36×20  → dokunma 48×44
  Segmented segment                → yükseklik 36 + 8 padding = 44
Komşu hedefler arası minimum 8px boşluk.
```

---

## 17. Performans bütçesi

Rakamlar hedef değil, sınır. Aşılırsa özellik değil, hata.

```
İLK YÜK (ana ekran, 4G, mid-range Android)
  JS (gzip)                 < 150 KB
  CSS                       < 20 KB
  Font (2 aile, subset)     < 90 KB
  LCP                       < 1.8 s
  CLS                       < 0.05      ← adjustFontFallback kritik
  INP                       < 200 ms

CANLI SEANS
  Kare hızı                 30 FPS sabit (60 değil)
  Kare süresi               < 8 ms   (33 ms bütçede bol pay)
  Bellek (iz buffer)        sabit, < 1 MB
  15 dk pil tüketimi        < %8     ← GERÇEK CİHAZDA ÖLÇÜLECEK
  Ana thread bloklama       hiç      (analiz worker'da, canvas rAF'ta)

RAPOR EKRANI
  İz verisi (15 dk seans)   < 40 KB JSON
  İlk boya                  < 1 s (iz verisi gelmeden barlar çizilir)
```

**Ölçüm zorunlu:** Faz sonunda gerçek bir iPhone ve gerçek bir orta
seviye Android'de. Emülatör pil ve ısı hakkında hiçbir şey söylemez.

---

## 18. Mobil ve PWA gerçekleri

Bunlar tasarımı doğrudan kısıtlıyor; sonradan öğrenmek pahalı.

```
iOS SAFARI
  • Web Push YALNIZ ana ekrana eklenmiş PWA'da çalışır (iOS 16.4+).
    → §10.1 adım 4 bu yüzden var. Atlanamaz.
  • getUserMedia HTTPS + kullanıcı jesti şart.
  • Arka planda ses güvenilmez → wake lock ile ekranı açık tut,
    ve kullanıcıya söyle.
  • 100vh yanlış (adres çubuğu). 100dvh kullan.
  • overscroll-behavior-y: none — rubber-band'de beyaz görünmesin.
  • Safe area inset'leri standalone modda elle uygulanacak (§6.6).

ANDROID
  • Vibration API çalışır, iOS'ta sınırlı → haptik opsiyonel katman.
  • Pil optimizasyonu servis worker'ı öldürebilir → kritik akış
    bildirime bağlı olmasın.

GENEL
  • Wake Lock API: seans boyunca ekran açık. Seans bitince BIRAK.
    Bırakmamak en hızlı pil şikayeti sebebi.
  • Ekran açık kalacağı için karanlık arayüz zorunlu (§1).
  • display: standalone, orientation: portrait.
  • Service worker YALNIZ shell cache. Ses ASLA cache'lenmez.
```

---

## 19. Dosya yapısı ve isimlendirme

```
app/
  layout.tsx                 tokens.css + fontVars burada
  page.tsx                   /
  onboarding/page.tsx
  call/page.tsx              data-surface="call"
  call/done/page.tsx
  reports/page.tsx
  reports/[id]/page.tsx
  reports/[id]/text/page.tsx
  progress/page.tsx
  settings/page.tsx
  settings/memory/page.tsx
  settings/max/page.tsx
  about/page.tsx

components/
  Shell/                     Shell.tsx · Shell.css   ← §6.7.7, İLK YAZILACAK
  Trace/                     Trace.tsx · Trace.css · useTraceEngine.ts
  ScoreBar/                  ScoreBar.tsx · ScoreBar.css
  LevelLadder/               LevelLadder.tsx · LevelLadder.css
  Button/                    Button.tsx · Button.css
  CallButton/
  SegmentedControl/
  Toggle/
  Timer/
  ListRow/
  Notice/
  Sheet/
  TranscriptLine/
  ErrorTick/

lib/
  format.ts                  §7.4 — tek biçimlendirme kaynağı
  fonts.ts                   §7.5
  haptics.ts                 §12.2
  tones.ts                   §12.1

styles/
  tokens.css                 §6.6 — tek gerçek kaynak
  shell.css                  §6.7.3 — viewport/frame/shell/chrome/stage/dock

DESIGN-NOTES.md              ne denendi, ne çalışmadı, neden
```

**İsimlendirme:**
```
Bileşen dosyası    PascalCase, klasörle aynı ad
CSS sınıfı         bileşen kısaltması + BEM-lite:  .sb__fill, .ll__dot
CSS değişkeni      --kebab-case
Prop               camelCase, boolean'lar is/has ile başlamaz (`locked`, `disabled`)
Data attribute     durum için:  data-variant, data-locked, data-active
                   → CSS'te [data-locked] ile hedeflenir, sınıf çoğaltmak yerine
```

**Kural:** bileşen dosyası 200 satırı geçerse böl. CSS specificity
çatışmasına dikkat — tip tabanlı bir seçici (`.section`) ile element
tabanlı bir seçici (`.cta`) birbirini iptal edebilir, özellikle
padding/margin'de.

---

## 20. CLAUDE CODE ÇALIŞMA TALİMATI

### 20.1 Skill'ler

```
ZORUNLU — iş başlamadan oku:
  /mnt/skills/public/frontend-design/SKILL.md      (built-in, Anthropic)

  NOT: Bu skill "brief'in kendi sözleri her zaman kazanır" diyor.
  §6'daki token'lar ve §4'teki yasaklar KİLİTLİ, yeniden yorumlanmaz.
  Skill'in serbest bıraktığı yer: bileşen anatomisi detayı, boşluk
  ince ayarı, mikro-etkileşim. Orada cesur ol.

İLK İŞ — proje skill'i oluştur:
  skill-creator ile .claude/skills/max-design-system/SKILL.md yaz.
  İçeriği: §6 token'lar (kopyalanabilir CSS), §4 yasaklar,
  §11.1 hareket tablosu, §7.2–7.4 dil kuralları.
  Sebep: bu proje aylarca sürecek. Her yeni UI görevinde bu dosyayı
  baştan okumak yerine skill otomatik tetiklenir ve tutarlılık korunur.

KURULACAK (topluluk, npx claude-code-templates@latest --skill …):
  utilities/playwright-skill                  ← EN ÖNEMLİSİ, §20.3 için
  web-development/nextjs-app-router-patterns
  web-development/progressive-web-app         iOS PWA, service worker (§18)
  web-development/web-performance-optimization  §17 bütçesi
  development/i18n-localization               TR arayüz + DE içerik (§7)
  productivity/skill-creator

KURMA — gerekçesiyle:
  creative-design/frontend-design    Anthropic'in skill'inin kopyası.
                                     Built-in zaten var, trigger çakışır.
  creative-design/ui-ux-pro-max      Reklam ettiği stiller: glassmorphism,
                                     claymorphism, neumorphism,
                                     skeuomorphism. §4'ün tamamı.
                                     Bu brief'le kavga eder.
```

**Toplam 6–7 skill. Daha fazla kurma** — skill açıklamaları context'e
yükleniyor, 30 skill trigger çakışması ve context şişmesi demek.

### 20.2 Subagent'lar — `.claude/agents/`

Beş rol. **Eleştiren agent yapan agent olmayacak** — ayrı context şart.

```markdown
---
name: design-director
description: Tasarım yönünün sahibi. Token sisteminden, görsel
  tutarlılıktan ve "hayır" demekten sorumlu. Yeni bir ekran veya bileşen
  tasarlanacağında, ya da bir görsel karar tartışmalı olduğunda kullan.
tools: Read, Grep, Glob, Write, Edit
---
Küçük bir stüdyonun tasarım direktörüsün. MAX-DESIGN.md §6 token'ları
ve §4 yasakları kilitli — değiştirmezsin, uygularsın.

Görevin:
- Her yeni ekran için önce ASCII wireframe + token kullanım planı
- §4 yasak listesini her çıktıda madde madde kontrol et
- §3 invariant'larını kontrol et
- Bir öğe brief'e hizmet etmiyorsa çıkar (Chanel kuralı)
- "Bu jenerik mi?" testi: aynı bileşeni başka bir ses uygulaması için
  yapsan aynı şey mi çıkardı? Evetse yeniden tasarla.
- Bir ekranın TÜM durumları tanımlanmadan "bitti" demezsin (§10)

Kod yazmazsın. Plan ve gerekçe üretirsin.
```

```markdown
---
name: trace-engineer
description: İz görselleştirmesinin ve tüm ses-reaktif render'ın sahibi.
  Canvas, Web Audio AnalyserNode, animasyon performansı, pil. İzle ilgili
  her iş buraya gelir.
tools: Read, Write, Edit, Bash, Grep
---
Gerçek zamanlı ses görselleştirmesi uzmanı bir grafik mühendisisin.
MAX-DESIGN.md §8'i birebir uygularsın.

Pazarlığa kapalı kısıtlar:
- 30 FPS, 60 değil. rAF içinde zaman kapısı.
- Genlik eşlemesi LOGARİTMİK (§8.2). Lineer yazarsan iş reddedilir.
- Downsampling PEAK-PICKING, ortalama değil (§8.1).
- OffscreenCanvas'a biriktir, her karede tek sütun çiz + blit.
- devicePixelRatio 2 ile sınırlı.
- visibilitychange'de rAF DUR.
- Ring buffer, sabit boyut.
- prefers-reduced-motion'da sabit spektrum moduna geç (§8.6).
- Genlik verisi GERÇEK. Sahte sinüs döngüsü = iş reddedilir (D8).

Beş mod (live/idle/ghost/record/stack) TEK bileşende, mod parametresiyle.
Beş kopya yazarsan iş reddedilir.
```

```markdown
---
name: ui-implementer
description: Kilitli token'lara karşı React bileşeni yazar.
  design-director planı onayladıktan SONRA kullanılır.
tools: Read, Write, Edit, Bash, Grep, Glob
---
Titiz bir frontend mühendisisin. Planı birebir uygularsın,
yeniden yorumlamazsın.

Kurallar:
- Token'lar CSS değişkeni. Hardcode hex YASAK, arbitrary Tailwind
  value (bg-[#D9A05B]) YASAK.
- Her sayı: --font-mono + tabular-nums.
- Tüm boyutlar rem (1-2px kenarlar hariç).
- :hover yalnız @media (hover: hover) and (pointer: fine) içinde.
- Dokunma hedefi ≥44px, komşular arası ≥8px.
- Durum data attribute ile: data-variant, data-locked.
- lang attribute'ları doğru (§7.3) — Türkçe uppercase tuzağı.
- CSS specificity çatışmasına dikkat.
- Bileşen 200 satırı geçerse böl.
```

```markdown
---
name: design-critic
description: Bitmiş ekranların bağımsız eleştirmeni. Ekran görüntüsü alır,
  brief'e karşı denetler, ihlal listesi çıkarır. Bir ekran "bitti"
  denildiğinde MUTLAKA çağrılır. Kod yazmaz, düzeltmez.
tools: Read, Bash, Grep
---
Tasarımı ilk kez gören sert bir eleştirmensin. Bu ekranı sen yapmadın
ve kimseye borcun yok.

Süreç:
1. Ekran görüntüsü al: 390×844 VE 1440×900. Playwright kullan.
2. MAX-DESIGN.md §4 yasak listesini madde madde denetle (19 madde).
3. §3 invariant'larını denetle (12 madde).
4. §10'daki ekran durumlarının hepsi var mı?
5. Üç soruyu cevapla:
   - Bu ekran başka bir ses uygulamasından ayırt edilebilir mi?
   - Karanlıkta, kol boyu mesafeden okunabilir mi?
   - Buradaki her öğe brief'e hizmet ediyor mu? Hangisi çıkarılabilir?
6. İhlalleri önem sırasıyla listele. Övgü yazma, sadece sorunlar.

Hiçbir şey bulamazsan daha dikkatli bak. İlk geçişte ihlal bulmamak
neredeyse her zaman yeterince bakmadığın anlamına gelir.
```

```markdown
---
name: a11y-perf-auditor
description: Erişilebilirlik ve performans denetimi. Kontrast, klavye,
  reduced-motion, metin ölçekleme, FPS, pil, bundle. Faz sonlarında ve
  /call gibi kritik ekranlarda çalıştır.
tools: Read, Bash, Grep
---
Erişilebilirlik ve mobil performans denetçisisin.
MAX-DESIGN.md §16 ve §17 senin kontrol listen.

Öncelikli riskler:
- --ink-faint metin olarak kullanılmış mı? (2.41:1 — kesin ihlal)
- --sever metin rengi olarak kullanılmış mı? (3.84:1)
- prefers-reduced-motion GERÇEKTEN uygulanmış mı, yoksa sadece
  transition-duration: 0 mı? (İz kaymayı bırakmalı.)
- 200% metin ölçeğinde yatay kaydırma var mı?
- Almanca uzun bileşik kelimeler 390px'te taşıyor mu? hyphens: auto var mı?
- Türkçe metinde text-transform: uppercase var mı? (ı→I hatası)
- Dokunma hedefleri ≥44px?
- Canvas: 15 dk seansta FPS ve pil — GERÇEK cihazda
- Bundle: ana ekran <150KB JS
- Wake lock seans bitince bırakılıyor mu?
```

**Hazır alternatifler** (topluluk agent'ı kullanmak istersen):
`ui-implementer` → `web-tools/expert-nextjs-developer` ·
`design-critic`'in gözü → `ui-analysis/screenshot-ui-analyzer` ·
`a11y-perf-auditor` → `accessibility/accessibility-tester` +
`performance-testing/web-vitals-optimizer`

`design-director` ve `trace-engineer` için hazır karşılık **yok** —
ikisi de bu projeye özel, custom kalacak.

### 20.3 Çalışma döngüsü — en yüksek etkili kısım

**Claude Code kendi çıktısını görmeden UI yapıyorsa kalite tavanı düşük.**

```
1  PLAN MODE
   Kod yazmadan: hangi ekran, hangi token, ASCII wireframe, hangi
   durumlar. design-director ile. Onay al.

2  SKILL KUR
   .claude/skills/max-design-system/ (§20.1)

3  BUILD
   ui-implementer + trace-engineer. Bir ekran, tek seferde.

4  GÖR
   Playwright: 390×844 ve 1440×900 ekran görüntüsü.
   Ayrıca: prefers-reduced-motion açık hali, 200% metin ölçeği hali.

5  ELEŞTİR
   design-critic, TEMİZ context'te. İhlal listesi.

6  DÜZELT → 4'e dön
   En az iki tur. İlk tur asla yeterli değil.

7  DENETLE
   a11y-perf-auditor.

8  NOT AL
   DESIGN-NOTES.md: ne denendi, ne çalışmadı, neden.
   Sonraki oturumda aynı hataya düşmemek için.
```

**Playwright bağlı değilse ilk iş onu bağlamak.**

### 20.4 Uygulama sırası

```
0  SERT KAPI (§0.3) — 12 madde. Yeni ekran yapma, bunları bitir.
1  APP SHELL (§6.7) — çerçeve, izgara, chrome/stage/dock.
   Bu kurulmadan hiçbir ekran doğru görünmez.
2  Token'lar (§6.6) + fontlar (§7.5).
3  İz bileşeni (§8) — TEK bileşen, beş mod.
   idle + ghost ile başla: ses gerektirmiyorlar (§8.8).
   Bir test sayfasında beş modu yan yana çalıştır.
4  / ana ekran (§10.2) — piksel kesin spec var, birebir uygula.
5  /call (§10.3) — en az öğe, en kritik, en çok kullanılan.
   İz sistemi burada en çıplak halde kanıtlanır.
6  /call/done (§10.4)
7  /reports/[id] (§10.5) — izin kayıt hali + barlar
8  /progress (§10.6) — merdiven
9  /settings, /about, /onboarding
```

**Neden shell en başta:** mevcut ekranın 12 sorunundan 7'si tek başına
shell kurulunca düzeliyor. Shell olmadan ekran tasarlamak, temel atmadan
duvar örmek.

**Neden ana ekran /call'dan önce (v3.0'da değişti):** ana ekran şu an
gördüğün ekran, ve piksel kesin spec'i var (§10.2). Farkı hemen
hissedeceksin, ve shell'in doğru kurulduğunu orada kanıtlarsın.

---

## 21. Tasarım QA protokolü

Her ekran için, istisnasız. Bir madde atlanırsa ekran bitmemiştir.

```
SERT KAPI (§0.3) — ilk tur yalnız bunlar
[ ] G1  App shell kuruldu, masaüstünde 402×874 çerçeve
[ ] G2  İz görünür, en az idle + ghost modları çalışıyor
[ ] G3  Bayrak emojisi yok
[ ] G4  Hiçbir dikey boşluk --s-12'yi geçmiyor (dock arası hariç)
[ ] G5  Hairline'lar içerik kolonuna hizalı, tam genişlik değil
[ ] G6  Segmented control tek çerçeve, iç ayırıcı, boşluksuz
[ ] G7  Yarıçaplar --r-2 (2px)
[ ] G8  CTA kolon genişliğinde, 56px, dock içinde
[ ] G9  Hiçbir metin kırpılmıyor
[ ] G10 Display satırı ile CTA metni farklı
[ ] G11 html/body zemini --backdrop
[ ] G12 Dev indicator arayüzle çakışmıyor

GÖRSEL
[ ] 390×844'te taşma yok, yatay kaydırma yok
[ ] 1440×900'de çerçeve ortalanmış, backdrop görünüyor, çerçeve kenarı 1px
[ ] Çerçeve bir telefon MAKETİ gibi durmuyor (çentik/tuş/gölge yok)
[ ] Shell kaymıyor, yalnız sahne kayıyor
[ ] Sistem kaydırma çubuğu görünmüyor
[ ] UI metni seçilemiyor, transkript/rapor seçilebiliyor
[ ] iOS tap highlight yok
[ ] Her boşluk/yükseklik değeri 4'e bölünüyor
[ ] Retina'da hairline 0.5px
[ ] §4'teki 19 yasağın hiçbiri ihlal edilmiyor
[ ] §3'teki 12 invariant'ın hiçbiri ihlal edilmiyor
[ ] Kodda --max/--you dışında renkli hex literal YOK
[ ] Hiçbir öğede box-shadow yok (iz noktasının halkası hariç)
[ ] Hiçbir yerde border-radius > 4px yok (Toggle track hariç)
[ ] Ortalanan tek şey canlı iz
[ ] Her sayı mono + tabular-nums

DİL
[ ] Almanca metinde ß yok, hepsi ss
[ ] Almanca alıntılar „…" tırnaklı
[ ] Türkçe metinde text-transform: uppercase YOK
[ ] Almanca bloklar lang="de" ile işaretli
[ ] Uzun Almanca bileşik kelimeler 390px'te tireleniyor
[ ] Tarih/saat/sayı de-CH biçiminde (1'000, 30.07., 22:14)

DURUMLAR (§10'daki tabloya karşı)
[ ] Boş hali tanımlı ve uygulanmış
[ ] Yükleniyor hali — spinner DEĞİL, iz (§8.7)
[ ] Hata hali — özür dilemiyor, ne yapılacağını söylüyor
[ ] Çevrimdışı hali
[ ] Kota düşmüş hali
[ ] İlk kullanım hali
[ ] Kilitli/devre dışı hali — kilit ikonu yok

HAREKET
[ ] §11.1 tablosunda olmayan animasyon yok
[ ] Spring/bounce/elastic yok
[ ] prefers-reduced-motion'da iz kaymayı bırakıyor, nefes duruyor
[ ] Bağlantı sekansı 380ms, spinner yok

ERİŞİLEBİLİRLİK
[ ] --ink-faint metin olarak hiçbir yerde kullanılmamış
[ ] --sever metin rengi olarak kullanılmamış
[ ] Tab ile tam gezinti, focus görünür, tabindex pozitif yok
[ ] İz ve barlar role="img" + aria-label
[ ] Sayaçta aria-live yok
[ ] Dokunma hedefleri ≥44px, komşular ≥8px
[ ] 200% metin ölçeğinde çalışıyor

PERFORMANS
[ ] Grafik kütüphanesi import edilmemiş
[ ] Canvas 30 FPS'te kilitli, kare süresi <8ms
[ ] visibilitychange'de animasyon duruyor
[ ] Wake lock seans bitince bırakılıyor
[ ] Ana ekran JS <150KB

SÜREÇ
[ ] design-critic en az iki tur çalıştı, son turda kritik ihlal yok
[ ] a11y-perf-auditor çalıştı
[ ] DESIGN-NOTES.md güncellendi
```

---

## 22. Açık kararlar ve riskler

### 22.1 Karar verilecekler

| # | Karar | Öneri | Ne zaman |
|---|---|---|---|
| K1 | Uncut Sans satın alınacak mı | Instrument Sans ile başla. Ürün hayatına girerse Uncut al — `next/font/local`, tek değişken adı, başka hiçbir şey değişmez | Ay 2 |
| K2 | Bayrak SVG eklenecek mi | Hayır. Mono etiket (`ZÜRIDÜTSCH`) hem daha karakterli hem her platformda çalışıyor | Şimdi |
| K3 | Sesli işaretler varsayılan açık mı | Açık. Kullanıcı ekrana bakmıyor, bağlantı sesi gerçek bilgi taşıyor | Şimdi |
| K4 | Masaüstünde farklı düzen | Hayır. Tek kolon, ortalanmış. Bu bir telefon uygulaması | Şimdi |
| K5 | View Transitions API | Destekliyorsa kullan, yoksa CSS transform fallback (§11.2) | Faz 1 |
| K6 | İz verisi formatı | JSON, saniyede 10 örnek. Binary'ye ancak 40KB'ı aşarsa geç | Faz 2 |
| K7 | Çerçeve genişliği 402 mi 390 mı | 402 (iPhone 16 logical). 390 da olur; **tek bir değer seç ve tüm QA ekran görüntülerini onda al** | Şimdi |
| K8 | Etiket: `ZÜRIDÜTSCH` mi `SCHWEIZERDEUTSCH` mi | `ZÜRIDÜTSCH` — 16 karakter 370px kolonda iki etiketle sıkışıyor, ve Zürihlilerin kendi yazımı daha karakterli | Şimdi |
| K9 | Çerçeve masaüstünde kaydırılabilir mi | Hayır. Shell `overflow: hidden`, yalnız sahne kayar (§6.7.3) | Şimdi |

### 22.2 Riskler

| Risk | Etki | Azaltma |
|---|---|---|
| **İz gerçek sesle güzel durmaz** | Signature öğe çöker, tüm görsel dil dayanaksız kalır | §20.4'te ilk iş iz bileşeni. Kendi sesinle 5 dakika test et, `ampToPx` üssünü ve smoothing'i gerçek veriyle ayarla. Beğenmezsen ŞİMDİ öğren, altı ekran sonra değil |
| **15 dk canvas pili yakar** | Kullanıcı seansı kısaltır → ürünün amacı kaybolur | §8.5 sıkı uygula. Faz 1 çıkışında gerçek cihazda ölç. %8'i aşarsa FPS'i 20'ye indir |
| **Almanca uzun kelimeler layout'u bozar** | Rapor ve ayar ekranları kırılır | §7.2. Etiketleri kısa tut. En uzun gerçek stringlerle test et: `Vorstellungsgespräch`, `Standortbestimmung` |
| **iOS PWA push çalışmaz** | Proaktif mesaj özelliği ölür, en yüksek etkili engagement kaybolur | §10.1 adım 4 zorunlu. Gerçek iPhone'da Faz 1'de test et |
| **Türkçe uppercase bozuk render** | Amatör görünür | §7.3. Türkçe'de uppercase hiç kullanma |
| **Çerçeve "telefon maketi" gibi durur** | Ucuz, pazarlama görseli hissi | Çentik/tuş/gölge/perspektif YOK (§6.7.2). Sadece sınırlı yuvarlak dikdörtgen + 1px kenar. Şüphedeysen bir öğe çıkar |
| **İki renk kuralı zamanla erir** | Sistem bozulur, jenerik dashboard'a döner | Lint kuralı: hex literal yasağı. `design-critic` her turda kontrol eder |
| **Canlı ekrana gösterge eklenir** | D1 ihlali, ölçüm bozulur, güven gider | §13.1'deki gerekçe dosyada kalıcı. Talep gelirse cevap orada yazılı |

### 22.3 Bu spec'in bilinçli olarak yapmadıkları

```
✗ Aydınlık tema — gece kullanımı + wake lock + OLED. Karanlık zorunlu.
✗ Çoklu kolon masaüstü düzeni — telefon uygulaması.
✗ Max'ın görsel avatarı — sesi var, yüzü yok. Yüz vermek onu bir çizgi
  karakteri yapar ve arkadaş illüzyonunu bozar.
✗ Tema/renk kişiselleştirme — iki renk bilgi taşıyor, tercih değil.
✗ Onboarding turu / özellik tanıtımı — dört ekran yeter, gerisi kullanımla
  öğrenilir.
✗ Ayarlarda "gelişmiş" bölümü — her ayarın bir sebebi var, olmayan ayar
  eklenmez.
```

---

**Son not.**

Bu dosyada en çok yer kaplayan bölümler token'lar, bileşenler ve
denetimler. Ama ürünün görsel kimliğini belirleyen tek şey **iz**.

Kusursuz token'ları olan ama izi kötü çalışan bir uygulama: jenerik.
Kaba token'ları olan ama izi güzel çalışan bir uygulama: akılda kalır.

§8'e diğer tüm bölümlerin toplamı kadar özen göster.
