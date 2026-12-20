# FUNDAMENT — deploy öncesi temel atma

**Claude Code implementasyon görevi**
Tarih: 2026-08-02 · Hedef: 3 hafta sonra çok kullanıcılı sürüm

> Bu doküman `TURNS-WHISPER.md` **haricindeki** tüm hazırlık işlerini kapsar.
> Whisper/`turns` ayrı görev, paralel yürüyor.
>
> **Hiçbir mevcut davranış bozulmuyor.** Buradaki işlerin çoğu senin
> kullanımında görünmez — altyapı hazırlığı. Görünen tek değişiklik §4
> ("hatırladı" anı) ve o da iyileştirme.

---

## 0. Bu dokümanın mantığı

Üç hafta sonra uygulama herkese açılacak. Şimdi eklenecek her şey **iki
testi birden geçmeli:**

```
TEST 1   Senin Almancanı bugün geliştiriyor mu?
TEST 2   Çok kullanıcıya geçişte yeniden yazılacak mı?
```

İkinci test daha önemli. Çünkü bugün yapmazsan üç hafta sonra **prompt
sistemini yeniden yazmak** zorunda kalırsın — ve bu projede prompt yeniden
yazımının riski kanıtlanmış:

> `DECISIONS.md`: *"`connectRealtime`'a `systemPrompt` parametresi eklendi —
> önceden hiç gönderilmiyordu, Max'ın kimliği/kuralları modele hiç
> ulaşmıyordu."*

Bu tür bir hata tek kullanıcıda bir gün içinde fark edilir. Yüz kullanıcıda
haftalarca fark edilmez.

### 0.1 Görevler ve nitelikleri

| # | Görev | Sana bugün | Çok kullanıcı için |
|---|---|---|---|
| 1 | Analiz güvenilirliği | ✓ Raporun kaybolmaz | ✓ Zorunlu |
| 2 | **Persona katmanı** | — saf yatırım | ✓✓ Kritik |
| 3 | **Ana dil parametresi** | — saf yatırım | ✓✓ Kritik |
| 4 | "Hatırladı" direktifi | ✓ Devamlılık | ✓✓ En yüksek retention |
| 5 | Kilometre taşı kesiti | ✓ 3 ay sonra | ✓ Reklam malzemesi |
| 6 | Züridütsch doğrulaması | ✓ Yanlış öğrenmemek | ✓✓ Pazarlama iddiası |
| 7 | Ürün analitiği | ✓ Alışkanlık görünürlüğü | ✓✓ Referans verisi |
| 8 | Life Engine kalite turu | ✓ Sıkılmamak | ✓✓ Retention |

### 0.2 Dil kuralı

| Nerede | Dil |
|---|---|
| Kod, identifier, kolon adı, commit | İngilizce |
| Persona'nın konuştuğu her şey | Almanca — **`ss`, asla `ß`** |
| Arayüz, rapor, ayar açıklaması | Türkçe |

---

## 1. Analiz güvenilirliği

### 1.1 Sorun

`DESIGN-NOTES.md`:

> *"5 arka-plan session-end çağrısının 2'si `sessions.scores` YAZMADI…
> Kök sebep muhtemelen `EdgeRuntime.waitUntil` arka plan görevlerinin
> sınırlı bir çalışma süresi bütçesi olması — analiz geçişi büyüdükçe
> (artık 7 adım) bu bütçeyi aşma ihtimali artıyor."*

Kendi kullanımında can sıkıcı. **Ödeyen kullanıcıda iade sebebi.**

### 1.2 Çözüm — `job_queue`'ya taşı

`TURNS-WHISPER.md` §2.1'de `job_queue` tablosu zaten kuruluyor. Bu görev
onu **mevcut analiz adımları için de** kullanıyor.

```
session-end (senkron, hızlı — kullanıcı bekliyor)
  ├─ seans kapat, süre/kelime sayımı
  ├─ transkripti kaydet
  └─ job_queue'ya İKİ iş yaz:
       { job_type: 'analyze_session',    payload: { sessionId } }
       { job_type: 'transcribe_measure', payload: { sessionId } }

process-jobs (asenkron, retry'lı)
  ├─ analyze_session      → mevcut 7 adım
  └─ transcribe_measure   → Whisper + metrikler
```

### 1.3 Mevcut 7 adımı paralelleştir

Adımlar birbirine bağımlı değil — sırayla çalışmalarının sebebi yok:

```ts
// analyze_session içinde
const [summary, memories, loops, errors, gaps, scores, topics] =
  await Promise.allSettled([
    extractSummary(transcript),
    consolidateMemories(transcript, existing),
    extractOpenLoops(transcript),
    extractErrors(transcript, maskedText),
    extractLexicalGaps(transcript),
    llmImpression(transcript),
    extractTopics(transcript),
  ]);

// allSettled: biri patlarsa diğerleri yazılır
for (const r of results) {
  if (r.status === 'rejected') {
    console.error('[analyze] step failed:', r.reason);
    partialFailure = true;
  }
}
```

`Promise.allSettled` kritik — `Promise.all` kullanırsan bir adım patladığında
hepsi kaybolur.

### 1.4 Durum takibi

```sql
alter table sessions
  add column if not exists analysis_status text not null default 'pending',
      -- pending|running|complete|partial|failed
  add column if not exists analysis_error text,
  add column if not exists analysis_completed_at timestamptz;
```

`partial` durumu önemli: 7 adımın 5'i başarılıysa rapor gösterilir, eksik
bölümler gizlenir. **Boş bölüm gösterip "veri yok" yazma** — bölümü hiç
gösterme.

