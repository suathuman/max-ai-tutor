# Implementasyon Kararları

MAX.md §0'ın kuralı: spec'te belirsizlik varsa en basit çözümü seç, buraya tek
satır not düş, devam et. Faz 0 + Faz 1 sırasında verilen kararlar, kronolojik.

- **Auth (Örtük karar 1).** `profiles.id references auth.users(id)` (§5) ama
  Faz 0/1'de login akışı yok. Çözüm: Supabase Auth Admin API ile tek kullanıcı
  (`you@example.com`) oluşturuldu (`supabase/seed/seed-profile.ts`), UUID
  `MAX_USER_ID` / `NEXT_PUBLIC_MAX_USER_ID` env var'larına yazılıyor.

- **session-start/session-end konumu (Örtük karar 2).** MAX.md §22 Next.js API
  route olarak gösteriyor, MAX-LEAN §L7 Supabase Edge Functions olarak
  listeliyor. LEAN'in literal listesi esas alındı — tek backend runtime, n8n
  yok. `/call` ve `session-relay.ts` bu fonksiyonları doğrudan
  `fetch(SUPABASE_URL + '/functions/v1/...')` ile çağırıyor.

- **Tier 0 LLM key güvenliği (Örtük karar 3).** MAX-LEAN §L10'un diyagramı
  "tarayıcı → Gemini Flash" akışını client-side gösteriyor ama
  `GEMINI_API_KEY` tarayıcıya sızdırılamaz. Çözüm:
  `apps/web/app/api/voice/chained-llm/route.ts` — key sunucuda kalıyor,
  `usage_ledger` yazımı da burada oluyor.

- **RealtimeProvider.id genişletildi.** §4.1'in `id` union'ı
  (`'gemini-live' | 'openai-realtime' | 'nova-sonic'`) yazıldığında Tier 0
  chained fallback (§L10, sonradan eklendi) yoktu. `'browser-chained'` eklendi
  (`packages/voice/src/provider.ts`).

- **Zengin profil alanları `memories` tablosunda.** §2'deki YAML
  (interests, life_context, communication_style, problem_statement) için §5
  şemasında ayrı kolon/tablo yok. §9.1'in "profile layer: seed + consolidation"
  tanımına uyarak bunlar `memories` tablosuna `layer='profile'`,
  `user_pinned=true` satırlar olarak seed edildi (`seed-profile.ts`) — §7.3'ün
  context bundle retrieval'ı zaten bu satırları okuyor.

- **topic_blocklist konumu.** Ayrı bir tablo yerine `profiles.settings` jsonb'
  sine `topic_blocklist` anahtarı eklendi (minimal şema dokunuşu).

- **`guard_violations` tablosu eklendi.** §8.1 bu tabloyu referans veriyor
  ("olay guard_violations tablosuna loglanır") ama §5'te tanımlı değildi —
  `0004_error_ledger.sql`'e eklendi.

