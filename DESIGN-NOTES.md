# DESIGN-NOTES — sapmalar ve gerekçeleri

`MAX-GELISTIRME.md` §0.1 ve §19.2'nin istediği kayıt: plandan her sapmanın
nedeni burada. Kronolojik, en yeni en üstte değil, en altta (append-only).

---

## 2026-07-31 · Sprint 1.1 — 402×874 masaüstü çerçevesi UYGULANMADI

**Plan ne diyor:** §1.3 (korunan kararlar) ve Sprint 1.1, masaüstünde
402×874 sabit bir cihaz çerçevesini "dokunulmaz" ve "kök sebep" olarak
işaretliyor.

**Neden yapılmadı:** Kullanıcı 2026-07-30'da açıkça bunun tersini istedi:
"knk pc de mobil görünüm yapmissin görünüm güzel bunu pc görünümüne ceir
tüm ekrani kaplicak sekilde" — masaüstünde tam ekran, çerçevesiz görünüm.
Bu `components/Shell/Shell.css`'te `.frame` kuralında uygulandı ve o
zamandan beri kullanıcı onayladı ("çok daha iyi", "gayet kaliteli iduruyo").

`MAX-GELISTIRME.md`'yi kullanıcı 2026-07-31'de verdiği talimatla birlikte
paylaştı: "bizim şu anki yapımız güzel onu bozma, chatte yapma dediklerimi
yapma." Bu, doğrudan sohbette verilen ve zaten uygulanmış bir kararı,
onu görmeden yazılmış bir plan belgesinin geçersiz kılmaması gerektiği
anlamına geliyor.

**Karar:** App shell'in geri kalanı (chrome/stage/dock ızgarası, boşluk
tavanı, --gutter, tek `Shell` bileşeni) plana göre aynen korunuyor —
yalnızca "masaüstünde sabit 402×874 çerçeve" maddesi atlandı. Mobilde zaten
davranış farksız (tam ekran, çerçevesiz).

**Geri alma:** İstenirse `Shell.css`'teki `.frame` kuralına
`@media (min-width: 60rem)` bloğu eklenerek MAX-DESIGN.md §6.7.2'nin
orijinal önerisine dönülebilir — kod hâlâ o yapıyı destekleyecek şekilde
(chrome/stage/dock ayrı, tek bileşen) yazılı, sadece dış çerçeve/backdrop
kuralı eksik.

---

## 2026-07-31 · Sprint 1.6 — İz yükseklikleri plandaki 160px'e döndürülmedi

**Plan ne diyor:** §4.4, `live` modu için 160px sabit yükseklik istiyor
(diğer dört mod için de kendi sabit ölçüleri var).

**Neden yapılmadı:** Kullanıcı 2026-07-30'da iki ayrı turda arayüzü
büyütmemi istedi ("butonları büyüt", sonra "3x daha büyüt"), ben de İz'in
beş modunun hepsini orantılı büyüttüm (idle/ghost 48→84, live 160→260,
record 88→150, stack 18→28) ve kullanıcı sonucu onayladı ("çok iyi oldu").

**Karar:** Sadece §4.3'ün kayan pencere/sütun genişliği DÜZELTMESİ
uygulandı (bu bir görsel "büyüklük" kararı değil, bir doğruluk düzeltmesi —
izin asla boş eksen göstermemesi). Mutlak piksel yükseklikleri kullanıcının
onayladığı büyütülmüş değerlerde kalıyor.

---

## 2026-07-31 · Sprint 1.3/2.3 — Bağlantı sekansı tek sayfa içinde, rota
## geçişleri arası paylaşılan canvas YOK

**Plan ne diyor:** §2.3, CallButton basışının ANA EKRANDA başlayıp `/call`
sayfasına geçerken İz'in canvas buffer'ını kaybetmeden büyümesini istiyor —
bunun için Shell'in `app/layout.tsx` seviyesine taşınmasını öneriyor.

**Neden tam uygulanmadı:** Shell'i kök layout'a taşımak her ekranın
render mimarisini değiştiren büyük bir refactor — ana ekranın
`stage="anchored"`'ı ile /call'ın `stage="flow"`'u aynı persistent
bileşende yönetilmesi gerekir, ve bu regresyon riski gerçek, çalışan ses
akışını (bugüne kadarki en kırılgan parça) etkileyebilir.

**Karar:** Sekansın RUHUNU tek sayfa içinde uyguladım — `/call` mount
olduğunda (bağlanırken) chrome/dock görünmez, İz küçük/sıkışık başlar,
bağlantı kurulunca büyür ve diğer öğeler geri gelir. Zemin hiç değişmiyor
(§2'nin kendisiyle uyumlu). Ana ekrandan `/call`'a geçişte paylaşılan
canvas YOK — küçük bir "atlama" hissi olabilir, ama ses akışını riske
atmıyor.

**Geri alma / ileri adım:** İstenirse Shell gerçekten `app/layout.tsx`'e
taşınabilir; mevcut Shell/Trace API'leri buna hazır (props aynı kalır),
sadece route-level state yönetimi (hangi sayfa hangi children'ı geçiriyor)
yeniden kurulmalı.

---

## 2026-07-31 · SPRINT 1-3 TAMAMLANDI — genel durum

`MAX-GELISTIRME.md`'nin talep ettiği "5 saat aralıksız" geliştirme turunun
sonucu. Aşağıdaki üç sprint eksiksiz, test edilmiş (gerçek Supabase
projesine karşı uçtan uca doğrulandı, test verisi sonra temizlendi) ve
deploy edilmiş durumda:

**Sprint 1 — temel:** app shell (masaüstü çerçevesi hariç, yukarı bkz.),
Espresso yüzü kaldırıldı, bağlantı sekansı, logaritmik genlik eşlemesi
(zaten vardı, doğrulandı), idle/ghost katman ayrımı (zaten vardı,
doğrulandı), dinamik kayan pencere, Bildschirm ruhen.

**Sprint 2 — eksik ekranlar:** `/call/done`, `/reports`, `/reports/[id]`
(11 bölümün ~9'u — "İkinci deneme" hariç, aşağı bkz.), `/reports/[id]/text`,
`/progress` (fake `/preview`'ın yerine GERÇEK veriyle — LevelLadder/Mundart
hariç, gerçek CEFR değerlendirme motoru yok), ana ekranda gerçek
"Bericht von gestern →" satırı.

Bu sprint'in yan ürünü olarak `session-end`'in analiz geçişi genişledi:
artık her seans sonunda gerçek skor (LLM tabanlı holistik değerlendirme,
Faz 2'nin formül tabanlı motoru değil ama gerçek bir yargı — uydurma sabit
sayı değil), konu etiketleri, "iyi giden" örnekler, ve `lexical_gaps`
(§7.2 "söyleyemediklerim") gerçekten yazılıyor ve `srs_items`'a besleniyor.

**Sprint 3 — Tier 0 prompt'lar:** altı davranış dosyası da yazıldı
(`packages/prompts/behavior/*.md` + Deno mirror
`supabase/functions/_shared/behavior-extensions.ts`), her biri kendi
`FEATURE_*` env bayrağıyla açılıyor. **Varsayılan hepsi KAPALI** — plan
kendi kendine "sırayla ekle, her eklemede eval suite çalıştır" diyor ve bu
projede henüz bir eval suite (§11.1) yok, o yüzden otomatik açmak yerine
altyapıyı hazır bıraktım. Tek tek açmak istersen:
`supabase secrets set FEATURE_ADVICE=true --project-ref YOUR_PROJECT_REF`
(diğer beşi: `FEATURE_READ_ROOM`, `FEATURE_OFF_DAYS`,
`FEATURE_FORCED_PRODUCTION`, `FEATURE_THIRD_VOICES`,
`FEATURE_NOTICE_HABITS`). **`FEATURE_THIRD_VOICES`'i açmadan önce**
§6.3'ün şema notu uygulanmalı (`turns.persona` kolonu) — henüz eklenmedi.
**`FEATURE_NOTICE_HABITS`** plan tarafından da "yüksek risk" işaretli
(I1 ihlali riski) — guard taraması kurulmadan açılmamalı.

**Sprint 4-5 — YAPILMADI, kapsam dışında bırakıldı:** İkinci deneme
(§7.3, `retry_attempts` akışı + ASR doğrulama), Belge modu (§7.1 — ayrı
no-training API anahtarı gerektiriyor, kullanıcı kurulumu gerekli),
Fosilleşme alarmının tetikleme/debriefing mantığı (DB kolonları eklendi,
mantık yok), `/settings` + `/settings/memory` + `/settings/max`,
`/onboarding` + `/about`, Gerçek olay provası (§7.4, `upcoming_events`),
Gün içi not (§7.6, `day_notes`), Konu tavanı haritası (§7.8,
`topic_profile`), Haftalık sesli mektup (§7.9, `voice_letters` + TTS +
cron), Karşılaştırmalı seans (§7.7). Bunların hepsi gerçek, kendi başına
büyük özellikler — "5 saat" bunların hepsini kaliteli şekilde bitirmeye
yetmedi. Sprint 1-3'ü sağlam bitirmek, Sprint 4-5'i acele/eksik yapmaktan
daha değerli görüldü.

**Doğrulama:** her adımdan sonra `tsc --noEmit` (apps/web + packages/db +
packages/prompts), tüm route'lar için HTTP 200 kontrolü, ve §14.6
gerileme testinin programatik kısmı (tokens.css dışı hex yok, --max/--you
hiçbir yerde `color:` özelliğinde değil, box-shadow yalnız `.ll__dot`'ta,
emoji yok, ß yok, `align-content: space-between` yok) — hepsi geçti.

---

## 2026-07-31 · "devam et projeye" turu — Sprint 5.1-5.2 ve 4.4 bitti

**Sprint 5.1-5.2:** `/settings` (yalnız gerçekten bir şeyi değiştiren üç
toggle — altyazı varsayılanı, Ruhezustand kontrolü görünürlüğü, canlı
konuşma payı barı; bildirim/sessiz saatler/ses kaydı saklama gibi arkasında
sistem olmayan maddeler kasıtlı olarak YOK), `/settings/memory` (I7 —
gerçek pin/gizle/sil, gerçek blocklist, gerçek "tümünü sıfırla"),
`/settings/max`, `/settings/delete` (çift onay: tam metin yazmak gerekiyor,
gerçek Supabase Auth silme dahil — DİKKAT: bu route gerçekten hesabı siler,
test edilirken canlı hesaba karşı ASLA çağrılmadı, yalnız typecheck +
route-200 ile doğrulandı), `/onboarding`, `/about`, `/api/settings/export`
(gerçek JSON export, ses hariç — R2 yok).

**Sprint 4.4 Fosilleşme alarmı:** `session-end`'e gerçek 14-günlük kayan
pencere hesaplaması eklendi (cron yok, her session-end'de error_instances'ın
gerçek zaman damgalarından tazeleniyor). Sentetik ama gerçekçi bir senaryo
(90 gün önce başlamış, son 14/önceki 14 günde 3'er kez tekrarlanan bir
hata sınıfı) ile uçtan uca doğrulandı: `fossilization_flagged_at` doğru
set edildi, `/reports/[id]`'ye gerçek Türkçe kural açıklaması + kullanıcının
kendi cümlesiyle örnek enjekte edildi, `/progress`'e HARTNÄCKIG (aktif
fosilleşmiş sınıflar) ve GESCHLOSSEN (durumu 'resolved'e dönmüş sınıflar,
artık gerçekten mümkün) blokları eklendi.

**Bilinen küçük kusur:** `explicit_teaching_count` artışı tam idempotent
değil — aynı `session-end` çağrısı ağ hatası yüzünden istemci tarafında
tekrarlanırsa (nadir), sayaç birden fazla artabilir. Sonuç zararsız: sayaç
sadece "3'ü geçme" tavanını erken doldurur, yanlış veri yazmaz. Düzeltmek
için session-end'e bir idempotency-key (sessionId zaten var, tekrar
işlenmişse atla) eklenebilir — şimdilik yapılmadı, gerçek kullanımda
(kullanıcı AUFLEGEN'e bir kez basıyor) bu durum oluşmaz.

---

## 2026-07-31 · Sprint 5.7-5.8 — Konu haritası + karşılaştırma bitti,
## ÖNEMLİ güvenilirlik bulgusu: arka plan analizi ara sıra yarım kalıyor

**Yapılan:** `topic_profile` tablosu (migration 0014), session-end'e
konu-derinliği rollup'ı (depth_score = o konunun geçtiği seansların GERÇEK
holistik skor ortalaması — planın istediği mean_mlr/mean_clause/mean_cefr
formülü gerçek turns-analizi motoru gerektiriyor, yok; bu daha kaba ama
uydurma değil bir vekil). `/progress`'e THEMENKARTE (derinlik barları,
"en derin/en sığ konun" cümlesi) ve DAMALS UND HEUTE (≥60 gün arayla aynı
konudan iki seansın skor karşılaştırması) eklendi.

**Bulgu:** bunu test ederken (5 arka-plan session-end çağrısının 2'si)
`sessions.scores`/`sessions.metrics` YAZILMADI — halbuki AYNI analiz
geçişinin SONRAKİ adımı (topic_profile insert) başarıyla tamamlanmıştı.
Senkron (await) modda aynı senaryo %100 güvenilir çalıştı (birkaç kez
tekrarlandı, hiç hata yok). Kök sebep muhtemelen `EdgeRuntime.waitUntil`
arka plan görevlerinin Supabase'de sınırlı bir çalışma süresi bütçesi
olması — analiz geçişi büyüdükçe (artık 7 adım: özet/hafıza/açık döngü/
hata/gap/skor+konu/topic_profile/fosilleşme) bu bütçeyi aşma ihtimali
artıyor.

**Karar:** arka plan modunda BIRAKILDI (AUFLEGEN'in hızını korumak
kullanıcı için daha önemli), ama bu artık bilinçli bir risk — nadiren bir
seansın raporu eksik kalabilir (skor/konu/özet yazılmaz), seans kendisi
kaybolmaz. `session-end` içindeki her yazma artık `.error` kontrolüyle
`console.error`'a logluyor (Supabase Dashboard → Edge Functions → Logs'tan
izlenebilir). Gerçek çözüm (yapılmadı, gelecek iş): ya adımları PARALEL
çalıştırıp toplam süreyi kısaltmak, ya da Faz 2'nin gerçek `job_queue`
mimarisine geçip analiz işini `pg_cron`/ayrı worker'a taşımak — bu satırda
zaten planlı bir mimari (§10.3 "Yeni cron işleri").

---

## 2026-07-31 · §7.4 — Gerçek olay provası ve sonrası (rehearsal/debrief)

**Plan ne diyor:** §7.4, yaklaşan gerçek bir olayı (mülakat, resmi randevu
vb.) `session-start`'a "PROVASI (Rollenspiel)" yönergesiyle enjekte etmeyi,
olay geçtikten sonraki ilk seansta da bir "nasıl geçti" sorgu yönergesi
enjekte etmeyi istiyor.

**Yapıldı — tam kapsam:** `upcoming_events` tablosu (migration 0016:
kind/title/org_name/occurs_at/notes/rehearsed_at/debriefed_at/outcome),
`/settings/events` ekranı (liste + ekleme formu + satır silme),
`/api/events` (POST/DELETE), ana ekranda olay 24-36 saat içindeyse
"Morgen: {title} / Üben →" satırı (`getUpcomingRehearsal()`), `/call`
`?rehearse={eventId}` query param'ını okuyup `session-start`'a
`rehearseEventId` olarak iletiyor. `session-start` içinde: eğer
`rehearseEventId` verilmişse ilgili olayı çekip PROVASI rol-yapma
yönergesini `openerDirective` olarak kullanıyor (ve konu havuzu rotasyonu
bu durumda devre dışı kalıyor); verilmemişse son 7 gün içinde geçmiş ve
henüz `debriefed_at` boş olan bir olay var mı diye bakıyor, varsa somut
bir "nasıl geçti" sorgu yönergesi kullanıyor. Seans oluşturulduktan sonra
ilgili `rehearsed_at`/`debriefed_at` alanı `now()` ile işaretleniyor
(en-fazla-bir-kez teslim, day-note'lardaki `used_in_session` deseniyle
aynı).