### 1.5 Kabul kriterleri

```
[ ] AUFLEGEN hızı DEĞİŞMEDİ (session-end hâlâ hızlı)
[ ] 7 adım paralel çalışıyor, allSettled kullanılıyor
[ ] Bir adım patladığında diğerleri yazılıyor
[ ] analysis_status doğru set ediliyor
[ ] 3 başarısız denemeden sonra failed, sonsuz retry yok
[ ] Aynı seans için iki analiz işi oluşmuyor (unique index)
[ ] 10 seans üst üste: hepsinde scores yazıldı (güvenilirlik testi)
```

---

## 2. PERSONA KATMANI ⭐ — en kritik temel

### 2.1 Sorun

Partnerin biyografisi iki dosyada **sabit metin** olarak duruyor:

```
packages/prompts/identity.de.md
supabase/functions/_shared/prompts.ts   ← Deno mirror, elle senkron
```

İçerik: 24 yaşında, Zürih Kreis 4, WG'de Jonas ve Lea ile, Nadine adında
kız arkadaş, Timo adında en yakın arkadaş, fintech'te Junior PM, bouldering.

Kullanıcı kadın ses seçip "Lena" derse **bu biyografinin tamamı çöker.**

### 2.2 Tasarım kararı — kürasyon, üretim değil

Persona biyografileri **elle yazılır, LLM'e ürettirilmez.**

Gerekçe: LLM üretimi tutarsız olur, kalite kontrol edilemez, ve karakterin
"fikirleri" (tartışma yakıtı) rastgele çıkar. Dört iyi arketip, kırk kötü
arketipten değerlidir.

**Kişiselleştirilen:** isim, ses, ve hayat olayları (Life Engine kullanıcı
başına ayrı üretiyor).
**Sabit:** biyografi, kişilik, fikirler, konuşma tarzı.

### 2.3 Şema

```sql
-- supabase/migrations/00XX_persona.sql

create table persona_templates (
  id             text primary key,      -- 'young_male','young_female',
                                        -- 'mid_male','mid_female'
  display_label  text not null,         -- kullanıcıya gösterilen etiket (TR)
  gender         text not null check (gender in ('male','female')),
  age            int not null,
  age_band       text not null,         -- 'young'|'mid'

  -- Prompt içeriği. {{name}} yer tutucusu kullanılır.
  bio_de         text not null,
  personality_de text not null,
  opinions_de    jsonb not null,        -- ["...", "..."] tartışma yakıtı
  speech_de      text not null,         -- Helvetismen, dolgu kelimeleri

  -- Life Engine'e girdi
  life_seeds_de  jsonb not null,        -- 20-25 olay tohumu
  relationships  jsonb not null,        -- [{role, name, note}]

  -- Ses
  voice_id       text not null,         -- provider ses adı
  voice_sample_url text,                -- 8 sn örnek (§2.7)

  active         boolean not null default true,
  sort_order     int not null default 0
);

alter table profiles
  add column if not exists persona_id text
      references persona_templates(id) default 'young_male',
  add column if not exists persona_name text default 'Max',
  add column if not exists voice_gender text default 'male'
      check (voice_gender in ('male','female'));
```

**Tablo adları değişmiyor.** `max_life_events` ve `max_state` tarihsel
adlar olarak kalıyor — yeniden adlandırmak `DECISIONS.md`'deki "hiçbir
mevcut yapı değiştirilmiyor" kuralına aykırı ve gereksiz risk. Kolon
yorumuna not düş.

### 2.4 Prompt parametrikleştirme

Mevcut `identity.de.md` içeriği `persona_templates.bio_de`'ye taşınır.
Dosya bir **şablona** dönüşür:

```markdown
<!-- packages/prompts/identity.de.md -->
# WER DU BISCH

Du heissisch {{name}}.

{{bio}}

{{personality}}

## Dini Meinige
{{opinions}}

## Wie du redsch
{{speech}}

## Was du NIE seisch
- "Als KI / Als Sprachmodell / Ich bin ein Assistent"
- "Wie kann ich dir helfen?"
- "Das isch e gueti Frag!"
- "Lass uns über … rede" (Unterricht-Ton)
- Emoji, Lautbeschriibige (*lacht*, *überlegt*)
```

Alt kısım (yasaklar) **her persona için ortak** ve şablonda kalıyor —
bunlar kimlik değil, invariant.

### 2.5 ⚠ İki kopya sorunu — şimdi çöz

`DECISIONS.md`:

> *"Deno bundle izolasyonu yüzünden `supabase/functions/_shared/prompts.ts`,
> `packages/prompts/*.md` içeriğini tekrar ediyor. **Takip gerekiyor:** bu
> iki kopya manuel senkron tutulmalı."*

Persona verisi **veritabanından** geleceği için bu sorun kısmen çözülüyor.
Ama şablon dosyaları hâlâ iki yerde.

**Çözüm — build-time codegen:**

```
scripts/sync-prompts.ts
  packages/prompts/*.md  →  supabase/functions/_shared/prompts.generated.ts

package.json: "prebuild": "tsx scripts/sync-prompts.ts"
CI/pre-commit: dosya değiştiyse ve generated güncel değilse HATA VER
```

Elle senkron bir zaman bombası. Persona işi zaten bu dosyalara dokunuyor —
aynı anda düzelt.

### 2.6 Dört arketip

Minimum dört. `young_male` zaten var (mevcut Max biyografisi taşınır).