- **`quota_counters` / `quota_events` tablo tasarımı.** MAX-LEAN §L9 sadece
  `QuotaState` TS interface'i veriyor, SQL yok. `0010_lean_quota.sql`'de
  somutlaştırıldı (gün+metric bazlı sayaç + kota-hatası event log'u).

- **Gemini Live wire protokolü — DOĞRULANMADI.** `webrtc-client.ts` ve
  `session-start`'taki ephemeral-token mint çağrısı yapısal bir iskelet;
  gerçek WebSocket/WebRTC URL'i, mesaj formatı ve ephemeral token endpoint'i
  implementasyon sırasında ai.google.dev'in güncel Live API dokümantasyonuna
  karşı doğrulanmalı (MAX-LEAN §L1). Kod içinde `TODO(Faz1 implementasyon)`
  ile işaretlendi.

- **Drizzle şeması tanımlayıcı, SQL migration'lar otoriter.** `packages/db`
  Drizzle şeması `supabase/migrations/*.sql`'in TypeScript tarafından okunabilir
  bir tasviri; gerçek şema değişiklikleri önce SQL migration'a yazılır.

- **`sessions.opener_event_id` FK'si geciktirildi.** `sessions` ve
  `max_life_events` birbirine referans veriyor (§5). Migration sırasına göre
  `opener_event_id` `0003`'te plain `uuid` olarak yaratıldı, gerçek FK
  `0006_max_life.sql` sonunda `ALTER TABLE` ile eklendi.

- **Edge Function'lar prompt içeriğini kopyalıyor.** Deno bundle izolasyonu
  yüzünden `supabase/functions/_shared/prompts.ts`,
  `packages/prompts/identity.de.md` + `conversation-rules.de.md` içeriğini
  tekrar ediyor (bkz. o dosyanın başlığındaki not). **Takip gerekiyor:** bu iki
  kopya manuel senkron tutulmalı; otomatik codegen Faz 1 kapsamı dışı.

- **`error_classes` etiketleri yazıldı.** §11.4 sadece `code`/`category`/
  `l1_weight` + parantez içi örnek veriyor; `label_tr`/`label_de`/
  `explanation_tr`/`cefr_relevant` implementasyon sırasında bu örneklere
  dayanarak yazıldı (`0012_seed_error_classes.sql`).

- **pnpm global kurulamadı.** `/usr/local` izin sorunu yüzünden
  `corepack enable` başarısız oldu. `npx pnpm@9` ile geçici çözüldü — kalıcı
  çözüm için kullanıcı kendi ortamında `corepack enable` çalıştırmalı ya da
  npm global prefix'ini `$HOME` altına taşımalı.

- **Gemini Live wire protokolü — DOĞRULANDI (2026-07-29).** ai.google.dev/api/live,
  /gemini-api/docs/live-api/get-started-websocket ve
  /gemini-api/docs/live-api/ephemeral-tokens kaynak alındı:
  - Ephemeral token: `POST v1beta/auth_tokens` (`x-goog-api-key` header,
    `liveConnectConstraints.model`), önceki `v1alpha .../generateEphemeralToken`
    çağrısı yanlıştı — `session-start/index.ts` güncellendi.
  - WebSocket: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?access_token=...`
  - İlk mesaj `{setup: {model, generationConfig.responseModalities, systemInstruction.parts, inputAudioTranscription, outputAudioTranscription}}`.
  - Giriş sesi: `realtimeInput.audio.data` (base64 PCM16 16kHz),
    `mimeType: 'audio/pcm;rate=16000'`.
  - Çıkış sesi: `serverContent.modelTurn.parts[].inlineData.data` (base64
    PCM16 24kHz).
  - Event mapping: `serverContent.interrupted` → barge_in,
    `.inputTranscription`/`.outputTranscription` → transcript,
    `.turnComplete`/`.generationComplete` → assistant_speech_end, `goAway` →
    error, `toolCall.functionCalls` → tool_call.
  - `webrtc-client.ts`, `gemini-live.ts` (`normalizeEvent`) güncellendi;
    `connectRealtime`'a `systemPrompt` parametresi eklendi (önceden hiç
    gönderilmiyordu — Max'ın kimliği/kuralları modele hiç ulaşmıyordu, bu da
    düzeltildi, `call/page.tsx` + `session-relay.ts` güncellendi).
  - **Hâlâ belirsiz, ilk gerçek seansta doğrulanacak:** `inputTranscription.text`
    delta mı cumulative mi (şu an her chunk "final" gibi işleniyor — bkz.
    webrtc-client.ts başlık notu); kullanıcı konuşma başlangıcı/bitişi için
    ayrı server-event yok (VAD örtük), o yüzden `user_speech_start/end` hiç
    üretilmiyor; `auth_tokens` yanıtındaki token alanının gerçekte `name` mi
    `token.name` mi olduğu (ikisi de deneniyor).
  - `generateContent` (Tier 0 fallback, `chained-llm/route.ts`) ayrıca
    doğrulandı — mevcut kod zaten doğruydu, değişiklik gerekmedi.

- **`auth_tokens` request body düzeltmesi (2026-07-30, gerçek API'ye karşı test edildi).**
  İlk denemede yazılan `liveConnectConstraints: {model}` alanı gerçekte yok —
  gerçek çağrıda `400 Unknown name "liveConnectConstraints"` döndü (bu,
  quota_events tablosuna loglandığı için görüldü). Doğru alan
  `bidiGenerateContentSetup` (AuthToken kaynağının "config" union field'ı) ama
  model zaten client'ın WebSocket setup mesajında belirtiliyor — token'ı
  modele kilitlemeye gerek yok, alan tamamen kaldırıldı
  (`session-start/index.ts`). Gerçek Supabase projesine (YOUR_PROJECT_REF)
  deploy edilip curl ile doğrulandı.

- **WebSocket metodu düzeltmesi — DOĞRULANDI gerçek tarayıcı seansında (2026-07-30).**
  Token mint çalışıyordu ama tarayıcıdan bağlanınca socket 1008 koduyla kapanıyordu:
  "Method doesn't allow unregistered callers... Please use API Key or other
  form of API consumer identity". Sebep: `GenerativeService.BidiGenerateContent`
  ham API key ile sunucu-sunucu çağrıları için, ephemeral token'la tarayıcıdan
  bağlanan istemciler `GenerativeService.BidiGenerateContentConstrained`
  kullanmalı (ai.google.dev forum onaylı). `webrtc-client.ts`'teki WebSocket
  URL'i düzeltildi (v1beta + Constrained). Ayrıca CORS eksikliği (Edge
  Function'lara tarayıcıdan istek atarken `_shared/cors.ts` eklendi) ve
  Supabase Edge Functions'ın varsayılan JWT gateway kontrolü (client fetch'lerine
  `Authorization: Bearer <anon key>` eklenmedi) de bulunup düzeltildi — üçü de
  gerçek bir tarayıcı seansı denenene kadar görünmüyordu.

- **«Richtig ist» kartı — Suat 2026-11-20 kararı (KARAR 2).** Lernen'de «unsicher» kapanan Punkt ve Prüfungssimulation sonunda Prüfer «teilweise/falsch» derse ekranda NÖTR kart: başlık «Richtig ist», metin birimin ERWARTET'i (tam, kırpılmadan; Prüfer'in grund'u değil); kırmızı/işaret/puan/sayı yok — §16.3'ün yasakladığı hata işareti ve skor değil. Suat cümleyi bir kez okur; bu tekrar sonraki Punkt'un cevabı sayılmaz (`lib/lern-ablauf.ts` REGELN.richtigIstKarte).

- **İkinci ücretsiz Gemini anahtarı (MAX_FREE_KEY_2) — çelişki çözüldü 2026-11-20.** `session-start/index.ts`'te iki yorum çelişiyordu: «tek ücretsiz proje, birden çok anahtar döndürülmez, şartlar yasaklıyor» ↔ «Suat: Google müşteri hizmetleri 2. anahtara izin verdi, iki anahtarı da kullanabilirsin». İkisi de 2026-10-17 tarihli ve git'e aynı toplu commit'le (b270510) girdi — geçmiş sırayı vermiyor; ikinci yorum Suat'ın doğrudan kararını aktarıyor ve kod (sıra ücretsiz-1 → ücretsiz-2 → ücretli) ona göre yazılmış → geçerli olan ikincisi. MAX-LEAN T1 şartı sürer: her ücretsiz anahtarın Google projesinde billing KAPALI (açılırsa o projenin free tier'ı kalıcı gider); T2 (free tier verisi eğitimde kullanılabilir) Suat tarafından kabul edildi. Google izninin kendisi bu repoda belgeli değil — yalnız Suat'ın aktarımı. Web: `apps/web/.env.local` MAX_FREE_KEY_2 (değeri elle), `/api/health/models` iki ücretsiz satır gösterir; anahtar yoksa satır kırmızı.

- **Çift kavram — Lernen'de yalnız yeni kâğıt, ilerleme birlikte (2026-11-21, `REGELN_EDGE.ciftKavram`).** Canlı DB'de (salt okuma) 580 kavramın 6'sı aynı alt konu + aynı `term_de` ile iki kez var; altısı da bio-p01 ↔ bio-p01b (`exam_knowledge` «kavram-kaynak»). uzh-prep `data/ders-pdf-takvimi.json`: «bio-p01b — bio-p01'in 3-8. maddeleri … yeniden yazıldı … var olanı yeniliyor» (`bio-p01b.json` `maddeBaslangic: 3`). Lernen planı ikisini de taşıyordu (bio-mol-02: iki Enzyme II Einstieg + iki Prüfungsblock), ilerleme iki kimliğe bölünüyordu.
  - **Hangisi yeni:** «kavram-kaynak»ta sonraki kâğıt (`bio-p01b` > `bio-p01`, sabitlenmiş terim sırasıyla aynı kural), yoksa büyük idx (exam-sync kâğıtları dosya sırasıyla numaralar). Sıra bilinmiyorsa hiçbir şey düşmez. Yalnız birebir (büyük/küçük harf + boşluk) aynı terim; artikel farkı (bio-p01c «die pflanzliche und die tierische Zelle …») ikiz SAYILMAZ — p01c bir Nachtrag.
  - **Plan:** Lernen havuzundan eski ikiz çıkar (`ohneAlteZwillinge`), sabitlenmiş kimlik yeniye çevrilir; Grundlage adayında eski ikizin «unsicher» birimi eşlenen yeni birimle yer değiştirir (eşi yoksa orada düşer). Prüfung/Vertiefung değişmez — eski kâğıdın soruları orada sorulmaya devam eder.
  - **İlerleme eşlemesi** (`zwillingsEinheiten` + `zwillingsStatus`, hiçbir satır yazılmaz/silinmez): exam-sync birim kimliği «kavram:anahtar», anahtar içerikten türer (KARARLI KİMLİK). (1) aynı içerik anahtarı (begriff-/frage-/schritt-/beispiel-… + sha1) ; (2) kavramın kendi rol yuvaları vor / tanim / kern (aynı terim, metin yeniden yazılmış); (3) art «begriff» + aynı terim başlığı başka anahtarla (p01b hoca-v3 `blok-definition-…`). Kâğıda göre numaralı anahtar (aufgabe-A3.1) ve genel yuvalar (falle, merkhilfe, bedeutung, vergleich …) eşlenmez. Yeni birimin kendi değerlendirilmiş kaydı (unsicher/sitzt/gefestigt) varsa o geçerli (eski satır bir daha değişmez, eski «sitzt» sonraki «unsicher»i örtmesin); yoksa eşlerinin en iyisi (offen < unsicher < sitzt < gefestigt) devralınır, `sitzt_am` durumla birlikte gelir (Wiederholung çalışsın). Eşleme bütün alt konu üzerinden kurulur (relay kimlikle yükleyince de).
  - **Ölçüm 2026-11-21:** 6 çift, 47 eşleme; eski ilerlemeli 13 birimin 8'i taşındı, 5'i (2f210a21: 4 schritt unsicher + «die Aminosäure» sitzt) karşılıksız — DB'de duruyor, Lernen'de artık sorulmuyor; eşsiz 161 eski birimin 151'inin sözcüklerinin ≥ %50'si yeni kavramda, 10'u altında (9'u Prüfung sorusu — Prüfung kipinde duruyor).
  - **Web sayaçları (2026-11-21, web `REGELN.ciftKavram`, `apps/web/lib/ikiz-ilerleme.ts`):** aynı kural TEK tanımla — web edge'in saf `ciftKavramlar`/`zwillingsEinheiten`/`zwillingsStatus`'unu doğrudan import eder (next.config `experimental.externalDir`, tsconfig `allowImportingTsExtensions`). /api/exam/fortschritt, exam-plan `kalanBirim`, prognose `einheiten`, /exam/[subject] madde satırları: eski ikizin Lernen birimleri paydadan çıkar, yeni birim birlikte okunan durumu alır; Prüfung sayımları aynen. Ölçüm (salt okuma, 200 alt konu): payda bio-mol-01 157→135, bio-mol-02 311→269, bio-cell-01 228→186, bio-cell-02 56→36; diğer 196 alt konuda fark 0. bio-mol-01 sitzt 3→2, unsicher 18→14: karşılıksız eski birimler («die Aminosäure», 4 schritt) artık sayılmıyor (DB'de duruyor). bio-mol-02 unsicher 5→3: eski Enzyme I (4c47f30d) vor/kern/tanim unsicher; yeni ikizin (44e22431) vor ve kern'inin kendi «unsicher» kaydı var (kendi kaydı geçerli, iki eski satır ayrıca sayılmıyor), tanim eşten «unsicher» devralıyor. exam-plan 4. adım (`lernStand`, «işlenmemiş kavram kaldı mı»): eski ikiz kavram paydadan çıkar, yeni ikizin kapsama satırı yoksa eskininki sayılır — edge'in kuralı `zwillingsKapsama` (lern-auswahl.ts, exam-mode.ts'teki satırdan çıkarıldı, tek tanım). Payda bio-mol-01 5→4, bio-mol-02 8→6, bio-cell-01 7→5, bio-cell-02 2→1. «Kapalı = eski» gerçek koşuyla: 2e248b3 ile REGELN_ALT dört ekranda + planDay 10 günde birebir aynı (scripts/web-ikiz-eski).

- **Kademe 5 birleştirmesi — kural setleri ve tek sözlü sorulabilirlik yüklemi (2026-11-21, `test/kademe5-merge`).** fix/cift-kavram (ÇK + MT) + fix/web-ikiz (web sayaçları) + fix/kademe3 (K3 tip dönüşü + 3c kural 2) tek ağaçta. `lern-auswahl.ts` kural setleri:
  - `REGELN_EDGE` = hepsi açık (`ciftKavram`, `muendlichTauglich`, `typAlleQuellen`, `typRegel: 2`). `REGELN_EDGE_ALT` = hepsi kapalı (v175 davranışı).
  - `REGELN_EDGE_K3B` = **3c geri dönüş değeri**: `REGELN_EDGE` eksi `typRegel` (kural 1, metin koruması yok). ÇK ve MT AÇIK KALIR — 3c'yi geri almak yalnız 3c'yi geri alır, çift kavram ve şekil/işaretleme süzgeci yerinde durur. Geri dönüş: `REGELN_EDGE = REGELN_EDGE_K3B` + edge deploy + `MAX_TYP_ETIKETT=data/max-soru-tipi-etiket-genel-2.json` ile exam-sync (etiket haritası kural 1 sürümüne döner; kural ile harita aynı sürüm olmalı).
  - `REGELN_EDGE_K3B_REIN` = 3b'nin kendisi (f5b5c0a / 0aad4dc'deki K3B, ÇK ve MT kapalı) — yalnız eşdeğerlik ölçümü için, deploy değeri değil. `REGELN_EDGE_K2` tarihsel kalır (ÇK, MT, K3 kapalı). `--regeln K3B` artık eski K3B baytlarını üretmez; onun için `--regeln K3B_REIN`.
  - **Tek yüklem `nichtMuendlich(text, regeln)`** (gerçek yazılı görev sözlüde olduğu gibi sorulamaz): MT açık → `verweistAufAbbildungStreng` (⊇ eski `verweistAufAbbildung`) + `ankreuzFormat`; MT kapalı → yalnız eski `verweistAufAbbildung`; `typRegel 2` → ek olarak 3c `verweistAufText`. Üç seçicide aynı yüklem: `waehleBlockFrage`, `waehleNachHedef` (birleştirmeden önce burada MT yoktu — hedef yolu işaretlemeli/şekle bağlı görevi seçebiliyordu), exam-mode son yedek `qRows` (yalnız MT açıkken; MT kapalıyken `alle[bi]` eskisi gibi; dil derslerinde K3 dönüşü kapalı olduğundan metne bağlı EN/FR görevi yoksa buradan sızardı). Her bayrak tek başına kapatılınca o bayrağı içermeyen dalın çıktısı byte byte geri gelir (ölçüm raporda).
  - **EK — üretilmiş blok sorusu odak kavrama göre (2026-11-21, `REGELN_EDGE.erzeugtKonzept`, `lern-auswahl.erzeugtProKonzept`).** `ladeErzeugteFragen` alt konunun ilk generiert satırlarını (meta.typ başına biri, n=3) veriyordu; odak kavram için yazılmış soru bloğuna ulaşmıyordu (41 sorusuz blok). Açıkken: alt konunun bütün generiert/realitaetsnah satırları (≤400) blok döngüsünün `passt` kelimeleriyle (terim + paket kernaussagen) odak kavramlara dağıtılır; birden çok kavrama uyan satır EN ÇOK ayırt edici kelimeyle uyana gider, eşitlikte ikisine de (mehrdeutig). Kavram içinde sıra: son oturumda verilmemiş → realitaetsnah → yükleyicinin tip dönüşü (kern/transfer/verknuepfung, oturum sayısına göre kaydırılmış) → çok isabet → id. Zincir sırası değişmez: K3 hedef → gerçek → (EK) üretilmiş → paket III → qRows. `ladeErzeugteFragen`, `archiv`, `fragenIds` başlangıcı değişmez (talimat büyümez). K3B geri dönüş değerinde de açık; kapalı = birleştirme durumu byte byte.