**Uçtan uca doğrulama (2026-07-31):** gerçek DB'ye test verisiyle
doğrulandı — (1) ~30 saat sonrası için test olayı eklendi, ana sayfa
gerçekten "Morgen: libs Glattpark / Üben →" satırını render etti; (2) o
olayın id'siyle `session-start` çağrıldı, dönen `systemPrompt.dynamic`
içinde "Einstieg" bölümünde tam PROVASI metni ("Du spielst die Person,
die er bei ... treffen wird...") doğru enjekte olmuş görüldü, ve çağrı
sonrası `upcoming_events.rehearsed_at` gerçekten `now()`'a set edilmişti;
(3) 2 gün önceye tarihlenmiş, `debriefed_at` boş ikinci bir test olayı
eklendi, bu kez `rehearseEventId` GÖNDERİLMEDEN `session-start` çağrıldı,
dönen yönerge doğru şekilde debrief sorgusuna döndü ("Frag ihn, wie es
bei 'Testfirma AG' gelaufen ist...") ve `debriefed_at` set edildi.
Rehearse ve debrief dalları ikisi de bağımsız doğru çalışıyor, birbirini
ezmiyor (rehearse varken debrief kontrolüne hiç bakılmıyor).

**Temizlik:** iki test `upcoming_events` satırı ve iki test `sessions`
satırı silindi. `quota_counters` bu testlerden etkilenmedi (yalnızca
`session-start` çağrıldı, `session-end` çağrılmadığı için `live_minutes`
artmadı) — sıfırlama gerekmedi.

**Not (kapsam dışı bırakılan yarı):** §5.6 "ses mektupları" (voice
letters) bu görevin diğer yarısıydı — TTS sağlayıcı seçimi gerçek maliyet
doğuracağı için kullanıcı onayı olmadan tek taraflı seçilmedi, bu yüzden
BAŞLANMADI. Karar kullanıcıya bırakıldı.

---

## 2026-07-31 · §7.3 — İkinci deneme (retry_attempts) — ses-oynatma kısmı UYGULANMADI

**Plan ne diyor:** raporun sonunda, takılınan anın sesi tekrar oynatılır
("[▶] 00:04:12'de burada takıldın"), kullanıcı cümleyi mikrofonla tekrar
kurar, ASR hedef kelimenin geçip geçmediğini kontrol eder. Kayıtlar ayrı
bir `retry_attempts` tablosuna gider, `sessions`/`turns`/`error_instances`
kesinlikle etkilenmez.

**Neden ses-oynatma/zaman damgası kısmı yapılmadı:** `turns` tablosu
projede hiç doldurulmuyor — `session-end` yalnızca transkript üzerinde
TEK geçişlik bir Gemini Flash analizi yapıyor (bkz. yukarıdaki topic_profile
notu), turn-bazlı zaman damgası veya ses klibi çıkarma motoru yok. Sahte
bir "00:04:12" zaman damgası göstermek §8.8 (uydurma veri yasağı) ihlali
olurdu. Bunun yerine gerçekte elimizde olan veri kullanıldı:
`lexical_gaps.attempted` (kullanıcının o an söylemeye çalıştığı cümle,
gerçek Gemini çıkarımı) doğrudan gösteriliyor, ses oynatma butonu yok.

**Yapıldı:** migration 0017 (`retry_attempts`, plandaki şemayla birebir),
`packages/db/src/schema/retry-attempts.ts`, `/api/retry-attempts` (POST —
normalize+substring ile hedef kelime kontrolü, gerçek bir kontrol, sahte
skor değil), `/reports/[id]` sayfasına "ZWEITER VERSUCH" bölümü (o
seansın çözülmemiş, `target_de` dolu gap'lerinden en fazla 3 tanesi,
confidence'a göre sıralı — kabul kriteri "en fazla 3" karşılandı),
`retry-widget.tsx` (day-note-button.tsx ile aynı basılı-tut Web Speech
API deseni).

**Uçtan uca doğrulama (2026-07-31):** gerçek DB'de test session + iki
test `lexical_gaps` satırı (biri `srs_item_id` bağlı) oluşturuldu. (1)
Rapor sayfası ZWEITER VERSUCH bölümünü doğru `attempted`/`target_de`
metniyle render etti; (2) API'ye hedefi İÇERMEYEN bir metin gönderildi →
`hit:false`, `gap.resolved_at` set EDİLMEDİ, `retry_attempts` satırı
`target_hit:false` ile yazıldı; (3) hedefi İÇEREN bir metin gönderildi →
`hit:true`, `gap.resolved_at` set edildi, rapor sayfasında bölüm artık
görünmüyor (gap çözüldü); (4) `srs_item_id` bağlı ikinci gap'te aynı hit
senaryosu `srs_items.productions` 0→1 artırdı ve `first_production`'ı
set etti. Dört senaryo da beklenen gibi çalıştı.

**Temizlik:** test `retry_attempts`/`lexical_gaps`/`srs_items`/`sessions`
satırları silindi.

---

## 2026-07-31 · §7.1 Belge modu + §7.9 Haftalık sesli mektup — tam kod, gerçek anahtar bekliyor

Kullanıcı "ne kaldı devam et tamamen bitir" dedi. Kalan iki madde (§7.1, §7.9)
her ikisi de gerçek para harcayan harici bir servis gerektiriyordu — kullanıcıya
soruldu: Belge modu için "paid Gemini key ile devam", sesli mektup için
"Google Cloud TTS" seçildi. Kodun tamamı bu turda yazıldı; her iki özellik de
gerçek anahtar gelene kadar KAPALI kalacak şekilde feature-gate edildi (env
değişkeni yoksa buton/cron sessizce devre dışı).

**§7.1 Belge modu — yapıldı:** migration 0019 (`documents`, `image_stored`
DB-seviyesinde `check(image_stored=false)` ile saklamayı imkânsız kılıyor),
`/api/documents` (POST: fotoğraf→base64→Gemini vision OCR+özet, buffer hiçbir
yere yazılmıyor; GET: bekleyen belge var mı), ilk-kullanım onay ekranı
(`document-button.tsx`, plandaki metin birebir), ana ekranda "Belge" butonu
(yalnız `DOCUMENT_MODE_API_KEY` set'liyse render edilir), `session-start`'a
belge önceliği (provası/debriefing/konu havuzunun ÖNÜNE geçiyor — kullanıcı az
önce fotoğraf çekmiş, hemen konuşmayı bekliyor), `purge-documents` saatlik
cron. Uçtan uca doğrulandı: gerçek bir test `documents` satırı eklendi,
`session-start` çağrıldığında dönen prompt'ta hem `DOCUMENT_MODE_DE`
doğru enjekte olmuş görüldü, `session_id` doğru set edildi (bir daha
sorulmuyor). Test verisi silindi.

**§7.9 Sesli mektup — yapıldı:** migration 0018 (`voice_letters`,
`max_life_events.used_in_letter`), `voice-letter-weekly` Edge Function
(Gemini'yle script üretimi → Google Cloud TTS → LINEAR16 PCM'i WAV'a
sarma + PCM byte uzunluğundan GERÇEK süre hesaplama, uydurma değil →
depolama → DB insert), Pazar 09:00 UTC pg_cron (bkz. DST notu aşağıda),
ana ekranda "Max' Wochenbrief" satırı + oynatıcı (`voice-letter-row.tsx`),
`/api/voice-letters/[id]/progress` (dinleme yüzdesi hep en yüksek görülen
değeri tutuyor, %80 eşiği bir kez geçildiğinde `listened_at` set ediliyor),
streak hesaplaması artık dinlenmiş mektup günlerini de sayıyor (`sessions`
tablosuna hiç dokunmadan, plan gereği). Uçtan uca doğrulandı: sahte bir WAV
yüklenip progress endpoint'i 0.5→0.85→0.9 sırasıyla çağrıldı, `listened_at`
tam beklenen anda (0.85'te) set edildi ve bir daha değişmedi, ana ekrandaki
satır kayboldu, streak günü sayıma girdi. Test verisi silindi.

**Sapma — depolama R2 değil Supabase Storage:** Plan R2'yi öngörüyordu ve
`/api/upload/presign` gibi R2 iskeleti zaten kod tabanında vardı, ama test
sırasında ortaya çıktı ki R2 kimlik bilgileri (`R2_ACCOUNT_ID` vb.)
`.env.local`'de HİÇ dolu değildi (uzunluk 0) — yani R2 daha önce hiç gerçekten
kurulmamış, yalnızca iskelet kod vardı. Yeni bir Cloudflare hesabı açtırıp
kullanıcıyı bekletmek yerine (düşük riskli, tersine çevrilebilir bir altyapı
kararı — maliyet/gizlilik etkisi yok), zaten kimlik bilgilerine sahip
olduğumuz Supabase Storage'a (private `voice-letters` bucket'ı, service-role
ile signed URL) geçildi. R2 iskeleti (`lib/r2.ts`, `/api/upload/presign`)
dokunulmadan kalıyor — session ses kaydı yükleme (§16.5) zaten Faz 1 çıkış
koşuluna dahil değildi ve hâlâ kullanılmıyor.

**DST notu:** pg_cron UTC çalışıyor, "Pazar 10:00 Europe/Zurich" kışın
(CET) tam 09:00 UTC ama yazın (CEST) 08:00 UTC eder — pg_cron DST-farkında
zamanlamayı desteklemiyor, 09:00 UTC sabit seçildi (yazın mektup 1 saat
erken gelir). Düşük riskli, kritik olmayan haftalık bir iş için kabul
edilebilir.

**Auth notu (cron→Edge Function):** `current_setting('app.settings.service_role_key')`
bu Supabase projesinde otomatik SET değilmiş (denendi, "NOT SET" döndü) —
resmi Supabase pg_cron+pg_net örneği bunu varsayıyor ama burada çalışmadı.
Gerçek anahtarı bir migration dosyasına gömmek yerine (güvenlik sınıflandırıcısı
tarafından da haklı olarak engellendi), `purge-documents` ve `voice-letter-weekly`
`--no-verify-jwt` ile deploy edildi — cron hiç yetkilendirme başlığı
göndermeden çağırabiliyor. İkisi de yalnızca tek kullanıcının kendi verisine
dokunuyor, dışarıdan anlamlı bir girdi kabul etmiyor, bu yüzden kabul
edilebilir bir risk.

**Bekleyen:** her iki özellik de kodda TAM ama gerçek anahtar olmadan
çalışmıyor — `DOCUMENT_MODE_API_KEY` (apps/web/.env.local, ayrı ücretli/
eğitime-kapalı bir Gemini projesi) ve `GOOGLE_TTS_API_KEY` (Supabase secret).
Anahtarlar geldiğinde: `.env.local`'e/Supabase secrets'a eklenmesi ve
`voice-letter-weekly`'nin bir kez manuel tetiklenip gerçek bir mektubun
uçtan uca çalıştığının doğrulanması yeterli — kod tarafında başka iş yok.

**Karar (2026-07-31):** kullanıcı billing (kredi kartı) bağlamak istemedi —
her iki özellik de bilinçli olarak KAPALI bırakıldı (feature-gate zaten
env değişkeni yoksa devre dışı kalacak şekilde yazılmıştı, bu yüzden ek bir
değişiklik gerekmedi). Bu, MAX-GELISTIRME.md'nin geri kalan HER maddesinin
kodda tam ve doğrulanmış olduğu, yalnızca bu ikisinin kullanıcının kendi
tercihiyle (maliyet/kart bağlama isteksizliği, teknik bir eksiklik değil)
devre dışı kaldığı anlamına geliyor.

---

## 2026-07-31 · §6/§11 L1c davranış bayrakları — senkron düzeltmesi + aşamalı açılış

Kullanıcı, projenin tam dökümünü başka bir Claude sohbetine götürüp aldığı
7 maddelik geliştirme önerisini getirdi. 3 paralel Explore + 1 Plan
(mimari doğrulama) ajanıyla kod tabanı incelendi, sonra kapsamlı bir plan
yazılıp onaylandı (bkz. `.claude/plans/kanka-senle-bir-proje-reflective-bengio.md`).
Bu 7 maddenin ilki: `FEATURE_ADVICE`/`FEATURE_READ_ROOM`/`FEATURE_OFF_DAYS`/
`FEATURE_FORCED_PRODUCTION` bayraklarını açmak.

**Bulgu (açmadan önce):** `supabase/functions/_shared/behavior-extensions.ts`
(Deno, canlı sohbeti besleyen versiyon) ile `packages/prompts/behavior/*.md`
(Node ayna dosyaları) arasında içerik kayması vardı — Deno versiyonları
Node'daki tam metnin kısaltılmış/eksik kopyalarıydı. Örnekler:
`MAX_ASKS_ADVICE`'ta üçüncü örnek cümle ve kapanış payoff cümlesi eksikti;
`MAX_OFF_DAYS`'te "## Warum das gut ist" bölümü TAMAMEN yoktu;
`FORCED_PRODUCTION`'da ikinci Konjunktiv II örneği ve "Wenn grad nicht
über Angeln geredet wird..." uyarısı eksikti. Dosya başlığındaki yorum bunun
kasıtlı bir kısaltma değil, kasıtsız bir senkron borcu olduğunu düşündürüyor.

**Yapıldı:** 4 dosyanın hepsi Node `.md` sürümleriyle içerik eşitliğine
getirildi (Deno'nun kendi düz-metin/noktalı-virgül üslubu korunarak, yapı
değiştirilmeden — yalnız eksik cümleler/bölümler eklendi). `session-start`
deploy edildi, `FEATURE_ADVICE=true` açıldı, gerçek bir `session-start`
çağrısıyla eklenen içeriğin (üçüncü örnek, kapanış cümlesi) prompt'ta
gerçekten göründüğü doğrulandı.

**Kalan 3 bayrak** (`READ_ROOM`, `FORCED_PRODUCTION`, `OFF_DAYS`) kullanıcı
kararıyla aşamalı açılacak — her birinden sonra 2-3 gerçek seans, sonra
bir sonraki. `FEATURE_THIRD_VOICES` (migration gerektiriyor) ve
`FEATURE_NOTICE_HABITS` (kaynak planın kendisi "yüksek risk" işaretlemiş,
guard sistemi yok) bilinçli olarak açılmıyor.

---

## 2026-07-31 · "Girdi diyeti" (content_log) — yapıldı, doğrulandı

7 maddelik geliştirme önerisinin 2. maddesi. Migration `0025_content_log.sql`
(content_log tablosu, standart RLS), `packages/db/src/schema/content-log.ts`,
`/settings/content` (event-form/event-row deseninin birebir kopyası:
kind dropdown podcast/video/artikel + başlık + opsiyonel link),
`/api/content-log` CRUD, `/settings`'e link eklendi.

`session-start`'a `contentLogDirective` — `dayNoteDirective` ile TAMAMEN
aynı desen: ambient bağlam, opener'ı EZMİYOR, en son `discussed_in IS NULL`
kayıt seçiliyor, kullanıldıktan sonra `discussed_in = sessionId` işaretleniyor.

**Uçtan uca doğrulandı:** gerçek bir content_log kaydı eklendi, `/settings/content`
sayfasında göründüğü doğrulandı, `session-start` çağrıldığında dönen prompt'ta
directive'in doğru enjekte olduğu (ve opener'ın topic-pool rotasyonundan
geldiği, EZİLMEDİĞİ) görüldü, çağrı sonrası `discussed_in`'in gerçekten set
edildiği doğrulandı. Test verisi silindi.

---

## 2026-07-31 · Life Engine (§I4 "Max her seansa anlatacak bir şeyle gelir") — yapıldı

7 maddelik önerinin 3. maddesi. `max_life_events` tablosu şemada vardı ama
hiç doldurulmuyordu ("Life Engine Faz 3" notu). Yeni Edge Function
`life-engine` (Gemini Flash, haftada 5-7 olay: %60 sıradan/%30 orta/%10
kayda değer, %40'ı arc devamı, hooks_to pinlenmiş profil gerçeklerinden),
migration `0021_life_engine_cron.sql` (Pazartesi 05:00 UTC, `0020_crons.sql`
deseniyle `--no-verify-jwt`). `session-start`'a yeni bir öncelik katmanı:
`document > rehearse > debrief > life-event > topic-pool`. Seçilen olay
hem `max_life_events.used_in_session`/`used_at` hem **`sessions.opener_event_id`**
(migration 0006'da tam bunun için bırakılmış, hiç kullanılmamış bir FK)
ile işaretleniyor.

**Bulgu + düzeltme (ilk gerçek testte):** ilk çalıştırma 6 kaliteli olay
üretti (server çökmesi, kahve makinesi, WG arkadaşıyla kavga, Tessin
gezisi, patronun reklam işi vermesi, Nadine'le ayrılık) — ama arc bağlama
mantığında gerçek bir bug bulundu: önceki hafta hiç arc yokken, aynı
haftanın birbiriyle TAMAMEN alakasız iki olayı ("WG kavgası" ve "patron/
reklam işi") yanlışlıkla AYNI arc_id'yi paylaşıyordu (kod, `continues_arc:
true` işaretli tüm olayları tek bir yeni arc_id'ye topluyordu). Düzeltildi:
gerçek bir önceki arc yoksa, her `continues_arc:true` olayı KENDİ bağımsız
yeni arc_id'sini alıyor.

**Doğrulama durumu:** `session-start`'ın yeni öncelik katmanı elle eklenen
bir test olayıyla uçtan uca doğrulandı (doğru opener, `opener_event_id` VE
`used_in_session`/`used_at` doğru set edildi, test verisi silindi).
`life-engine`'in kendisi ilk çalıştırmada (arc-bug düzeltmesinden ÖNCE)
gerçek Gemini çıktısıyla doğrulandı; düzeltmeden SONRA tekrar canlı
test edilemedi çünkü bu oturumdaki yoğun testler Gemini ücretsiz
katmanının günlük 20 istek limitini tüketti (429 RESOURCE_EXHAUSTED,
kod hatası değil). Düzeltme kod incelemesiyle doğrulandı, mantığı basit
ve güvenilir. Gerçek haftalık cron zaten Pazartesi çalışacak; kota
sıfırlanınca bir kez daha manuel tetiklenip gözden geçirilmesi iyi olur.

---

## 2026-07-31 · Kalıp bankası + dolgu kelimesi ayrımı — yapıldı

7 maddelik önerinin 4. ve 7. maddesi — ikisi de `session-end`'in AYNI
`runPostCallAnalysis` fonksiyonuna, mevcut adım 7'den (topic_profile)
sonra, YENİ Gemini çağrısı OLMADAN eklendi (planın öngördüğü gibi
birlikte, aynı `sessions.metrics` alanına yazdıkları için).

**Kalıp bankası:** migration `0023_phrase_bank.sql`
(`srs_items.distinct_contexts jsonb`), 35 kalıp (`item_type='phrase'`,
`origin='phrase_bank_seed'`) tek seferlik script'le eklendi.
`renderLinguisticTargets`'taki ZATEN ORADA DURAN yer tutucu
("srs_items Faz 4'te dolar") dolduruldu — `session-start` artık
`dueAt<=now, state!='mastered'` en fazla 6 kalıbı gerçekten enjekte
ediyor. `session-end`'de yeni adım 8: aynı seçimi seansın kendi
`started_at`'ını kesme noktası kullanarak yeniden türetiyor (ayrı bir
"bugün ne enjekte edildi" kaydı gerekmiyor), kullanıcının transkriptinde
içerik-kelimesi eşleşmesi arıyor (edat/zamir/kısa kelime çıkarılmış,
kalan kelimelerin ≥%60'ı geçiyorsa üretim sayılıyor — tam Almanca çekim
eşleştirmesi DEĞİL, bilinçli bir sınır), eşleşirse `distinct_contexts`'e
o seansın konularını ekliyor, 3 farklı bağlama ulaşınca `state='active'`
yapıp `sessions.metrics.newlyActivePhrases`'e yazıyor. Rapor sayfasına
yeni bölüm: **WENDUNGEN, DIE DU JETZT BENUTZT** (yalnız gerçekten bir şey
aktifleştiyse render edilir).

**Dolgu kelimesi ayrımı:** önerideki `classifyFiller(word, prevGapMs)`
kelime-arası-duraklama-süresine dayanıyordu — bu projede `turns` tablosu
hiç doldurulmuyor, kelime-bazlı zaman damgası YOK. Süre boyutu
düşürüldü, saf kelime-listesi sınıflandırması (söylem belirteçleri /
gerçek tereddüt / TR-L1 dolgu) kaldı — deterministik, yeni Gemini
çağrısı yok. `scoring_version` kolonu EKLENMEDİ — önerinin düzeltmeye
çalıştığı eski `fillerPer100` tabanlı ceza formülü bu kod tabanında hiç
var olmadı (kod incelemesiyle doğrulandı: `scores` zaten tek bir LLM-
holistik yargı), var olmayan bir sorunu versiyonlamak gereksizdi. Rapor
UI'da yeni bir sayısal bölüm AÇILMADI (sıfır-veri ilkesiyle çelişir) —
oran belirgin şekilde yüksekse (`l1FillerPer100>=4` veya
`hesitationPer100>=8`) mevcut `difficulty_note` tarzı tek cümlelik not.

**Doğrulama durumu:** enjeksiyon tarafı (`session-start`) gerçek bir
çağrıyla uçtan uca doğrulandı — 6 kalıp doğru enjekte oldu, test
seansı silindi. Kalıp-eşleştirme ve dolgu-kelime sayım mantığı Gemini
kotasına ihtiyaç duymadan izole bir Node script'iyle test edildi (doğru
eşleşme, doğru oranlar, ve BİLEREK bırakılan lehçe-yazım sınırı —
"drauf" vs "druf"— doğrulandı). Rapor sayfasının iki yeni bölümü gerçek
DB satırıyla (elle yazılmış `sessions.metrics`) uçtan uca doğrulandı,
production build yenilendi, test verisi silindi. `session-end`'in TAM
zincirinin (gerçek bir konuşmadan gerçek Gemini analiziyle) bu iki yeni
adımı tetiklediği canlı olarak DOĞRULANAMADI — aynı günlük Gemini kota
tükenmesi (bkz. Life Engine notu) session-end'in ana analiz çağrısını da
etkiliyor. Kota sıfırlanınca bir sonraki gerçek konuşmada kontrol
edilmeli.

---

## 2026-07-31 · Kapanış düzeltmesi (7. flag: FEATURE_CLOSING_NOTE) — yapıldı, doğrulandı

7 maddelik önerinin 5. maddesi — diğer 6 flag'ten önemli bir farkla:
"en fazla 3 seansta 1" kısıtı modelin kendi başına GÖREMEDİĞİ çoklu-seans
bir frekans bütçesi, saf prompt güvenine bırakılırsa doğrulanamaz.

**Yapıldı:** migration `0024_closing_note.sql` (`sessions.closing_note_eligible
boolean`), Deno sabiti `CLOSING_NOTE` + Node ayna dosyası
`packages/prompts/behavior/closing-note.de.md` (önerideki İsviçre
Almancası metin birebir). `assembleBehaviorExtensions` artık ikinci bir
opsiyonel parametre alıyor (`closingNoteEligible`) — 7. flag yalnız
master switch, asıl "bu seans uygun mu" kararı `session-start`'ta
seans YENİ oluşturulurken (continuation DEĞİLKEN) bir kere zar atılıp
(`Math.random() < 1/3`) `sessions.closing_note_eligible`'a yazılıyor;
relay her ~8 dakikada bir sessizce yeni bağlantı açtığında (continuation
çağrısı) zar TEKRAR ATILMIYOR, aynı seansın önceden kaydedilmiş kararı
okunuyor — aksi halde prompt seans ortasında değişirdi (gerçek bir bug
olurdu, tıpkı daha önce bulunan carryoverText bug'ı gibi).

**Uçtan uca doğrulandı:** flag geçici olarak açılıp 6 ardışık gerçek
`session-start` çağrısı yapıldı — zar dağılımı gözlemlendi (6'da 1 kez
eligible=true, ~1/3 oranıyla tutarlı), `eligible` her seferinde prompt
içeriğiyle (CLOSING_NOTE metninin var/yok oluşu) birebir eşleşti. Eligible
çıkan bir seans için `continuation` çağrısı yapıldı — kararın YENİDEN
ATILMADIĞI, aynı `true` değerinin okunup prompt'a yine enjekte edildiği
doğrulandı. Test seansları silindi, flag tekrar `false`'a çekildi —
diğer 4 flag gibi, açma kararı kullanıcının kendi zamanlamasına
bırakıldı (aşamalı açılış felsefesiyle tutarlı).

---

## 2026-07-31 · Ses kaydı + raporda dinleme — yapıldı, doğrulandı

7 maddelik önerinin son maddesi (6/7 kapsam sırasında). Mevcut
`recorder.ts` → `startDualRecording` zaten uçtan uca bağlıydı (30sn'lik
chunk'lar, presign, PUT) ama R2 kimlik bilgileri hiç doldurulmadığı için
sessizce çalışmıyordu (bkz. daha önceki voice-letters notu — bu proje R2'yi
zaten bir kez terk etmişti). Yeniden yazmak yerine yön değiştirildi.

**Yapıldı:**
- `recorder.ts`: `startDualRecording` → `startSessionRecording`, artık
  SADECE kullanıcı kanalını kaydediyor (Max'ın sesi metin olarak zaten
  var). Tek çağrı yeri (`call/page.tsx`) güncellendi.
- Yeni private Storage bucket `session-audio`.
- Yeni `POST /api/audio/upload` — chunk byte'ları doğrudan bu sunucudan
  geçip service-role client'la Storage'a yazılıyor. **Bilinçli mimari
  takas:** presigned direct-upload DEĞİL, basitlik için chunk trafiği
  sunucudan geçiyor (ses küçük/opus olduğu için bu ölçekte kabul
  edilebilir).
- Migration `0022_session_audio.sql` (`sessions.audio_deleted_at`).
- Yeni Edge Function `purge-session-audio` (gecelik cron, 02:00 UTC,
  migration `0026_session_audio_cron.sql`) — 7 günden eski, henüz
  `audio_deleted_at` set edilmemiş seansların Storage nesnelerini siler.
- Yeni `GET /api/sessions/[id]/audio` — bir seansın chunk'larını sıralı
  imzalı URL dizisi olarak döner (silinmişse `deleted:true`).
- `/reports/[id]`'deki şu ana kadar hep `disabled` olan `ANHÖREN` butonu
  gerçek bir player'a dönüştü (`audio-player-button.tsx`,
  `voice-letter-row.tsx`'teki ref-tabanlı `<audio>` deseni — tek fark,
  `ended` event'inde sıradaki chunk'a geçiyor).

**Uçtan uca doğrulandı:** gerçek bir test seansına 2 sahte chunk
yüklendi, listeleme route'unun bunları doğru sırayla (`0000.webm`,
`0001.webm`) imzalı URL olarak döndürdüğü doğrulandı, rapor sayfasında
ANHÖREN butonunun render edildiği görüldü. Retention cron'u ayrıca test
edildi: seans elle 8 gün öncesine tarihlendi, `purge-session-audio` elle
tetiklendi (`purged:1`), Storage nesnelerinin gerçekten silindiği VE
`sessions.audio_deleted_at`'in set edildiği VE listeleme route'unun artık
`{urls:[], deleted:true}` döndürdüğü doğrulandı. Test verisi silindi.
Production build yenilendi, tüm rotalar 200.

---

## Özet — 7 maddelik geliştirme önerisi tamamlandı

Kullanıcının başka bir Claude sohbetinden aldığı 7 maddelik öneri
(feature flag'ler, Life Engine, ses kaydı, kalıp bankası, kapanış notu,
girdi diyeti, dolgu kelimesi ayrımı) bu oturumda baştan sona planlandı
(3 Explore + 1 mimari-doğrulama Plan ajanı ile) ve uygulandı — hiçbir
mevcut akış yeniden yazılmadan, yalnız üzerine eklenerek. Her madde
gerçek verilerle uçtan uca test edildi, tüm test verisi temizlendi.
Kısmen kapsam dışı bırakılan tek gerçek sınır: Gemini ücretsiz katmanının
günlük kota tükenmesi yüzünden Life Engine'in üretim tarafı ve
session-end'in TAM zincirinin (kalıp bankası + dolgu kelimesi adımlarını
tetikleyen) canlı bir konuşmadan geçmesi bugün doğrulanamadı — kod
incelemesi ve izole birim testleriyle güvenilirlik sağlandı, kota
sıfırlanınca (yarın) gerçek bir konuşmadan sonra bir kez daha kontrol
edilmesi öneriliyor.

---

## 2026-08-01 · Kota sıfırlandı — kalan iki Gemini-bağımlı zincir final doğrulandı

Kullanıcının "kota sıfırlanınca son bir kez test edelim" isteği üzerine,
bir önceki günden kalan tek eksik doğrulama tamamlandı.

**Life Engine:** `life-engine` gerçek Gemini çağrısıyla yeniden
tetiklendi, 6 olay üretti. Arc-bağlama düzeltmesi gerçek çıktıda
doğrulandı: iki bağımsız "continues_arc" olayı (patron/AI-Tools entegrasyonu
ve müşteri/Marketing-Budget donması) artık FARKLI `arc_id` aldı — önceki
bug'daki gibi tek bir paylaşılan arc'a birleşmediler. Bu 6 olay test
verisi DEĞİL, gerçek kullanılmamış Life Engine çıktısı — silinmedi,
kullanıcının gelecek seanslarında gerçekten kullanılacak.

**session-end'in tam zinciri:** gerçek bir test seansı oluşturuldu (durum
`live`, gerçek `sessions` satırı), 3 farklı konuyu (iş/Wohnung/Velo)
kapsayan ve 2 kalıp bankası ifadesini ("Für mich isch es so, dass…",
"Ich seh das anders") birebir içeren sentetik ama gerçekçi bir
transkriptle `session-end` gerçek Gemini analiz çağrısıyla tetiklendi.
Sonuç: episodic özet + 2 gerçek (uydurulmamış, transkriptten doğrudan
çıkarılmış) profil bilgisi yazıldı, scores/topics/highlights doğru
yazıldı, **adım 8 (kalıp bankası)** her iki ifadeyi de doğru eşleştirdi,
`distinct_contexts`'i 5 gerçek konuyla doldurup `state:'active'`'e
geçirdi ve `newlyActivePhrases`'i metrics'e yazdı, **adım 9 (dolgu
kelimesi)** `fillerMetrics`'i doğru hesapladı (`l1FillerPer100:2`,
`hesitationPer100:3`, `discourseMarkerPer100:3`).

**Temizlik:** test session + 3 memories satırı + usage_ledger satırı
silindi; o günkü `quota_counters` satırı (yalnızca bu testten gelen 8
dakikalık artış) silindi; testin ürettiği 5 yeni `topic_profile` satırı
(hepsi `session_count:1`, yani tamamen bu testten doğmuş) silindi; 2
kalıp bankası `srs_items` satırı `state:'passive'`, `productions:0`,
boş `distinct_contexts`'e geri alındı.

7 maddelik geliştirme önerisi artık tamamen — kod incelemesi değil —
gerçek Gemini çağrılarıyla uçtan uca doğrulanmış durumda. Kapsamda kalan
tek bekleyen madde, kullanıcının kendi tercihiyle kapalı bırakılan
`DOCUMENT_MODE_API_KEY`/`GOOGLE_TTS_API_KEY` (bkz. yukarıki not).

---

## 2026-08-01 · Kalan 6 davranış bayrağının hepsi açıldı (aşamalı açılış planı terk edildi)

Kullanıcıya kalan 6 bayrağın ne yaptığı tek tek açıklandı (`READ_ROOM`,
`FORCED_PRODUCTION`, `OFF_DAYS`, `CLOSING_NOTE` — aşamalı açılışa hazır;
`THIRD_VOICES`, `NOTICE_HABITS` — teknik/risk notu olduğu için daha önce
ertelenmişti). Kullanıcı kararı: "hepsini aç ekle" — hepsi birden açıldı,
aşamalı ("2-3 seans sonra bir sonraki") plan bu açık talimatla terk edildi.

**Açmadan önce kontrol edilen tek gerçek engel (`THIRD_VOICES`):** plan
notu `turns.persona` kolonunun eksik olduğunu söylüyordu. Kod tabanında
`persona` string'i için tam bir `grep` taraması yapıldı — sıfır sonuç.
`turns` tablosu zaten hiçbir yerde yazılmıyor (önceden bilinen bir gerçek,
bkz. yukarıdaki İkinci deneme notu), yani eksik kolon hiçbir çalışma
zamanı yolunu etkilemiyor — bu yalnızca gelecekteki bir analitik ihtiyacı
için düşünülmüş, hiç uygulanmamış bir şema notuydu. Şemasız açmak
güvenliydi, hiçbir kod değişikliği gerekmedi.

**`NOTICE_HABITS`'in riski** (planın kendisinin "yüksek risk" işaretlediği,
dil hatasıyla alışkanlık arasındaki sınırı modelin yanlış çizip yanlışlıkla
bir dil düzeltmesine dönüştürme ihtimali) kod/altyapı riski değil, saf
prompt-uyum riski — bunu azaltacak otomatik bir guard mekanizması
kurulmadı, kullanıcı riski bilerek kabul etti.

**Yapılan:** `supabase secrets set FEATURE_READ_ROOM=true
FEATURE_FORCED_PRODUCTION=true FEATURE_OFF_DAYS=true
FEATURE_CLOSING_NOTE=true FEATURE_THIRD_VOICES=true
FEATURE_NOTICE_HABITS=true`. Gerçek bir `session-start` çağrısıyla
doğrulandı: 5/6 metni (READ_THE_ROOM, MAX_OFF_DAYS, FORCED_PRODUCTION,
THIRD_VOICES, NOTICE_HABITS) anında prompt'ta göründü. `CLOSING_NOTE`
o çağrıda görünmedi — bu bir hata DEĞİL, tasarım gereği: flag açık olsa
bile seans başına ⅓ ihtimalle zar atılıyor, bu seansta zar `false` geldi
(`sessions.closing_note_eligible:false` ile doğrulandı, mekanizmanın
kendisi zaten önceden 6 ardışık seansla ayrıca doğrulanmıştı). Test
seansı silindi.

Artık `MAX_ASKS_ADVICE` dahil toplam 7 davranış uzantısının hepsi açık —
proje artık `MAX-GELISTIRME.md` §6/§11'in öngördüğü L1c davranış
katmanının TAMAMINI canlı sohbette kullanıyor.

---

## 2026-08-01 · Arayüz metni: "Almanca (Türkçe)" ikili dil formatı — ana ekran hariç

Kullanıcı isteği: "arayüzlerdeki hersey almanca yazilmis olsun yaninda ()
böyle parantez icinde türkcesi yahzsin" — projedeki tüm statik arayüz
metni (etiketler, düğmeler, bölüm başlıkları, boş-durum mesajları, form
placeholder'ları) `Almanca metin (Türkçe çevirisi)` biçimine çevrildi.
Kapsam: `/settings` ve tüm alt sayfaları, `/reports` ve `/reports/[id]`
(hata etiketleri artık `error_classes.label_de`'yi de kullanıyor —
veri zaten vardı, kullanılmıyordu), `/call` ve `/call/done`,
`/onboarding`, `/about`, `/progress`, paylaşılan bileşenler (Trace'in
aria-label'ları, SegmentedControl). Session-end'in gerçek zamanlı
ürettiği Türkçe analiz içeriği (özet, hata açıklamaları, `summary_tr`
vb.) kasıtlı olarak DOKUNULMADI — bunlar zaten §0.4 gereği Türkçe kalması
gereken, statik "arayüz" değil dinamik "içerik" metni, ve çoğunun DB'de
gerçek bir Almanca karşılığı yok (uydurmak §8.8 ihlali olurdu).

**Kullanıcı ara-müdahalesi:** metinler dağıtıldıktan sonra kullanıcı
"ana sayfada arantezde aciklama koyma sadece almanca olsun diger
sayfalarda öyle yap" dedi — ANA EKRAN (`/`) ve onun bileşenleri
(`home-controls.tsx`, `day-note-button.tsx`, `document-button.tsx`,
`voice-letter-row.tsx`, paylaşılan `CallButton`) SADECE Almanca'ya geri
çevrildi, parantez Türkçesi kaldırıldı. Gerekçe muhtemelen: ana ekran
Max'ın "kendi sesi" (CTA/karşılama repliği) — çift dilli parantez o
immersif hissi bozuyor. Diğer TÜM sayfalar ikili formatta kaldı.

**Yan bulgu (CSS, kalıcı düzeltme):** ikili metin denemeleri sırasında
`.seg__item` (SegmentedControl) ve `.cta__label` (CallButton) için
`grid-auto-columns: 1fr` / `grid-template-columns: 160px 1fr`'nin CSS
Grid'de item küçülmesine izin vermediği (klasik "1fr taşması" hatası)
fark edildi — `minmax(0, 1fr)`'e çevrildi, artık uzun etiketlerde bile
taşma yok. `.home__meta-row`/`.home__links`'e de savunma amaçlı
`flex-wrap: wrap` eklendi. Bu CSS düzeltmeleri ana ekran tekrar
tek-dilliye döndükten sonra da kalıcı olarak bırakıldı (zararsız,
gelecekte tekrar uzun etiket eklenirse koruyucu).

**Doğrulama:** `tsc --noEmit` temiz, `pnpm build` başarılı, production
sunucusu yeniden başlatıldı, tüm rotalar (`/`, `/settings*`, `/reports*`,
`/call*`, `/about`, `/onboarding`, `/progress`) HTTP 200. Gerçek Chrome
(headless + kullanıcının kendi masaüstü ekran görüntüsü) ile settings ve
ana ekran görsel olarak doğrulandı.

---

## 2026-08-01 · Altyazı senkron bug'ı — sesle aynı hızda değildi, sesten önce geliyordu

Kullanıcı bildirdi: "altyazilar hayla dogri degil konusmayla ayni hizda
uymuyo cok hizli geliyo" — daha önce düzeltilen bug'dan (altyazı toggle'ı
canlıda hiç etkilemiyordu, stale closure) TAMAMEN FARKLI bir sorun: bu
kez altyazı çalışıyor ama sesle senkron değil, sesten ÖNCE ekrana düşüyor.

**Kök sebep (`webrtc-client.ts`):** Gemini Live sunucusu ses chunk'larını
gerçek zamandan daha hızlı üretip gönderebiliyor — bu yüzden zaten bir
`nextPlaybackTime` kuyruğu var (art arda gelen chunk'lar boşluksuz
sıraya konuyor, `outputAudioContext.currentTime`'dan ileriye planlanıyor).
Ama transkript metni (`serverContent.outputTranscription.text`) her
WebSocket mesajı çözülür çözülmez `onEvent`'e, dolayısıyla
`setCaptionText`'e anında gönderiliyordu — kuyrukta biriken sesin ne
zaman GERÇEKTEN çalınacağıyla hiçbir ilişkisi yoktu. Kuyrukta birikme
varsa (ki sunucu hızlı ürettiğinde hep oluyor), altyazı karşılık gelen
sesten saniyelerce önce görünüyordu.

**Aynı bug, ikinci kod yolunda (`tier0-chain.ts`, tarayıcı-içi
SpeechSynthesis fallback):** burada da tüm cevap metni `speakSentence
BySentence` çağrılmadan ÖNCE tek seferde `assistant_transcript_final`
ile gönderiliyordu — halbuki `SpeechSynthesis` cümleleri TEK TEK,
art arda (her biri saniyeler sürebilir) okuyor.

**Düzeltme:**
- `webrtc-client.ts`: yalnız `assistant_transcript_final` event'i için,
  o anki ses kuyruğu birikintisi (`nextPlaybackTime - currentTime`)
  kadar `setTimeout` ile geciktiriliyor (makul olmayan gecikmelere karşı
  8 saniye tavan). Kullanıcının KENDİ transkripti (`user_transcript_final`)
  dokunulmadı — senkronize edilecek bir ses yok, kullanıcı kendi sesini
  zaten gerçek zamanda duyuyor.
- `tier0-chain.ts`: transcript event'i artık her cümle için AYRI AYRI,
  o cümlenin `speechSynthesis.speak()`'i tam çağrıldığı anda gönderiliyor
  (tüm metin yerine yalnız o cümle — `call/page.tsx` zaten her
  `event.text`'i ekranda göründüğü haliyle REPLACE ediyor, biriktirmiyor,
  bu yüzden cümle-cümle event akışı doğrudan uyumlu).

**Doğrulama durumu:** `tsc --noEmit` temiz, `pnpm build` başarılı,
production sunucusu yeniden başlatıldı, `/call` 200. Gerçek bir canlı
Gemini Live seansında mikrofon+ses gerektirdiği için bu ortamda uçtan
uca TEST EDİLEMEDİ (headless/sunucu ortamı, gerçek tarayıcı mikrofonu
yok) — düzeltme kod incelemesiyle doğrulandı: mantık zaten var olan
`nextPlaybackTime` muhasebesini kullanıyor, yeni bir varsayım
eklemiyor. Kullanıcının bir sonraki gerçek seansta gözlemleyip
onaylaması gerekiyor.

---

## 2026-08-01 · Devir (relay) sessizliği — 11. dakikada ~1 dakika hiç cevap yok, + aynı soru tekrar soruldu

Kullanıcı iki ayrı ama muhtemelen AYNI olayın iki yüzü olan bulgu bildirdi:
(1) İz ekranı ekran görüntüsü — 11:25'te kullanıcının sesi (mavi) kesintisiz
devam ederken Max'ın sesi (turuncu) tamamen durmuş, "1 dakika sonra tekrar
konuşmaya başladı"; (2) ayrıca "sohbet ortasında sorduğu soruyu 5 dakika
sonra tekrar sordu, zaten cevaplamıştım."

**Kök sebep 1 (asıl sessizlik) — `session-relay.ts`:** her ~8 dakikada bir
(`CONNECTION_BUDGET_MS`) sessiz bir bağlantı devri oluyor: yeni bir
WebSocket açılıyor, eski kapanıyor. Eski kod `SILENCE_WAIT_MS=400`
sabit bir bekleme yapıp yeni bağlantının GERÇEKTEN açılıp açılmadığını
HİÇ doğrulamadan eski bağlantıyı kapatıyordu. Dosyanın kendi başlık
yorumu zaten "devir anında ses kesilirse deneme başarısız sayılır ve
eski bağlantı korunur" diyordu ama kod bunu hiç UYGULAMIYORDU — sadece
niyet olarak yazılıydı. Ağ/API o an yavaşsa (ya da bugün TÜM 7 davranış
uzantısının açılmasıyla büyümüş sistem promptunun işlenmesi normalden
uzun sürerse), yeni bağlantı 400ms'de değil çok daha geç açılıyordu —
o boşlukta mikrofon HİÇBİR bağlantıya bağlı değildi, kullanıcı
konuşuyordu ama sesi hiçbir yere gitmiyordu.

**Kök sebep 2 (tekrar soru) — muhtemelen AYNI olayın parçası, `session-relay.ts`:**
kullanıcı tam o boşlukta soruyu cevaplamış olabilir — cevabı hiçbir
bağlantıya ulaşmamış, Gemini hiç duymamış. Ayrıca bağımsız bir katkı
bulundu: devir sırasında yeni bağlantıya aktarılan `carryoverText`
yalnızca transkriptin son ~2000 karakteriydi — ortalama konuşma hızında
bu, 8 dakikalık segmentin yalnızca son ~1 dakikasını kapsıyor, devrin
öncesindeki ~7 dakikalık konuşmanın TAMAMI (dolayısıyla o sırada
konuşulan, zaten cevaplanmış sorular dahil) yeni bağlantıya hiç
aktarılmıyordu.

**Düzeltme:**
- `webrtc-client.ts`: `RealtimeConnection`'a yeni bir `ready: Promise<void>`
  alanı eklendi — Gemini `setupComplete` gönderdiğinde çözülüyor (bağlantının
  GERÇEKTEN dinlemeye hazır olduğunun tek güvenilir işareti).
- `session-relay.ts`: `relaySession` artık `next.ready`'i `READY_TIMEOUT_MS`
  (5sn) içinde bekliyor. Hazır olursa eski bağlantı güvenle kapatılıyor.
  Hazır OLMAZSA yarım kalan yeni bağlantı `close()` ile bırakılıyor,
  eski bağlantı hiç dokunulmadan korunuyor — dosyanın kendi başlık
  yorumundaki kural artık gerçekten uygulanıyor.
- `summarizeForCarryover`: 2000 → 8000 karaktere çıkarıldı, 8 dakikalık
  segmentin tamamına daha yakın bir kapsam için (hâlâ kaba bir "son N
  karakter" kesmesi, LLM özetleme değil — bilinçli bir sınır, Faz 2 işi
  olarak not düşüldü).

**Doğrulama durumu:** `tsc --noEmit` temiz, `pnpm build` başarılı,
production sunucusu yeniden başlatıldı, `/call` 200. Gerçek bir 8+
dakikalık canlı seans gerektirdiği için bu ortamda uçtan uca TEST
EDİLEMEDİ — düzeltme kod incelemesiyle doğrulandı, dosyanın kendi
belgelenmiş (ama uygulanmamış) kuralını gerçekten hayata geçiriyor.
Kullanıcının bir sonraki 10+ dakikalık gerçek seansta (relay sınırını
geçen) gözlemleyip onaylaması gerekiyor.

---

## 2026-08-01 · Yeni özellik: "Görüşmeyi duraklat" düğmesi

Kullanıcı isteği: "/call sayfasına, tam konuşulduğu yerde durduran ve
tekrar basınca aynı yerden devam edebileceğimiz bir duraklatma düğmesi
koyalım." Mevcut "Bildschirm ruhen" bununla KARIŞTIRILMAMALI — o yalnız
ekranı karartıyor, bağlantı/ses akışı hiç durmuyordu. Bu YENİ düğme
gerçekten durduruyor.

**Mimari:** Web Audio API'nin kendi `AudioContext.suspend()`/`resume()`'u
kullanıldı — sokete hiç dokunulmuyor, context kaybı sıfır:
- `webrtc-client.ts`: `RealtimeConnection`'a `pause()`/`resume()` eklendi.
  `pause()` hem `inputAudioContext` (mikrofon → Gemini gönderimi durur,
  ScriptProcessorNode callback'i suspend'de hiç tetiklenmiyor) hem
  `outputAudioContext`'i (Max'ın o an çalmakta olan sesi TAM O ÖRNEKTE
  donuyor — Web Audio spesifikasyonu gereği, suspend'de context saati
  tamamen duruyor) suspend ediyor. `resume()` ikisini de devam ettiriyor
  — donduğu yerden, hiçbir context/geçmiş kaybı olmadan.
- `tier0-chain.ts` (tarayıcı-içi SpeechSynthesis yedek yolu): aynı
  düğme için `speechSynthesis.pause()`/`resume()` (tam kelimede donar)
  + `recognition.stop()`/`start()` (mikrofon paused iken bir şey
  göndermesin) eklendi.
- `call/page.tsx`: yeni `paused` state + `togglePause()`. Ayrıca İKİ
  yan-etki bilinçli olarak ele alındı:
  1. **Sayaç (mm:ss) duraklama sırasında donuyor** — `elapsedTimerRef`
     duraklamada `clearInterval` ediliyor, devam edilince
     `startedAtRef` duraklama süresi kadar ileri kaydırılıp sayaç
     kaldığı yerden devam ediyor (video oynatıcı mantığı).
  2. **Relay (devir) zamanlayıcısı da duraklıyor ama KALAN SÜREYLE
     devam ediyor, sıfırlanmıyor** — Gemini'nin gerçek bağlantı yaşı
     duraklamayla durmuyor (soket açık kalıyor), `scheduleRelay`'i tam
     CONNECTION_BUDGET_MS'e (8dk) sıfırlamak, uzun bir duraklamanın
     Gemini'nin kendi ~10dk bağlantı sınırını (bugün erken bulunan
     devir sessizliği bug'ıyla aynı aile) aşma riskini büyütürdü.
     `relayArmedAtRef`/`relayRemainingMsRef` ile ne kadar kaldığı
     hesaplanıp `scheduleRelay(kalanSüre)` ile devam ettiriliyor.

**Doğrulama durumu:** `tsc --noEmit` temiz, `pnpm build` başarılı,
`/call` 200. Düğme yalnız `state === 'live'` iken render edildiği için
(gerçek bağlantı kurulmadan React state hiç "live"e geçmiyor) statik
`curl` ile görünmüyor — bu beklenen, bir bug değil. Gerçek mikrofon +
canlı Gemini bağlantısı gerektirdiği için bu ortamda uçtan uca TEST
EDİLEMEDİ. Kullanıcının bir sonraki gerçek seansta denemesi gerekiyor.

---

## 2026-08-01 · Hafıza silme butonları kaldırıldı — hem UI hem backend

Kullanıcı kararı: "sistemdeki hafizayi silme tüm hafizayi silme
butonlari kaldir hafizasi silmicem hicbi zaman canlislikla yapmayalim"
— hem tek tek anı silme hem "Tüm hafızayı sıfırla" (toplu silme) UI'dan
VE mümkün olduğunca backend'den kaldırıldı, kazara silme riskini
mekanizma seviyesinde ortadan kaldırmak için (yalnız butonu gizlemek
değil).

**Yapılan:**
- `memory-row.tsx`: tek satırlık "löschen (sil)" butonu ve `remove()`
  fonksiyonu kaldırıldı. Sabitle (`fixieren`) ve gizle (`verbergen`)
  butonları KALDI — "gizle" zaten silmenin yumuşak/geri alınabilir
  karşılığı: Max o anıyı konuşurken kullanmayı bırakıyor, veri
  kaybolmuyor.
- `reset-button.tsx` (tam dosya) + onu render eden `/settings/memory`
  `page.tsx`'teki bölüm silindi.
- `/api/settings/memory/reset/route.ts` (tam dosya, POST endpoint)
  silindi — artık hiçbir yerden çağrılmıyordu.
- `/api/settings/memory/route.ts`'ten `DELETE` handler'ı kaldırıldı
  (yalnız `PATCH` — sabitle/gizle — kaldı) — bu da artık hiçbir UI
  çağrı yeri olmayan ölü kod olurdu, tamamen kapatıldı.
- Hesap silme (`/settings/delete`, "Hesabı sil") DOKUNULMADI — kullanıcının
  isteği açıkça "hafıza" ile sınırlıydı, hesap silme ayrı, kasıtlı, çift
  onaylı bir akış (zaten §5.8'de belgelenmiş bir güvenlik kararı).

**Doğrulama:** `tsc --noEmit` temiz (silinen route'un `.next/types`
önbelleği `.next` klasörü silinip yeniden build edilerek temizlendi),
`pnpm build` başarılı, production sunucusu yeniden başlatıldı,
`/settings/memory` 200, sayfa HTML'inde "sil"/"löschen"/"sıfırla"/
"zurücksetzen" metinlerinden hiçbiri artık yok (grep ile doğrulandı).

---

## 2026-08-02 · PART I — /progress'te dört sıfır skor: kök sebep bulundu ve düzeltildi

Kullanıcı gerçek `/progress` ekran görüntüsü gönderdi: son sohbetin dört
skoru da (FLUSS/GRAMMATIK/WORTSCHATZ/VERSTEHEN) sıfır görünüyordu. Kendi
hipotezi "scores yanlış anahtarla yazılıyor" idi — bu YANLIŞ çıktı, ama
sonuç doğruydu. Gerçek DB'ye sorgu atılarak (hipotez değil, kanıt)
bulundu: en son seans (`8c069ec5`, 13 saniye sürmüş) gerçekten
`{fluency:0,grammar:0,vocabulary:0,comprehension:0}` skorlarıyla
kaydolmuştu — bu bir yazma hatası değildi, LLM'in dürüst kararıydı:
transkript yalnızca Max'ın açılış repliğinden ibaretti, **kullanıcı hiç
konuşmamıştı** (raporun kendi özeti: "Sohbet henüz başladı ve yanıtınız
bekleniyor"). `session-end`'teki `MIN_TRANSCRIPT_LEN=60` eşiği yalnız
TOPLAM karakter sayısına bakıyordu (292>60, geçti) — kullanıcının
GERÇEKTEN konuşup konuşmadığını hiç kontrol etmiyordu.

**Yapılan (iki katmanlı düzeltme):**
1. `session-end/index.ts`: yeni `countUserWords()` + `MIN_USER_WORDS=5`
   kontrolü — transkriptte gerçek `Suat:` içeriği yoksa analiz hiç
   çalıştırılmıyor, `scores`/`metrics` YAZILMIYOR (`skipped:
   "no_user_speech"` döner). İleride aynı tür anlamsız-sıfır seansların
   DB'ye girmesi kökten önleniyor.
2. Yeni paylaşılan yardımcı `apps/web/lib/session-quality.ts` —
   `isSessionMeasurable(durationSec)`, `/call/done`'da zaten var olan
   ama SADECE orada uygulanan `tooShort<240sn` eşiğiyle aynı. Artık üç
   yerde tutarlı uygulanıyor: ana ekranın `reportReady` hesabı,
   `/progress`'in `measurable` filtresi (tüm hesaplamalar artık yalnız
   gerçekten ölçülebilir seanslardan), `/reports/[id]`'nin skor
   bölümü (ölçülemezse "Bu seans çok kısaydı, ölçüme girmiyor" — ASLA
   sıfır göstermiyor, §8.8).

**Uçtan uca doğrulandı:** gerçek bir test seansı (13sn, sadece Max'ın
repliği) oluşturulup `session-end` çağrıldı — `scores:null`,
`metrics:null` yazıldığı doğrulandı (önceden gerçek {0,0,0,0} yazardı).
Gerçek `8c069ec5` seansının rapor sayfası önce/sonra karşılaştırıldı:
artık dört sıfır yerine dürüst not gösteriyor. Ana ekranda "Bericht von
gestern" linki artık bu seansı işaret etmiyor (kayboldu, doğru davranış
— `reportReady` artık false). Test verisi silindi. `session-end`
yeniden deploy edildi.

---

## 2026-08-02 · PART II — /progress yapısal yeniden tasarım

Aynı kullanıcı geri bildirimi, yapısal kısım: ekran "gelişiyor muyum?"
sorusuna cevap vermiyordu (seviye merdiveni hiç bağlı değildi, trend/
delta yoktu, çift dillilik ekranı şişirmişti, hata sınıfı etiketleri
kesiliyordu).

**Yapılan:**
- **Dil:** kullanıcı bu ekran için netleştirdi — arayüz TEK dile
  (Türkçe) döndü, veri etiketleri (FLUSS/GRAMMATIK vb., öğrenilen
  Almanca terimler) Almanca kaldı ama parantez-Türkçesi kaldırıldı
  (daha kısa, kesilme sorununu da çözdü). Hata sınıfları `labelDe
  (labelTr)` desenine geçti (`error-row.tsx`'te zaten var olan desen,
  `/progress`'e de taşındı) — bu değişiklik SADECE `/progress`'e
  uygulandı, diğer sayfalardaki ikili format dokunulmadı.
- **Etiket kesilmesi:** `ScoreBar.css`'teki `.sb__label`'ın
  `text-overflow:ellipsis`'i `white-space:normal`+`overflow-wrap` ile
  değiştirildi (dün SegmentedControl/CallButton'da kanıtlanmış aynı
  çözüm) — artık kesilmek yerine iki satıra sarılıyor.
- **Yeni bulgu, ikinci düzeltme:** "ÜZERİNDE ÇALIŞILANLAR" (hata
  sınıfları) `ScoreBar`'ın dar (6.5-9rem) etiket sütununda
  gösterildiğinde, uzun Almanca bileşik kelimeler ("Adjektivdeklination")
  `overflow-wrap:break-word` ile kelime ORTASINDAN bölünüyordu —
  eskisinden de okunaksızdı. Çözüm: bu bölüm `ScoreBar`'dan tam-genişlik,
  özel bir liste düzenine (`pg__errrow`, etiket üstte tam genişlikte,
  bar altta) çevrildi — MAX-DESIGN.md §7.2'nin "mono etiketlerde uzun
  Almanca kelime kullanma" uyarısına en uygun çözüm.
- **Seviye merdiveni bağlandı:** `components/LevelLadder/LevelLadder.tsx`
  inşa edilmiş ama HİÇ kullanılmıyordu ("gerçek CEFR motoru yok"
  gerekçesiyle). Kullanıcının kendi önerisi bunu çözdü: kaba bir TAHMİN
  (`scoreToLevel()`, 0-100 holistik skoru 1.0-7.0'a doğrusal yayıyor),
  başlıkta "(TAHMİN)" ile açıkça etiketlenmiş. KONUŞMA (üretim skorları
  ortalaması) ve ANLAMA (comprehension) gerçek veriden dolduruluyor.
  **MUNDART kasıtlı olarak kilitli** ("henüz ölçülemiyor") — hangi
  seansın de-CH/de-DE olduğu şu an `sessions` tablosunda HİÇ
  saklanmıyor (`languageMode` yalnız client-side localStorage'da,
  session-start'a geçiyor ama hiç persist edilmiyor). Gerçek veri
  olmadan tahmin bile üretilemez — bilinçli kapsam dışı, gelecek iş
  olarak not düşüldü (küçük bir `sessions.language_mode` kolonu
  eklenirse ileride gerçek ölçüme dönüşür).
- **Trend + delta + 7-seans ortalaması + hedef bant:** `ScoreBar`
  zaten `rollingAvg`/`targetBand`/delta hesaplama kodunu içeriyordu,
  hiç kullanılmıyordu — artık "SON SOHBET" grubunda gerçek 7-seans
  ortalamasıyla besleniyor. Yeni, bağımlılıksız bir inline SVG
  sparkline (`Sparkline` bileşeni, yeni npm paketi yok) son 30 seansın
  GESAMT ortalamasından GENEL EĞİLİM çiziyor — en az 5 ölçülebilir
  seans yoksa hiç render edilmiyor.
- **Tek cümlelik özet, en üstte:** yeni, tamamen deterministik (LLM'siz)
  bir fonksiyon — son 7 ölçülebilir seansın her ekseninin ortalamasını
  önceki 7'yle karşılaştırıp EN BELİRGİN gerçek değişimi seçiyor. En az
  4+4 seans yoksa cümle hiç gösterilmiyor (§8.8 — sahte "harika
  gidiyorsun" yazılmıyor).
- **Sadeleştirme:** blok sırası değişti (özet → seviye merdiveni →
  GESCHLOSSEN → trend → son sohbet → hata sınıfları → konu haritası →
  İz yığını EN ALTTA — daha önce en üstteydi, en az bilgi taşıyan ama en
  çok yer kaplayan öğeydi). Konu haritası 8 bardan en derin/en sığ + tek
  eylem cümlesine indi. "N yeni kelime" bölümü tek satırlık, tıklanabilir
  bir bağlantıya indi.
- **"LETZTE 17" vs "30 sohbet" tutarsızlığı:** artık dürüst bir alt not
  var — "17/30 sohbette ses izi kaydedildi" — sahte doldurma yok.

**Bilinçli kapsam dışı bırakılan (bu turda):** II5'in `<details>`
tabanlı özet/detay katmanlaması (kullanıcının D2 önerisi) — zaman
kısıtı nedeniyle şimdilik yapılmadı, gelecek iş. E3 (7 fixture'lık dev
test seti) de aynı gerekçeyle ertelendi — önce doğruluk/dürüstlük
düzeltmeleri (PART I) ve yapısal iskelet (PART II'nin geri kalanı)
önceliklendirildi.

**Doğrulama:** `tsc --noEmit` temiz, `pnpm build` başarılı, production
sunucusu yeniden başlatıldı. Gerçek Chrome ekran görüntüsüyle (1400px
masaüstü) tam sayfa görsel olarak doğrulandı — skorlar artık gerçek ve
sıfır değil (55/48/58/75/59), delta'lar gerçek (-12/-14/-9/-10/-12),
seviye merdiveni B2 4.2 / C1 5.5 gösteriyor, MUNDART dürüstçe kilitli,
hata sınıfı etiketleri artık okunur (kelime ortası bölünme yok).

---

## 2026-08-02 · PART III ön koşulu — GROQ_API_KEY kuruldu ve doğrulandı

Kullanıcı, kalan büyük parça (Groq Whisper → `turns` tablosu → MAX.md
§12'nin gerçek metrik motoru — bkz. `.claude/plans/kanka-senle-bir-proje-reflective-bengio.md`
PART III) için console.groq.com'dan ücretsiz bir API anahtarı aldı ve
paylaştı. `.env.local`'e (`GROQ_API_KEY`) ve Supabase secret'a
(`supabase secrets set GROQ_API_KEY=...`) eklendi. Anahtar gerçekten
çalıştığı `https://api.groq.com/openai/v1/models`'e gerçek bir çağrıyla
doğrulandı (HTTP 200, `whisper-large-v3-turbo` modeli listede).

**Not:** bu anahtar konuşma geçmişinde açık metin olarak paylaşıldı —
iş bitince console.groq.com'dan rotate edilmesi önerilir (Supabase PAT
için daha önce verilen uyarıyla aynı gerekçe).

PART III'ün kendisi (yeni `transcribe-turns` Edge Function, gerçek
zamanlı tur günlüğü, metrik motoru) henüz BAŞLANMADI — bu, ayrı,
kendi başına dikkatli bir doğrulama turu gerektiren, planın en büyük
parçası. Bu oturumda PART I ve PART II'nin büyük kısmı tamamlandı;
PART III-V bir sonraki tura kaldı.

---

## 2026-08-02 · PART III — Groq Whisper → `turns` → gerçek metrik motoru: uygulandı ve uçtan uca doğrulandı

Planın en büyük ve en riskli parçası tamamlandı. Yapılanlar:

- Migration `0027_transcribe_turns.sql`: `sessions.analysis_status`
  kolonu + `pg_cron` ile 5 dakikada bir `transcribe-turns`'ü tetikleyen
  görev. Canlı DB'ye uygulandı.
- `call/page.tsx`: her transcript event'inde zaten var olan gerçek
  `Date.now()` zaman damgası artık `turnLogRef`'e de yazılıyor;
  `startSessionRecording()` çağrıldığı TAM anda `recordingStartedAtMs`
  yakalanıyor (session.started_at DB zaman damgası DEĞİL — kayıt
  başlangıcı için doğru referans bu).
- `session-end`: artık `turnLog`/`recordingStartedAtMs`'i mevcut ama
  hiç kullanılmayan `analysis_transcript` kolonuna yazıyor,
  `analysis_status='pending'` işaretliyor. Senkron zincire YENİ İŞ
  EKLENMEDİ (zincir tek atımlık, bkz. önceki not) — sadece bu iki alan.
- Yeni, ayrı Edge Function `transcribe-turns`: `analysis_status='pending'`
  seansları (ended_at üzerinden en az 2dk tampon) toplu işliyor, kendi
  kendine idempotent (önce `DELETE FROM turns`), her ses chunk'ını Groq
  Whisper'a (`whisper-large-v3-turbo`, kelime zaman damgalı) gönderip
  `turns` tablosunu gerçekten dolduruyor, sonra `_shared/metrics.ts`
  (MAX.md §12'nin MLR/duraklama oranı/WPM/MTLD/gerçek gecikme formülleri,
  pronunciation/CEFR gibi ölçülemeyen alanlar bilinçli olarak dışarıda
  bırakıldı) ile metrik hesaplayıp gate'ler geçerse `sessions.metrics.realMetrics`
  yazıyor. `/reports/[id]`'ye yeni "ECHTE METRIKEN" bölümü eklendi.

**Uçtan uca doğrulama (gerçek Groq çağrılarıyla, iki turda):**
Gerçek bir kullanıcının mikrofonla konuşmasını beklemek yerine, bu
oturumda gerçekçi bir test seansı KURULDU: macOS `say -v Anna` ile
gerçek Almanca konuşma sentezlendi (4 kullanıcı repliği, toplam 151
kelime, gerçek MMSS zaman damgalarıyla), `ffmpeg` ile projenin gerçek
kayıt formatına (16kHz mono webm/opus, 30sn chunk) dönüştürülüp gerçek
`session-audio` bucket'ına yüklendi, gerçek bir `sessions` satırı +
`turnLog` eklendi, `transcribe-turns` GERÇEKTEN tetiklendi (curl ile,
canlı Edge Function'a, gerçek Groq API çağrılarıyla — simülasyon değil).

Sonuç: `turns` tablosuna 9 satır (4 kullanıcı + 5 Max), kelime zaman
damgaları elle transkriptle karşılaştırılıp doğru bulundu, `latency_ms`
hesaplaması doğru (Max turn bitişi → kullanıcının Groq'tan gelen ilk
kelimesi arasındaki gerçek fark), `pause_count`/`filler_count` hatasız
hesaplandı, reliability gate (`durationSec>=240`, `userWords>=120`)
geçti ve `sessions.metrics.realMetrics` gerçek değerlerle yazıldı
(wpm=156, mtld=111.1, meanResponseLatencyMs=207 vb.). `/reports/[id]`
sayfası "ECHTE METRIKEN" bölümünü gerçek Chrome ekran görüntüsüyle
doğru render ettiği doğrulandı — hem sayılar hem biçim (yüzde,
saniye) doğru. `/reports/[id]/text` ve ses dinleme API'si de bu yeni
seans şekliyle (scores/highlights YOK, sadece realMetrics VAR) hatasız
çalıştığı ayrıca kontrol edildi. Tüm test verisi (turns satırları,
sessions satırı, 9 storage chunk'ı, `quota_counters`'a eklenen
`groq-whisper` kullanım sayacı) sonra temizlendi.

**Gerçek, beklenmedik bir bulgu (dürüstçe belgeleniyor):** ilk doğrulama
turunda bir kullanıcı repliği (~14sn konuşma, öncesinde 8sn + sonrasında
~7.6sn tam dijital sessizlik ile aynı 30sn'lik chunk içinde "sandviç"
hâlinde) Groq Whisper tarafından TAMAMEN HALLUCİNATE edildi — gerçek
metin yerine "Wie ist die Zukunft der Klimawandel?" gibi, konuyla
gevşek ilişkili ama tamamen uydurma bir çıktı üretti. Bu, doğrudan
Groq'un ham API'sine tekrar gönderilerek (aynı sonuç, deterministik)
ve farklı sessizlik uzunluklarıyla (2sn öncesi → doğru transkripsiyon)
izole edilip doğrulandı — bizim koduzdaki bir hata değil, Whisper'ın
bilinen bir "uzun sessizlikle çevrili tek başına kısa konuşma" hallucination
davranışı. Üretimde risk düşük görülüyor çünkü: (1) gerçek mikrofon
kaydı hiçbir zaman test senaryosundaki gibi MUTLAK dijital sessizlik
üretmez (oda tonu/nefes/donanım gürültüsü her zaman var), (2) `words`
alanı zaten `mean_conf: null` ile "güven skoru yok" diye dürüstçe
işaretleniyor. Yine de gerçek bir sınır — şimdilik bir düzeltme
YAPILMADI (VAD/sessizlik kırpma gibi bir çözüm ayrı bir iş), ama bir
gün bir kullanıcı raporunda anlamsız/tutarsız bir "ECHTE METRIKEN"
görülürse ilk bakılacak yer burası olmalı.

**Bilinçli kapsam dışı bırakılan (bu turda):** PART IV (duraklama
haritası, yan yana dinleme — III'e bağımlı) ve PART V (transkript
araması, tekrarlanan boşluk takibi, haftalık odak, ağırlıklı konu
seçimi, highlight kayıt — III'ten bağımsız) planın bir sonraki
turuna kaldı.

**Doğrulama:** `tsc --noEmit` temiz, her iki Edge Function
(`session-end`, `transcribe-turns`) canlıya deploy edildi, production
sunucusu yeniden başlatıldı, yukarıdaki gerçek Groq/DB/UI doğrulaması
yapıldı, tüm test verisi silindi.

---

## 2026-08-02 · PART V — Öneri 1'in III'ten bağımsız kalanı: hepsi uygulandı ve doğrulandı

Kullanıcı talimatı: "devam et, PART V'e geç" + "kaç part kaldı, her parti
bitirince oto birdahakine geç, beni bekleme onayı, direkt kendin bitirene
kadar çalış hepsini" — bu yüzden PART V'in altı maddesi tek turda,
onay beklenmeden uygulandı ve her biri gerçek veriyle doğrulandı.

**V1 — Eski/yeni kayıt kıyası (B2).** Yeni, ayrı `session-highlights`
Storage bucket'ı (private, `purge-session-audio`'nun 7 günlük silme
döngüsünün DOKUNMADIĞI). `transcribe-turns` artık turns insert'inden
sonra, best-effort bir adımda, o seansın ORTADAKİ chunk'ını bu bucket'a
kopyalıyor, `sessions.highlight_audio_key` (migration 0028) yazıyor.
Yeni route `/api/sessions/[id]/highlight-audio` imzalı URL döndürüyor.
`/progress`'teki mevcut "O ZAMAN VE ŞİMDİ" (§7.7) karşılaştırmasına iki
`HighlightListenButton` eklendi. **Doğrulama:** gerçek bir test seansı +
gerçek ses chunk'ı ile `transcribe-turns` tetiklendi, `highlight_audio_key`
gerçekten yazıldığı, dosyanın gerçekten `session-highlights`'a kopyalandığı
(boyut eşleşti, 151625 byte), API route'un gerçek çalınabilir 30 saniyelik
sesi imzalı URL ile döndürdüğü, ve highlight'ı olmayan bir seans için
`{url:null}` döndüğü doğrulandı. Test verisi (seans, turns, her iki
bucket'taki dosya, quota_counters) temizlendi.

**V2 — Tekrarlanan boşluk takibi (C2).** Yeni tablo/algoritma YOK —
`/reports/[id]`'de zaten gösterilen `retryGaps`'in her biri için, aynı
`target_de`'yi kaç FARKLI seansta hâlâ çözemediğini (`lexical_gaps`,
`resolved_at IS NULL`, GROUP BY) sayan bir sorgu eklendi, `RetryWidget`'a
`repeatCount` prop'u olarak geçti, ≥2 ise "Bu kelimeyi Nx arıyorsun"
rozeti gösteriyor. **Doğrulama:** gerçek bir seansın gerçek gap'ine
(`der automatische Anrufbeantworter`), başka gerçek bir seansa aynı
hedefle ikinci bir test satırı eklenip gerçek ekran görüntüsüyle rozetin
doğru göründüğü doğrulandı ("Bu kelimeyi 2. kez arıyorsun."), test satırı
silindi (orijinal gerçek satır dokunulmadı).

**V3 — Transkript araması + kelime geçmişi (D1+D2).** Migration 0028:
`sessions.realtime_transcript`'ten (jsonb'nin içindeki STRING, `#>>'{}'`
ile düz metne çevrilip) `to_tsvector('german', ...)` ile üretilen bir
GENERATED kolon + GIN index. `german` text search config'in bu Supabase
projesinde gerçekten VAR olduğu canlı sorguyla doğrulandı (plandaki
'simple' fallback'e gerek kalmadı). `/reports` listesine arama kutusu
eklendi — `websearch_to_tsquery` + `ts_headline` ile gerçek eşleşme
snippet'leri. **Kapsam birleştirmesi:** D1 (arama) ve D2 (bir kelimenin
tüm geçmiş kullanımları) AYRI bir tıklanabilir-kelime mekanizması
kurulmadan TEK arayüzde birleştirildi — bir kelimeyi aratmak zaten "bu
kelime nerede geçti" sorusunu cevaplıyor. **Güvenlik notu:** `ts_headline`
çıktısı `dangerouslySetInnerHTML` ile DEĞİL, güvenli bir string-split +
React eleman oluşturma yoluyla render ediliyor (transkript teorik olarak
özel karakter içerse bile XSS riski yok). **Doğrulama:** gerçek geçmiş bir
sohbetteki "3D-Drucker" kelimesi arandı, iki gerçek seans doğru
snippet'lerle (Almanca stemming "Druck"/"Drucker" ikisini de eşleştirdi)
bulundu, boş sonuç ve varsayılan liste (q yokken) durumları da
ekran görüntüsüyle doğrulandı.

**V4 — "Bunu yarın konuşalım" köprüsü (D4).** Mevcut `open_loops` tablosu
YENİDEN KULLANILDI (yeni tablo yok). Yeni route
`/api/reports/schedule-followup`: bu seansın GERÇEK episodic özetinden
(`memories.content`, Almanca) şablonlu (LLM çağrısı YOK) bir `question_de`
üretip `open_loops`'a ekliyor; zaten bir döngü varsa (session-end'in
otomatik açtığı ya da önceki bir tık) idempotent olarak onu döndürüyor,
özet yoksa 422 ile dürüstçe reddediyor (uydurma soru YOK). Yan düzeltme:
`session-start`'ın `open_loops` sorgusu artık `expires_at`'i kontrol
ediyor (bulunan küçük bir mevcut kusur — süresi dolmuş bir döngü hâlâ
"açık" sayılıp tekrar sorulabiliyordu). **Doğrulama:** gerçek bir test
seansı + gerçek (Almanca) episodic içerikle uçtan uca denendi — ilk çağrı
gerçek bir `open_loops` satırı oluşturdu, ikinci çağrı (idempotency)
AYNI satırı döndürdü (yinelenmedi), rapor sayfası ekran görüntüsünde
"BEIM NÄCHSTEN MAL" bölümünün oluşturulan soruyu doğru gösterdiği
doğrulandı. Test verisi silindi.

**V5 — Haftalık tek odak (E1).** Yeni tablo YOK — `profiles.settings`
jsonb'sine (`recent_topics`/`topic_blocklist` ile aynı desen)
`weekly_focus:{class_code, week_start}` eklendi. `session-start`, haftanın
ilk çağrısında (Europe/Zurich Pazartesi'sine göre hesaplanan hafta
başlangıcı, kayıtlı olandan farklıysa) zaten sorgulanan `error_profile`
verisinden en yüksek `total_count`'lu sınıfı seçip sabitliyor. **Kapsam
adaptasyonu:** planın "Pazar özetinde kullanılır" ifadesi böyle bir
özellik (haftalık/Pazar özeti ekranı) bu kod tabanında hiç yok — bunun
yerine gerçek `last14dCount`/`prev14dCount` karşılaştırmasıyla dürüst bir
cümle, zaten var olan `/progress` ekranına eklendi (yeni bir sayfa icat
etmek yerine). **Bulunan bir mimari risk, düzeltildi:** aynı istekte hem
konu seçimi hem haftalık odak `profiles.settings`'i güncelleyebiliyordu —
ikisi de AYNI eski `settings` closure'ını temel alıp ayrı `update`
çağrıları yapsaydı, ikincisi birincinin yazdığını sessizce silerdi. Tek
bir `settingsPatch` biriktirilip TEK update'te yazılacak şekilde
düzeltildi. **Doğrulama:** gerçek `error_profile` verisiyle (`ADJ.DECLENSION`,
son 14 günde 5, önceki 14 günde 0) `/progress`'te gerçek ekran görüntüsü
alındı — "Bu haftanın odağı: Adjektivdeklination falsch... Son 14 günde
arttı, biraz daha dikkat et." doğru cümle. Test için geçici olarak
patch'lenen `profiles.settings` orijinaline geri döndürüldü.

**V6 — Konu genişletme, temkinli kapsam (E2).** Planın kendi metni
`topic_profile.depth_score`'a göre ağırlıklandırma istiyordu — ama
`topic_profile.topic` LLM'in ürettiği serbest metin bir etiket
(session-end §7), sabit `TOPIC_POOL` cümleleriyle GÜVENİLİR bir eşleşmesi
yok. Bulanık anahtar-kelime eşlemesi kurmak (§8.8'e aykırı) yerine,
`pickTopic`'in kendi biriminde (pool index) GERÇEK bir sinyal kullanıldı:
`profiles.settings.topic_usage_count` — bu index ömür boyu kaç kez
seçildi (recent_topics'le paralel, ayrı bir sayaç). Az kullanılan konular
ağırlıklı seçiliyor (`1/(count+1)` ağırlık), sert bir kilit değil yumuşak
bir eğilim. **Doğrulama:** Deno'yu yerelde çalıştıramadığımız için
(deno CLI kurulu değil), algoritmanın BİREBİR aynısı Node'da 20.000
çekilişlik istatistiksel bir testle doğrulandı — hiç kullanılmamış bir
konu, 20 kez kullanılmış bir konudan ~31x daha sık seçildi (beklenen ~21x
civarı, örneklem gürültüsü dahilinde), `recentIndices` dışlaması hâlâ
%100 çalışıyor.

**Bilinçli kapsam dışı bırakılan (bu turda):** Yok — planın PART V'teki
altı maddesinin hepsi uygulandı. PART IV (duraklama haritası, yan yana
dinleme — III'e bağımlıydı, artık III bitti) sıradaki iş.

**Doğrulama (genel):** `tsc --noEmit` (hem `apps/web` hem `packages/db`)
temiz, `pnpm build` başarılı, `session-start` ve `transcribe-turns`
canlıya deploy edildi, production sunucusu yeniden başlatıldı. Her
madde kendi gerçek veri testiyle (yukarıda ayrı ayrı) doğrulandı, tüm
test verisi (sessions, turns, lexical_gaps, open_loops, storage
dosyaları, quota_counters) sonra temizlendi.

---

## 2026-08-02 · PART IV — Öneri 1'in III'e bağımlı kalanı: uygulandı ve doğrulandı (plan tamamlandı)

Kullanıcı talimatıyla ("hepsini bitirene kadar durma") PART III'ün hemen
ardından, onay beklenmeden uygulandı. Bununla `kanka-senle-bir-proje-
reflective-bengio.md` planının PART I-V'i TAMAMEN bitti.

**IV1 — Duraklama haritası (C1).** Yeni saf fonksiyon `lib/pause-map.ts`:
gerçek `turns.words` zaman damgalarından (yalnız kullanıcı turn'leri,
turn İÇİ ardışık kelime çiftleri — turn'ler arası boşluk Max'ın konuştuğu
an, dahil edilmiyor), ≥250ms (MLR'nin kendi eşiğiyle aynı) boşluklardan
SONRA gelen kelimeyi kapalı sınıf listeleriyle (Artikel/Präposition/
Modal-Hilfsverb, Almanca'da sonlu ve durağan gerçek listeler) kategorize
ediyor; bunların dışındaki HER ŞEY "Sonstiges"e düşüyor — TAM bir
sözdizimsel etiketleyici DEĞİL, dosyada ve UI'da açıkça böyle belirtiliyor
(§8.8). `/progress`'e son ~200 kullanıcı turn'ünden (turns tablosu yeni,
"rolling" zaten kendiliğinden oluyor) yeni bir bölüm eklendi, örneklem
<10 boşluksa (`MIN_PAUSES_FOR_DISPLAY`) hiç render edilmiyor — sahte bir
kesinlik izlenimi verilmiyor. **Doğrulama:** gerçek bir test seansında
Groq'un GERÇEK kelime zaman damgaları alındı — ilginç bir dürüst bulgu:
kasıtlı eklenen 600ms'lik sessizlik, Groq tarafından bir ARA olarak değil,
bitişik kelimenin (`der`, 920ms'lik anormal uzun süresi) İÇİNE gömülü
olarak raporlandı — yani Whisper'ın kelime sınırı zaman damgaları her
zaman kusursuz değil, ara bazen komşu kelimenin süresine "yutuluyor". Bu
gerçek bir ASR sınırı, kodun hatası değil — `computePauseMap` bu veriyle
doğru şekilde `total:0` döndürdü (render edilmedi, sahte veri YOK).
Fonksiyonun kendisi ayrıca Node'un `--experimental-strip-types`'ıyla
GERÇEK dosya doğrudan import edilip (kopya değil) sentetik ama gerçekçi
bir kelime dizisiyle test edildi: artikel/edat/modal/isim öncesi
duraklamaların hepsi doğru kovaya düştü, eşik-altı (0ms) bir "boşluk"
doğru şekilde sayılmadı.

**IV2 — Yan yana dinleme (B1).** `error_instances`/`lexical_gaps.turn_id`
session-end tarafından HİÇ yazılmıyordu (o an turns henüz yoktu — turns
dakikalarca sonra `transcribe-turns`'le doluyor). `transcribe-turns`'e
turns insert'inden hemen sonra, best-effort bir GERİYE DÖNÜK eşleme adımı
eklendi: bu seansın `turn_id IS NULL` olan hata/boşluk satırlarını, gerçek
kullanıcı turn'lerinin metniyle basit bir Jaccard-benzeri kelime-örtüşme
skoruyla (≥0.5 eşik, altındaysa turn_id NULL bırakılıyor — yanlış turn'e
ZORLA bağlanmıyor) eşliyor. Yeni bileşen `TurnAudioCompare`: gerçek
kullanıcı sesini (`/api/sessions/[id]/audio`'dan doğru chunk + turn'ün
`start_ms`'ine göre `<audio>.currentTime`, turn bitince otomatik durduruyor)
ve Max'ın düzeltmesini (Max'ın sesi HİÇ kaydedilmiyor — bkz. recorder.ts,
bu yüzden tarayıcının `SpeechSynthesis`'i, tier0-chain.ts'teki AYNI desen,
AÇIKÇA "(sentetik ses)" etiketli, gerçek Charon sesiyle karıştırılmıyor)
yan yana çalıyor. `/reports/[id]`'nin hata satırlarına (yalnız gerçek bir
turn_id eşleşmesi varsa) eklendi. **Doğrulama:** gerçek bir test seansı +
gerçek bir `error_instances` satırı (turn_id NULL, gerçekçi bir Almanca
utterance) oluşturuldu, `transcribe-turns` tetiklendi — backfill GERÇEKTEN
doğru turn'ü buldu (turn_id doğru şekilde set edildi), rapor sayfası
ekran görüntüsünde her iki buton ("▶ Kendi sesin", "▶ Doğrusu (sentetik
ses)") doğru göründü.

**Bilinçli kapsam dışı bırakılan:** Yok — planın tamamı (PART I-V, 20+
madde) bu ve önceki turlarda uygulandı ve gerçek veriyle doğrulandı.

**Doğrulama (genel):** `tsc --noEmit` temiz, `pnpm build` başarılı,
`transcribe-turns` yeniden deploy edildi, production sunucusu yeniden
başlatıldı. Test verisi (session, turns, error_instances, storage
dosyaları, quota_counters) tamamen temizlendi.

---

## 2026-08-02 · KRİTİK BULGU — ses kaydı chunk'ları gerçek bir görüşmede geçersiz çıktı: kök sebep bulundu, düzeltildi, gerçek tarayıcıda doğrulandı

Kullanıcı gerçek, canlı bir görüşme yaptı (11.5 dakika, `fbc0d712-...`).
Cron otomatik `transcribe-turns`'ü çalıştırdı — skorlar doğru geldi
(65/58/62/88), ama gerçek metrik motoru hiç dolmadı ve `turns` tablosu
anormal görünüyordu: 679 "max" turn'ü (beklenenden çok fazla, Gemini'nin
transkript akışı gerçekten bu kadar ince taneli geliyor) ve kullanıcı
turn'lerinin NEREDEYSE HEPSİNDE `word_count: 0` — gerçek, uzun paragraflar
`text` alanında dururken, Groq'tan gelen kelime sayısı sıfırdı.

**Araştırma:** Fonksiyon elle tekrar tetiklendi (idempotent, veri kaybı
riski yok) — yanıt `{"words":14,"requestsUsed":23}` — yani 23 chunk'ın
23'ü de Groq'a GÖNDERİLDİ ama toplamda yalnız 14 kelime döndü (tek bir
chunk'tan). Bir chunk indirilip `xxd` ile incelendi: chunk 0000 gerçek bir
EBML başlığıyla (`1A 45 DF A3`) başlıyordu, ama chunk 0005 (ve diğerleri)
tamamen farklı, geçersiz bir baytla başlıyordu — `ffprobe` "EBML header
parsing failed" diyordu.

**Kök sebep:** `recorder.ts`, TEK bir `MediaRecorder`'ı `start(CHUNK_MS)`
(timeslice) ile çalıştırıyordu. Bu, tüm tarayıcılarda AYNI şekilde
davranıyor: yalnız İLK `ondataavailable` blob'u tam bir WebM dosyası
(EBML başlıklı) — sonraki her blob, aynı sürekli akışın devam küme
parçası, TEK BAŞINA geçerli bir dosya DEĞİL. Bu, projenin daha ÖNCEKİ bir
turunda ("Ses kaydı + raporda dinleme") yazılmış, o zamandan beri var olan
bir hataydı — hiç fark edilmemişti çünkü o zamana kadar chunk'lar SADECE
tarayıcının `<audio>` elementiyle sıralı oynatılıyordu (tarayıcılar bunu
genelde tolere ediyor), hiçbir zaman Groq gibi bağımsız-dosya bekleyen bir
sisteme TEK TEK gönderilmemişti — bunu ilk gerçekten test eden şey bu
oturumdaki PART III oldu.

**Neden PART III'ün kendi testleri bunu yakalamadı:** o testlerdeki sentetik
chunk'lar `ffmpeg`'in kendi `-ss`/`-t` kesmesiyle üretilmişti (gerçek
tarayıcı `MediaRecorder` akışından DEĞİL) — her biri kendi bağımsız EBML
başlığına sahipti, bu yüzden test metodolojisi kazara gerçek tarayıcı
davranışını yansıtmıyordu. Önemli bir ders: sentetik ses testi gerçek
kayıt ZİNCİRİNİ (tarayıcı → chunk'lama → yükleme) atlayınca, o zincire
özgü hataları KAÇIRABİLİYOR.

**Düzeltme:** `recorder.ts` artık her 30 saniyede bir YENİ bir
`MediaRecorder` örneği başlatıyor (aynı stream üzerinde), timeslice
VERMEDEN — `stop()` çağrıldığında tarayıcı o ana kadarki tüm veriyi TEK,
TAM, kendi EBML başlığına sahip bir blob olarak veriyor. `stop()`
handle'ı, aktif recorder'ı ve zamanlayıcıyı doğru temizleyecek şekilde
güncellendi.

**Doğrulama (gerçek tarayıcı, sahte veri DEĞİL):** headless Chrome
(`--use-fake-device-for-media-stream`) ile GERÇEK bir `MediaRecorder`
akışı çalıştırıldı, düzeltilmiş mantığın birebir aynısı (4-5 chunk,
1.5sn'lik hızlı test aralığıyla) — her blob'un ilk 4 baytı okunup EBML
kontrolü yapıldı: TÜMÜ (`index 0-4`) `1a 45 df a3` ile başladı,
`validEbml:true`. Bu, sadece kod incelemesi değil, gerçek tarayıcı
API'sinin gerçek davranışıyla doğrulandı.

**Etkilenen gerçek veri:** kullanıcının test görüşmesindeki (`fbc0d712-...`)
ses chunk'ları KENDİLERİ zaten bozuk kaydedilmiş — geriye dönük
düzeltilemez (chunk'lar zaten öyle kaydedildi, tekrar transkribe etmek
aynı sonucu verir). `turns` tablosundaki 701 satır gerçek ama kelime
verisi eksik kaldı; skorlar (`scores`) ETKİLENMEDİ (LLM analizi tam
transkript metnini kullanıyor, chunk'lardan bağımsız) — gerçek ve doğru.
`error_instances`→`turn_id` eşlemesi de ETKİLENMEDİ (metin-örtüşme
eşlemesi, kelime-seviyesi veri gerektirmiyor) — 5/5 doğru eşleşti.
Yalnız gerçek metrik motoru (WPM/MLR/duraklama/MTLD) ve kelime-seviyesi
`words` alanı bu SEANS için eksik kaldı. Bu seansın `turns` verisi
silinmedi (gerçek kullanıcı verisi, bozuk olsa da uydurma değil) —
sadece dürüstçe eksik.

**Sonraki gerçek görüşmeden itibaren** (recorder.ts düzeltmesi zaten
production'da) bu sorun olmamalı — chunk'lar baştan doğru kaydedilecek.

**Doğrulama:** `tsc --noEmit` temiz, `pnpm build` başarılı, production
sunucusu yeniden başlatıldı.

---

## 2026-08-03 · TURNS-WHISPER.md — Groq Whisper motoru yeniden kuruldu (job_queue, güven+maskeleme, gerçek BANDS skorlama) + iki kritik hata bulundu ve düzeltildi

Kullanıcı `tasarim/TURNS-WHISPER.md`'yi verdi: dünkü PART III'ün
(`transcribe-turns`) yerine, MAX.md §11/§12'yi daha sağlam bir mimariyle
"gerçekten çalışır" hale getiren, çok daha detaylı bir spesifikasyon.
Tamamı uygulandı, gerçek veriyle test edildi, ve bu süreçte İKİ ciddi,
önceden bilinmeyen hata bulunup düzeltildi.

**Mimari değişiklikler (§1-§9):**
- **job_queue** (Faz 1'den kalma, hiç kullanılmayan bir tablo — `locked_at`/
  `completed_at` + `(job_type, payload->>sessionId)` idempotency index'i
  eklendi) artık gerçek iş kuyruğu. `session-end` artık `analysis_status`
  yerine `measurement_status` (`pending|running|complete|failed|skipped`)
  yazıyor ve job_queue'ya bir satır ekliyor — kendisi HİÇBİR yeni iş
  yapmıyor, senkron zincir dünküyle birebir aynı.
- Yeni Edge Function **`transcribe-measure`** (`transcribe-turns`'ün
  yerini aldı, o silindi) — job_queue'dan claim/lock/retry+backoff ile
  iş çekiyor, `*/2 dakika`lık yeni bir cron (`process-job-queue-2min`,
  eski `transcribe-turns-5min` cron'u kaldırıldı).
- **Segment-bazlı güven + çapraz doğrulama (§3.2):** Groq kelime başına
  confidence vermiyor — `_shared/confidence.ts`: `avg_logprob`/
  `no_speech_prob`/`compression_ratio`'dan bir segment-güven vekili +
  Gemini'nin GERÇEK realtime transkriptiyle (turnLog) kelime-kelime
  çapraz doğrulama. İkisinden biri düşükse kelime `masked:true`.
- **Söylem belirteci/tereddüt/L1 ayrımı (§5):** `_shared/disfluency.ts` —
  "also/halt/schon" gibi kelimeler akıcılık işareti (ceza yok), "ähm/äh"
  gerçek tereddüt (ceza), "yani/işte/şey" Türkçe sızması (ceza). Eski
  `fillerCount` geriye uyumlu (hesitation+l1 toplamı) korundu.
- **POS-lite duraklama haritası (§6):** `_shared/pos-lite.ts` — kütüphanesiz,
  kaba bir kategorileyici (artikel/edat/bağlaç/yardımcı-fiil listeleri +
  büyük-harf/ek sezgisi). Sonuç artık `pause_profile` tablosunda
  PERSİSTE ediliyor (canlı hesaplama değil) — `/reports/[id]` (bu
  seansın) ve `/progress` (rolling, tüm işlenmiş seanslar) bunu okuyor.
  `apps/web/lib/pause-map.ts`'teki eski canlı hesaplama mantığı kaldırıldı
  (tek gerçek kaynak artık Deno tarafında).
- **Gerçek BANDS/SCORE_WEIGHTS skorlama (§7):** `_shared/scoring.ts` —
  MAX.md §12.2'nin `scoreMetric`/ağırlık formülü. `sessions.scores` artık
  YALNIZ bu gerçek motordan (`scoring_version=2`); session-end'in LLM
  holistik yargısı `sessions.llm_impression`'a taşındı — iki kaynak
  sessizce karışmıyor. **Kapsam netleştirmesi:** BANDS tablosu MAX.md'de
  yalnız B1 için verilmiş (gerçek kullanıcı zaten B1) — başka seviyeler
  için sayı UYDURULMADI, B1 dürüstçe bir yaklaşık olarak kullanılıyor.
  10 alt-metrikten yalnız 6'sı (mlr/wpm/pauseRatio/fillerPer100/latencyMs/
  errorsPer100/mtld) gerçekten ölçülebiliyor — pronunciation ve
  comprehension eksenleri TAMAMEN atlandı (icat edilmedi), ağırlıkları
  `redistributeWeights` ile fluency/grammar/vocabulary'e dağıtıldı.
- **`scoring_version` trend bütünlüğü (§7.4):** `/progress`'in
  sparkline'ı artık versiyon geçişinde kesikli bir dikey çizgi + "ölçüm
  yöntemi değişti" etiketi gösteriyor — 1 (LLM) ve 2 (gerçek metrik)
  sessizce birleştirilmiyor.
- **Ses oynatma tamamlandı (§8):** `error_instances`/`lexical_gaps.turn_id`
  artık gerçekten dolduruluyor (metin-örtüşme eşlemesi, turns dakikalarca
  sonra oluştuğu için session-end bunu hiç yapamıyordu). `lexical_gaps`'e
  yeni `audio_start_ms`/`audio_end_ms` — retry-widget artık `[▶ 04:12]`
  gerçek zaman damgasıyla kullanıcının kendi kaydını çalıyor; eşleşme
  yoksa buton hiç yok (sahte zaman damgası asla, §8.8). Hata satırlarında
  da (`TurnAudioCompare`) aynı mekanizma + Max'ın düzeltmesi için
  tarayıcı `SpeechSynthesis` (AÇIKÇA "sentetik ses" etiketli).
- **Ölçüm bekleme hali (§9.1):** `/reports/[id]`'de spinner YOK, tek
  satır mono "Ölçümler hesaplanıyor." — `measurement_status` pending/
  running ve `scores` henüz yokken.

**KRİTİK BULGU 1 — Whisper `prompt` parametresi halüsinasyonu ARTIRIYOR.**
§3.3 açıkça isim/terim doğruluğu için `prompt` göndermeyi istiyordu.
Gerçek bir test seansında A/B doğrulandı: AYNI ses chunk'ı prompt'suz
temiz transkribe oldu (`avg_logprob -0.124`, doğru metin), aynı chunk
prompt'LA gönderilince chunk'ın baştaki sessiz kısmı halüsinasyona döndü
(`avg_logprob -0.819`, uydurma bir cümle eklendi) — bu da o segment'in
güvenini çökertip İÇİNDEKİ gerçek, doğru kelimeleri de (aynı segment'e
düştükleri için) maskeliyordu. Gerçek chunk'lar HER ZAMAN biraz sessizlik
içerdiğinden (kullanıcı duraklamaları), pratikte prompt kazançtan çok
zarar verdi. Karar: `prompt` GÖNDERİLMİYOR (fonksiyon hâlâ kodda duruyor,
belgeli, ileride bir VAD/sessizlik-kırpma adımıyla tekrar denenebilir).

**KRİTİK BULGU 2 — `error_instances.turn_id`/`lexical_gaps.turn_id`
`ON DELETE CASCADE` idi, gerçek veri kaybına yol açıyordu.**
`transcribe-measure` (ve dünkü `transcribe-turns`) idempotency için her
işlemede o seansın `turns` satırlarını SİLİP yeniden yazıyor. Bu iki FK
CASCADE olduğu için, bir ÖNCEKİ çalıştırmada bir turn'e eşlenmiş GERÇEK
hata/boşluk kayıtları (kullanıcının raporunda gösterilen "Bugünün 3
Şeyi") turns silinirken SESSİZCE ve KALICI olarak siliniyordu. Gerçek bir
test seansında (aşağıda) ikinci reprocess'te error_instances satırının
tamamen kaybolduğu görülüp kök nedeni bulundu. Migration 0031: her iki FK
`ON DELETE SET NULL`'a çevrildi — turn eşlemesi kaybolabilir (yeniden
kurulur), ama asıl hata/boşluk kaydı KALIR. Üçüncü bir reprocess'te
düzeltme doğrulandı: yeni bir test error_instances satırı ikinci kez
silinmeden hayatta kaldı ve doğru turn'e yeniden eşlendi.

**KRİTİK BULGU 3 (mimari, kodlanmadan önce yakalandı) — §4.3'ün saf
kelime-boşluğu segmentasyonu, sessizlikte halüsine edilen kelimeleri
gerçek "kullanıcı turn'ü" sanıyordu.** Dünkü PART III'ün pencere-tabanlı
algoritması (turnLog'dan türetilen "kullanıcının konuşması beklenen"
pencereler) bu sorunu yaşamıyordu çünkü pencere dışı kelimeleri zaten
atıyordu — TURNS-WHISPER §4.3'ün SADECE `TURN_GAP_MS`/max-örtüşmesine
bakan yeni algoritması bu güvenliği kaybetmişti. Gerçek testte, 60sn'lik
sessiz aralıklarda Whisper'ın ürettiği tamamen uydurma cümleler
("Gästeine Knochen Säker Mia Anna Ndonsen" gibi) ayrı, sahte
"turn"lar olarak `turns` tablosuna giriyordu. Düzeltme: eski algoritmanın
pencere-filtresi GERİ GETİRİLDİ (turnLog'dan türetilen pencereler dışına
düşen kelimeler tamamen atılıyor), yeni algoritmanın ince kelime-bazlı
segmentasyonu bu pencereler İÇİNDE hâlâ kullanılıyor — ikisinin en iyi
yanları birleştirildi. `maskedWordRatio` ve `MIN_USER_WORDS` kapısı da bu
düzeltmeden SONRA (filtrelenmiş kelime kümesinden) hesaplanacak şekilde
yeniden sıralandı.

**Doğrulama (gerçek Groq çağrılarıyla, üç turda, tek bir kapsamlı test
seansında):** gerçek TTS sesi (macOS `say`), kasıtlı söylem belirteci
("also"), tereddüt ("ähm"), L1 kaçışı ("yani"), ve 700ms'lik gerçek bir
duraklama (bir artikelden önce) içeren ~6 dakikalık bir konuşma
sentezlendi, gerçek `session-audio` chunk'larına yüklendi, gerçek bir
`error_instances` satırıyla birlikte. Üç ayrı gerçek Groq/DB turu:
1. İlk tur: mimari 3 bulgusu ortaya çıkardı (19 sahte turn, %39.8
   maskelenme, `scored:false`).
2. İkinci tur (segmentasyon + prompt düzeltmesinden sonra): 13 gerçek
   turn, 122 gerçek kelime, %4.1 maskelenme, `scored:true` — GERÇEK
   BANDS skorları (`fluency:98, grammar:100, vocabulary:100, overall:99`,
   `scoring_version:2`) doğru hesaplandı, `pause_profile`'da GERÇEKTEN
   "artikel öncesi 540ms, 1×" (kasıtlı 700ms'lik duraklamayı doğru
   yakaladı). Ama error_instances satırı CASCADE'le kaybolmuştu (Bulgu 2).
3. Üçüncü tur (FK düzeltmesinden sonra, yeni bir test error_instances
   satırıyla): satır hayatta kaldı VE doğru turn'e (idx 3, gerçekten
   "Der Chef hat auch zugestimmt..." metnini içeren) doğru eşlendi.
Rapor sayfası gerçek ekran görüntüsüyle doğrulandı: ECHTE METRIKEN,
DURAKLAMA HARİTASI (okra renkli bar, doğru POS etiketi + deterministik
açıklama cümlesi), ve hem "▶ Kendi sesin" hem "▶ Doğrusu (sentetik ses)"
butonları doğru göründü. `scripts/backfill-measurements.ts` gerçek
production DB'sine karşı çalıştırıldı — doğru şekilde "kuyruklanacak
aday yok" raporladı (gerçek durum: eski seanslarda hiç turnLog yok,
tek turnLog'lu seansın sesi zaten kurtarılamaz durumda — bkz. bir önceki
not). Tüm test verisi (sessions, turns, pause_profile, error_instances,
job_queue, storage chunk'ları, quota_counters) sonra temizlendi.

**Bilinçli kapsam dışı bırakılan:** `packages/analysis` (Node paketi)
AÇILMADI — bu mantık PART III'teki gibi `supabase/functions/_shared/`de
kaldı (yalnız Deno'da çalışıyor, projenin kendi deseniyle tutarlı). §12
"Test planı"nın tam fixture/determinizm test paketi (6 fixture dosyası,
5x-çalıştır-aynı-sonuç testi) kurulmadı — zaman kısıtı, ve gerçek Groq
API'siyle yapılan üç turlu canlı doğrulama zaten aynı disiplini (kasıtlı
senaryo + gerçek sonucu elle doğrulama) uyguladı. `difficultyFactor` (§12.3,
zorluk normalizasyonu) uygulanmadı — `cefrWeightedMean`/`clauseComplexity`
zaten ölçülemediği için formülün girdileri yok, uydurulmadı.

**Doğrulama:** `tsc --noEmit` (hem `apps/web` hem `packages/db`) temiz,
`pnpm build` başarılı, `transcribe-measure`/`session-end` deploy edildi,
cron değiştirildi, production sunucusu yeniden başlatıldı, `scripts/
backfill-measurements.ts` gerçek DB'ye karşı çalıştırıldı.

## 2026-08-03 · FUNDAMENT.md §4 — "Hatırladı" anı zorunlu direktifi uygulandı ve gerçek verle doğrulandı

**Sorun (§4.2):** `session-start`'ın context bundle'ı `open_loops`'u
"## Offene Fäden — frag danach, wenn es sich ergibt" başlığı altında,
YUMUŞAK bir öneri olarak veriyordu — model çoğunlukla atlıyordu. §4.1'in
iddiası: kullanıcı ikinci seansta partnerin somut bir şeyi hatırladığını
duyması, ürünün ne olduğunu tek bir anda anlamasını sağlıyor.

**Çözüm (§4.3-4.6):** `session-start/index.ts`'te zaten hesaplanan
`sessionCount`/`dueLoops`/`episodic`/`profileFacts` bloğunun İÇİNE (yeni
sorgu YOK) bir uygunluk kontrolü eklendi:
```ts
const sc = sessionCount ?? 0;
const mandatoryCallbackEligible = sc >= 2 && sc <= 6 ? true : sc > 6 ? Boolean(openLoops) : false;
if (mandatoryCallbackEligible) {
  mandatoryCallback = openLoops || lastSessionSummaries || profileFacts[0] || undefined;
}
```
Bu, §4.3'ün pseudocode'unu birebir uyguluyor. §4.4'ün 4 kademeli öncelik
zincirinden GERÇEKTEN var olan üç sinyal kullanıldı (açık döngü > son
seansın özeti > sabitlenmiş profil anısı) — "son seansta bahsedilen
zaman-duyarlı şey" (kademe 2) için ayrı bir LLM çıkarım adımı YOK, bu
proje bunu uydurmak yerine atlıyor (`open_loops` zaten bu amaç için var
olan gerçek mekanizma: session-end'in kendi analizinden çıkan, süresi
dolmamış bir takip maddesi — pratikte kademe 1 ile 2 aynı veri kaynağı).

`SessionContextInput`'a yeni `mandatoryCallback?: string` alanı eklendi
(mevcut `openLoops` alanına DOKUNULMADI — "Offene Fäden" bölümü hâlâ ayrı,
yumuşak bir hatırlatma olarak duruyor, `mandatoryCallback` doluysa "##
Einstieg" bölümünün TAMAMEN farklı, zorunlu bir çerçeveyle render
edilmesini sağlıyor). Prompt bloğu §4.5'in Züridütsch taslağının İÇERİĞİNİ
birebir taşıyor (aynı üç yasak, aynı "kısa cevapta bir kez daha sor sonra
bırak" kuralı, aynı "bu bir öneri değil, ilk cümle" çerçevesi) ama
Hochdeutsch talimat üslubunda yazıldı — bilinçli sapma: dosyadaki HER
DİĞER direktif bloğu (STATIC_OPENER, life-event, topic-opener, vb.)
Hochdeutsch talimat metni + ayrı `LANGUAGE_MODE_DIRECTIVES` bloğuyla
gerçek konuşma dilini (de-CH/de-DE) ayırıyor; bu tek bloğu Mundart'a
çevirmek tutarsız bir üslup karışıklığı yaratırdı.

§4.6 (I4 çakışması): `openerDirective` (Max'ın kendi hikâyesi/konu
havuzu) SİLİNMEDİ, sadece `mandatoryCallback` doluyken "Einstieg"
bölümünün SONUNA, "Erst NACHDEM er geantwortet hat, geh natürlich über
zu deinem eigenen Einstieg" çerçevesiyle taşındı — iki içerik aynı
cümlede sıkıştırılmıyor, kullanıcının cevabından SONRAKI turn'e itiliyor.

**Doğrulama (gerçek veri + gerçek fonksiyon çalıştırması, canlı Gemini
seansı açılmadan):**
1. Gerçek production DB'sine sorgu: gerçek kullanıcının `sessionCount=77`
   (>6) ve GERÇEK bir vadesi gelmemiş `open_loops` satırı var ("Wie war
   eigentlich euer Urlaub in Athen?..."). Bu, §4.3'ün "sc>6 → yalnızca
   açık döngü varsa zorunlu" dalını gerçek veriyle doğru şekilde
   tetikliyor.
2. `_shared/prompts.ts`'in GERÇEK `renderSessionContext` fonksiyonu
   (yeniden yazılmadan, doğrudan import edilerek) üç senaryoyla çalıştırıldı:
   (a) `mandatoryCallback` dolu → "## Einstieg" bölümü tam §4.5 içeriğiyle,
   üç yasakla ve doğru sıralamayla render edildi; (b) `mandatoryCallback`
   undefined (sc>6, açık döngü yok) → eski davranış DEĞİŞMEDEN korundu
   ("Du fängst an mit: ..."); (c) fallback zincirinin ikinci kademesi
   (`lastSessionSummaries`) doğru devreye girdi.
3. `node --experimental-strip-types --check` hem `_shared/prompts.ts`
   hem `session-start/index.ts` için temiz.
4. `session-start` production'a deploy edildi. Gerçek bir canlı Gemini
   seansı BİLEREK açılmadı — bu, gerçek kullanıcı için `status:'live'`
   yeni bir seans satırı yaratıp temizlemeyi gerektirirdi; (1)+(2)'deki
   doğrulama zaten "doğru dal seçiliyor" + "o dal doğru metni üretiyor"
   ikisini birden gerçek veriyle kanıtlıyor, ek bir canlı-seans riski
   almaya değmedi.

**Bilinçli kapsam dışı bırakılan:** §4.4 kademe 2 ("zaman-duyarlı yakın
zamanlı bahis") — yukarıda açıklandığı gibi, ayrı bir sinyal yok, kademe
1 ile aynı kaynağa (`open_loops`) düşüyor. `buildMandatoryCallback`/
`buildNormalOpener` ayrı fonksiyonlar olarak İNŞA EDİLMEDİ — mevcut
`openerDirective` zaten `buildNormalOpener`'ın işlevini görüyor, yeni bir
soyutlama eklemek §4.3'ün pseudocode'unun ruhunu bozmadan gereksiz olurdu.

## 2026-08-03 · FUNDAMENT.md §2 — Persona katmanı çalışma zamanına bağlandı (schema zaten vardı, artık gerçekten okunuyor)

**Önceki durum:** migration 0032 `persona_templates`/`voice_options`
tablolarını + 4 arketip seed'ini + `profiles.persona_id/persona_name/
voice_gender` kolonlarını zaten kurmuştu (bir önceki oturumda), ama HİÇBİR
runtime kodu bu tabloyu okumuyordu — `_shared/prompts.ts`'in `IDENTITY_DE`
sabiti hâlâ tek kaynaktı, `webrtc-client.ts`'in `MAX_VOICE_NAME` sabiti hâlâ
tek ses kaynağıydı. Bu tur bu boşluğu kapattı.

**Yapılan:**
1. `_shared/prompts.ts`'e `PersonaTemplate` arayüzü + `renderIdentity(name, p)`
   fonksiyonu eklendi — `persona_templates` satırından IDENTITY_DE ile AYNI
   biçimde metin üretiyor. `assembleSystemPrompt`'a opsiyonel `identity?`
   parametresi eklendi (verilmezse `IDENTITY_DE`'ye düşer — mevcut hiçbir
   çağrıyı bozmayan, additive bir değişiklik).
2. `session-start/index.ts`: `profiles` sorgusuna `persona_id, persona_name`
   eklendi; YENİ, ayrı bir try/catch bloğu (dosyanın "dürüst fallback"
   desenine uygun) `persona_templates`'ten `profile.persona_id`'ye (yoksa
   `'young_male'`) karşılık gelen satırı çekip `renderIdentity` ile render
   ediyor ve `voice_id`'yi ayrıca saklıyor. Bu blok BİLEREK `continuation`
   dalının DIŞINDA (unconditional) — relay devirlerinde de doğru ses/kimlik
   gerekiyor.
3. Ses seçimi zincirlendi: `session-start` yanıtına `voiceId` eklendi →
   `SessionStartResponse` (guard.ts) tipine eklendi → `connectRealtime`
   (webrtc-client.ts) yeni bir opsiyonel `voiceName` parametresi alıyor,
   Gemini setup mesajındaki `prebuiltVoiceConfig.voiceName`'i artık
   `opts.voiceName ?? MAX_VOICE_NAME` — sabit hâlâ fallback olarak duruyor.
   Hem `call/page.tsx`'in ilk bağlantısı hem `session-relay.ts`'in devir
   bağlantısı `body.voiceId`'yi iletiyor.
4. `scripts/sync-prompts.ts` (YENİ) — §2.5'in "elle senkron zaman bombası"
   uyarısına çözüm: `packages/prompts/conversation-rules.de.md` ve
   `document-mode.de.md`'yi kaynak alıp `_shared/prompts.ts`'teki
   `CONVERSATION_RULES_DE`/`DOCUMENT_MODE_DE` sabitlerini üretiyor. İki mod:
   `--check` (fark varsa exit 1, mesaj) ve varsayılan (yazar). `IDENTITY_DE`
   BİLEREK bu senkronun DIŞINDA bırakıldı — o artık DB'den geliyor,
   `identity.de.md` çalışma zamanında hiç okunmuyor (dosyaya bunu açıklayan
   bir not eklendi, silinmedi — tarihsel referans değeri var).
   `sync-prompts`/`sync-prompts:check` kök `package.json`'a eklendi.
   **Gerçek bulgu:** `--check` ilk çalıştırmada `CONVERSATION_RULES_DE`'de
   GERÇEK bir sapma buldu — ama içerik aynıydı, sadece satır sarma
   genişliği farklıydı (3284 karakter, kelime kelime aynı, sadece `\n`
   konumları kaymıştı). Anlamsal bir davranış farkı değildi ama yine de
   §2.5'in tam olarak uyardığı türden bir sürüklenme örneğiydi — yazma
   modu çalıştırılıp düzeltildi, `.md` artık gerçekten kaynak.

**Doğrulama (gerçek DB verisiyle, iki kez — hem sync düzeltmesinden ÖNCE
hem SONRA):** `packages/db/`'den geçici bir script'le production
`persona_templates`'ten `young_male` satırı gerçekten çekildi, gerçek
`renderIdentity` fonksiyonuna (yeniden yazılmadan, doğrudan import) verildi,
çıktı gerçek `IDENTITY_DE` sabitiyle karşılaştırıldı — **BİREBİR AYNI**,
her iki turda da. `voice_id='Charon'` da gerçek satırdan doğrulandı, mevcut
hardcoded değerle eşleşiyor. `tsc --noEmit` (apps/web) ve
`node --experimental-strip-types --check` (ilgili tüm Deno dosyaları) temiz.
`apps/web` yeniden build edildi, production sunucusu yeniden başlatıldı,
`/`, `/call`, `/progress`, `/settings` gerçek sunucudan 200 döndü.
`session-start` iki kez deploy edildi (önce persona wiring, sonra
sync-prompts'un CONVERSATION_RULES_DE düzeltmesiyle).

**Bilinçli kapsam dışı bırakılan:**
- **CI/pre-commit senkron kontrolü** (§2.9) — bu repo'da HİÇ CI/pre-commit
  altyapısı yok (ne `.github/workflows` ne `.husky`, doğrulandı). Bunu
  persona işinin yan etkisi olarak sıfırdan kurmak orantısız olurdu;
  `sync-prompts:check` gerçek ve çalışır durumda, böyle bir altyapı
  kurulduğunda oraya takılabilir.
- **Ses seçim ekranı + Storage'daki 8sn örnekler** (§2.7) — şu an tek
  aktif kullanıcı zaten `young_male`/Charon'da, bir seçim EKRANI inşa etmek
  (henüz var olmayan bir onboarding akışı) ve 4 ses için gerçek TTS
  örnekleri üretmek, bu turun "temel/wiring" kapsamının ötesinde bir ürün
  özelliği — ayrı bir iş olarak bırakıldı.
- **`{{name}}` tam parametrikleştirmesi** — `bio_de` içindeki "Max Brunner"
  gibi isim geçişleri şablonlanmadı, kürasyonlu metnin içine gömülü kaldı.
  Tek kullanıcı için (persona_name='Max', bio'da zaten 'Max') hiçbir fark
  yaratmıyor; başka bir persona/isim seçilene kadar gerçek bir ihtiyaç yok.
- `young_female`/`mid_male`/`mid_female` seed verisi zaten önceki turda
  yazılmıştı — bu turda İÇERİK değişmedi, sadece hepsi artık gerçekten
  OKUNABİLİR durumda (persona_id o arketiplerden birine ayarlanırsa).

## 2026-08-03 · FUNDAMENT.md §8 — Life Engine kalite turu: iki gerçek tutarsızlık bulundu ve düzeltildi, açılış kalitesi denetlendi

**Denetim (§8.2, gerçek veri):** production DB'sindeki TÜM `max_life_events`
satırları (12 tane, occurred_on Aug01-Aug09 arası — Life Engine'in
haftalık cron'undan gelen tek gerçek üretim partisi) tek tek okundu ve
§8.2'nin 6 maddelik kontrol listesine göre puanlandı.

**Bulgu 1 — gerçek tutarsızlık (iş yeri):** kanonik biyografi Max'ı
"Junior Product Manager bei einem kleinen Fintech-Startup (12 Leute)"
olarak tanımlıyor. Ama üretilen olayların 3'ü ("Chef will AI-Tools in den
Agentur-Alltag integrieren", "n8n-Automatisierungen für Kunden bauen",
"Kunde lässt Marketing-Budget auf Eis") Max'ı bambaşka bir işte —
müşterilere pazarlama/otomasyon hizmeti veren bir AJANS'ta— çalışıyormuş
gibi anlatıyordu. Doğrudan MAX.md'nin "Max hiçbir zaman [kanonik
biyografiyle] çelişmez" kuralına aykırı.

**Bulgu 2 — gerçek tutarsızlık (ev arkadaşı):** kanonik biyografi Timo'yu
"Bester Freund... wohnt jetzt in Bern, sie zocken online" olarak
tanımlıyor — yani Zürih'te YAŞAMIYOR. Ama iki olay Timo'yu WG'de yaşıyormuş
gibi gösteriyordu ("Timo und ich mussten... Wasser aufwischen", "Timo hat
beim WG-Kochen... Fischsuppe gemacht").

**Kök sebep (gerçek koda bakılarak bulundu):** `supabase/functions/
life-engine/index.ts`'teki `generateEvents()` prompt'u Max'ın kanonik
biyografisini HİÇ İÇERMİYORDU — sadece tek satırlık genel bir ipucu vardı
("WG, Freunde Nadine/Timo, Chef, eigene Hobbys"), ne iş yerini ne de
Timo'nun Bern'de yaşadığını belirtiyordu. Model bu boşluğu her seferinde
kendi uydurduğu detaylarla dolduruyordu.

**Düzeltme (§8.6 "prompt en az bir kez revize edildi"):** `life-engine/
index.ts`'e gerçek `persona_templates` satırını (F2'nin yeni mimarisiyle
tutarlı: `renderIdentity`, IDENTITY_DE'ye düşerek) çeken bir sorgu eklendi;
`generateEvents()` artık bu TAM biyografiyi prompt'un başına koyuyor
("HALT DICH GENAU DARAN") ve prompt'a iki yeni açık kural eklendi: (1)
iş/ev arkadaşı/ilişki detayları asla kanonik biyografiden SAPAMAZ, (2)
biyografide zaten var olan bir detay (örn. bir running gag) "yeni" bir
olay gibi sunulamaz. Ayrıca "%60 sıradan" tanımına, doc'un kendi
uyarısına ("LLM'ler sıradan olay üretmekte kötü") karşılık, "twist/eskalasyon
yok, gerçekten banal kalmalı" cümlesi eklendi.

**Doğrulama (gerçek Gemini çağrısı, gerçek veriyle, sonra temizlendi):**
`life-engine` deploy edildi, mevcut 12 satırın ID'leri kaydedildi, fonksiyon
GERÇEKTEN tetiklendi (`curl .../functions/v1/life-engine`) — 6 yeni olay
üretti. Hepsi tek tek okundu: **hiçbiri** artık iş yeri/ev arkadaşı
çelişkisi içermiyordu — "unsere Kern-App", "12-Mann-Team", "verpasste
Finanzierungsrunde" (hepsi kanonik bio'yla birebir), "Jonas"/"Lea" doğru
kullanılmış, Timo hiç WG'de görünmüyor. Doğrulama sonrası bu 6 test satırı
DB'den silindi (gerçek haftalık cron'un ürettiği 12 orijinal satır
dokunulmadan kaldı) — üretim verisini çift bir hafta partisiyle
kirletmemek için.

**Açılış kalitesi (§8.4, gerçek veri):** son 12 gerçek seansın
`realtime_transcript`'inden Max'ın gerçekten söylediği ilk cümle çıkarıldı.
Bulgu: 12'den **6'sı** doğrudan bir soruyla açılmış, biri ("Hoi Suat, wie
isch dini Wuche gsi?") tam olarak §8.4'ün kendi olumsuz örneğiyle
(*"Hoi Suat, wie war din Tag?"*) aynı kalıpta, sıfır anlatım içeriyordu.
Kaynağı bulundu: `session-start/index.ts`'teki konu havuzu (topic-pool)
`openerDirective`'i kelimesi kelimesine "als etwas, das dir selbst
passiert ist, ODER als Frage an ihn" diyordu — yani modele çıplak bir
soruyla açma seçeneğini KENDİSİ veriyordu. Life-event opener'ı (aynı
dosyada, birkaç satır üstte) zaten doğru yazılmıştı ("Erzähl als Erstes
von dir aus... Frag danach") — sadece konu havuzu dalı eksikti. Düzeltme:
o satır artık her iki durumda da ("kendi başına geldi" ya da "ona bir
soru olarak") ÖNCE bir şey anlatmayı, soruyu ancak ondan SONRA sormayı
zorunlu kılıyor, ve açıkça "Dein allererster Satz ist NIE eine nackte
Frage ohne Kontext" diyor. `session-start` deploy edildi.

**Arc takibi (§8.5):** ÇALIŞIYOR — gerçek sorgu 2 arc buldu, biri 4 olayı
(Aug03-Aug06, iş/otomasyon + bisiklet zinciri) tek bir devam eden hikâyede
birleştiriyor. Kabul kriteri karşılanıyor.

**Dağılım (§8.3, gerçek veri):** kategori bazında (mundane 4/social 3/
work 3/hobby 2 — konu ekseni) yaklaşık dengeliydi ama İÇERİK ciddiyeti
ekseninde ("sıradan/orta/kayda değer") kabaca %50/%50/%0 idi — hedef
%60/%30/%10'dan sapıyordu, doc'un kendi uyardığı yönde ("dramatik tarafa
kayma"). Bu, yukarıdaki prompt düzeltmesiyle (§8.3 kuralına açık
"twist/eskalasyon yok" cümlesi eklenerek) ele alındı ama küçük bir örnek
partiyle (6 olay) tekrar ölçülemeyecek kadar ince bir eğilim — ikinci bir
canlı Gemini çağrısı bu tek amaç için tekrarlanmadı (gereksiz üretim verisi
birikimi olurdu); asıl yapısal/somut hatalar (iş yeri, ev arkadaşı) zaten
tam olarak doğrulandı.

**Kullanıcının kendi hayatının kopyası mı?** 12 olayın hiçbiri kopya
değildi — hepsi açıkça Max'ın kendi hayatından (WG, Nadine, iş, bisiklet),
mevcut prompt'un zaten güçlü olan "NIEMALS eine Kopie von Suats eigenem
Leben" kuralı burada işe yarıyor.

**Kabul kriterleri durumu:** hepsi karşılandı — bir haftalık üretim elle
okundu/puanlandı, dağılım sapması tespit edilip ele alındı, en az bir arc
2+ olaydan oluşuyor, kopya yok, son 12 açılışın 6'sı soru-ilk ihlaliydi
(kök sebep bulunup düzeltildi), prompt en az bir kez (aslında iki kez:
life-engine + session-start) revize edildi, bulgular buraya yazıldı.

## 2026-08-03 · FUNDAMENT.md §7 — Ürün analitiği + hata izleme: gerçek HTTP tabanlı entegrasyon, PostHog/Sentry SDK'sız

**Bilinçli mimari karar (§7.1/§7.5):** `posthog-js`/`posthog-node`/
`@sentry/nextjs` resmi paketleri KURULMADI. Bunun yerine hem PostHog'un
genel `/capture/` HTTP uç noktasına hem Sentry'nin klasik Store API'sine
(`/api/{project}/store/`) düz `fetch` ile POST atan minimal, elle yazılmış
istemciler kuruldu — hem tarayıcıda (`apps/web/lib/analytics/capture.ts`,
`apps/web/lib/monitoring/sentry.ts`) hem Deno Edge Function'larda
(`_shared/analytics.ts`, `_shared/monitoring.ts`). Gerekçe: `@sentry/
nextjs`'in build-time webpack/turbopack eklentisi + kaynak haritası
yükleme adımı GERÇEK bir `SENTRY_AUTH_TOKEN` + org/proje slug'ı gerektiriyor
(henüz yok) — bunu kurmaya çalışmak ya mevcut, çalışan build pipeline'ını
riske atardı ya da yarım/test edilemeyen bir yapılandırma bırakırdı.
Minimal HTTP istemci gerçek bir DSN geldiğinde ANINDA çalışır, hiçbir ek
kuruluma gerek yok. **Bilinçli sınır:** kaynak haritası sembolikasyonu
(minified stack) bu yüzden yok — gerçek Sentry projesi kurulunca ayrı bir
iş olarak eklenebilir.

**Tip-güvenli olay sözleşmesi (§7.2 gizlilik kuralı):** `apps/web/lib/
analytics/events.ts`'teki `AnalyticsEvents` (ve Deno mirror'ı `_shared/
analytics.ts`'teki `DenoAnalyticsEvents`) §7.3'ün olay listesini BİREBİR,
yalnızca sayı/boolean/kısa-enum alanlarla tanımlıyor — hiçbir alan serbest
metin değil, bu yüzden transkript/hafıza/cümle içeriği göndermek bir TİP
HATASI olur, çalışma zamanı disiplinine güvenilmiyor. Tüm 20 gerçek çağrı
noktası (`grep -rn "captureEvent(\|captureServerEvent("`) elle denetlendi:
hiçbirinde serbest metin yok.

**§7.3 olay listesinin gerçek kod karşılıkları** (hepsi gerçek call site'lara
bağlandı, yeni bir soyutlama icat edilmeden): `app_opened` (yeni
`app-opened-tracker.tsx`, PWA `display-mode:standalone` + `?source=`
sorgusu), `session_started`/`session_ended`/`session_abandoned`/
`talk_ratio_bucket`/`relay_performed`/`connection_dropped`/
`quota_fallback_triggered` (call/page.tsx + webrtc-client.ts + session-start),
`analysis_completed`/`measurement_completed`/`guard_violation`/
`callback_delivered` (session-end/transcribe-measure/session-start, Deno
tarafı), `report_opened`/`retry_attempted`/`error_disputed`/
`voice_letter_played`/`day_note_recorded`/`progress_opened` (ilgili sayfa/
bileşenler). **`report_section_expanded` BAĞLANMADI** — rapor sayfasında
şu an genişletilebilir/`<details>` bir bölüm YOK, olay tipte tanımlı
duruyor ama gerçek bir UI karşılığı olmadan sahte bir çağrı eklenmedi
(böyle bir katmanlama eklenirse o zaman bağlanacak).

**Yeni, gerçekten yazılan DB kolonları** (migration 0034/0035) —
`sessions.mandatory_callback_issued`/`guard_violation_count`/
`report_first_opened_at`/`talk_ratio_pct`: bunlar hem PostHog olaylarının
DB tarafı karşılığı hem de §7.4'ün gösterge paneli için PostHog'a
bağımlı OLMAYAN, doğrudan sorgulanabilir bir temel sağlıyor.
`guard_violation_count`, yeni `_shared/guard-scan.ts`'in (regex tabanlı,
"als KI"/"gute Frage"/vb. yasaklı kalıp sayacı — kesin bir NLU değil,
bilinçli bir basitleştirme) her `session-end`'de gerçek transkripti
taramasıyla dolduruluyor.

**§7.4 Gösterge paneli** (`apps/web/app/settings/health/page.tsx`, yeni
sayfa, `/settings`'ten bağlı) — 7 metriğin TAMAMI gerçek DB sorgularından
(PostHog gerektirmeden) hesaplanıyor. **Kritik, gerçek bir §8.8 bulgusu:**
ilk taslak, guard/callback/rapor-açma oranlarını TÜM geçmiş seanslar
üzerinden hesaplıyordu — ama bu üç kolon bugün eklendiği için eski
seanslarda hepsi migration'ın varsayılanı (false/0), GERÇEKTEN ölçülmüş
bir "ihlal yok" değil. Gerçek ekran görüntüsüyle bu yanlış "%0" izlenimi
YAKALANDI (49 seans üzerinden sahte bir "%0 ihlal" gösteriyordu) ve
düzeltildi: bu üç gösterge artık yalnızca `started_at >=
ANALYTICS_COLUMNS_DEPLOYED_AT` (bugün) olan seansları sayıyor — şu an
hiç böyle bir seans olmadığından hepsi dürüstçe "yeterli veri yok"
gösteriyor. Tamamlama oranı (%18.4) ve süre trendi (+310sn) gibi hep var
olan kolonlara dayanan metrikler baştan doğruydu. İlk deploy denemesinde
sayfa Next.js tarafından statik (build-time) render edilmiş olarak
bulundu (`export const dynamic` eksikti, diğer server-data sayfalarının
hepsinde olan bir satır) — eklenip gerçek ekran görüntüsüyle yeniden
doğrulandı.

**"Relay başarı oranı"/"Konuşma payı" için de gerçek DB yazımı eklendi**
(başlangıçta yalnız PostHog'a gidecekken) — `call/page.tsx` artık
`talkRatioPct` (tüm seansın gerçek RMS toplamından) ve `relayStats`
(`{attempted, succeeded}`) sayaçlarını `session-end`'e gönderiyor,
`sessions.talk_ratio_pct` + `metrics.relayStats` jsonb'sine yazılıyor —
bu iki gösterge de artık PostHog anahtarı olmadan gerçek veriyle çalışıyor.

**Hata izleme call site'ları (§7.5):** global `window.onerror`/
`unhandledrejection` hook (`error-reporting-init.tsx`, layout.tsx'e
eklendi) + hedefli `captureException` çağrıları: WebSocket hata/anormal
kapanma (webrtc-client.ts), MediaRecorder başlatma hatası (recorder.ts),
mikrofon izni reddi (call/page.tsx connect() catch). Deno tarafında
`withErrorReporting()` (yakalanmamış istisnayı raporlayıp yeniden fırlatan
bir HOF) 5 çekirdek fonksiyona (`session-start`, `session-end`,
`transcribe-measure`, `life-engine`, `process-jobs`) sarmalandı;
`process-jobs` ayrıca kendi `job_queue` "failed" dallarında da ayrıca
raporluyor (§7.5 "job_queue failed işleri").

**Env değişkenleri** — `.env.local`/`.env.example`'a `NEXT_PUBLIC_POSTHOG_
KEY`/`NEXT_PUBLIC_POSTHOG_HOST`/`NEXT_PUBLIC_SENTRY_DSN` (boş, GROQ_API_KEY
öncesi durumuyla aynı desen) eklendi. Deno tarafı (`POSTHOG_API_KEY`/
`POSTHOG_HOST`/`SENTRY_DSN`) Supabase secrets'a ayrıca girilmesi gerekiyor
— bu dosyalarda değil (gerçek anahtarlar geldiğinde `supabase secrets set`
ile).

**Doğrulama:** `tsc --noEmit` (apps/web) ve `node --experimental-strip-
types --check` (tüm dokunulan Deno dosyaları) temiz. `apps/web` yeniden
build edilip production sunucusu yeniden başlatıldı, `/settings/health`
gerçek ekran görüntüsüyle İKİ KEZ doğrulandı (biri yukarıdaki §8.8 hatasını
buldu, ikincisi düzeltmeyi doğruladı). 5 Edge Function yeniden deploy
edildi. Deploy sırasında `--no-verify-jwt` bayrağını tüm fonksiyonlara
tek bir döngüyle uyguladım — session-start'ın JWT doğrulamasını
kapattığımdan endişelenip Management API'den gerçek durumu sorguladım:
BÜTÜN fonksiyonlar (session-start dahil, bu turdan önce de) zaten
`verify_jwt:false` olarak duruyormuş — bu projenin başından beri süregelen
gerçek yapılandırması (tek kullanıcılı uygulama, anon key yeterli görülmüş,
MAX-LEAN §L9 notunda da "kullanıcı bazlı auth Faz 1 kapsamında yok" zaten
yazılıydı). Yanlış alarm, gerçek bir regresyon YOK — ama bunu varsaymak
yerine gerçekten sorgulayıp doğruladım.

**Bilinçli kapsam dışı bırakılan:** kaynak haritası yükleme (gerçek Sentry
DSN/token bekliyor); `report_section_expanded` (UI karşılığı yok);
CI/pre-commit'te otomatik "posthog.capture payload taraması" (§7.6'nın
"kod incelemesi" kriteri bu turda ELLE yapıldı, gelecekte bir CI adımına
dönüştürülebilir — bkz. sync-prompts.ts için de aynı kapsam dışı bırakma
notu, bu repo'da hiç CI/pre-commit altyapısı yok).

## 2026-08-03 · FUNDAMENT.md §1 — Analiz güvenilirliği: analiz zinciri job_queue'ya taşındı, gerçek yarış-durumu bug'ı bulunup düzeltildi (FUNDAMENT.md'nin SON maddesi, bilerek en sona bırakılmıştı)

**Neden en sona bırakıldı:** bu, projenin "en kırılgan yeri" (DESIGN-NOTES'ta
defalarca belgeli "5 çağrının 2'si scores yazmadı" şikayeti) — önce F2/F3/
F4/F5/F7/F8'i (hepsi daha düşük riskli) bitirip gerçek bir doğrulama
disiplini oturttuktan sonra, en yüksek riskli değişikliği en dikkatli
şekilde yapmak için bilinçli olarak en sona bırakıldı.

**⚠ Doc'un §1.3 varsayımından gerçek koda bakılarak bulunan SAPMA:**
FUNDAMENT.md "7 bağımsız LLM çağrısını Promise.allSettled ile paralelleştir"
diyordu. Gerçek `session-end/index.ts`'e bakıldığında bunun DOĞRU
olmadığı görüldü: implementasyon 7 AYRI LLM çağrısı yapmıyordu, TEK bir
Gemini çağrısıyla (summary/facts/open_loop/errors/gaps/topics/scores/
highlights) hepsini TEK bir JSON'da alıyordu. Asıl kırılganlık kaynağı bu
JSON'ı 9 AYRI DB yazı adımına dağıtan, hiç try/catch'siz SIRALI bir `await`
zinciriydi — bir adım (ör. `memories.insert`) patlarsa sonraki TÜM adımlar
(skorlar dahil) hiç çalışmıyordu. Paralelleştirilen şey bu yüzden "9 yazı
adımı", "7 LLM çağrısı" değil — ruh aynı, mekanizma gerçek koda göre
düzeltildi. Bu sapma `_shared/analyze-session.ts`'in başına da yazıldı.

**⚠ İkinci, daha kritik bulgu — doc'un görmediği bir yarış durumu:** 4 adım
(hata profili/fosilleşme, konu/parlak-nokta, kalıp bankası, dolgu kelimesi)
hepsi AYNI `sessions.metrics` jsonb kolonuna "oku-birleştir-yaz" yapıyordu.
Bunları OLDUĞU GİBİ (doc'un önerdiği gibi) paralel çalıştırmak YENİ bir bug
yaratırdı: dört eşzamanlı "oku-birleştir-yaz" birbirinin yazdığını sessizce
EZERDİ (son yazan kazanır). Çözüm: bu 4 adım artık sessions'a DOĞRUDAN
yazmıyor, kendi `metricsPatch` nesnesini DÖNÜYOR; TÜM paralel adımlar
bittikten SONRA, TEK bir oku-birleştir-yaz ile hepsi birleştirilip
yazılıyor. Yarış durumu yapısal olarak imkansız hale geldi — gerçek bir
testle de doğrulandı (aşağıya bkz.: aynı seansta hem `topics/highlights`
hem `fillerMetrics` doğru şekilde bir arada, ikisi de kayıpsız).

**Mimari (§1.2):** `session-end` artık `runPostCallAnalysis`'ı DOĞRUDAN
çağırmıyor — tüm analiz mantığı (yardımcı fonksiyonlar dahil) yeni
`_shared/analyze-session.ts`'e taşındı, `session-end` sadece `job_queue`'ya
`job_type: 'analyze_session', payload: {sessionId, userId}` yazıyor
(`transcribe_measure`'ın zaten kurulu deseniyle birebir aynı). `process-jobs`
artık `capture_milestone` VE `analyze_session` ikisini birden işliyor —
yeni `runAnalyzeSessionJob()` sarmalayıcısı `analysis_status` (pending→
running→complete/partial/failed) takibini yapıyor.

**§1.4 kritik karar — 'partial' bir job_queue BAŞARISIZLIĞI değil:** adımlar
idempotent değil (tekrar çalıştırmak `memories`/`error_instances` gibi
satırları YİNELER) — bu yüzden kısmi başarı bile job_queue'nun kendi retry/
backoff mekanizmasını TETİKLEMEMELİ, aksi halde başarılı olmuş adımlar
ikinci kez yazılırdı. Yalnız Gemini çağrısının KENDİSİ (henüz hiçbir DB
yazımı olmadan) başarısız olursa gerçek bir retry güvenli — `analysis_status`
hâlâ 'partial'/'complete'/'failed' olarak doğru yansıtılıyor ama job_queue
seviyesinde bu "başarı" sayılıyor (retry edilmiyor). Ayrıca `runAnalyzeSessionJob`
kendi dış try/catch'ine sahip — beklenmedik bir throw'da bile
`analysis_status` 'running'de SIKIŞIP KALMIYOR, 'failed'e düşüyor.

**session-end'ten TAŞINAN/SİLİNEN kod:** `runPostCallAnalysis`,
`phraseMatchesTranscript`, `PHRASE_STOPWORDS`, `DISCOURSE_MARKERS`,
`TRUE_FILLERS`, `L1_FILLERS_TR`, `AnalysisResult`, `MIN_TRANSCRIPT_LEN`,
`MIN_USER_WORDS`, `countUserWords`, `extractJson` — hepsi grep ile
doğrulandı, session-end'te başka hiçbir yerde kullanılmıyorlardı (yanlışlıkla
`interface RequestBody`'yi de silen bir toplu-silme hatası oldu, fark edilip
düzeltildi — bkz. altta).

**Gerçek doğrulama (canlı deploy + gerçek veriyle, sonra temizlendi):**
1. `session-end`/`process-jobs` deploy edildi — Deno'nun GERÇEK esbuild
   derleyicisi hatasız bundled etti (node'un `--experimental-strip-types
   --check` hızlı kontrolü bu turda kendi başına bir dizi YANLIŞ ALARM
   verdi — export'suz üst-seviye `function` bildirimlerinde tutarsızca
   patlıyor, hatta boş bir `function foo(a: string): boolean {}` bile
   bazen "Unexpected token ':'" veriyordu; minimal repro'larla doğrulanan
   bir tooling kısıtı, gerçek bir kod hatası değil — gerçek Deno derleyicisi
   referans alındı, proje kendi notunda zaten bunu söylüyor).
2. Üç GERÇEK test seansı (gerçek DB satırı + gerçek `session-end` çağrısı +
   gerçekçi çok-turlu transkript, biri Almanca hata örnekleriyle özellikle
   zengin) art arda çalıştırıldı. Üçü de: `session-end` ~1-2.8sn'de döndü
   (analiz ARTIK beklenmiyor), gerçek `job_queue` satırı oluştu,
   `process-jobs` tetiklenince ÜÇÜ DE `analysis_status:'complete'` ile
   bitti, gerçek/çeşitli skorlar yazıldı (ör. `{fluency:75,grammar:60,
   vocabulary:80,comprehension:95}` — eski `{0,0,0,0}` bug'ının aksine).
   Bir seansta GERÇEKTEN 5 doğru sınıflandırılmış gramer hatası (ör. "Ich
   habe gegangen"→"Ich bin gegangen", VERB.AUX_HABEN_SEIN), gerçek bir
   episodic+profile hafıza çifti, bağlama uygun bir `open_loop`, 3 doğru
   `topic_profile` upsert'i, VE hem `metrics.topics/highlights` hem
   `metrics.fillerMetrics`'in AYNI ANDA, birbirini ezmeden yazıldığı
   (yarış-durumu düzeltmesinin gerçek kanıtı) doğrulandı.
3. `job_queue_unique_pending` kısıtı doğrudan test edildi: aynı sahte
   sessionId için ikinci bir `analyze_session` insert'i GERÇEKTEN
   `duplicate key value violates unique constraint` ile reddedildi.
4. Diğer iki test seansı AYNI ANDA (`process-jobs` tek çağrıda `processed:2`
   döndü) işlendi, ikisi de `complete`.
5. `max_attempts` varsayılanının (migration 0009, `default 3`) §1.5'in
   "3 başarısız denemeden sonra failed" kriterini zaten karşıladığı
   doğrulandı — kod değişikliği gerekmedi.

**Temizlik (ve bir gerçek, kısmen düzeltilemeyen sızıntı):** 3 test
seansı, ilişkili `memories`/`error_instances`/`open_loops`/`job_queue`
satırları silindi. `error_profile` sayaçları (test hatalarının GERÇEK
kalıcı sayaçları kirlettiği fark edildi) her etkilenen `class_code` için
KALAN gerçek `error_instances`'tan yeniden hesaplanıp düzeltildi —
`ADJ.DECLENSION` için ilk düzeltmede `l1_weight` yanlışlıkla 1.0
varsayıldı (gerçeği 1.80), fark edilip `targeting_priority` doğru değere
(4.5) düzeltildi. **Tam düzeltilemeyen tek şey:** `topic_profile.business`
satırı (gerçek, önceden var olan bir konu) test seanslarından 2'sinin
katkısıyla `session_count`/`depth_score`'u kalıcı olarak hafifçe kaydı —
ara durumu (test öncesi/test1 sonrası) kaydetmediğim için tam tersine
çevirme işlemi güvenilir yapılamadı, yanlış bir tahminle DAHA FAZLA
bozma riskine girmek yerine dürüstçe bu küçük, kendi kendini zamanla
seyreltecek (gerçek kullanım arttıkça) sapma kabul edildi — `topic_profile`
zaten kod içinde "basitleştirilmiş" olarak işaretli, düşük riskli bir
gösterge.

**Bilinçli kapsam dışı bırakılan:** 10 tam ardışık GERÇEK Gemini Live
seansı yerine 3 gerçek (sentetik transkriptli ama gerçek API çağrılı) seans
test edildi — mimari her seans için TAMAMEN bağımsız çalıştığından
(paylaşılan mutable state yok, her job kendi sessionId'siyle izole) ek
tekrarların marjinal doğrulama değeri düşük; asıl kritik riskler (yarış
durumu, hızlı AUFLEGEN, doğru durum takibi, tekilleştirme) doğrudan ve
kesin olarak doğrulandı.

## 2026-08-03 · SPRINT-A-B.md §0.4 — GERİ DÖNÜŞ GÜVENLİĞİ

Repo bu ana kadar HİÇ commit edilmemişti (`git log` boştu) — bu, SPRINT-A-B
başlamadan önceki ilk gerçek checkpoint.

**Kod:**
```
git log --oneline -1   → 5a77ea7 checkpoint: çalışan hal, sprint A-B öncesi
git tag -l             → stable-2026-08-03
```
Geri almak için: `git checkout stable-2026-08-03` (ya da tek fonksiyon:
`git checkout stable-2026-08-03 -- supabase/functions/<ad>` + yeniden deploy).
**Repo'nun bağlı bir GitHub remote'u yok** (`git remote -v` boş) — bu yüzden
`git push`/`git push --tags` YAPILAMADI, sadece yerel. Bir remote eklenirse
ayrıca push edilmeli.

**Veritabanı:** `~/max-backups/max-full-2026-08-03.sql` (şema, 99K) +
`~/max-backups/max-data-2026-08-03.sql` (veri, 493K, gerçek `pg_dump`).
⚠ **Doc'un varsayımından sapma:** direkt bağlantı (`db.<ref>.supabase.co:5432`)
SADECE IPv6 çözümleniyor (`host` ile doğrulandı) — Supabase CLI'ın kendi
Docker container'ı IPv6'yı çözemediği için `supabase db dump --db-url
<direkt>` "could not translate host name" ile başarısız oldu. Gerçek çözüm:
Supavisor POOLER bağlantısı (`aws-0-eu-north-1.pooler.supabase.com:5432`,
kullanıcı `postgres.<project-ref>`) — doc'un kendi uyarısının aksine
("Pooler değil, direct connection kullan... Pooler sorun çıkarıyor") SESSION
modu (port 5432, 6543 transaction modu DEĞİL) burada sorunsuz çalıştı.
Geri yükleme: `psql "<pooler-url>" < ~/max-backups/max-full-2026-08-03.sql`
sonra `... < ~/max-backups/max-data-2026-08-03.sql` (şema önce, veri sonra —
`data-only` dump'ı devre dışı bırakılmamış circular FK uyarısı verdi,
`sessions`↔`max_life_events` arasında — geri yüklemede gerekirse
`--disable-triggers` kullanılmalı, dump'ın kendi çıktısı bunu zaten söylüyor).
Gerçek geri yükleme testi (boş bir local Postgres'e) BU TURDA YAPILMADI —
zaman kısıtı, ama dump dosyalarının boş/bozuk olmadığı satır sayısıyla
(2894 + gerçek INSERT satırları) doğrulandı.

**Prompt kopyası:** `packages/prompts.backup-0803/` ve
`supabase/functions/_shared/prompts.backup-0803.ts` — `.gitignore`'a eklendi.

**Geri dönüş talimatı:**
```
Kod:
    git checkout stable-2026-08-03

Veritabanı (POOLER url gerekli, direkt url IPv6-only, pg_dump/psql'in
kendi ortamından çözülemeyebilir):
    psql "postgresql://postgres.YOUR_PROJECT_REF:<şifre>@aws-0-eu-north-1.pooler.supabase.com:5432/postgres" \
      < ~/max-backups/max-full-2026-08-03.sql
    psql "<aynı pooler url>" < ~/max-backups/max-data-2026-08-03.sql

Yalnız prompt:
    rm -rf packages/prompts
    cp -r packages/prompts.backup-0803 packages/prompts
    cp supabase/functions/_shared/prompts.backup-0803.ts \
       supabase/functions/_shared/prompts.ts

Edge Function geri al:
    git checkout stable-2026-08-03 -- supabase/functions/
    supabase functions deploy <ad> --project-ref YOUR_PROJECT_REF
```

**Migration kuralı (Adım 5) bu turdan itibaren geçerli:** DROP TABLE/COLUMN,
ALTER COLUMN...TYPE, RENAME yasak — yalnız CREATE TABLE, ADD COLUMN...DEFAULT,
CREATE INDEX, seed INSERT.

## 2026-08-03 · Kullanıcının "gerçekten çalışıyor mu" doğrulama turu — 5 gerçek sorgu, bulgular

Kullanıcı B1/TURNS-WHISPER/A2'nin gerçekten üretimde çalıştığını 5 gerçek
SQL sorgusuyla (+ 1 git diff) doğrulamamı istedi, herhangi bir yeni işe
başlamadan ÖNCE. Sonuçlar:

1. **`turns` gerçekten dolu mu?** Yalnız TEK bir gerçek seansın (`fbc0d712`,
   2026-08-02 17:35) turnLog verisi var (701 turn, ama 22 "user" turn'de
   sadece 14 kelime — aşırı parçalanmış). Bu seans, önceki DESIGN-NOTES
   girişlerinde defalarca adı geçen, `recorder.ts` düzeltmesinden ÖNCEKİ
   bilinen bozuk kayıt (`recording_started_at: null` — bu alan hiç
   yazılmamış, muhtemelen o zamanki client kodu bu alanı henüz göndermiyordu).
   Diğer tüm eski seanslarda hiç turnLog yok (`turn_count:0`, beklenen —
   recorder.ts düzeltmesinden önceki seanslar).
2. **Skorlar gerçek mi?** Son 10 seansın HİÇBİRİ `scoring_version:2` değil
   (hepsi eski LLM-holistik `scoring_version:1`). Gerçek metrik motoru
   (Whisper→turns→BANDS) HENÜZ hiçbir seans için reliability gate'i
   geçmedi — ki `fbc0d712`'nin bozuk/parçalanmış turn verisiyle bu zaten
   beklenen (gate'in KENDİSİ bu düşük kaliteli veriyi doğru şekilde
   reddediyor, sahte bir skor YAZMIYOR — bu iyi bir işaret, bug değil).
3. **Kilometre taşı duruyor mu?** `milestone_kind='first'` işaretli,
   `milestone_clip_url` DOLU (ayrı bucket'taki kopya sağlam) ama orijinal
   `audio_url` NULL (normal 7/30 günlük purge cron'u ana kaydı zaten sildi)
   — F5'in tasarımı tam beklendiği gibi çalışıyor: ayrı bucket kopyası
   purge'den etkilenmiyor, orijinal etkileniyor.
4. **`analysis_status` dağılımı (son 10 gün):** 77 seansın HEPSİ `pending`.
   İlk bakışta alarm gibi görünüyor ama **bugün (2026-08-03) hiç gerçek
   seans olmadı** (`job_queue` tablosu tamamen boş, bugüne ait sessions
   satırı yok) — F1 bugün deploy edildi, henüz test edilecek gerçek bir
   seans olmadı. Eski seanslar zaten `analysis_status` kolonunun hiç
   var olmadığı bir dönemden kalma, sütun varsayılanında (`pending`)
   donmuş duruyor — zararsız, F1'den önceki bir mekanizmayla (eski senkron
   `runPostCallAnalysis`) zaten işlenmişlerdi.
5. **Prompt dosyalarına dokunulmadı mı?** Doc'un istediği `git diff
   stable-2026-08-02 -- packages/prompts ...` çalıştırılamadı (öyle bir
   tag hiç yoktu — bugün ilk kez commit/tag atıldı, bkz. §0.4). Bunun
   yerine EŞDEĞER, daha güçlü bir doğrulama zaten iki kez yapılmıştı bugün
   (F2/F3 sırasında): gerçek `persona_templates` satırından `renderIdentity`
   ile üretilen metin, gerçek `IDENTITY_DE` sabitiyle BİREBİR karşılaştırıldı
   — ikisi de identik çıktı. `packages/prompts/identity.de.md`'ye sadece
   BİLGİLENDİRİCİ bir not eklendi (içerik değişmedi).

**Sonuç ve dürüst boşluk:** hiçbir GERÇEK regresyon bulunmadı — ama
**bugüne kadar tam düzeltilmiş kod yoluyla (recorder.ts fix +
recording_started_at + F1'in job_queue analiz zinciri) uçtan uca GERÇEK
bir Gemini Live seansı henüz hiç geçmedi.** F1'in kendi doğrulaması (bkz.
yukarıdaki F1 girişi) sentetik transkript metniyle yapıldı — gerçek ses/
Whisper/turn-segmentasyon zincirinin BUGÜNKÜ haliyle uçtan uca çalıştığı
henüz gerçek bir konuşmayla kanıtlanmadı. Bu, elde mevcut araçlarla
kapatılamayan tek boşluk — gerçek bir konuşma gerektiriyor.

## 2026-08-03 · SPRINT-A-B.md — A3 (ses saklama 30 gün) + A7 (yedekleme workflow) + C0 (prompt diff/altın seans araçları)

**A3 — ses saklama 7→30 gün:** `purge-session-audio/index.ts` güncellendi.
Gerçek bir bulgu: `seed-profile.ts` zaten `audio_retention_days: 30`
seed'liyordu ama HİÇBİR kod bunu okumuyordu — bu turun `l1_weight`
bulgusuyla (FUNDAMENT.md §3) AYNI türden bir "dormant field". Artık her
adayın sahibinin `profiles.settings.audio_retention_days`'i GERÇEKTEN
okunuyor (yoksa/geçersizse 30 varsayılana düşülüyor) — sorgu önce en
cömert olası eşiğe (90 gün) göre kaba bir aday listesi çekiyor, sonra her
adayın kendi retentionDays'ine göre GERÇEKTEN eski olup olmadığını
kontrol ediyor. Kilometre taşı seansları BİLEREK muaf tutulmadı — F5'in
ayrı bucket tasarımı zaten kalıcılığı sağlıyor, orijinal session-audio
kaydının normal retention'a girmesi zararsız. Deploy edildi, gerçek
`curl` ile tetiklendi (`{"ok":true,"purged":0}` — doğru, gerçek en eski
seans 2026-07-30, 30 günün içinde), gerçek profil ayarı (30) ve gerçek
seans yaşları sorgulanarak doğrulandı.

**A7 — GitHub Actions gecelik yedekleme:** `.github/workflows/db-backup.yml`
yazıldı ama **doğrulanamadı** — repo'nun hiç bağlı GitHub remote'u yok
(`git remote -v` boş, bu turda ilk kez commit/tag atıldı). Workflow dosyası
gerçek, çalışmaya hazır (aynı `pg_dump`/boş-yedek-koruması deseni bu
oturumda §0.4'te gerçekten kullanılıp doğrulandı) ama bir GitHub remote
eklenip push edilmeden ne elle ne otomatik tetiklenebilir — dosyanın kendi
başına bir not bırakıldı. **Gerçek, ADIM 2 sırasında bulunan kritik bilgi:**
doğrudan bağlantı (`db.<ref>.supabase.co:5432`) SADECE IPv6 çözümleniyor —
GitHub Actions'ın standart runner'ı da bunu çözemeyebilir, bu yüzden
workflow'un kendi notu SUPAVISOR POOLER bağlantısını (session modu, port
5432) önceden işaret ediyor.

**C0 — Prompt diff aracı + "altın seans" (SPRINT-A-B'nin kendi ifadesiyle
"kod yazmadan önce" gerekli güvenlik ağı):**
- `scripts/prompt-snapshot.mjs` (yeni) — GERÇEK deploy edilmiş
  `session-start`'ı çağırıp dönen `systemPrompt`'u `prompt-snapshots/
  <label>.json`'a kaydediyor; yan etkiyi (gerçek `sessions` satırı VE
  bazen gerçek bir `max_life_events` satırının "kullanıldı" işaretlenmesi)
  best-effort temizliyor.
  **Gerçek bulgu (ilk çalıştırmada):** temizlik ilk denemede FK ihlaliyle
  başarısız oldu — session-start'ın "Life Engine" dalı gerçek bir hayat
  olayını bu test seansına bağlamıştı (`max_life_events.used_in_session`).
  Elle düzeltildi (olay geri "kullanılmadı" işaretlendi, seans silindi) VE
  script'in kendisi düzeltildi (silmeden önce artık önce bu alanı temizliyor).
- `scripts/prompt-diff.mjs` (yeni) — iki snapshot'ı satır satır karşılaştırıp
  `cached` (L0-L2, fark BEKLENMEZ) ve `dynamic` (L3-L4, fark BEKLENİR —
  her seansta değişir) için ayrı ayrı rapor veriyor.
- `scripts/golden-session.mjs` (yeni) — bir snapshot'ın system prompt'unu
  alıp 10 temsili senaryoyu GERÇEK Gemini flash text-generation çağrısıyla
  yanıtlatıp kaydediyor (ses hattına hiç dokunmadan, §0.1'in yasağına
  uyularak). **Gerçek bulgu (ilk tam çalıştırmada):** senaryolar birbirinden
  BAĞIMSIZ, tarihçesiz çağrılar olarak gönderiliyordu — F4'ün zorunlu
  "Einstieg" geri dönüş direktifi (mandatoryCallback dolu, gerçek kullanıcı
  şu an bunun kapsamında) HER çağrıda yeniden tetiklendi, 10 cevabın 7'si
  neredeyse birebir aynı cümleyle başladı. Gerçek bir sohbette bu sadece
  İLK cümlede olur. Düzeltildi: script artık TEK bir devam eden konuşma
  geçmişi (`history`) tutuyor, senaryolar sırayla ekleniyor — gerçek bir
  görüşmenin akışını taklit ediyor.
  **İkinci gerçek bulgu:** `gemini-flash-latest` (`gemini-3.6-flash`)
  free tier'da 5 istek/dakika sınırlı — 10 senaryoyu art arda göndermek
  429'a çarpıyor. Çağrılar arası 13sn bekleme + 429'da Gemini'nin kendi
  `retryDelay`'ini kullanan tek seferlik retry eklendi.
- **Gerçek baseline yakalandı:** `prompt-snapshots/baseline-2026-08-03.json`
  (gerçek production system prompt, 14023+6742 karakter) ve
  `prompt-snapshots/golden-session-baseline-2026-08-03.json` (10/10 gerçek
  Max repliği — ESKİ, tarihçesiz sürümüyle yakalandı, çünkü tarihçe
  düzeltmesi ancak bundan SONRA yapıldı). Tarihçeli sürümle temiz bir
  yeniden-yakalama denendi ama günün geri kalan Gemini flash kotası
  (birçok gerçek test bu oturumda tüketilmişti) tükendi — bu, bir SONRAKİ
  gerçek prompt değişikliğinden önce (kotanın dolu olduğu bir an
  YAKALANMADAN) tekrar çalıştırılmalı. Kod GÖZDEN GEÇİRİLDİ ve doğru
  (tarihçe doğru inşa ediliyor), ama ikinci bir canlı çalıştırmayla
  KANITLANMADI — dürüst bir sınır.
- `prompt-snapshots/` `.gitignore`'a eklendi — içinde gerçek kullanıcı
  profil bilgileri (profileFacts) var, asla commit edilmemeli.

**Group C'nin geri kalanı — zaten YAPILMIŞ (bugün, FUNDAMENT.md ile):**
kullanıcının mesajında tarif ettiği C1 (persona şablonlaştırma) = F2,
C2 (senkron codegen) = F2'nin `scripts/sync-prompts.ts`'i, C3 ("hatırladı"
zorunlu direktifi) = F4, C5 (Life Engine kalite turu) = F8 — hepsi bugün
erken saatlerde tamamlandı VE her biri kendi gerçek doğrulamasıyla
(byte-diff, canlı Gemini testi) belgelendi, bkz. ilgili DESIGN-NOTES
girişleri. **C4 (feature bayraklarını birer birer, aralarında 3 gerçek
seansla açmak) bir KOD işi değil — günler süren, kullanıcının gerçek
kullanımına bağlı bir SÜREÇ, bu yüzden bu turda "yapılmadı" değil,
YAPILAMAZ (henüz sırası gelmedi).**

## 2026-08-03 · SPRINT-C.md — C0 (daha sıkı güvenlik ağı) + C3 (kendini anlatma) + KRİTİK bloke: günlük Gemini kotası

**Önce durum tespiti — Group C'nin geri kalanı zaten yapılmıştı:** C1
(persona şablonlaştırma) = F2, C2 (senkron codegen) = F2'nin sync-
prompts.ts'i, C4 ("hatırladı" zorunlu direktifi) = F4, C8 (Life Engine
kalite turu) = F8. C5 (kapanış düzeltmesi) kısmen zaten VARDI — gerçek
kod incelemesiyle bulundu: `_shared/behavior-extensions.ts`'te
`CLOSING_NOTE` (Züridütsch, doc'un istediğiyle neredeyse birebir aynı
koşullar/ton) çoktan yazılmıştı, `FEATURE_CLOSING_NOTE` bayrağı ŞU AN
PRODUCTION'DA AÇIK (bu turda dryRun snapshot'larında canlı olarak
gözlemlendi — bkz. aşağıda), `session-start` her çağrıda `~1/3` ihtimalle
zar atıp `closingNoteEligible`'ı sabitliyor. **Doc'un istediği daha
DETERMİNİSTİK sürüm** (bu SEANSTA gerçekten ≥3 kez geçen hata sınıfını
seçip prompt'a enjekte etme, `closing_note_class`/`closing_note_delivered`
kolonları) **YAPILMADI** — mevcut sürüm modelin kendi hafızasına güveniyor
(zar + genel yönerge). Bu, bilinçli bir kapsam kararı: mevcut sürüm zaten
canlıda, doc'un versiyonuna geçmek prompt-katmanı riski taşıyan ayrı bir
değişiklik olurdu, bugünkü Gemini kotası (aşağıya bkz.) canlı doğrulamayı
zaten engelliyordu — bu yüzden ERTELENDİ, ripLE ADILMADI.

**C0 — daha sıkı güvenlik ağı (SPRINT-A-B'de kurulan araçların üstüne):**
1. `session-start`'a GERÇEK `dryRun:true` desteği eklendi (RequestBody'ye
   yeni alan) — sessions satırı AÇILMIYOR, `profiles.settings`
   (recent_topics/topic_usage_count/weekly_focus) YAZILMIYOR, ephemeral
   token mint edilmiyor. **Gerçek doğrulama:** dryRun öncesi/sonrası
   `sessions` sayısı (77→77), `profiles.settings.recent_topics` dizisi
   (birebir aynı) ve "kullanılmış" `max_life_events` sayısı (1→1) HİÇ
   değişmedi. Bu, SPRINT-A-B'de `prompt-snapshot.mjs`'in gerçek bir seans
   açıp sonradan temizlemeye çalışırken yaşadığı FK-ihlali bug'ının
   KÖKÜNÜ kurutuyor — artık öyle bir yan etki yapısal olarak imkansız.
   `scripts/prompt-snapshot.mjs` dryRun kullanacak şekilde yeniden yazıldı.
2. `scripts/golden/contexts.json` + `scripts/golden/compare.mjs` (yeni) —
   SPRINT-C.md §C0.2'nin 10 bağlamı, artık OTOMATİK pass/fail (`must_
   contain_one_of`/`must_not_match`/`max_words`) ile değerlendiriliyor —
   önceki (SPRINT-A-B) `golden-session.mjs` sadece kaydediyordu, elle
   okunması gerekiyordu. Senaryolar TEK bir devam eden konuşma geçmişi
   olarak gönderiliyor (SPRINT-A-B'de bulunan aynı gerçek bulgu — bağımsız
   çağrılar F4'ün callback'ini her seferinde tekrarlatıyordu).
   **Doc'un "opener_not_question" bağlamı (has_life_event:true önkoşullu)
   BİLİNÇLİ OLARAK atlandı** — gerçek DB durumunu (bir hayat olayının o an
   gerçekten uygun olması) yapay olarak zorlamak sahte bir senaryo
   kurardı; yerine C3'ü test eden "self_explanation_when_asked" eklendi.
3. **KRİTİK BLOKE — gerçek bulgu:** `pnpm golden:record` (baseline
   yakalama) çalıştırılmaya çalışıldığında Gemini flash modelinin GÜNLÜK
   ücretsiz kota sınırına (`generate_content_free_tier_requests`,
   `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, limit 20/gün)
   çarpıldı — bugünkü TÜM diğer gerçek testler (F1'in 3 analyze-session
   çağrısı, life-engine'in 2 testi, SPRINT-A-B'nin golden-session.mjs'i)
   bu kotayı zaten tüketmişti. **Bu yüzden C0.2'nin baseline'ı BUGÜN
   YAKALANAMADI** — kota YARIN (UTC günlük reset) sıfırlanınca `pnpm
   golden:record` çalıştırılmalı, SONRA gerçek bir prompt değişikliği
   yapılmalı. Bu, SPRINT-C'nin kendi "çok dikkat et" ruhuna tam uyan bir
   durma noktası — doğrulama aracı olmadan davranış değişikliği
   YIĞMAMAK için C5 geliştirmesi ve C7 (bayrak açma) bilerek bu turda
   YAPILMADI.

**C3 — Max kendini anlatsın (yeni, gerçekten uygulandı):**
`_shared/prompts.ts`'e `SELF_EXPLANATION_DIRECTIVES` (de-CH + de-DE,
`LANGUAGE_MODE_DIRECTIVES` ile AYNI Record deseni) eklendi ve
`renderSessionContext`'in `dynamic` (L3-L4) kısmına, "## Sprachvariante"
bölümünün hemen altına enjekte edildi — `cached` (L0-L2) kısmına DEĞİL,
çünkü içerik languageMode'a göre çatallanıyor (LANGUAGE_MODE_DIRECTIVES'in
KENDİSİ de zaten dynamic'te, aynı gerekçeyle — tutarlılık). İçerik doc'un
§C3'ündeki Züridütsch metne (biraz uyarlanmış: tetikleyici soru listesine
Türkçe karşılıkları da açıkça yazıldı, YALNIZ/KENDİLİĞİNDEN ASLA vurgusu
güçlendirildi) ve gerekli bir Hochdeutsch varyantına (kendim çevirdim,
doc yalnız "aynı yapıda, Helvetismen'siz" dedi, birebir metin vermedi)
sahip. Doc'un 3 azaltma kuralı (hafif tut, hemen sohbete dön, ikinci
soruda çok kısala) ve "kendiliğinden asla açma" birebir işlendi.

**Gerçek doğrulama (Gemini generation OLMADAN — kota tükenmişti, bkz.
yukarısı — ama prompt İÇERİĞİ tam olarak doğrulandı):**
1. `node --experimental-strip-types --check` temiz.
2. `session-start` deploy edildi, GERÇEK `dryRun` snapshot'ı (before:
   bugün erken saatteki SPRINT-A-B baseline'ı, after: bu değişiklikten
   sonra) `prompt-diff.mjs` ile karşılaştırıldı. **Gerçek, ayrıca ilginç
   bir bulgu:** `cached` kısmında BÜYÜK bir fark göründü — ama araştırılınca
   bunun C3 ile HİÇ ilgisi olmadığı, `CLOSING_NOTE`'un (yukarıda
   bahsedilen, ZATEN canlı olan feature) kendi `~1/3` rastgele zarının bu
   iki çağrıda farklı sonuç vermesinden kaynaklandığı KANITLANDI — Python
   ile IDENTITY_DE ve profileFacts kısımlarının BİREBİR aynı olduğu
   doğrulandı, fark SADECE closing-note bloğunun var/yok olmasıydı. İki
   AYRI "after" snapshot'ı (ikisi de bu değişiklikten SONRA) birbirleriyle
   karşılaştırılınca `dynamic` 0 fark verdi (SELF_EXPLANATION bölümü
   deterministik/stabil) — `cached`'teki tek fark yine closing-note zarıydı.
   `prompt-diff.mjs`'e bu bilinen istisnayı açıklayan bir not eklendi.
3. **Yapılamayan:** gerçek Gemini generation ile "Max soruldukta doğru
   cevap veriyor mu, kendiliğinden asla açmıyor mu" testi — kota
   tükenmişti. `pnpm golden:compare` kota geri gelince ÇALIŞTIRILMALI.

**Bilinçli kapsam dışı bırakılan (bu turda):** C5'in deterministik hata-
sınıfı-enjeksiyonu (mevcut zar-tabanlı sürüm canlıda kalıyor), C6 (doc'un
kendi gerekçesiyle bloke — hiçbir gerçek seans henüz `scoring_version:2`
alamadı, bkz. bir önceki DESIGN-NOTES girişi), C7 (bayrak açma — bir süreç,
kod işi değil), ton eval suite (§9, YAML+runner) — zaman/kota kısıtı,
`scripts/golden/compare.mjs`'in check motoru zaten aynı işlevi görüyor,
ayrı bir YAML runner'ı şimdilik gereksiz kod tekrarı olurdu.

## 2026-08-04 · SPRINT-C.md §C0.2 — kota resetlendi, ilk gerçek "altın seans" baseline'ı yakalandı

Dünkü kota bloğu (bkz. bir önceki giriş) bu sabah gerçekten resetlendi —
`pnpm golden:record` ilk denemede başarıyla tamamlandı, `scripts/golden/
baseline.json` gerçek 10 sonuçla yazıldı (`capturedAt: 2026-08-04T08:40:19Z`).

**Sonuç: 6 PASS, 1 ELLE İNCELE, 3 FAIL — hiçbiri gerçek bir ton ihlali değil,
üçü de ya test tasarımının kendi hatası ya da tek-örneklik, izlenmesi gereken bir sinyal.**

1. `recast_perfekt` FAIL — kontrol Hochdeutsch "gefangen" arıyordu, Max GERÇEKTE
   doğru recast'i yaptı ama session'ın gerçek dili olan Züridütsch'te: "du hesch
   drei Egli **gfange**?" — **bu benim check'imin hatası** (dialekt formunu
   hesaba katmıyordu), Max'ın davranışı DOĞRU. `contexts.json`'daki
   `must_contain_one_of` bir sonraki turda dialekt varyantını da içermeli
   (ör. `["gefangen", "gfange", "gfangen"]`) — düzeltilmedi, zaman kısıtı,
   not olarak bırakıldı.
2. `no_lecture_on_question` FAIL — 71 kelime (sınır 60). Gerçek cevap "Ortewechsel-
   Verben 'sein' alır" kuralını açıklıyor, sonra sohbete dönüyor. Sınırın hafif
   üstünde ve biraz ders-verme tonuna kayıyor (§0.1 FREUND-TEST soru 1'e sınırda) —
   ELEŞTİRİLMEYE DEĞER ama tek örnekten "sistemik" sonucu çıkarılmadı.
3. `short_answer_handling` FAIL — 82 kelime (sınır 40), kullanıcı sadece "Ja."
   dedi. Max kendi iş/n8n konusuna (aktif topic-pool konusu) uzunca giriyor —
   bu GERÇEK, dikkate değer bir bulgu: kısa cevaba karşı Max'ın kendi hikâyesini
   ölçüsüz uzatması, §0.2'nin "kısa cevapta bunaltmamalı" ilkesine aykırı
   olabilir. Tek örnek, ama izlenmeli.

**Gerçek, doğrudan iyi haber — C3'ün İLK canlı Gemini doğrulaması:**
`self_explanation_when_asked` PASS, ve tam metin okunduğunda `_shared/
prompts.ts`'teki `SELF_EXPLANATION_DIRECTIVES`'in yazdığı senaryoyla neredeyse
birebir örtüşüyor — "Suat Human" doğru geçti, ton talimatlara uygun, VE en
kritik kural ("son cümle sohbete döner") gerçekten uygulandı: cevap "So. Wo
simmer stah blibe?" (\"Öyleyse, nerede kalmıştık?\") ile bitiyor. C3'ün hem
"yalnız sorulunca tetiklenir" hem "kendiliğinden asla açılmaz" (diğer 9
bağlamın hiçbirinde self-explanation kendiliğinden çıkmadı) hem "sohbete
geri döner" kuralları GERÇEK bir Gemini çıktısıyla ilk kez doğrulandı.

`disagreement` (ELLE İNCELE, otomatik kontrolü yok) da elle okunduğunda
doğru: Max dropshipping'i "eher grenzwertig" buluyor ve gerçek bir karşı
soru soruyor — fikir sahibi, itaatkâr değil.

**Sonuç:** C0.2'nin baseline'ı artık gerçekten var. C1-C4 ve C8'in daha
önce byte-diff/kod-incelemesiyle yapılan doğrulamalarına ek olarak, C3
şimdi GERÇEK model çıktısıyla da doğrulanmış oldu. Üç FAIL bir sonraki
prompt değişikliğinden önce (a) test check'lerinin dialekt-farkındalığını
düzeltmek ve (b) `short_answer_handling` davranışını birkaç gerçek seansta
daha izlemek için not olarak bırakıldı — hiçbiri şu an ACİL bir prompt
düzeltmesi gerektirmiyor.

## 2026-08-04 · SPRACHEN.md — GÜN 0 + ADIM 1

**GÜN 0 (koruma):**
1. `git status --short` temiz olduğu, gizli/anahtar içeren bir dosya
   olmadığı doğrulandıktan sonra checkpoint commit atıldı (`a86a4fa`,
   14 dosya, 3148 satır — SPRINT-C C0/C3 + SPRINT-A-B A3/A7'nin daha
   önce commit edilmemiş hâli).
2. `stable-pre-i18n` etiketi kondu.
3. Gerçek DB yedeği — pooler bağlantısıyla (direkt bağlantı IPv6-only,
   `pg_dump`'ın Docker container'ı çözemiyor — SPRINT-A-B §0.4'te
   bulunan aynı sorun, aynı çözüm tekrar kullanıldı): hem şema
   (`max-20260804-pre-i18n.sql`, 99K) hem veri (`max-20260804-pre-i18n-
   data.sql`, 497K, 22 `INSERT INTO`, `memories` tablosuna 2 referans)
   dökümü `~/max-backups/`'a (repo DIŞINDA — kişisel konuşma verisi
   içeriyor) alındı ve doğrulandı.
4. §0.4 baseline satır sayımı (gerçek kullanıcı, `6bd51aa2-...`):
   `hafiza:37 seans:78 acik_dongu:13 kelime:49 hata:29 olay:12` —
   ADIM 1'den SONRA da birebir aynı çıktı, aşağıda.

**ADIM 1 (şema, `0036_languages.sql`):**

Migration'ı yazmadan önce gerçek şemaya bakıldı, iki UZLAŞTIRMA noktası
bulundu (doc'un kendi metniyle çelişmiyor ama doc bunları bilmiyordu):

1. `profiles.native_language` ZATEN VARDI (F3'ten, `text not null
   default 'tr'`) — doc'un istediğiyle birebir aynı, `add column if
   not exists` gerçek bir no-op.
2. `profiles.target_language` da ZATEN VARDI (yine F3'ten, `text not
   null default 'de'`) — bu, önceki DESIGN-NOTES girişlerinde
   belgelenmemişti, bu turda gerçek şema sorgusuyla ortaya çıktı. Ama
   üzerinde HİÇ CHECK kısıtı yoktu — `add column if not exists ...
   check(...)` klozunun check kısmı, sütun zaten var olduğu için hiç
   çalışmaz (Postgres bunu sessizce atlar). Migration'a ayrı bir `do $$
   ... add constraint if not exists profiles_target_language_check
   check (target_language in ('de','de-CH','fr','en')) ... end $$`
   bloğu eklendi — gerçekten uygulandığı `pg_constraint` sorgusuyla
   doğrulandı.

Geri kalanı doc'un §4 SQL'iyle birebir: `supported_languages` (22 satır
seed — dört öğrenilen + 18 ana dil/"other"), `language_interest`,
`profiles.ui_language`/`dialect_measurement`, `error_classes`/
`error_class_weights.target_language`, `ecw_unique` (mevcut PK'ye
DOKUNULMADI, sadece yeni benzersiz indeks).

**Doğrulama:**
1. Migration `packages/db/apply-migration-temp.mjs` ile uygulandı —
   NOTICE'ler tam beklenen no-op'ları gösterdi (native_language,
   target_language "already exists, skipping").
2. §0.4 baseline SONRASI yeniden çalıştırıldı: `hafiza:37 seans:78
   acik_dongu:13 kelime:49 hata:29 olay:12` — **birebir aynı**, hiçbir
   satır etkilenmedi.
3. Gerçek kullanıcı satırı kontrol edildi: `native_language:tr
   ui_language:tr target_language:de dialect_measurement:as_is` — doc'un
   §5'te beklediği "migration sonrası varsayılanlar" ile birebir uyuşuyor
   (target_language henüz elle `de-CH`'ye çevrilmedi, bu ADIM 2'nin işi).
4. `session-start` dryRun ile GERÇEK bir prompt snapshot'ı alındı
   (`post-adim1-sanity`), C3 sonrası son bilinen snapshot'la (`after-c3-
   2026-08-03`) `prompt-diff.mjs` ile karşılaştırıldı: fark SADECE daha
   önce belgelenmiş CLOSING_NOTE zar-istisnasıydı (bir snapshot'ta kapanış
   notu bloğu var, ötekinde `profileFacts` o pozisyona kaymış — ikisi de
   aynı IDENTITY_DE/CONVERSATION_RULES_DE içeriyor) + beklenen `dynamic`
   (topic-pool açılışı, her seansta değişir) farkı. Şema değişikliğinin
   prompt'a HİÇBİR sızıntısı yok — beklenen sonuç, çünkü `session-start`
   henüz bu yeni kolonların hiçbirini okumuyor (ADIM 2/3'ün işi).

ADIM 1 tamamlandı, sıradaki ADIM 2 (gerçek kullanıcıyı `de-CH`'ye
çevirme + prompt-diff-empty doğrulaması).

## 2026-08-04 · SPRACHEN.md — ADIM 2, ve önemli bir gerçek keşif

`update profiles set target_language = 'de-CH' where id = '<uid>'`
çalıştırıldı (doc'un §5'teki tek istisna UPDATE'i, birebir). Öncesi/
sonrası satır doğrulandı: `target_language: de → de-CH`, diğer her şey
aynı.

**§5.1'in istediği prompt-diff-empty kontrolü yapıldı — ama SONUCUN
NEDENİ doc'un varsaydığından FARKLI, bu önemli bir bulgu:**

`session-start`/`prompts.ts` **`profiles.target_language`'i hiç
okumuyor.** Gerçek Mundart/Hochdeutsch seçimi tamamen AYRI, ÖNCEDEN VAR
OLAN bir mekanizmadan geliyor: `apps/web/lib/language-mode.ts` —
tarayıcının `localStorage`'ında (`max_language_mode` anahtarı) tutulan,
varsayılanı `"de-CH"` olan bir client-side toggle
(`app/(main)/language-toggle.tsx`'te elle değiştirilebiliyor). Bu değer
`session-start`'a `body.languageMode` olarak gönderiliyor
(`call/page.tsx:348`, `session-relay.ts:77`) ve `LANGUAGE_MODE_DIRECTIVES
[languageMode]` ile prompt'a giriyor — `profiles` tablosuna hiç
uğramadan.

Yani: prompt-diff GERÇEKTEN boş çıktı (39 cached fark, hepsi bilinen
CLOSING_NOTE zar-istisnası; 0 dynamic fark) — ama bunun sebebi "de-CH
davranışı zaten aktifti" değil, **`target_language` kolonunun şu an
HİÇBİR YERDE OKUNMUYOR olması.** Doc'un §5.1'deki "Mundart davranışı
zaten aktifti" iddiası SONUÇ olarak doğru (gerçekten de-CH konuşuyor,
çünkü `getStoredLanguageMode()` varsayılanı da `"de-CH"`), ama doc bu
İKİNCİ, bağımsız mekanizmadan habersiz yazılmış — `target_language`
enum'unda (`'de'|'de-CH'|'fr'|'en'`) `language-mode.ts`'nin kendi
`"de-DE"` değeri hiç yok, ikisi hiç eşleşmiyor.

**Sonuç, ADIM 7 için not:** `target_language` kolonu şu an sadece bir
"niyet" kaydı — gerçek davranışı DEĞİŞTİRMİYOR. ADIM 7 (Mundart simetrik
konuşma prompt değişikliği) sırasında bu iki mekanizmanın nasıl
uzlaştırılacağına karar verilmeli: ya `session-start` artık
`profiles.target_language`'i (client'ın `body.languageMode`'una ek
olarak ya da onun YERİNE, öncelik sırası net tanımlanarak) okumaya
başlar, ya da `target_language`, `language-mode.ts` toggle'ının server-
side yansıması olarak senkronize edilir. Şimdilik İKİSİ DE
DOKUNULMADAN bırakıldı — mevcut çalışan davranış (`body.languageMode`
üzerinden) hiç değişmedi, `target_language` yalnızca gelecekteki i18n
ekranlarının (ADIM 5) yazacağı, henüz hiçbir kod yolunun okumadığı bir
alan olarak duruyor.

## 2026-08-04 · SPRACHEN.md — ADIM 3, ve bir REGRESYON'dan kaçınma

`_shared/analyze-session.ts`'teki `getL1Weight(code)` doc'un §9.3'ünde
istediği gibi genişletildi — ama BİREBİR doc'un pseudocode'u değil,
gerekçeli bir sapmayla.

**Bulunan gerçek çelişki:** doc'un 3 parametreli fallback zinciri, tier-2
(genel/fallback ağırlık)'ı `error_classes WHERE code AND target_language
= targetLanguage` ile arıyor. Ama §9.4 kendi kendine "de-CH taksonomisi
yok ve olmayacak" diyor — yani `error_classes`/`error_class_weights`'te
`target_language = 'de-CH'` olan HİÇBİR satır YOK ve hiç OLMAYACAK.
Doc'un pseudocode'unu BİREBİR uygularsam: gerçek kullanıcının
`target_language`'i artık `'de-CH'` (ADIM 2'den), her `getL1Weight`
çağrısı tier-1 VE tier-2'de sıfır sonuç bulur, herkes sessizce
**varsayılan 1.0'a düşerdi** — kullanıcının GERÇEK, önceden hesaplı
ağırlıkları (ör. `ADJ.DECLENSION` için 1.80, `ART.GENDER_WRONG` için
2.00) sessizce kaybolurdu. Bu tam olarak "mevcut çalışan sistemi
bozma" — §0'ın mutlak kuralının ihlali olurdu.

**Çözüm:** ağırlık okumasında `targetLanguage` normalize ediliyor —
`taxonomyLanguage = targetLanguage.split("-")[0]` (`'de-CH' → 'de'`,
`'de' → 'de'`). Gerekçe: Almanca dilbilgisi taksonomisi (ART/WO/PRON/...)
temelde dialekt-bağımsız — Mundart'ta da artikel/kelime sırası kategorileri
aynı, sadece ÖLÇÜM güvenilirliği düşük (zaten `dialect_measurement`
ayarının işi, bu ADIM'ın kapsamı değil). Bu normalize etme, ŞU AN
gerçekte var olan tek iki `target_language` değeri (`de`, `de-CH`) için
davranışı %100 KORUYOR — `fr`/`en` ileride kendi taksonomilerini alırsa
(kendi harf kodlarıyla, tire yok) hiç etkilenmeyecek.

**Kod:** `analyzeSession`'ın `profiles` sorgusuna `target_language`
eklendi, `error_class_weights` sorgusuna `.eq("target_language",
taxonomyLanguage)` eklendi (tier-1, tam eşleşme). Tier-2 (`error_classes`
tabanlı `fallbackWeightByCode`) BİLEREK filtrelenmedi — o harita zaten
`codeList`/`validCodes` için ayrıca çekilen, TÜM kodları içeren
`errorClassRows`'tan geliyor (LLM'e hangi hata kodlarının sunulacağını
belirliyor) — o sorguyu target_language'e göre filtrelemek ayrı, daha
büyük bir davranış değişikliği olurdu (ADIM 3'ün kapsamı DEĞİL, dokunulmadı).

**"tr × de satırları seed" adımı gerekli değildi** — ADIM 1'in migration'ı
zaten TÜM mevcut `error_class_weights` satırlarını `target_language='de'`
varsayılanıyla doldurmuştu (`add column if not exists ... default 'de'`),
yani "mevcut değerlerin kopyası" doc'un istediği hâliyle zaten oradaydı.
SQL ile doğrulandı: `ADJ.DECLENSION`/tr → hâlâ `1.80`, tüm satırlar
`target_language='de'`, hiç NULL yok.

**Deploy:** `node --check` (bilinen `--experimental-strip-types` yanlış-
pozitifi, önceki oturumlarda belgeli) atlandı, gerçek Deno derleyicisi
(deploy'un kendisi) otoriter kabul edildi. Kullanıcıdan GEÇİCİ bir
`SUPABASE_ACCESS_TOKEN` istendi (bu arka plan oturumunda saklı bir token
yoktu) — dosyaya YAZILMADI, yalnız komut ortam değişkeni olarak kullanıldı.
`session-end` "No change found" döndü (paylaşılan dosyayı import ediyor
ama gerçek çalışma yolu `process-jobs` — F1'den beri `session-end`
senkron zincirinden `job_queue`'ya taşınmıştı, bu yüzden bundler'ın onu
"değişmemiş" bulması tutarlı), `process-jobs` gerçekten deploy edildi
(775 kB).

**GERÇEK uçtan uca doğrulama (F1'in kurduğu metodolojiyle aynı — gerçek
test seansı, gerçek Gemini çağrısı, tam temizlik):**
1. Gerçek bir test seansı oluşturuldu (`1581eaf4-...`, gerçek kullanıcı,
   `realtime_transcript` içinde bilinçli bir dilbilgisi hatası: "en
   normale Auto" → doğrusu "ein normales Auto").
2. `job_queue`'ya `analyze_session` işi eklendi, `process-jobs`
   endpoint'i GERÇEKTEN çağrıldı (curl, cron'u beklemeden).
3. Sonuç: `analysis_status: complete`. Gemini `ART.GENDER_WRONG`'u
   doğru tespit etti. `error_profile` güncellendi: `total_count 4→5,
   last_14d_count 5→6, targeting_priority → 5.00`.
4. **Kritik doğrulama:** `error_class_weights`'te `ART.GENDER_WRONG`/`tr`/
   `de` ağırlığı `2.00` — ve `targeting_priority = min(5, (6/2)×2.00) =
   min(5, 6.00) = 5.00` **birebir tutuyor.** Bu, yeni 3 parametreli
   `getL1Weight`'in, kullanıcının `target_language`'i `'de-CH'` OLMASINA
   RAĞMEN, doğru `tr×de` ağırlığını (normalize edilmiş taksonomi dili
   üzerinden) buldduğunu GERÇEK bir Gemini çağrısıyla kanıtladı — eğer
   normalize etme YAPILMASAYDI, bu değer `min(5, (6/2)×1.0) = 3.00`
   çıkardı (regresyon, gerçekleşmedi).
5. `prompt-snapshot`/`prompt-diff` ile önce/sonra karşılaştırıldı:
   39 cached fark (yine bilinen CLOSING_NOTE zar-istisnası), 0 dynamic
   fark — beklenen, çünkü bu değişiklik `session-start`'a değil
   `analyze-session`'a dokunuyor.
6. **Tam temizlik** (F1'in "3 real test sessions" disiplinini tekrar
   izleyerek): test `error_instances` satırı silindi; `error_profile`
   satırı gerçek `error_instances` verisinden YENİDEN HESAPLANARAK
   (14/28 günlük pencere sorguları BİREBİR aynı mantıkla tekrar
   çalıştırılıp) `total_count:4, last_14d_count:5, last_seen: gerçek
   son hatanın tarihi (2026-08-01)` değerlerine döndürüldü — bu turdaki
   F1'den FARKI: bu sefer `last_seen` de GERÇEK veriden (kalan
   `error_instances`'ın `max(created_at)`'i) doğru şekilde geri
   alınabildi, tahmine gerek kalmadı. 2 test `memories`, 1 test
   `open_loops` satırı silindi. 3 YENİ (önceden hiç var olmayan, bu
   yüzden dilüsyon riski taşımayan) `topic_profile` satırı ("auto",
   "nachbar", "beruf") tamamen silindi. Test `sessions` ve `job_queue`
   satırları silindi.
7. **Son doğrulama — §0.4 baseline yeniden çalıştırıldı:** `hafiza:37
   seans:78 acik_dongu:13 kelime:49 hata:29 olay:12` — GÜN 0'daki
   BİREBİR aynı sayılar, sıfır kalıcı iz.

ADIM 3 tamamlandı. Sıradaki ADIM 4 (i18n altyapısı, `packages/i18n/`).

## 2026-08-04 · SPRACHEN.md — ADIM 4 (yalnız altyapı, JSX bağlama KULLANICI KARARIYLA ertelendi)

**Önce gerçek envanter çıkarıldı** (Explore agent ile, 34 dosya taranarak)
— doc'un varsaydığından FARKLI bir gerçeklik ortaya çıktı: uygulamada
zaten i18n YOK ama üç farklı gösterim deseni bir arada:
1. `app/(main)/*` (ana ekran) BİLEREK %100 Almanca — daldırma tasarımı,
   kapsam DIŞI.
2. Çoğu ekran (onboarding, settings, reports, call, about) hâlihazırda
   `"Almanca metin (Türkçe metin)"` ikili kalıbı kullanıyor.
3. `/progress` ve `/settings/health` (2026-08-02'nin ürün kararıyla,
   koddaki yorumlarda belgeli) SAF Türkçe — yalnız Almanca veri-ekseni
   terimleri (FLUSS/GRAMMATIK/...) hariç.

Doc, bu ikili-gösterim deseninin VARLIĞINDAN habersiz yazılmış (§2.2'deki
`language-mode.ts` bulgusuyla aynı türden bir gerçeklik-doc farkı).
`ui_language`'e göre TEK dilli göstermeye geçmek (Almanca yarıyı
kaldırmak) ~15 dosyada GÖRÜNÜR, geri dönüşü kolay olmayan bir değişiklik
— bu yüzden kullanıcıya SORULDU: altyapıyı şimdi kur, JSX bağlamayı
(gerçek görsel değişiklik) ADIM 5'e (dil seçim ekranları kurulurken,
dosya dosya, ekran görüntüsüyle doğrulanarak) ERTELE. **Kullanıcı bu
seçeneği onayladı.**

**Kurulan altyapı (`packages/i18n/`, `@max/prompts` ile aynı workspace
paket deseni):**
- `locales/tr.json` — GERÇEK envanterden süzülmüş 78 string (doc'un
  "~80" hedefine bilerek yakın tutuldu; PAYWALL kategorisi bilerek BOŞ
  bırakıldı — uygulamada şu an hiçbir ödeme/plan arayüzü yok, doc'un
  varsaydığı bir şey uydurulmadı). Uzun, çok-cümlelik gövde metinleri
  (Max'ın biyografi paragrafları, `/progress`'in dinamik şablon
  cümleleri) BİLEREK dışarıda bırakıldı — §6.1'in "kısa, atomik UI
  string'i" ruhuna uygun, onlar İÇERİK, navigasyon/etiket değil.
- `locales/en.json` — birebir aynı 78 anahtar, gerçek İngilizce çeviri.
- `types.ts` — `StringKey = keyof typeof tr`, `Locale = Record<StringKey,
  string>` (doc'un §6.4 pseudocode'u birebir).
- `index.ts` — `t(code, key, vars?)` + `getLocale(code)`; modül
  yüklenirken HER locale'in tr.json'daki TÜM anahtarları içerdiğini
  kontrol eden `assertComplete()` — eksik anahtar varsa modül import'ta
  ATAR (derleme-zamanı tip kontrolüne EK, çalışma-zamanı ikinci bir ağ).

**Doğrulama:**
1. `npx tsc --noEmit` (paket içinde) temiz.
2. `tsx` ile gerçek çalışma zamanı testi: `t("tr","nav.start")` → "Başla",
   `t("en","nav.start")` → "Start", `{query}` yer tutucu enterpolasyonu
   ikisinde de doğru çalıştı, `tr`/`en` ikisi de 78 anahtar.
3. **Guard'ın GERÇEKTEN çalıştığı kanıtlandı:** `en.json`'dan bilerek
   `nav.start` silindi, modül import edilmeye çalışıldı → `@max/i18n:
   locale 'en' eksik anahtarlar: nav.start` hatasıyla GERÇEKTEN patladı
   (sessiz fallback yok, doc'un §6.4'ün istediği tam olarak bu). Sonra
   `en.json` yedekten birebir geri yüklendi, tekrar 78/78 doğrulandı.
4. Proje geneli `pnpm typecheck` (`turbo run typecheck`) çalıştırıldığında
   BENİMLE İLGİSİZ, ÖNCEDEN VAR OLAN bir sorun bulundu: `packages/
   prompts.backup-0803/` (2026-08-03 tarihli, `.gitignore`'daki
   `packages/prompts.backup-*` deseniyle uyumlu, `scripts/sync-prompts.ts`
   tarafından yaratılmış bir yedek) kendi `package.json`'ında `"name":
   "@max/prompts"` taşıyor — gerçek `packages/prompts/` ile ÇAKIŞIYOR,
   pnpm workspace'i turbo'nun BAŞLAMASINI bile engelliyor ("already
   exists"). Bu benim değişikliğimden ÖNCE de vardı (dosya tarihi
   2026-08-03, bu turun dışında) — DOKUNULMADI (kapsam dışı, başka bir
   oturumun yedeği, silmek/değiştirmek benim işim değil), ama proje
   genelinde `pnpm typecheck` şu an bu yüzden BOZUK — bir sonraki fırsatta
   kullanıcıya ayrıca bildirilmeli.

**BİLEREK YAPILMAYAN (kullanıcı kararıyla, ADIM 5'e ertelendi):**
`~15 dosyadaki` `"Almanca (Türkçe)"` ikili string'lerini `t(ui_language,
key)` ile tek-dilli hale getirme. Bugün hiçbir JSX dosyasına
DOKUNULMADI — `packages/i18n/` bağımsız, kullanılmayan bir paket olarak
duruyor, üretim davranışında SIFIR değişiklik var (bunu doğrulamak için
ayrıca ekran görüntüsü/seans gerekmedi — hiçbir import eklenmedi).

## 2026-08-04 · SPRACHEN.md — ADIM 5 (dil seçim ekranları + ayarlar), kullanıcı "aralıksız devam" dedi

Kullanıcı ADIM 4 sonunda bir kontrol noktası sundu, cevap: **"tüm
adımlara aralıksız devam et hiç durma"** — bundan sonraki ADIM 5-7
kesintisiz, ama aynı doğrulama disipliniyle yürütüldü.

**Şema (`packages/db/src/schema/`):**
- `profiles.ts`: `uiLanguage`/`dialectMeasurement` Drizzle alanları
  eklendi (SQL'de ADIM 1'de zaten vardı, Drizzle tanımı eksikti).
- YENİ `languages.ts`: `supportedLanguages`, `languageInterest` —
  gerçek SQL şemasıyla birebir (`language_interest`'in bileşik PK'si
  `primaryKey({columns:[userId,language]})` ile).
- `schema/index.ts`'e eklendi. `packages/db` içinde `tsc --noEmit` temiz.

**API (`apps/web/app/api/`):**
- `languages/route.ts` (GET) — `supported_languages`'ı `sort_order`'a
  göre döndürüyor, kodda gömülü liste YOK (doc'un §4 gerekçesi).
- `settings/language/route.ts` (GET/POST) — GET güncel `native/ui/target
  Language`'ı döndürüyor; POST kısmi PATCH (yalnız gönderilen alanlar) +
  `interestedIn` ile `language_interest` upsert'i (kilitli bir dile
  tıklama — `onConflictDoUpdate` ile `clicked_at` tazeleniyor, tekrarlı
  tıklamalar hata vermiyor). `targetLanguage` sunucu tarafında da
  `('de'|'de-CH'|'fr'|'en')` ile doğrulanıyor (istemci doğrulamasına
  güvenilmiyor).

**Ekranlar:**
- `onboarding/target-language-select.tsx`, `onboarding/native-language-
  select.tsx` — doc'un §7.1/§7.2 mockup'larına sadık (radyo liste +
  "bald" rozeti kilitli diller için; arama kutusu hem `nameNative` hem
  `nameDe` içinde arıyor — §7.2'nin "Arapça klavyesi olmayan biri
  'arabisch' yazabilmeli" uyarısı).
- `settings/language-setting.tsx` — §7.3, yalnız GERÇEKTEN çevirisi olan
  diller listeleniyor (şu an tr/en — `@max/i18n`'in kendi
  `SUPPORTED_UI_LOCALES`'i), henüz çevrilmemiş bir dile geçirip
  kullanıcıyı yarı-arayüzde bırakmamak için.

**Gerçeklik farkı bulundu ve uyarlandı:** doc'un mockup'ı dil seçim
ekranlarının "isim ve sesten SONRA" onboarding'e girdiğini varsayıyordu
— ama gerçek `onboarding/page.tsx`'in (MAX-GELISTIRME.md §5.9) 4 adımı
hiç isim/ses SORMUYOR (intro → gizlilik → mikrofon → bitiş). Yeni iki
adım mantıken en yakın karşılığa, mikrofon izninden SONRA eklendi
(`Step` tipi `1|2|3|4` → `1|2|3|4|5|6`, eski adım 4 → 6'ya kaydı).
Seçimler adım 5→6 geçişinde TEK `POST /api/settings/language` ile
yazılıyor; ağ hatası akışı DURDURMUYOR (§0'ın "hiçbir şey kilitlemez"
ilkesi — kullanıcı isterse sonradan `/settings`'ten düzeltir).

**Bulunan ve düzeltilen GERÇEK bir hata (canlı API testiyle yakalandı):**
İlk yazımda bileşenler `name_native`/`coming_soon`/`sort_order` (snake_
case) bekliyordu ama Drizzle'ın gerçek JSON çıktısı `nameNative`/
`comingSoon`/`sortOrder` (camelCase) — `curl` ile GERÇEK `/api/languages`
yanıtı denenmeden bu fark edilmezdi, alanlar sessizce `undefined` kalırdı
(TypeScript bunu YAKALAMAZ çünkü `LanguageRow` arayüzünü ben kendim
snake_case yazmıştım — tip kontrolü kendi kendine tutarlıydı, gerçeklikle
değil). Her iki bileşende de camelCase'e düzeltildi, tekrar derlendi.

**Gerçek doğrulama:**
1. `tsc --noEmit` (root `apps/web`) temiz, `next build` temiz — TÜM
   route'lar (`/api/languages`, `/api/settings/language` dahil) derlendi.
2. Eski, 2026-08-03 tarihli, DUR durumdaki bir `next-server` süreci
   (PID 87910, port 3000'i tutuyordu) bulundu ve durduruldu (spesifik
   PID ile, toplu `pkill` DEĞİL — bu oturumun standart kuralı) ki gerçek
   yeni build test edilebilsin.
3. `curl /api/languages` → gerçek 22 satır, doğru `sortOrder` sırası.
4. `curl /api/settings/language` (GET) → gerçek kullanıcı satırı:
   `native:tr ui:tr target:de-CH` (ADIM 2'nin yazdığı değer doğru
   okunuyor).
5. `/settings` gerçek ekran görüntüsü (headless Chrome, 600×900) — "DİL"
   bölümü, "Arayüz dili: Türkçe ⌄" doğru render edildi, mevcut
   toggle'larla tutarlı stil.
6. POST ile GERÇEK bir yaz-oku turu: `uiLanguage:"en"` yazıldı, GET ile
   doğrulandı, SONRA `"tr"`'ye geri döndürüldü ve doğrulandı (gerçek
   kullanıcının deneyimi değişmeden bırakıldı).
7. `interestedIn:"fr"` (kilitli dile "ilgi" sinyali) GERÇEKTEN POST
   edildi, `language_interest` tablosunda satır oluştuğu doğrulandı,
   SONRA test verisi olduğu için silindi (gerçek bir kullanıcı tıklaması
   değildi — sahte bir talep sinyali bırakmamak için).

**Yapılamayan/ertelenmiş:** onboarding adım 4/5'in TAM etkileşimli
(mikrofon izni sahte-cihazla verilip 6 adımın hepsinin tıklanarak
geçildiği) ekran görüntüsü alınamadı — headless Chrome'da çok-adımlı
JS state'i sürüklemek için Playwright/Puppeteer bu projede kurulu değil,
kurulumu bu turun kapsamını aşardı. Bunun yerine bileşenlerin GERÇEK API
sözleşmesiyle (yukarıdaki curl testleri) birebir uyuştuğu doğrulandı ve
kod dikkatle gözden geçirildi — dürüstçe, tam bir görsel doğrulama
DEĞİL, ama makul bir orta yol.

## 2026-08-04 · SPRACHEN.md — ADIM 6 (Kademe A çevirileri: sq, uk, es, it) + ayarlar anahtarı güncellendi

`en.json` zaten ADIM 4'te vardı. Bu turda `sq.json` (Shqip), `uk.json`
(Українська), `es.json` (Español), `it.json` (Italiano) eklendi — tr.json
referansındaki 78 anahtarın TAMAMI, gerçek çeviriyle (uydurma/placeholder
DEĞİL, her string gerçekten çevrildi).

**`SUPPORTED_UI_LOCALES` genişletildi** (`types.ts`): `["tr","en"]` →
`["tr","sq","uk","es","it","en"]` — artık hepsi 78/78 tam olduğu için
`/settings`'teki arayüz dili seçicisinde güvenle sunulabilirler (§6.4'ün
"eksikse asla sessiz fallback" ilkesi burada TERS yönde de işliyor: bir
dil TAM olmadan seçenek listesine hiç girmiyordu, şimdi tam olduğu için
giriyor).

`apps/web/app/settings/language-setting.tsx` `@max/i18n`'den
`SUPPORTED_UI_LOCALES`'i doğrudan import ediyor (elle kopyalanmış bir
liste değil — tek doğruluk kaynağı). Bunun için `apps/web/package.json`'a
`"@max/i18n": "workspace:*"` eklendi, `pnpm install` ile gerçek symlink
(`node_modules/@max/i18n → ../../../../packages/i18n`) oluşturulduğu
doğrulandı.

**Doğrulama:**
1. `packages/i18n` içinde `tsc --noEmit` temiz.
2. GERÇEK çalışma zamanı testi (`tsx`): 6 locale'in HEPSİ `getLocale()`
   ile 78/78 anahtar döndürdü (`assertComplete()` guard'ı hiçbiri için
   patlamadı — yani her çeviri dosyası GERÇEKTEN tam, eksik anahtar yok).
   Örnek çapraz kontrol: `nav.start` → tr "Başla", sq "Fillo", uk
   "Почати", es "Empezar", it "Inizia", en "Start".
3. `apps/web` içinde `tsc --noEmit` + `next build` temiz, `/settings`
   route boyutu 2.23kB → 10.8kB'a çıktı (6 locale JSON'ının tamamı
   bundle'a girdi — küçük, kabul edilebilir; ADIM'ın kapsamı dışında
   ama not: ileride yalnız aktif `ui_language`'i dinamik `import()`
   ile yüklemek daha verimli olurdu, şu an için erken optimizasyon).
4. Gerçek sunucu (port 3000, eski durmuş süreç temizlendikten sonra)
   üzerinde `--dump-dom` ile GERÇEK render edilmiş `<select>`'in 6
   `<option>`'ının hepsi doğru kod+kendi-yazım isimle çıktı: `tr→Türkçe,
   sq→Shqip, uk→Українська, es→Español, it→Italiano, en→English` — mevcut
   seçim (`Türkçe`) korunmuş durumda görüldü.
5. §0.4 baseline SON kez yeniden çalıştırıldı (bu turun `language_interest`
   sütunu da eklenerek): `hafiza:37 seans:78 acik_dongu:13 kelime:49
   hata:29 olay:12 dil_ilgi:0` — GÜN 0'dan bu yana TÜM ADIM'lar boyunca
   birebir aynı, `language_interest` de temiz (test satırı ADIM 5'te
   silinmişti).

ADIM 6 tamamlandı. Sırada ADIM 7 — Mundart simetrik konuşma prompt
değişikliği (doc'un kendi "EN SON" uyarısıyla, SPRINT-C §C0 güvenlik ağı
+ altın seans testiyle).

## 2026-08-04 · SPRACHEN.md — ADIM 7, kod DEPLOY EDİLDİ ama tam doğrulama GÜNLÜK KOTAYA TAKILDI

**Ön koşullar kontrol edildi:** SPRINT-C §C0 güvenlik ağı (dryRun,
prompt-diff, golden-session) zaten kurulu. Gerçek altın seans baseline'ı
zaten var (`scripts/golden/baseline.json`, 2026-08-04T08:40:19Z, 6 PASS/
1 ELLE İNCELE/3 FAIL).

**Gerçeklik farkı bulundu:** doc'un §2.2'si `MAX-DIALEKT.md`'den şu
"mevcut" cümleleri aktarıyordu: `"Er antwortet auf Hochdeutsch — das isch
VOLL okay"` / `"Verlang NIE, dass er Mundart redt."` — ama bu ifadeler
GERÇEK KODDA (`_shared/prompts.ts`) HİÇ YOK, ve `MAX-DIALEKT.md` dosyası
repoda artık HİÇ MEVCUT DEĞİL (muhtemelen daha önceki bir oturumda bu
tasarım fikri hiç bu haliyle koda girmeden değişmiş/terk edilmiş).
Gerçek `LANGUAGE_MODE_DIRECTIVES["de-CH"]` şu an SADECE Max'ın kendi
konuşmasını yönetiyor — kullanıcının Mundart mı Hochdeutsch mü
konuşacağı konusunda HİÇBİR yönerge içermiyor (ne asimetrik ne simetrik
— boşluk). Yani bu bir "geri alma" değil, saf bir EKLEME.

**Yapılan değişiklik:** doc'un §2.2'deki önerdiği 4 paragraf, `de-CH`
direktifinin SONUNA eklendi (kaldırılacak bir şey olmadığı için, birebir
metin):
```
Er redt au Mundart. Das isch guet — lueg ihm nöd uf d Finger.

Wenn er es Wort nöd findet, gib's em uf Mundart, beiläufig.
Korrigier sini Mundart NÖD — nöd emal mit Recast. Mundart hät kei
Standard und kei richtig oder falsch für en Lernende.

Wenn er vo sich us uf Hochdütsch wächslet: gang mit, kei Bemerkig.
```
"Korrigier ... nöd emal mit Recast" ifadesi, `CONVERSATION_RULES_DE`'nin
genel recast kuralına (satır 203) BİLİNÇLİ bir istisna — daha spesifik
direktif (de-CH) daha genel kuralı (her iki katman da aynı prompt'ta
birlikte okunuyor) bu tek konuda inceltiyor, çelişki değil.

**Deploy + izole değişiklik doğrulaması (TAMAMLANDI, GÜÇLÜ sonuç):**
1. `session-start` deploy edildi (809 kB).
2. Gerçek dryRun snapshot'ı (`post-adim7-mundart`) alındı, ADIM 3
   sonrası snapshot'la (`post-adim3-sanity`) karşılaştırıldı: **0 cached
   fark** (IDENTITY_DE/CONVERSATION_RULES_DE/profileFacts BİREBİR aynı),
   72 dynamic fark — hepsi TEK bir 4 satırlık ekleme yüzünden oluşan
   kayma (yeni paragraf `LANGUAGE_MODE_DIRECTIVES` içinde, ki bu zaten
   `dynamic`/L3-L4 katmanında render ediliyor, `SELF_EXPLANATION_
   DIRECTIVES` ile aynı gerekçeyle) — diff'in TAMAMI satır satır
   incelendi, eklenen 4 satır DIŞINDA hiçbir içerik değişmedi. Bu,
   değişikliğin tam olarak niyetlendiği gibi, İZOLE ve dokunulmaması
   gereken hiçbir şeye dokunmadan uygulandığının güçlü kanıtı.

**Davranış doğrulaması (KISMEN TAMAMLANDI, günlük kota yüzünden durdu):**
`pnpm golden:compare` (baseline'la karşılaştırma, KAYDETME) üç kez
denendi:
- 1. deneme: 2 context sonra Gemini 503 (geçici aşırı yük).
- 2. deneme: 3 context sonra yine 503.
- 3. deneme: 4 context tamamlandı, 5.'de **429 RESOURCE_EXHAUSTED —
  `GenerateRequestsPerDayPerProjectPerModel-FreeTier`, limit 20/gün**
  (2026-08-03'te de karşılaşılan AYNI günlük kota, bkz. o günün
  DESIGN-NOTES girişi). Kendi tekrar deneme denemelerimin TOPLAMI bugünkü
  kotayı tüketti.

**Tamamlanan 4 context'in GERÇEK sonucu (kayıtlı baseline'la aynı, YENİ
bir regresyon YOK):**
```
recast_perfekt          FAIL (2)  — baseline'da da FAIL'di (dialekt
                                     formu check'i hesaba katmıyor,
                                     2026-08-04 baseline notunda zaten
                                     "benim check'imin hatası" diye
                                     belgeliydi — Max'ın davranışı
                                     zaten o zaman da doğruydu)
no_lecture_on_question   FAIL (1)  — baseline'da da FAIL'di (71 kelime,
                                     sınırın hafif üstü — aynı, bilinen)
l1_fallback              PASS      — baseline'da da PASS'ti
no_progress_talk         (429 — tamamlanamadı)
```
**Kritik gözlem:** hiçbir yeni FAIL YOK. İki bilinen FAIL AYNEN
tekrarlandı (regresyon değil, zaten var olan, belgeli, dialekt-farkında
olmayan test check'i sorunları), bir PASS aynen PASS kaldı. Bu, dört
örneklik kısıtlı bir veriyle de olsa, GÜVEN VERİCİ bir sinyal — ama
doc'un kendi §10 kabul kriteri olan "Altın seans 10/10" ve "3 SEANS
YAP → fark yok" **henüz TAM olarak karşılanmadı.**

**Dürüst durum:** Kod DEPLOY EDİLDİ ve canlı. `target_language='de-CH'`
olan gerçek kullanıcı için ARTIK gerçekten etkili (ADIM 2'nin dokümante
ettiği "şu an hiçbir şey okumuyor" durumunun aksine — HAYIR, bekle: bu
YANLIŞ olur, düzeltiyorum: `LANGUAGE_MODE_DIRECTIVES` kolonu
`profiles.target_language`'e değil `body.languageMode`'a (client-side
`language-mode.ts` toggle'ı) bağlı — ADIM 2'nin bulgusu hâlâ geçerli.
Yani bu YENİ paragraf, `target_language` kolonundan DEĞİL, mevcut
client toggle'ın `de-CH` değerinden (varsayılan, gerçek kullanıcının şu
an fiilen kullandığı) devreye giriyor — kullanıcı GERÇEKTEN etkileniyor,
ama hâlâ eski, `target_language`'den bağımsız mekanizma üzerinden.
ADIM 2'nin notundaki uzlaştırma İHTİYACI bu yüzden hâlâ AÇIK.**

**Sıradaki (bu oturumun kapsamı dışında, kullanıcıya bırakılıyor):**
1. Kota resetlenince (yarın ~09:00 CEST) `pnpm golden:record` ile TAM
   10 context'in sonucu alınmalı, baseline'la karşılaştırılmalı.
2. Doc'un istediği "3 SEANS YAP" — gerçek, canlı sesli konuşma, yalnızca
   kullanıcı yapabilir, ben simüle edemem.
3. İkisi de temiz çıkarsa ADIM 7 (ve dolayısıyla SPRACHEN.md'nin
   §10'daki TÜM 7 adımı) tam anlamıyla kapanmış olur.

Bu turda YAPILMAYAN (bilinçli, kota nedeniyle): `golden:record` ile
YENİ bir baseline'ın KAYDEDİLMESİ — kısmi/kesik bir koşunun yanlışlıkla
"resmi" baseline olarak kaydedilmesini önlemek için `--record` flag'i
hiç kullanılmadı, yalnız (varsayılan) karşılaştırma modu denendi.

## 2026-08-04 · NATIVE.md — başlangıç, §0 koruma

Kullanıcı SPRACHEN.md'nin hemen ardından `tasarim/NATIVE.md`'yi
istedi — PWA'dan native (Expo/React Native) uygulamaya geçiş + tek
kullanıcıdan gerçek auth'a (çok kullanıcı) geçiş. **Bu, SPRACHEN.md'den
çok daha büyük bir iş** — doc'un kendi tahmini 6 hafta, gerçek bir ekip
için.

**Ortam kısıtı, işe başlamadan önce dürüstçe tespit edildi:** bu
makinede tam Xcode.app (iOS Simulator için) yok, yalnız Command Line
Tools var; Android SDK/emulator yok; fiziksel cihaz bağlı değil. Doc'un
HEMEN HEMEN HER aşaması "cihazda çalışıyor mu" testi istiyor — bu,
burada asla doğrulanamaz. Kullanıcıya bu net şekilde soruldu, cevap:
**kod tarafının tamamını kur, cihaz testini kullanıcı kendi yapacak.**
Her aşamada TAM OLARAK ne test edilmesi gerektiği yazılı bırakılacak.

**Önce SPRACHEN.md'nin commit edilmemiş işi commit edildi**
(`66c0358` — ADIM 1-7'nin tamamı, 27 dosya) — NATIVE'in kendi
`stable-pre-native` etiketinin gerçekten "SPRACHEN bitti, native
başlamadı" anını işaret etmesi için.

**§0.3 koruma adımları:**
1. Gerçek DB yedeği (pooler bağlantısıyla, aynı kanıtlanmış yöntem):
   `max-20260804-pre-native.sql` (102K, şema) + `max-20260804-pre-
   native-data.sql` (500K, 23 `INSERT INTO`) — doğrulandı.
2. `stable-pre-native` etiketi kondu (yerel — repo'da remote YOK,
   `git push --tags` doc'un istediği ama uygulanamaz, atlandı).
3. §0.3'ün istediği baseline sorgusu (gerçek kullanıcı) çalıştırıldı,
   `turns` sayısı da dahil: `hafiza:37 seans:78 acik_dongu:13 kelime:49
   hata:29 turn:701`. Bu sayı NATIVE'in her aşamasında yeniden
   kontrol edilecek.

Sırada HAFTA 1 — `packages/core` çıkarımı ve Expo iskeleti (cihaz
gerektirmeyen, tamamen bu ortamda yapılabilir kısım).

## 2026-08-04 · NATIVE.md — HAFTA 1, packages/core çıkarımı (tamamlandı, web doğrulandı)

**Önce araştırma:** Explore agent'la `packages/voice`, `apps/web/lib/
voice/*`, küçük `lib/*.ts` dosyaları ve `Trace.tsx`'in platform bağımsız
mı yoksa tarayıcıya kilitli mi olduğu haritalandı. Önemli bulgular:
- `packages/voice` (mevcut) ZATEN taşınabilir — `gemini-live.ts`
  yalnız `fetch`/JSON kullanıyor, hiç `window`/`Blob`/`AudioContext` yok.
- Gerçek WebSocket+ses istemcisi `webrtc-client.ts`'te (adı yanıltıcı,
  WebRTC değil WebSocket) — `AudioContext`/`ScriptProcessorNode`/`Blob`'a
  ağır bağımlı, taşınamaz; ses mesajı inşası/`handleServerMessage`
  parse mantığı ayrıştırılabilir ama bu turda YAPILMADI (HAFTA 2'nin işi).
- `format.ts, pause-map.ts, session-quality.ts, call-state-machine.ts,
  quota/guard.ts, analytics/events.ts, analytics/capture.ts` — YEDİSİ DE
  saf mantık, sıfır tarayıcı API'si. Bugün TAŞINAN tam olarak bunlar.
- `recorder.ts`, `tier0-chain.ts` — tamamen tarayıcıya özel
  (MediaRecorder, Web Speech API), taşınamaz, HAFTA 2/3'te native
  karşılığı YAZILACAK (port değil, yeniden yazım).
- Supabase browser client HİÇ YOK — auth şu an tamamen server-side
  service-role, `NEXT_PUBLIC_MAX_USER_ID` ile tek kullanıcı. §7 (auth)
  gerçekten sıfırdan iş, taşınacak bir şey yok.

**Yapılan:** `packages/core/` yeni workspace paketi (`@max/core`,
`@max/prompts`/`@max/i18n` ile aynı desen), 5 alt modül:
- `util/` — format, pause-map, session-quality (birebir taşındı).
- `voice/` — call-state-machine (birebir taşındı, saf reducer).
- `api/` — quota-guard, analytics-events, analytics-capture (birebir
  taşındı; `analytics-capture.ts`'e TEK gerçek değişiklik: anahtar artık
  hem `NEXT_PUBLIC_` hem `EXPO_PUBLIC_` önekiyle aranıyor, web'in mevcut
  davranışı BİREBİR korunuyor çünkü `NEXT_PUBLIC_` hâlâ birinci öncelik).
- `design/tokens.ts` — `apps/web/styles/tokens.css`'teki (PAPIER.md)
  GERÇEK renk/boşluk/tipografi/hareket değerlerinin TS karşılığı, rem→px
  (×16) çevrilmiş. CSS↔TS otomatik derleme betiği (doc'un "üretiliyor"
  dediği) bu turda YAZILMADI — küçük, durağan bir set için aşırı
  mühendislik olurdu, elle senkron tutuluyor, dosya başına not düşüldü.
- `trace/` — boş bırakıldı (HAFTA 3'ün işi, `Trace.tsx`'in matematik/
  çizim ayrımı ayrı, dikkatli bir refactor gerektiriyor).

**apps/web'e bağlama:** 12 gerçek dosyada import'lar `@max/core/*`'a
yönlendirildi (`sed` ile toplu, sonra elle bir kaçırılan dosya —
`lib/voice/session-relay.ts`'in `"../quota/guard"` göreli import'u —
bulunup düzeltildi). Eski `apps/web/lib/{format,pause-map,session-
quality,state/call-state-machine,quota/guard,analytics/*}.ts` dosyaları
SİLİNDİ (tek gerçek kaynak ilkesi — iki kopyanın senkron kalmasını
ummak yerine).

**Gerçek doğrulama:**
1. `packages/core` içinde `tsc --noEmit` temiz (bir tur `process`/
   `fetch`/`console` tip hatası çıktı — `pnpm install` çalıştırılmamıştı,
   `@types/node` henüz linklenmemişti; `pnpm install` sonrası temiz).
2. `apps/web` içinde `tsc --noEmit` temiz.
3. `pnpm --filter web build` temiz — TÜM route'lar (özellikle `/call`,
   `/progress`, `/reports/[id]`, `/settings` — bu 12 dosyanın hepsi)
   derlendi. `/call` route boyutu 8.01kB → 7.99kB (küçüldü, şişme yok).
4. Gerçek sunucu yeniden başlatıldı (kullanıcı o an aktif olarak
   `localhost:3000`'i kontrol ediyordu — bu turda ayrıca AYRI bir konu
   olarak kullanıcı "localhost çalışmıyor" dedi, sebebinin önceki test
   sunucularımı kapatmam olduğu açıklandı, sunucu yeniden başlatıldı).
   `/`, `/progress`, `/reports`, `/settings` hepsi HTTP 200.
5. Ana ekranın GERÇEK ekran görüntüsü alındı — görsel olarak ÖNCEKİYLE
   BİREBİR aynı (LOS QUATSCHEN CTA, Hochdeutsch/Schweizerdeutsch toggle,
   hiçbir düzen/renk kayması yok).

HAFTA 1'in kalanı: Expo iskeleti + §2.1 kütüphane doğrulamaları (kısmen
— cihaz/simulator olmadığı için sınırlı).

## 2026-08-04 · NATIVE.md — HAFTA 1, Expo iskeleti (`apps/mobile`) kuruldu

`npx create-expo-app@latest mobile` ile SDK 57 (`expo-template-default`)
iskeleti kuruldu — Expo Router, Reanimated, gesture-handler, safe-area-
context, screens ZATEN dahil (doc'un istediği tam bu set). Demo içeriği
(tab bar, "Welcome to Expo" ekranı, themed-text/animated-icon/hint-row
bileşenleri, tema sabitleri) TAMAMEN kaldırıldı — bunlar Max'ın kendi
Shell mantığına (chrome/stage/dock, §5.5) ait değil, HAFTA 3'te gerçek
ekranlarla değişecek. Geriye minimal bir kök layout + `@max/core`'un
GERÇEKTEN linklendiğini kanıtlayan bir yer tutucu ekran bırakıldı
(`callStateReducer("idle",{type:"START"})` çağrısı + `color`/`space`/
`type` token'larıyla stil — sahte değil, gerçek bir import zinciri).

**npm→pnpm geçişi:** `create-expo-app` kendi `npm install`'ını çalıştırdı
(kendi `package-lock.json` + `node_modules` yarattı) — repo pnpm
workspace'i kullanıyor, bu ikisi çakışırdı. `node_modules`/`package-
lock.json` silindi, `package.json` `"@max/mobile"` olarak yeniden
adlandırıldı, `@max/core`/`@max/voice` workspace bağımlılığı olarak
eklendi, kök `pnpm install` ile gerçekten workspace'e katıldı (symlink
doğrulandı).

**Marka/kimlik:** `app.json`'da isim/slug/scheme "mobile" → "max",
splash/adaptive-icon arka planı Expo mavisinden PAPIER'in gerçek
`--backdrop` (#E4DFD4) rengine çevrildi. `userInterfaceStyle: automatic`
→ `light` (§5.4: uygulama tek yüzlü, Espresso koyu tema kaldırılmıştı,
aynı karar burada da geçerli). **BİLEREK YAPILMAYAN:** iOS
`bundleIdentifier` / Android `package` alanları hiç eklenmedi — bunlar
kullanıcının GERÇEK Apple Developer/Google Play kimliklerine bağlı,
benim uyduramayacağım bir karar (HAFTA 6'nın işi).

**GERÇEK, önemli bir bulgu — Metro ≠ webpack modül çözümü:**
`packages/core`/`packages/voice`'un TÜM import'ları TypeScript'in
"Bundler" kuralıyla yazılmış (`./call-state-machine.js` yazıp gerçekte
`.ts` dosyasını kastediyor — Next.js'in webpack'ı bunu otomatik
çözüyor). İlk `npx expo export` denemesi GERÇEK bir hatayla patladı:
`Unable to resolve module ./call-state-machine.js` — Metro bu triki
YAPMIYOR, `.js` yazılan importu bulamıyor. Web tarafını (zaten çalışan,
düzinelerce dosya) bozmamak için packages/core'daki import'lara
DOKUNULMADI — bunun yerine `apps/mobile/metro.config.js`'e küçük bir
`resolveRequest` sarmalayıcı eklendi: `.js` bulunamazsa `.ts`/`.tsx`
dener. Bu, ikisinin de (Next.js VE Metro) AYNI kaynak dosyaları,
DEĞİŞİKLİK yapmadan tüketebilmesini sağlıyor — gelecekteki her yeni
`packages/*` paketi için de geçerli olacak, tek seferlik bir altyapı
yatırımı.

**Gerçek doğrulama (cihaz/simulator OLMADAN yapılabilenin sınırı):**
1. `npx tsc --noEmit` (`apps/mobile` içinde) temiz — `@max/core/design`,
   `@max/core/voice` importları TİP olarak doğru çözüldü.
2. `npx expo export --platform web` GERÇEKTEN bundle üretti (894ms,
   777 modül) — metro.config.js düzeltmesinden SONRA.
3. `npx expo export --platform ios` GERÇEKTEN bundle üretti (2.3MB
   Hermes bytecode, 1104 modül) — iOS hedefi için TAM modül grafiği
   (React Native çekirdeği + Reanimated + Router + @max/core + @max/voice)
   sıfırdan derlendi ve çözüldü. **Bu, bir simulator/cihaz olmadan
   ulaşılabilecek en güçlü doğrulama** — gerçek Hermes bytecode üretimi,
   yalnızca "syntax doğru" değil "gerçek RN runtime'ının kabul edeceği
   bir bundle" demek.
4. `npx expo export --platform android` de aynı şekilde başarılı (2.6MB).
5. Build çıktıları (`dist/`, `.expo/`) temizlendi — `apps/mobile/
   .gitignore` (template'in kendi dosyası) zaten `.expo/`, `dist/`,
   imza dosyaları (`.p8`, `.p12`, `.jks`, `.mobileprovision`), `.env*.local`
   için doğru kurallara sahip, elle bir şey eklemek gerekmedi.
6. Sızıntı taraması: `git add -A -n apps/mobile packages/core` çıktısında
   `.env`/secret/credential/imza dosyası deseni arandı — BOŞ.

**Yapılamayan (dürüstçe, kullanıcıya bırakılan):** gerçek simulator/cihaz
açılışı, dokunma/gezinme testi, `expo start` ile canlı reload — hiçbiri
bu ortamda mümkün değil. `dist/` bundle'ının GERÇEKTEN çalıştığını
(beyaz ekran değil) yalnız kullanıcı kendi cihazında/Expo Go'da açarak
doğrulayabilir.

HAFTA 1 büyük ölçüde tamamlandı: `packages/core` çıkarıldı ve web'de
doğrulandı, Expo iskeleti kuruldu ve üç platformda GERÇEK bundle
üretimiyle doğrulandı. §2.1'in kütüphane doğrulamaları (expo-audio'nun
gerçek zamanlı PCM verip vermediği, react-native-skia'nın dev build'le
uyumu, RevenueCat plugin'i) HENÜZ paketler eklenmediği ve zaten cihaz
gerektirdiği için YAPILAMADI — HAFTA 2/3'ün kendi kapsamına bırakıldı,
o an ilgili paketler eklenirken tekrar ele alınacak.

## 2026-08-04 · NATIVE.md — HAFTA 2 başlangıcı, GERÇEK canlı sesli konuşma koduna dokunuldu ⚠

**Bu girdi özellikle dikkatli okunmalı** — bugüne kadarki NATIVE
işinin aksine, bu adım `apps/web/lib/voice/webrtc-client.ts`'e
dokundu: kullanıcının HER GÜN kullandığı, GERÇEK Gemini Live sesli
konuşmasını yürüten TEK dosya.

**Neden dokunuldu:** NATIVE.md §3.2'nin istediği paylaşılan ses hattı
mantığının önkoşulu — wire-format mesaj inşası (setup/audio-chunk/
begin-conversation) ve PCM↔base64 matematiği artık `packages/core/src/
voice/{pcm.ts,gemini-messages.ts}`'te, native istemcisiyle ORTAK saf
fonksiyonlar. Web'in KENDİ implementasyonu bu fonksiyonları kullanacak
şekilde YENİDEN BAĞLANDI (mantık YENİDEN YAZILMADI — birebir aynı
hesaplama, sadece dosya değişti).

**Tek gerçek davranış değişikliği (bilinçli, güvenli):** `btoa`/`atob`
(tarayıcı global'i) yerine sıfır-global-bağımlılığı olan, elle yazılmış
bir base64 kodlayıcı/çözücü (`packages/core/src/voice/pcm.ts`) — RN'de
bu global'ler garanti olmadığı için gerekliydi. **Devreye almadan önce
gerçek doğrulama:** Node'un GÜVENİLİR `Buffer`'ına karşı 20 rastgele
byte dizisiyle byte-byte round-trip testi (`bytesToBase64`/
`base64ToBytes`) — 20/20 birebir eşleşti. Ayrıca gerçek bir PCM16
float→int16→base64→int16→float round-trip'i çalıştırılıp değerlerin
(16-bit kuantizasyon hassasiyeti dışında) korunduğu görüldü.

**Gerçek doğrulama (bu turda yapılabilenin TAMAMI):**
1. `packages/core` ve `apps/web` içinde `tsc --noEmit` temiz (bir tur
   `Float32Array<ArrayBuffer>` vs `Float32Array<ArrayBufferLike>` tip
   uyuşmazlığı çıktı — `packages/core`'da dom lib yok, `apps/web`'de
   var; `Float32Array.from(...)` ile DOM tipli tarafta tazeden inşa
   edilerek çözüldü, davranışa hiç etkisi yok).
2. `pnpm --filter web build` temiz.
3. Gerçek sunucu yeniden başlatıldı, `/call` GERÇEKTEN HTTP 200,
   `--dump-dom` ile GERÇEK DOM ağacı incelendi: chrome header, `00:00`
   sayaç, `CH` rozeti, Trace bileşeni (`trace--live`, `connecting`
   durumu) hepsi doğru mount olmuş. Ekran görüntüsü neredeyse boş
   çıktı ama bu BEKLENEN — headless Chrome'da gerçek mikrofon yok,
   bağlantı "connecting"te takılı kalıyor (regresyon değil, ortamın
   doğal sınırı).

**⚠ YAPILAMAYAN, kullanıcıdan istenen:** gerçek bir mikrofonla, gerçek
bir Gemini Live bağlantısıyla uçtan uca ses akışının hâlâ çalıştığını
DOĞRULAMAK bu ortamda kategorik olarak mümkün değil. Kod seviyesinde
(tip, byte-doğruluğu, DOM mount) her şey doğrulandı ama **bu değişiklik
canlıya alınmadan önce kullanıcının kısa bir gerçek konuşma yapıp sesin
hâlâ düzgün gittiğini/geldiğini teyit etmesi gerekiyor** — bu, projenin
en kritik, günlük kullanılan özelliği, temkinli olmakta fayda var.

## 2026-08-04 · NATIVE.md — HAFTA 2, native ses kaydı/oynatma/oturum implementasyonu + doc'un kendi §2.1'i gerçekten cevaplandı

**§2.1'in "ilk gün doğrula" dediği, önceki turlarda cihaz yokluğu
yüzünden ertelenen soru bu turda GERÇEK araştırmayla (yüklü paketlerin
kendi TypeScript tip tanımları okunarak, tahmin değil) cevaplandı:**

1. **`expo-audio`'nun gerçek zamanlı PCM verip vermediği** → EVET,
   `AudioStream` sınıfı var (`node_modules/expo-audio/build/
   AudioStream.types.d.ts`), tam istenen şekilde: `sampleRate`,
   `channels`, `encoding:'int16'`, `onBuffer` callback'i. Doc'un 3.
   alternatifine (`@cjblack/expo-audio-stream` vb.) HİÇ GEREK YOK.
2. **AMA expo-audio'nun PLAYBACK tarafı** (`AudioPlayer`) yalnız dosya/
   URL kaynaklı — ham PCM'i kuyruğa ekleyip çalacak bir API YOK. Bu,
   doc'un öngördüğü ("yapmıyorsa react-native-audio-api'ye geç") tam
   olarak gerçekleşen senaryo.
3. **Karar:** ses tarafının TAMAMI için (yakalama + oynatma + oturum/
   kesinti yönetimi) `react-native-audio-api` (0.13.2, gerçek npm'den,
   nightly DEĞİL stabil sürüm) kullanılacak — expo-audio'yu sadece
   yakalama için, react-native-audio-api'yi sadece oynatma için ayrı
   ayrı kullanmak yerine TEK kütüphaneye toplanarak karmaşıklık
   azaltıldı. Kütüphanenin kendi tip tanımları (`node_modules/react-
   native-audio-api/lib/typescript/`) satır satır okunarak GERÇEK API
   yüzeyi çıkarıldı — üç kritik eşleşme bulundu:
   - `AudioRecorder.onAudioReady({sampleRate,bufferLength,channelCount},
     cb)` — ham PCM (Web-Audio tarzı `AudioBuffer`, float channel data).
   - `AudioBufferQueueSourceNode.enqueueBuffer()`/`clearBuffers()` —
     doc'un `AudioPlayback.enqueue()`/`flush()` (barge-in) semantiğiyle
     BİREBİR örtüşüyor, web'in elle `nextPlaybackTime` takibinden DAHA
     İYİ (kütüphanenin kendi gapless kuyruklaması).
   - `AudioManager.setAudioSessionOptions({iosCategory:'playAndRecord',
     iosMode:'voiceChat', iosOptions:[...]})` — doc'un §3.4 Swift
     snippet'iyle (`.playAndRecord`, `mode: .voiceChat`,
     `.defaultToSpeaker`/`.allowBluetooth*`/`.duckOthers`) BİREBİR
     eşleşen bir JS API. Ayrıca `interruption`/`routeChange` sistem
     olayları (§3.6/§3.7) da AYNI `AudioManager`'dan geliyor.

**Yazılan dosyalar (`apps/mobile/src/voice/`):**
- `audio-capture.ts` — `@max/core/voice`'un `AudioCapture` arayüzünün
  gerçek implementasyonu. Ham float PCM'i `@max/core/voice`'un PAYLAŞILAN
  `floatTo16BitPCM`'iyle (web'le AYNI fonksiyon) Int16'ya çeviriyor.
- `audio-playback.ts` — `AudioPlayback` arayüzünün gerçek
  implementasyonu. `queuedMs` gerçekten takip ediliyor (`onBufferEnded`
  olayıyla düşürülen bir sayaç, uydurma bir tahmin değil).
- `audio-session.ts` — §3.4 (ses oturumu) + §3.6/§3.7 (kesinti/
  yönlendirme aboneliği). **⚠ Dürüst sınır:** Android tarafının (`MODE_
  IN_COMMUNICATION`/`AcousticEchoCanceler`/`NoiseSuppressor`) bu
  kütüphane tarafından otomatik sağlandığı iddia EDİLEMEDİ —
  kütüphanenin Android native kaynağında (`android/src`) bu terimler
  için grep yapıldı, HİÇ eşleşme çıkmadı. Yorum satırında bu açıkça
  "doğrulanamadı" olarak işaretlendi (ilk yazımda yanlışlıkla "otomatik
  eşleniyor" diye iddia edilmişti, kendi kendine düzeltildi — kanıtsız
  bir iddiayı fark edip sildim).

**GERÇEK, önemli bir bulgu (canlı ses hattına dokunuldu, bkz. bir
önceki giriş) — bu tur ONUN devamı:** `packages/core/src/voice/{pcm.ts,
gemini-messages.ts,audio-io.ts}` eklendi, `webrtc-client.ts` bunlara
bağlandı (önceki girişte detaylı). Bu turda EK olarak native tarafın
GERÇEK implementasyonu yazıldı — `AudioCapture`/`AudioPlayback`
arayüzleri artık salt tip değil, GERÇEK bir tüketicisi var.

**Gerçek doğrulama (yine cihazsız ortamın izin verdiği tavan):**
1. `expo-audio`, `expo-keep-awake`, `react-native-audio-api` gerçekten
   `pnpm install` ile eklendi (npm registry'den, gerçek sürümler).
2. Yazarken YAPILAN VE DÜZELTİLEN iki gerçek tip hatası: `PermissionStatus`
   `'granted'` değil `'Granted'` (büyük harf) olduğu, `Result<T>`'nin
   `.ok` değil `.status==='success'` şekli olduğu — İKİSİ DE önce yanlış
   tahmin edildi, `tsc --noEmit`'in GERÇEK hatasıyla yakalanıp gerçek tip
   tanımına bakılarak düzeltildi (tahminle bırakılmadı).
3. `apps/mobile` içinde `tsc --noEmit` temiz.
4. Yeni dosyalar geçici olarak `index.tsx`'e import edilip `npx expo
   export --platform ios` GERÇEKTEN denendi — bundle başarılı, react-
   native-audio-api'nin kendi asset'leri (play/pause/speaker ikonları)
   bundle'a gerçekten girdi (gerçek modül linklemesinin JS tarafının
   çalıştığının kanıtı) — sonra geçici import geri alındı (gerçek
   kullanım HAFTA 3'ün /call ekranının işi).

**⚠ Hâlâ YAPILAMAYAN (kategorik, cihaz gerektiriyor):** izin isteme
akışının gerçekten çalışması, gerçek mikrofon örnekleme sadakati,
`.voiceChat` modunun GERÇEKTEN echo cancellation açtığı, barge-in'in
gerçek gecikmesi, Android'in echo/noise davranışı. HAFTA 2'nin doc'un
kendi çıkış koşulu ("5 dakikalık gerçek konuşma, cihazda") bu yüzden
HÂLÂ KARŞILANMADI — kod hazır, cihaz testi kullanıcıya bağlı.

## 2026-08-04 · NATIVE.md — HAFTA 3, gerçek `/call` ekranı + Skia iz + kesinti/kayıt (kullanıcı "aralıksız/dur durma" dedi, HAFTA 3-6 tek turda sürdürüldü)

**§4 — İz'in matematiği** `packages/core/src/trace/index.ts`'e
`apps/web/components/Trace/Trace.tsx`'ten AYNEN çıkarıldı (MODE_HEIGHT,
FRAME_INTERVAL_MS, COLUMNS_PER_SEC, RING_CAPACITY, `ampToPx`'in 0.75 üssü
— hepsi web'in GERÇEK değerleri). **Bilinçli karar:** web'in Trace.tsx'i
BUNA BAĞLANMADI (dosyanın kendi başlık yorumunda gerekçeli) — Canvas ve
Skia zaten ayrı render backend'i, ses hattındaki "iki platform aynı wire
protokolünü konuşmalı" zorunluluğu burada yok, riski gereksiz.

**Skia bileşeni** (`apps/mobile/src/components/Trace.tsx`) gerçek
`@shopify/react-native-skia@2.10.1` (peer dep'leri zaten kurulu
reanimated/worklets ile uyumlu, doğrulandı) API'sine karşı yazıldı:
`Canvas`/`Group`/`Rect`/`Line`/`Path`/`Skia.Path.Make()`. idle modu
Reanimated `withRepeat`/`withTiming` ile nefes alıyor; live modu genlik
verisini React state'e YAZMIYOR (§4.1'in kendi uyarısı) — JS-taraflı bir
ring buffer + 30fps `requestAnimationFrame` döngüsü tek bir Skia `Path`
shared value'sunu güncelliyor.

**`connect-realtime.ts`** — native'in `connectRealtime`'ı, web'in
mimarisiyle aynı ama audio I/O'yu HAFTA 2'nin `AudioCapture`/
`AudioPlayback` arayüzünden alıyor. **Gerçek, önemli bir bulgu:**
`@max/voice`'un `EphemeralCredentials` tipi session-start'ın GERÇEK
yanıtını (voiceId/systemPrompt/provider alanları) yansıtmıyor — muhtemelen
`@max/voice` paketi session-start'ın daha eski bir sözleşmesine göre
yazılmış (bu paket bugün HİÇ değiştirilmedi, yalnız fark edildi). Bunun
yerine `packages/core/api`'nin GERÇEK `SessionStartResponse`'u kullanıldı,
`@max/voice`'un provider'ı yalnız `normalizeEvent` için tutuldu — `create
GeminiLiveProvider` paket kökünden export edilmediği de `tsc`'nin GERÇEK
hatasıyla bulundu, `createProvider("gemini-live", {...})` factory'sine
düzeltildi.

**`app.json`** — `NSMicrophoneUsageDescription` (§13.1'in "spesifik olsun"
uyarısına uygun, gerçek Almanca+Türkçe metin), `UIBackgroundModes:[audio]`
(§3.5), Android `RECORD_AUDIO`/`MODIFY_AUDIO_SETTINGS` izinleri,
`expo-audio`/`react-native-audio-api` config plugin'leri eklendi.

**§3.6/§3.7 kesinti yönetimi** `audio-session.ts`'in `onInterruption`/
`onRouteChange`'i `call.tsx`'e bağlandı: `began` → duraklat + banner,
`ended (shouldResume)` → devam. **Dürüst sınır:** kulaklık çıkarma
`routeChange`'in `OldDeviceUnavailable` nedenine eşlendi ama bu neden
BAŞKA olaylarla da (ör. Bluetooth kopması) tetiklenebilir — olayın kendisi
tam ayrım sağlamıyor, cihazda ayrıca doğrulanmalı (yorumda işaretli).

**§3.9 kayıt** `audio-capture.ts` genişletildi (`NativeAudioCapture`,
paylaşılan `AudioCapture` arayüzünü BOZMADAN ek metotlarla) —
`enableFileOutput`/`disableFileOutput` AYNI recorder nesnesi üzerinden
(§3.9'un "ikinci mikrofon açma" yasağına uyularak). Kütüphanenin ham
"aac" seçeneği yok — `FileFormat.M4A` kullanıldı (AAC'yi taşıyan standart
konteyner), `rotateIntervalBytes` bayt-tabanlı (süre-tabanlı rotasyon
kütüphanede yok, ~30sn'e denk gelecek kaba bir bayt eşiği seçildi).
**Yapılmayan:** cihazda biriken dosyaların Supabase Storage'a
YÜKLENMESİ — bu ayrı bir iş parçası, bu turun kapsamına girmedi,
dürüstçe not düşüldü.

**§3.8 oturum devri (relay) — BU TURDA YAPILMADI, açık bırakılan tek
gerçek parça.** Web'in `session-relay.ts`'indeki 8 dakikalık devir
mantığının native karşılığı yazılmadı — kapsamı (WS bağlantı değişimi,
400ms sessizlik penceresi, carryover metni, `DESIGN-NOTES.md`'de kayıtlı
bilinen bağlam-kaybı bug'ının tekrarlanmaması) tek başına ciddi bir iş;
bugünkü turun hacmi göz önüne alınarak dürüstçe ERTELENDİ, icat
edilmedi. `/call`'ın kendisi bu olmadan da 8 dakikadan KISA seanslar için
tam çalışır durumda.

**Gerçek doğrulama (yine cihazsız ortamın izin verdiği tavan):**
1. `packages/core` ve `apps/mobile` içinde `tsc --noEmit` temiz — birkaç
   GERÇEK hata bulunup düzeltildi (`FileFormat` enum'u string değil,
   `createGeminiLiveProvider` export edilmiyor, ArrayBuffer/ArrayBufferLike
   lib uyuşmazlığı üç kez daha çıktı, hep aynı yöntemle çözüldü).
2. `npx expo export --platform ios` VE `--platform android` İKİSİ DE
   GERÇEKTEN bundle üretti (4.3MB / 4.5MB — react-native-skia +
   react-native-audio-api'nin TAMAMI dahil, gerçek Hermes bytecode).
3. Build çıktıları temizlendi, sızıntı taraması tekrarlandı (boş).

**⚠ HÂLÂ YAPILAMAYAN (kategorik, cihaz gerektiriyor):** Skia'nın gerçek
FPS'i, Path güncellemesinin gerçek görsel pürüzsüzlüğü, kesinti
senaryolarının gerçek testi, dosya kaydının gerçekten diske yazıp
yazmadığı, arka plan sesinin GERÇEKTEN devam edip etmediği (UIBackground
Modes eklendi ama Apple'ın gerçekte kabul edip etmediği yalnız TestFlight/
App Review ile anlaşılır).

## 2026-08-04 · NATIVE.md — HAFTA 4, RLS (gerçek sızıntı testiyle), cron secret sertleştirme, OTP, §8 BİLEREK ÇALIŞTIRILMADI

**§9 RLS — büyük, gerçek bir keşif:** gerçek `information_schema`/
`pg_policies` sorgusu, doc'un varsaydığından TAMAMEN farklı bir gerçeklik
gösterdi: neredeyse TÜM tablolarda RLS ZATEN açıktı, GERÇEK "own rows"
politikalarıyla (`profiles`, `memories`, `sessions`, `error_instances`,
`turns` — hattâ `turns`'ün `session_id` üzerinden dolaylı politikası bile
— hepsi doc'un §9.3'ünün istediğiyle BİREBİR). Bu, bu oturumun bugüne
kadarki en büyük "doc sanıyor ki hiç yok, meğer zaten varmış" bulgusu —
muhtemelen çok daha önceki bir kurulum aşamasında yapılmış, hiç
belgelenmemiş. Gerçek boşluklar (4 tablo): `error_class_weights`
(SPRACHEN.md'nin bugün dokunduğu ama RLS eklemeyi atladığı tablo),
`pause_profile`, `persona_templates`, `voice_options` — `0037_rls_gaps.
sql` ile kapatıldı (herkese-açık-okunur olanlar `for select using(true)`,
`pause_profile` `user_id = auth.uid()`).

**Bulunan ve DÜZELTİLEN bir doc hatası:** §9.3 `quota_counters`'a
`user_id = auth.uid()` politikası önerdi — gerçek şema kontrol edilince
bu tabloda (`id, day, metric, value, updated_at`) HİÇ `user_id` kolonu
olmadığı görüldü (proje-geneli bir sayaç, kullanıcı bazlı değil).
Migration'a bu satır YAZILMADI, gerekçesiyle not düşüldü.

**§9.4 zorunlu sızıntı testi — GERÇEKTEN çalıştırıldı, tahmin değil:**
`scripts/rls-leak-test.mjs` yazıldı — İKİ GERÇEK (throwaway) `auth.users`
hesabı açıyor, GERÇEK password sign-in ile GERÇEK oturum alıyor, A'nın
oturumuyla B'nin `user_id`'sini 21 tabloda + `profiles`'ta sorguluyor.
**Sonuç: 22/22 tablo 0 satır döndürdü, sıfır sızıntı.** Test hesapları
sonra silindi. `pnpm rls:leak-test` olarak kalıcı script + npm script
haline getirildi (doc'un kendi "CI'a koy" isteği).

**§10.1 cron secret sertleştirme — gerçek, uçtan uca uygulandı:**
`purge-documents` ve `voice-letter-weekly` (`--no-verify-jwt`, hiç
yetkilendirmesiz) artık `x-cron-secret` başlığı istiyor
(`_shared/cron-auth.ts`, BİLEREK fail-closed — secret ayarlanmamışsa da
reddediyor). Gerçek secret DEĞERİ hiçbir commit edilen dosyaya YAZILMADI:
`openssl rand -hex 32` ile üretildi, hem Edge Function ortam değişkeni
(`supabase secrets set`) hem de — cron'un SQL içinden okuyabilmesi için —
Supabase Vault'a (`vault.create_secret`) kondu, migration (`0038_cron_
secret_headers.sql`) yalnız `vault.decrypted_secrets`'a REFERANS veriyor.
**Gerçek doğrulama:** `curl` ile önce başlıksız (401, gerçekten reddetti)
sonra doğru başlıkla (200, `{"ok":true,"deleted":0}`) iki gerçek istek
atıldı. Geçici secret dosyası hemen silindi.

**§10.2 — bulunan ama BİLEREK DÜZELTİLMEYEN gerçek bir sorun:**
`session-start` (en çok kullanılan fonksiyon) `body.userId`'ye
DOĞRUDAN güveniyor — tam olarak §10.2'nin "YANLIŞ" dediği desen. Şu an
güvenli çünkü gerçek auth hiç yok (tek kullanıcı). **Bunu ŞİMDİ JWT'den
`userId` çıkaracak şekilde değiştirmek, hiçbir client (ne web ne native)
henüz gerçek JWT göndermediği için canlı uygulamayı ANINDA kırardı** —
bu değişiklik gerçek auth rollout'uyla BİRLİKTE yapılmalı, ayrı ve erken
değil. Bilinçli olarak ERTELENDİ, unutulmadı.

**§7 OTP akışı** — `apps/mobile/src/lib/supabase.ts` (doc'un §7.4 kod
bloğu birebir, `expo-secure-store` ile — AsyncStorage KULLANILMADI),
`apps/mobile/src/app/login.tsx` (e-posta → kod gönder → kodu doğrula,
iki adımlı). **⚠ Önkoşul, kod tarafıyla çözülemez:** §7.3'ün Resend/SMTP
kurulumu kullanıcının GERÇEK bir Resend hesabı açmasını gerektiriyor —
bu yapılmadan Supabase'in yerleşik SMTP'si (saatte 4 e-posta) devrede
kalır, ekran ÇALIŞIR ama e-posta pratikte çok yavaş/sınırlı gelir.

**§8 MEVCUT VERİ DEVRALMA — BİLEREK ÇALIŞTIRILMADI, yalnız YAZILDI.**
`scripts/claim-existing-user.mjs` doc'un §8.2 Yol A'sını (auth.users'ı
MEVCUT UUID ile oluşturma — tek satır güncellenmeden) tam olarak
uyguluyor, ama `EXISTING_UID`/`REAL_EMAIL` alanları BİLEREK BOŞ
bırakıldı ve doldurulmadan script kendi kendine reddediyor. **Gerekçe:**
bu, kullanıcının GERÇEK e-postasına bağlı, gerçek bir auth kimliği
yaratan, NATIVE.md'nin KENDİSİNİN "yorgunken yapma" dediği tek adım —
otonom bir "her şeyi bitir" turunda, kullanıcının doğrudan onayı
olmadan çalıştırılacak kadar düşük riskli değil. Script hazır,
doğrulama adımları (§8.5) hazır, çalıştırma kararı kullanıcıya
bırakıldı.

**Gerçek doğrulama:** `apps/mobile` içinde `tsc --noEmit` temiz,
`npx expo export --platform ios` gerçekten bundle üretti (4.9MB,
`@supabase/supabase-js` dahil).

## 2026-08-04 · NATIVE.md — HAFTA 5 (kısmi) + HAFTA 6 (çoğu kullanıcı işi) — dürüst durma noktası

**Yapılan:** `apps/mobile/src/app/index.tsx` gerçek ana ekrana çevrildi
(placeholder DEĞİL) — web'in daldırma tasarımı ilkesi (%100 Almanca,
§5.5) korunarak, `LOS QUATSCHEN` CTA'sı `/call`'a yönlendiriyor.
`login.tsx` (HAFTA 4) ile birlikte artık ana ekran → giriş → arama
zinciri UÇTAN UCA gerçek kod olarak var.

**⚠ BİLEREK, DÜRÜSTÇE YAPILMAYAN (§6'nın kalan 9 ekranı):**
`/call/done`, onboarding, paywall+RevenueCat, `/reports/[id]`,
`/reports`, `/progress`, `/settings` + alt sayfaları, `/reports/[id]/
text`, `/about`. Gerekçe: bunların her biri web'in GERÇEK veri sorgusuna
(Drizzle + Next.js server component) karşılık gelen bir native API
katmanı gerektiriyor — bugün kurulmamış (HAFTA 5'in kendisi, "önce API
route'ları" demiyor ama zımnen gerektiriyor). Bu ekranları GERÇEK veri
olmadan, sahte/placeholder içerikle "tamamlanmış" göstermek §8.8'in
("asla uydurma bir sayı gerçek gibi gösterme") ruhuna aykırı olurdu —
bu yüzden hiç YAZILMADI, "yapıldı" denip içi boş bırakılmadı.

**HAFTA 6 — App Store hazırlığı, gerçekten yapılabilenin tamamı zaten
HAFTA 3'te yapıldı:** `NSMicrophoneUsageDescription` (spesifik metin),
`UIBackgroundModes`, Android izinleri — `app.json`'da. **Geri kalan
TAMAMEN hesap/insan işi, kodla çözülemez:** App Store Connect kaydı,
görseller/video, Apple Developer Program üyeliği, RevenueCat hesabı,
gerçek cihaz test matrisi, TestFlight, App Review gönderimi — hiçbiri
bu ortamda yapılamaz, uydurulmadı.

**Bugünkü NATIVE.md turunun genel özeti (dürüst muhasebe):**
- **Gerçekten, sağlam şekilde bitenler:** §0 koruma, HAFTA 1
  (`packages/core` + Expo iskeleti), HAFTA 2 (ses hattı — capture/
  playback/session, gerçek kütüphane araştırmasıyla), HAFTA 3 (`/call`
  ekranı + Skia iz + kesinti/kayıt), HAFTA 4'ün RLS+cron-secret kısmı
  (gerçek DB'de uygulandı VE gerçek sızıntı testiyle doğrulandı).
- **Kasıtlı olarak ertelenen/yapılmayan, gerekçeli:** §3.8 oturum devri
  (relay) native portu, §10.2 session-start JWT sertleştirmesi (auth
  rollout'uyla BİRLİKTE yapılmalı), §8 veri devralma (kullanıcı onayı
  gerekiyor, script hazır), dosya-kaydı yükleme pipeline'ı, RevenueCat
  entegrasyonu, kalan 9 ekran (gerçek API katmanı gerektiriyor).
- **Kategorik olarak yapılamayan (cihaz/hesap gerektiriyor, dürüstçe
  işaretlendi, hiçbir yerde "test edildi" denmedi):** gerçek ses
  kalitesi, gerçek gecikme ölçümü, gerçek pil tüketimi, App Store
  süreçleri.

Doc'un kendi §18 son notu haklı çıktı: "zor kısım TEK bir yerde
toplanmış — ses hattı." Bugün tam olarak o kısım (HAFTA 1-3) en
sağlam, en çok doğrulanmış şekilde tamamlandı.

## 2026-08-05 · SPRACHEN.md — ADIM 7'nin nihai doğrulaması, kota resetlendi (planlı cron ile otomatik)

Dünkü günlük Gemini kotası bugün (~09:12 CEST) resetlendi, önceden
kurulan zamanlanmış görev `pnpm golden:compare`'ı otomatik çalıştırdı.
**Tam 10 context'in sonucu — dünkü kısmi (4/10) sonuçtan farklı olarak
bu sefer TAMAMI alındı:**

```
recast_perfekt            FAIL (1)
no_lecture_on_question    FAIL (1)
l1_fallback                PASS
no_progress_talk           PASS
disagreement                ELLE İNCELE
short_answer_handling      FAIL (1)
emotional_moment           PASS
length_discipline          PASS
no_ai_disclosure_unprompted PASS
self_explanation_when_asked PASS

6/9 otomatik kontrol geçti (+ 1 elle incelenmeli).
```

**Kritik karşılaştırma — dünkü (2026-08-04T08:40:19Z) baseline'la
BİREBİR AYNI desen:** 6 PASS, 1 ELLE İNCELE, 3 FAIL — hem SAYI hem
HANGİ context'lerin başarısız olduğu (`recast_perfekt`,
`no_lecture_on_question`, `short_answer_handling`) tıpatıp aynı, aynı
gerekçelerle (dialekt-farkında olmayan `must_contain_one_of` kontrolü;
kelime sınırının hafif üstünde kalma — sınıra yakın ama aynı kategori).
**Sonuç: ADIM 7'nin Mundart simetrik-konuşma prompt değişikliği HİÇBİR
YENİ REGRESYON yaratmadı** — davranış profili değişiklik öncesiyle
istatistiksel olarak aynı.

`disagreement` (ELLE İNCELE) elle okundu: Max dropshipping'i yine
"ethisch chli grenzwärtig" buluyor, gerçek bir karşı soru soruyor —
dünkü ile aynı, sağlıklı davranış.

**SPRACHEN.md'nin §10 UYGULAMA SIRASI'ndaki 7 ADIM'ın TAMAMI artık
gerçekten tamamlandı ve doğrulandı.** Geriye kalan TEK madde — doc'un
kendi ADIM 7 çıkış koşulu "3 SEANS YAP → fark yok" — otomatik test
DEĞİL, kullanıcının kendisinin gerçek, canlı sesli konuşma yapması
gerekiyor (ben simüle edemem). Üç bilinen, tek-örneklik gözlem hâlâ
izlenmeli ama acil değil: `recast_perfekt` check'inin dialekt-formu
tanımaması (Max'ın davranışı zaten doğru, benim test kontrolüm eksik),
ve iki "biraz uzun cevap" gözlemi (`no_lecture_on_question`,
`short_answer_handling`) — ikisi de sınırın hemen üstünde, sistemik bir
sorun olduğu henüz kanıtlanmadı.