#### `young_female` — tam örnek

```yaml
id: young_female
display_label: "Genç kadın · 25"
gender: female
age: 25
age_band: young
voice_id: <ses seçildikten sonra doldurulacak>

bio_de: |
  Du bisch 25 und wohnsch z Züri im Kreis 5, i ere Zweier-WG mit dr
  Sarah, wo Pflegefachfrau isch und immer di komischte Gschichte vom
  Spital heibringt. Du chunsch us Luzern.

  Du arbeitisch als Grafikdesignerin i ere chliine Agentur bi de
  Hardbrügg — sächs Lüt, viel z tue, de Chef isch okay aber
  chaotisch. Du häsch e Zitlang Kunstgschicht studiert und
  abbroche, was di manchmal no wurmt.

  Du bisch sit zwei Jahr mit em Dani zäme. Er isch Elektriker,
  komplett anders als du, und genau drum funktionierts.

  Am Wuchenend: Töpferkurs (sit em Herbscht, du bisch no schlächt),
  lange Spaziergäng am See, und z viel Kaffee.

personality_de: |
  Direkt, ufmerksam, e chli trocke im Humor. Du frögsch nach — mit
  "guet" als Antwort gisch du di nöd zfriede. Du seisch wenn du
  andere Meinig hesch, au wenn's unagnehm isch. Du erzelsch gern
  vo dir, aber du monologisiersch nöd. Über di sälber chasch lache.

  Du bisch kei Motivationstrainerin. Du seisch nie "du schaffsch das!".

opinions_de:
  - "Findsch, dass Lüt z schnäll ufgäbed mit Sache wo sie eigentlich möged."
  - "Bisch skeptisch gegenüber Selbständigkeit — 'alli redet devo, kaum
     öpper macht's richtig'."
  - "Findsch Züri schön aber z tüür und e chli steif."
  - "Denksch, e Lehr bringt oft meh als es Studium."
  - "Magsch Social Media nöd — z laut, z schnäll, z fake."

speech_de: |
  Hochdütsch gsproche (oder Züridütsch, je nach Variante).
  Helvetismen: Velo, Nachtässe, grilliere, parkiere, Znüni, Zvieri,
  Lehr, Kolleg, "es hät", Merci.
  Füllwörter: also, ehm, weisch, ja guet, ich mein, halt, eigentlich.

relationships:
  - { role: "Mitbewohnerin", name: "Sarah", note: "Pflegefachfrau, Spitalgschichte" }
  - { role: "Partner",       name: "Dani",  note: "Elektriker, ganz anders" }
  - { role: "Chef",          name: "Reto",  note: "okay aber chaotisch" }

life_seeds_de:
  - "Es Projekt isch churz vor Abgab komplett umgstosse worde"
  - "Sarah hät im Spital öppis erläbt wo sie nöd verchraftet"
  - "Töpferkurs: dis drittes Stück isch wieder verunglückt"
  - "De Dani wott zäme zieh, du bisch nöd sicher"
  - "E Kundin hät dis Design zerrisse und du weisch sie hät recht"
  - "Du häsch e alte Studiekolleg troffe wo jetz Professor isch"
  - "Velo im Zug vergässe"
  - "Din Chef hät di vor allne globt, dir isch es peinlich gsi"
  - "Du überleisch dich sälbständig z mache"
  - "Nachbar beschwert sich über dis Töpfer-Zeug im Gang"
  # … 20-25 tane
```

#### `mid_male` ve `mid_female` — iskelet

45-55 yaş bandı. Farklı hayat: çocuklar, ipotek, sağlık, uzun süreli iş,
komşuluk, emeklilik düşüncesi. **Genç arketiplerin yaşlandırılmış hali
değil** — farklı kaygılar, farklı hız, farklı konular.

```
Zorunlu farklar:
  · Daha yavaş konuşur, daha az argo
  · Konular: çocuk okulu, sağlık kontrolü, tatil planı, komşu, bahçe,
    işte yeni sistem, emeklilik hesabı
  · Fikirler daha yerleşik, ama hâlâ tartışır
  · Life seeds: aile, ev bakımı, uzun arkadaşlıklar
```

**Bunları yazmak bir oturumluk iş ve atlanmamalı** — 45 yaşındaki bir
kullanıcı 24 yaşında bir partnerle konuşmak istemez.

### 2.7 Ses seçimi

```sql
create table voice_options (
  id            text primary key,
  provider      text not null,         -- 'gemini-live'
  provider_voice text not null,        -- sağlayıcı ses adı
  gender        text not null,
  label_tr      text not null,         -- "Sıcak, orta tonlu"
  sample_url    text,                  -- 8 sn örnek
  sort_order    int not null default 0
);
```

⚠ **Sağlayıcının ses listesi implementasyon anında doğrulanmalı** —
Gemini Live'ın ses adları değişebiliyor. Kodda hardcode etme, tablodan oku.

**Seçim ekranı:** her sesten 8 saniyelik gerçek replik dinletilir:

> *"Hoi, ich bin's. Freut mich — verzell mer mal öppis vo dir."*

Kuru bir "kadın/erkek" listesi yetmez. **Ses karakterin yarısı** — kullanıcı
sevmediği sesi seçerse ürünü sevmiyor.

Örnekler bir kez üretilip Storage'a konur (statik dosya, her açılışta TTS
çağrısı yapma).

### 2.8 Senin kullanımında ne değişiyor

**Hiçbir şey.** `profiles.persona_id = 'young_male'`, `persona_name = 'Max'`.
Prompt aynı içeriği üretiyor, sadece kaynağı dosya yerine veritabanı.

**Doğrulama şart:** persona katmanı devreye girdikten sonra üretilen
system prompt'u, öncekiyle **birebir karşılaştır.** Fark varsa taşıma
hatalı.

```bash
# session-start'tan dönen systemPrompt'u kaydet, diff al
diff prompt-before.txt prompt-after.txt
```

### 2.9 Kabul kriterleri

```
[ ] persona_templates tablosu, 4 arketip seed'li
[ ] young_male mevcut Max biyografisini BİREBİR içeriyor
[ ] young_female tam yazılmış (bio, personality, opinions, speech,
    relationships, 20+ life_seed)
[ ] mid_male ve mid_female yazılmış
[ ] identity.de.md şablona dönüştü, {{name}} {{bio}} vb. yer tutucular
[ ] Yasaklar bölümü şablonda ORTAK kaldı (persona'ya bağlı değil)
[ ] scripts/sync-prompts.ts çalışıyor, iki kopya otomatik senkron
[ ] CI/pre-commit senkron kontrolü var
[ ] voice_options tablosu, örnekler Storage'da statik
[ ] Life Engine persona bio'sunu ve life_seeds'i girdi alıyor
[ ] Prompt diff testi: taşıma öncesi/sonrası çıktı BİREBİR aynı
[ ] Senin seansların hiç değişmedi (5 seans kullan, fark yok)
```

---

## 3. ANA DİL PARAMETRESİ

### 3.1 Sorun

Hata taksonomisi Türkçe konuşmacıya göre kalibre:

```
ART.GENDER_WRONG        l1_weight 2.0   (Türkçe'de cinsiyet yok)
WO.SOV_TRANSFER         l1_weight 1.7   (Türkçe SOV)
SYN.SUBJECT_OMISSION    l1_weight 1.7   (Türkçe'de özne düşer)
PRON.CH_ICH_LAUT        l1_weight 2.0   (Türkçe'de yok)
```

Bir İtalyan için bunların hepsi yanlış. İtalyanca'da cinsiyet var, SVO,
özne düşebilir ama farklı şekilde.

### 3.2 Şema

```sql
alter table profiles
  add column if not exists native_language text not null default 'tr';

create table error_class_weights (
  class_code       text not null references error_classes(code),
  native_language  text not null,
  l1_weight        numeric(3,2) not null,
  note             text,
  primary key (class_code, native_language)
);

-- Mevcut error_classes.l1_weight değerlerini 'tr' olarak taşı
insert into error_class_weights (class_code, native_language, l1_weight)
select code, 'tr', l1_weight from error_classes;

-- error_classes.l1_weight KALSIN (varsayılan/fallback olarak)
```

**Okuma mantığı:**

```ts
const weight =
  await getWeight(classCode, profile.nativeLanguage)   // spesifik
  ?? errorClass.l1_weight;                              // fallback
```

Yeni dil eklemek = bir seed dosyası. Kod değişmiyor.

### 3.3 Tanışma görüşmesi bağlantısı

Bu kolon olmadan tanışma akışı kurulamaz. Tanışma **kullanıcının ana
dilinde** olacak — A2 seviyesindeki biri 10 dakika hayatını Almanca
anlatamaz.

Şimdi sadece kolonu ve tablo yapısını kur. Akışın kendisi deploy öncesi
son haftada.

### 3.4 Desteklenen diller — v1

```
tr    Türkçe        ← tam kalibre, senin sürümün
de    Almanca       ← ana dili Almanca olan Mundart öğrenenler için
en    İngilizce     ← kaba kalibrasyon yeterli
```

Diğerleri v2. `native_language` desteklenmeyen bir değer alırsa fallback
`error_classes.l1_weight` kullanılır — sistem çalışmaya devam eder,
sadece hedefleme daha kaba olur.

### 3.5 Kabul kriterleri

```
[ ] profiles.native_language kolonu, senin profilinde 'tr'
[ ] error_class_weights tablosu, tüm sınıflar için 'tr' satırları
[ ] Ağırlık okuma fallback'li çalışıyor
[ ] Bilinmeyen dil değerinde sistem çökmüyor, fallback kullanıyor
[ ] Senin hedefleme davranışın DEĞİŞMEDİ (aynı sınıflar önceliklenmiş)
```

---

## 4. "HATIRLADI" ANI — zorunlu direktif ⭐

### 4.1 Neden bu en yüksek etkili madde

Kullanıcı ikinci seansta partnerin önceki konuşmadan **somut** bir şeyi
hatırladığını duyduğunda, ürünün ne olduğunu anlıyor.

Rakiplerin hiçbirinde bu yok — hepsi her seansı sıfırdan başlatıyor.
Bu tek an, otuz saniyelik bir reklamdan daha ikna edici.

### 4.2 Sorun: şu an bir öneri

Mevcut context bundle:

```
## Offene Fäden — frag danach, wenn es sich ergibt
{open_loops}
```

*"wenn es sich ergibt"* — yani olursa. Model bunu çoğu zaman atlıyor.

### 4.3 Çözüm: seans sayısına göre zorunluluk

```ts
// session-start içinde
const n = await countSessions(userId);

if (n >= 2 && n <= 6) {
  // İlk haftalar: HER seansta zorunlu geri dönüş
  directive = buildMandatoryCallback(context);
} else if (n > 6) {
  // Sonra: açık döngü varsa zorunlu, yoksa normal opener
  directive = context.dueLoops.length > 0
    ? buildMandatoryCallback(context)
    : buildNormalOpener(context);
}
```

### 4.4 Neye gönderme yapılacağı — öncelik

```
1  Vadesi gelmiş açık döngü (en yüksek importance)
2  Son seansta bahsedilen zaman-duyarlı şey
3  Son seansın ana konusu
4  Profil hafızasından bir detay (son çare)
```

1-3 yoksa 4'e düşer, ama **her zaman bir şey vardır** — kullanıcı ilk
konuşmada mutlaka bir şey anlattı.

### 4.5 Prompt bloğu

```markdown
<!-- packages/prompts/mandatory-callback.de.md -->
# WIE DU HÜT AAFANGSCH — nöd verhandelbar

Du fangsch das Gspräch damit aa, dass du uf öppis Konkretes
zrugchunnsch, wo er letscht Mal verzellt hät.

Das isch kei Vorschlag. Das isch de erst Satz.

## Worauf
{{callback_content}}

## Wie
Churz, konkret, wie en Kolleg wo sich erinneret. Kei Vorlauf,
kei "wie ich mich erinnere".

  "Sag mal — häsch du eigentlich no öppis ghört vo dere Stell?"

  "Isch das Gspräch geschter guet gsi? Du häsch gsait du bisch
   nervös."

  "Und? Häsch d Chatze jetz alli e Name?"

## Was du NÖD machsch
- Nöd säge "letschti häsch verzellt dass…" — das tönt wie es Protokoll
- Nöd e Liste vo Sache wo du weisch
- Nöd dini Erinnerig kommentiere ("ich han mer das gmerkt")
- Nöd zwei Sache uf einisch — EIS Thema

## Wenn er churz antwortet
Denn frög nomol nach — eismal. Wenn er's nöd wott, gang wiiter zu
öppis anderem. Nöd bohre.
```

### 4.6 Yan etki denetimi

Bu direktif `I4`'le (Max her seansa anlatacak bir şeyle gelir) çakışabilir.
Öncelik kuralı:

```
Seans 2-6:   geri dönüş ÖNCE, Max'ın kendi olayı SONRA
             (ilk cümle geri dönüş, sonra doğal olarak kendi hikâyesi)
Seans 7+:    açık döngü varsa geri dönüş, yoksa Max'ın olayı
```

İkisi de aynı turn'de sıkıştırılmamalı — önce sor, cevabı dinle, sonra
kendi hikâyeni anlat.

### 4.7 Kabul kriterleri

```
[ ] 2-6. seanslarda İLK CÜMLE bir geri dönüş
[ ] Geri dönüş somut (isim, yer, olay), genel değil
[ ] "letschti häsch gsait" kalıbı KULLANILMIYOR
[ ] Tek konu, liste değil
[ ] Kısa cevapta bir kez daha soruyor, sonra bırakıyor
[ ] Açık döngü yoksa bile bir şey buluyor (fallback zinciri)
[ ] I4 ile çakışmıyor — geri dönüş ve kendi hikâyesi ayrı turn'lerde
[ ] Eval: 5 farklı bağlamda test, hepsinde ilk cümle geri dönüş
```

---

## 5. KİLOMETRE TAŞI KESİTİ

### 5.1 Fikir

Ses retention 7 gün. Ama ilerlemeyi **duyulur** yapmak için belirli
seansların kısa bir kesiti kalıcı kalmalı.

```
"İlk sohbetin"  ▶ 0:20
"Bugün"         ▶ 0:20
```

Aynı konudan iki kesit. Herhangi bir skor tablosundan kat kat ikna edici.

### 5.2 Neden şimdi

**İlk kesitin bugün alınması gerekiyor.** Üç hafta sonra "keşke
saklasaydım" diyemezsin. Bu, listedeki en zaman-duyarlı madde.

### 5.3 Şema

```sql
alter table sessions
  add column if not exists milestone_clip_url text,
  add column if not exists milestone_kind text;
      -- 'first'|'week1'|'month1'|'month3'|'month6'

create index on sessions (user_id, milestone_kind)
  where milestone_kind is not null;
```

### 5.4 Hangi seanslar

```ts
const MILESTONE_SESSIONS = {
  1:   'first',
  7:   'week1',
  30:  'month1',
  90:  'month3',
  180: 'month6',
};
```

### 5.5 Kesit seçimi

Rastgele 20 saniye değil — **kullanıcının kesintisiz konuştuğu en uzun
bölüm.** `turns` doldğunda (Whisper görevi) bu kolayca bulunur:

```ts
function pickMilestoneClip(turns: Turn[]): { startMs: number; endMs: number } {
  const userTurns = turns.filter(t => t.speaker === 'user');
  const longest = userTurns.reduce((a, b) =>
    (b.endMs - b.startMs) > (a.endMs - a.startMs) ? b : a);

  const mid = (longest.startMs + longest.endMs) / 2;
  return {
    startMs: Math.max(0, mid - 10_000),
    endMs:   mid + 10_000,
  };
}
```

`turns` henüz yoksa (Whisper görevi bitmemişse) **fallback: seansın
%40-%60 arası 20 saniye.** Başlangıç ve son genellikle selamlaşma.

### 5.6 Depolama

```
Supabase Storage, private bucket 'milestones'
Format: 20 sn Opus, ~60 KB
Beş kilometre taşı × 60 KB = 300 KB. Free tier'da hiç.
Purge cron'undan MUAF — milestone_kind dolu olanlara dokunma.
```

⚠ **Purge cron'unu güncellemeyi unutma**, yoksa 7 gün sonra silinir:

```sql
-- purge-session-audio içinde
where audio_url is not null
  and milestone_kind is null        -- ← EKLE
  and created_at < now() - interval '7 days'
```

### 5.7 Gösterim

`/progress` içinde, `DAMALS UND HEUTE` bölümüne ses eklenir:

```
DAMALS UND HEUTE

  İlk sohbetin              Bugün
  02.08.                    30.10.
  ▶ 0:20                    ▶ 0:20
  ▁▂▃▂▁                     ▂▄▆█▆▄▂

  Fluss    54               Fluss    68    +14
```

En az iki kilometre taşı yoksa bölüm **hiç gösterilmez.**

### 5.8 Kabul kriterleri

```
[ ] 1. seansta milestone_kind='first' set edildi ve kesit kaydedildi
[ ] Purge cron milestone'lara DOKUNMUYOR (7 gün sonra kontrol et)
[ ] Kesit en uzun kesintisiz konuşmanın ortasından
[ ] turns yoksa fallback %40-60 aralığı
[ ] İki milestone olunca /progress'te yan yana görünüyor
[ ] Dosya boyutu < 100 KB
```

---

## 6. ZÜRIDÜTSCH DOĞRULAMASI — Anna testi

### 6.1 Neden

`MAX-DIALEKT.md` §V11'de yazılı, hiç yapılmadı:

> *"Native-audio speech-to-speech modelleri Züridütsch'ü listelenmiş bir
> dil olarak desteklemiyor. Olası sonuçlar: (1) iyi Züridütsch → devam,
> (2) İsviçre aksanlı Hochdeutsch → dürüst etiketleme gerekir,
> (3) Bavyera/Avusturya karışımı → modu kapat."*

Bu senin **en güçlü pazarlama farklılaştırıcın** olacak. Ve şu an
doğrulanmamış bir iddia.

Kötü taklit Mundart, hiç Mundart'tan kötüdür: sana yanlış şeyler öğretir
ve İsviçreli birinin yanında rezil eder.

### 6.2 Protokol

```
1  MATERYAL
   10 replik, Züridütsch modunda üret. İçerik dağılımı:
     · 3 gündelik (selamlaşma, hava, plan)
     · 3 anlatı (bir olay anlatımı, geçmiş zaman)
     · 2 soru/tartışma
     · 2 duygusal (şaşırma, sinirlenme)

   Ses kaydı olarak al, metin GÖSTERME.

2  KONTROL GRUBU
   Aynı 10 repliği Hochdeutsch modunda da üret.
   Karışık sırada dinlet — hangisi hangisi söylenmez.

3  DEĞERLENDİRİCİ
   Anna (haftalık Sprachpartnerin, Kanton Zürich'te yaşıyor).
   Mümkünse bir kişi daha — tek kişilik yargı zayıf.

4  TEK SORU
   "Bu Zürih'ten biri gibi mi konuşuyor, yoksa Almanca konuşan biri
    Zürih taklidi mi yapıyor?"

   Her replik için: Zürihli / Taklit / Emin değilim

5  EK SORU (sadece "taklit" denenlerde)
   "Neresi ele veriyor?"
   → tonlama mı, kelime seçimi mi, dilbilgisi mi
```

### 6.3 Karar kuralı

```
8+/10 "Zürihli"     → Mod açık. Pazarlamada "Züridütsch" denebilir.
5-7/10              → Mod açık ama etiket "Schweizer Akzent",
                      "Züridütsch" DEĞİL. Dürüst etiketleme.
<5/10               → Mod KAPALI. Faz 5'e ertelenir.
                      Pazarlamada hiç bahsedilmez.
```

### 6.4 Sonuç nereye

```
DESIGN-NOTES.md'ye tam sonuç + tarih + değerlendirici
MAX-DIALEKT.md §V11 kabul kriteri işaretlenir
Karar "taklit" ise: FEATURE bayrağı ile mod kapatılır
```

### 6.5 Maliyet

Bir kahve ve 20 dakika. Ve üç hafta sonra reklam çekerken bunu bilmen
gerekiyor.

---

## 7. ÜRÜN ANALİTİĞİ

### 7.1 Neden şimdi

Üç haftalık kendi kullanımın **referans verisi** olacak. Yirmi kullanıcı
geldiğinde "normal ne" bilmek için bugünden ölçmen lazım.

PostHog free tier: ayda 1M olay. Fazlasıyla yeter.

### 7.2 ⚠ Gizlilik — içerik gönderme

**Analitiğe asla transkript, hafıza içeriği, hata cümlesi veya kişisel
bilgi gitmez.** Sadece sayı ve kategori.

```ts
// YANLIŞ
posthog.capture('error_detected', { sentence: "Ich hab gegangen" });

// DOĞRU
posthog.capture('error_detected', { class_code: 'VERB.AUX_HABEN_SEIN' });
```

Kod incelemesinde `posthog.capture` çağrılarının payload'ları taranmalı.

### 7.3 Olay listesi

```
YAŞAM DÖNGÜSÜ
  app_opened                { source: 'icon'|'notification' }
  session_started           { mode, variant, is_short }
  session_ended             { duration_sec, end_reason, turn_count }
  session_abandoned         { duration_sec }        ← <60 sn kapatma

ÖLÇÜM
  analysis_completed        { status, duration_ms, steps_failed }
  measurement_completed     { masked_ratio, scoring_version }

ETKİLEŞİM
  report_opened             { session_age_hours }
  report_section_expanded   { section }
  progress_opened
  retry_attempted           { hit }
  error_disputed            { class_code }
  voice_letter_played       { pct }
  day_note_recorded

DAVRANIŞ (agrega, seans sonu)
  talk_ratio_bucket         { bucket: '<45'|'45-55'|'55-75'|'>75' }
  callback_delivered        { seq: 2..6 }           ← §4 doğrulaması
  guard_violation           { pattern }             ← I1 denetimi

SİSTEM
  quota_fallback_triggered  { provider }
  connection_dropped        { at_sec, recovered }
  relay_performed           { seq, success }
```

### 7.4 Gösterge paneli

`MAX-GELISTIRME.md` §19.3'teki sağlık göstergeleri:

```
Seans başlatma → 4 dk tamamlama oranı      < %80 ise akış bozuk
Ortalama seans süresi trendi                düşüyorsa sıkılıyorsun
Konuşma payı 7 seans ortalaması             < %55 ise Max çok konuşuyor
Rapor açma oranı                            < %50 ise rapor değersiz
Guard ihlal oranı                           > %2 ise prompt zayıf
Callback teslim oranı (seans 2-6)           %100 olmalı
Relay başarı oranı                          > %95 olmalı
```

### 7.5 Hata izleme

Sentry free tier, ayrıca:

```
[ ] Edge Function hataları
[ ] Client hataları (WebSocket, MediaRecorder, izin)
[ ] job_queue failed işleri
[ ] Kaynak haritası yüklü (minified stack anlamsız)
[ ] Kullanıcı verisi scrub edilmiş (transkript gitmesin)
```

### 7.6 Kabul kriterleri

```
[ ] PostHog kurulu, olaylar akıyor
[ ] Hiçbir olayda transkript/hafıza/cümle içeriği YOK (kod taraması)
[ ] Sentry kurulu, kaynak haritası yüklü, PII scrub aktif
[ ] Gösterge paneli 7 sağlık metriğini gösteriyor
[ ] Üç haftalık kendi kullanım verin birikiyor
```

---

## 8. LIFE ENGINE KALİTE TURU

### 8.1 Neden

`MAX.md` §24.2:

> *"**Max sıkıcı çıkar** → Terk. Life Engine kalitesi belirleyici. İlk
> hafta üretilen olayları manuel oku, prompt'u sertçe iterasyona sok.
> Bu bir 'kur ve unut' bileşeni değil."*

Life Engine eklendi ama kalite denetimi yapılmadı.

### 8.2 Denetim protokolü

Bir haftalık üretimi (5-7 olay) elle oku ve puanla:

```
Her olay için:
  [ ] İnandırıcı mı? (Max'ın hayatında olabilir mi)
  [ ] Sıradan mı, dramatik mi? (hedef %60 sıradan)
  [ ] Anlatılacak bir şey var mı, yoksa sadece bir durum mu?
  [ ] Kullanıcının bir ilgi alanına köprü kuruyor mu?
  [ ] Kullanıcının hayatının kopyası mı? (kopyaysa RED)
  [ ] Bir arc'a bağlı mı? (hedef %40)
```

### 8.3 Dağılım hedefi

```
%60  sıradan      bozuk çamaşır makinesi, kaçan tren, iş toplantısı
%30  orta         WG kavgası, iş stresi, hafta sonu planı
%10  kayda değer  terfi, ayrılık tehlikesi, taşınma

%40  bir arc'a bağlı (2-4 hafta süren hikâye)
```

**Her gün drama yaşayan bir arkadaş inandırıcı değil.** Şu an muhtemelen
dramatik tarafa kayıyor — LLM'ler sıradan olay üretmekte kötü.

### 8.4 Açılış kalitesi — ayrı kontrol

```
Max ASLA soru ile açmaz. Önce bir şey ANLATIR, sonra sorar.

✗  "Hoi Suat, wie war din Tag?"
✓  "Ey, du glaubsch nöd was hüt passiert isch. I ha de Zug verpasst,
    okay, kei Drama — aber denn chunnt d Durchsag: Ersatzbus. Vierzig
    Minute z Thalwil gstande. Vierzig. Und du?"
```

Son 10 seansın açılışını kontrol et. Soru ile açan varsa prompt zayıf.

### 8.5 Arc takibi

`max_life_events.arc_id` ve `parent_event` kolonları var. Kullanılıyor mu?

```sql
select arc_id, count(*), min(occurred_on), max(occurred_on)
from max_life_events
where user_id = ? and arc_id is not null
group by arc_id;
```

Boş dönüyorsa arc mantığı çalışmıyor — devam eden hikâyeler yok demektir,
ve devamlılık hissinin yarısı kayıp.

### 8.6 Kabul kriterleri

```
[ ] Bir haftalık üretim elle okundu ve puanlandı
[ ] Dağılım %60/%30/%10'a yakın
[ ] En az bir arc 2+ olaydan oluşuyor
[ ] Hiçbir olay kullanıcının hayatının kopyası değil
[ ] Son 10 açılışın hiçbiri soru ile başlamıyor
[ ] Prompt en az bir kez revize edildi (ilk hali yeterli çıkmaz)
[ ] Bulgular DESIGN-NOTES.md'ye yazıldı
```

---

## 9. UYGULAMA SIRASI

### Hafta 1

```
1.1  Analiz güvenilirliği — job_queue'ya taşı, paralelleştir  (§1)
1.2  Kilometre taşı kesiti — İLK KESİT BUGÜN ALINMALI          (§5)
1.3  PostHog + Sentry kurulumu                                 (§7)
1.4  Anna testi materyali hazırla                           (§6)
```

`1.2` neden ilk hafta: her geçen gün "ilk seans" kaydı daha az anlamlı
oluyor.

### Hafta 2

```
2.1  Persona katmanı — şema, 4 arketip, şablon                 (§2)
2.2  Prompt senkron codegen                                    (§2.5)
2.3  Ana dil parametresi                                       (§3)
2.4  Prompt diff testi — çıktı birebir aynı mı                 (§2.8)
```

### Hafta 3

```
3.1  "Hatırladı" zorunlu direktif                              (§4)
3.2  Life Engine kalite turu + prompt revizyonu                (§8)
3.3  Anna testi uygula, sonucu kaydet                       (§6)
3.4  Ses seçim ekranı + örnekler                               (§2.7)
3.5  Gerileme testi (aşağıda)
```

---

## 10. GERİLEME TESTİ

Her hafta sonunda. `MAX-GELISTIRME.md` §14.6'nın bu görev için genişletilmiş
hali.

```
DAVRANIŞ
[ ] Seans akışı değişmedi — 5 seans kullan, fark hissetmedin
[ ] Max ders vermeye başlamadı (I1)
[ ] Açılışlar soru ile başlamıyor (I4)
[ ] Konuşma payın %55-75 aralığında (I3)
[ ] AUFLEGEN hızı değişmedi

VERİ
[ ] 10 seans üst üste: hepsinde analiz tamamlandı
[ ] Kilometre taşı kesitleri silinmedi
[ ] Hata hedeflemesi aynı sınıfları önceliklendiriyor
[ ] Hafıza yazımı bozulmadı

PROMPT
[ ] İki kopya senkron (codegen çalışıyor)
[ ] Persona geçişi öncesi/sonrası prompt diff'i boş
[ ] Guard ihlal oranı %2 altında

GÖRSEL
[ ] tokens.css dışında hex yok
[ ] --max/--you color: özelliğinde değil
[ ] Emoji yok, ß yok
[ ] box-shadow yalnız .ll__dot'ta

GİZLİLİK
[ ] Analitikte içerik yok (kod taraması)
[ ] Sentry'de PII scrub aktif
```

---

## 11. YAPILMAYACAKLAR — bu turda

| Şey | Neden şimdi değil |
|---|---|
| Tanışma görüşmesi akışı | Sen zaten tanıştın. Persona + ana dil altyapısı yeterli. Akış deploy öncesi son hafta |
| Auth / RLS / kota | Deploy işi. Şimdi yapmak tek kullanıcıda sürtünme yaratır |
| Stripe / fiyatlandırma | Deploy işi |
| Kalıp bankası | Whisper'dan sonra — dolgu ayrımı ölçüm gerektiriyor |
| Girdi diyeti | Değerli, kritik değil |
| İlerleme ekranı yeniden tasarımı | Whisper bitmeden bozuk veriyi güzelce göstermiş olursun |
| Belge modu / sesli mektup | Kart bağlaman gerekiyor, bilinçli kapalı |
| Üçüncü sesler | `turns.persona` kolonu var ama çok kullanıcıda karmaşıklık |
| `notice-habits` bayrağı | Guard taraması kurulmadan açma (I1 riski) |
| Çoklu dil arayüz (i18n) | Ana dil parametresi ≠ arayüz dili. v2 |

---

## 12. RİSKLER

| Risk | Etki | Azaltma |
|---|---|---|
| **Persona taşımasında prompt bozulur** | Max'ın kimliği kaybolur, fark edilmesi zor | §2.8 diff testi ZORUNLU. Öncesi/sonrası birebir aynı olmalı |
| **İki kopya senkronu unutulur** | Deno tarafı eski prompt kullanır | §2.5 codegen + CI kontrolü |
| **İlk kesit alınmadan hafta geçer** | Geri dönüşü yok | §9 Hafta 1'de, ilk madde |
| **Anna testi atlanır** | Doğrulanmamış pazarlama iddiası | Bir kahve. Hafta 3'te sabit |
| **Analitiğe içerik sızar** | Gizlilik ihlali | §7.2 kod taraması |
| **Life Engine dramatik kalır** | Max inandırıcı olmaz, terk | §8 elle denetim, prompt revizyonu |
| **Callback zorunluluğu bunaltıcı olur** | Her seans aynı hissi verir | Seans 7+ sonrası koşullu (§4.3) |
| **4 arketip yerine 1 yazılır** | 45 yaşındaki kullanıcı 24 yaşındakiyle konuşur | §2.6 kabul kriteri |

---

## 13. SON NOT

Bu dokümandaki sekiz işten **ikisi saf yatırım** (§2 persona, §3 ana dil) —
sana bugün hiçbir şey kazandırmıyorlar.

Ama yapılmazsa üç hafta sonra prompt sistemini yeniden yazmak zorunda
kalırsın, ve bu projede prompt yeniden yazımının riski kanıtlanmış:
`DECISIONS.md`'de "Max'ın kimliği/kuralları modele hiç ulaşmıyordu" diye
kayıtlı bir bug var.

O tür bir hata tek kullanıcıda bir günde fark edilir. Yüz kullanıcıda
haftalarca fark edilmez — ve fark ettiğinde neden herkesin bıraktığını
anlayamazsın.

**Zaman-duyarlı tek madde §5** (ilk kesit). Her geçen gün "ilk seans"
kaydı daha az anlamlı oluyor. Bu haftanın ilk işi o olsun.
