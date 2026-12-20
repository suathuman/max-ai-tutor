// NATIVE.md §3.2 (2026-08-04) — Gemini Live wire format mesajlarının SAF
// inşası/ayrıştırılması. apps/web/lib/voice/webrtc-client.ts'in mesaj
// şekli mantığından çıkarıldı — soket/AudioContext'e HİÇ dokunmuyor,
// yalnız JSON şekli üretiyor/okuyor. Web VE (ileride) native istemcisi
// AYNI bu fonksiyonları kullanıyor, wire format'ın iki yerde birbirinden
// sapması artık yapısal olarak imkânsız.

export const GEMINI_INPUT_SAMPLE_RATE = 16000; // Live API giriş beklentisi (MAX-LEAN §L4)
export const GEMINI_OUTPUT_SAMPLE_RATE = 24000; // Live API çıktısı bu hızda PCM16 veriyor

// Kök neden bulundu (2026-07-30): setup mesajında speechConfig/voiceConfig
// yoktu — Live API sabit bir varsayılan yerine HER bağlantıda mevcut
// prebuilt seslerden rastgele birini seçiyor. Max'ın sesi kimliğinin bir
// parçası, sabitlendi. Charon (sakin/bilgilendirici, erkek) kullanıcı
// tarafından onaylandı (2026-07-30) — mevcut kullanıcı için DEĞİŞTİRME.
export const DEFAULT_VOICE_NAME = "Charon";

export interface SetupMessageOptions {
  modelId: string;
  voiceName?: string;
  systemPromptCached: string;
  systemPromptDynamic: string;
  /** Kullanıcı bildirdi (2026-09-04): "ben konuşmamı bitirdikten sonra baya
   *  bekliyo". Gecikmenin büyük kısmı modelden geliyordu (ölçüldü: 2.5
   *  native-audio 2137ms vs 3.1-flash-live 882ms ilk sese kadar), ama
   *  ikinci kaynak Live API'nin konuşma-bitişi algılaması: sunucu
   *  varsayılan olarak ~800ms sessizlik bekliyor.
   *
   *  Bu değer BİLEREK varsayılan olarak boş: kullanıcı B1 bir öğrenci ve
   *  cümle ortasında kelime ararken duruyor (lexical_gaps'teki
   *  'long_search' tam olarak bu). Eşiği düşürmek Max'ın onu cümlenin
   *  ortasında kesmesi demek — bekletmekten daha kötü. Ayarlanabilir
   *  bırakıldı, körlemesine kısaltılmadı. */
  silenceDurationMs?: number;
  /** 2026-10-14 — KREDİ (L3): Live her turda bütün bağlamı (talimat + geçmiş metin + geçmiş SES) yeniden faturalıyor.
   *  Kayan pencere: bağlam triggerTokens'ı geçince eski turlar targetTokens'a kadar düşer; sistem talimatı API'de kalır.
   *  Alan adları canlı API'ye karşı doğrulandı (setupComplete; uydurma alan 1007). */
  contextCompression?: { triggerTokens: number; targetTokens: number };
  /** Kullanıcı bildirdi (2026-09-04): "şu anki Fransızcadan hiçbir şey
   *  anlamıyorum." Sebeplerden biri telaffuz: dil kodu verilmezse Live API
   *  sesi varsayılan (Almanca ağırlıklı) fonetikle üretiyor, Fransızca
   *  cümleler Almanca aksanla çıkıyor ve A1'de bu anlaşılmaz oluyor.
   *  'fr-FR' verildiğinde ses gerçekten Fransızca telaffuzla konuşuyor.
   *  Alan gerçek API'ye karşı doğrulandı (uydurma alan 1007 ile
   *  reddediliyor, language_code kabul ediliyor).
   *  NOT: konuşma HIZI için API'de bir alan YOK — speakingRate/speechRate
   *  ikisi de reddedildi. Hız yalnız prompt üzerinden ayarlanabiliyor
   *  (bkz. renderLinguisticTargets, A1 dalı). */
  languageCode?: string;
  /** 2026-10-08 — yalnız sınav oturumu: Google Search aracı. Verilmezse
   *  `tools` alanı hiç gönderilmiyor (klasik sohbet birebir aynı). */
  googleSearch?: boolean;
  /** 2026-10-20 — giriş dökümü ipucu: BCP-47 diller + Fachbegriff listesi (AudioTranscriptionConfig.languageCodes /
   *  customVocabulary; gemini-3.1-flash-live-preview ve gemini-3.8-live kabul ediyor — gerçek API'de denendi). */
  transcriptionLanguageCodes?: string[];
  transcriptionVocabulary?: string[];
  /** 2026-10-09 — yalnız sınav oturumu: zeige_abbildung gibi işlev araçları (Live function calling,
   *  gerçek modelde sınandı). Verilmezse alan gönderilmez. */
  functions?: { name: string; description: string; behavior?: string; parameters: Record<string, unknown> }[];
}

export function buildSetupMessage(opts: SetupMessageOptions) {
  return {
    setup: {
      model: `models/${opts.modelId}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voiceName ?? DEFAULT_VOICE_NAME } },
          ...(opts.languageCode ? { language_code: opts.languageCode } : {}),
        },
      },
      systemInstruction: {
        parts: [{ text: `${opts.systemPromptCached}\n\n${opts.systemPromptDynamic}` }],
      },
      // Verilmezse alan hiç gönderilmiyor → Gemini'nin kendi varsayılanı
      // (~800ms) geçerli. Alan adları gerçek API'ye karşı doğrulandı
      // (uydurma bir alan 1007 ile reddediliyor).
      ...(opts.silenceDurationMs
        ? { realtimeInputConfig: { automaticActivityDetection: { silenceDurationMs: opts.silenceDurationMs } } }
        : {}),
      ...(opts.contextCompression
        ? { contextWindowCompression: { triggerTokens: opts.contextCompression.triggerTokens, slidingWindow: { targetTokens: opts.contextCompression.targetTokens } } }
        : {}),
      inputAudioTranscription: {
        ...(opts.transcriptionLanguageCodes?.length ? { languageCodes: opts.transcriptionLanguageCodes } : {}),
        ...(opts.transcriptionVocabulary?.length ? { customVocabulary: opts.transcriptionVocabulary } : {}),
      },
      outputAudioTranscription: {},
      ...(opts.googleSearch || opts.functions?.length
        ? { tools: [...(opts.functions?.length ? [{ functionDeclarations: opts.functions }] : []), ...(opts.googleSearch ? [{ googleSearch: {} }] : [])] }
        : {}),
    },
  };
}

export function buildAudioChunkMessage(base64Pcm: string, sampleRate: number = GEMINI_INPUT_SAMPLE_RATE) {
  return {
    realtimeInput: {
      audio: { data: base64Pcm, mimeType: `audio/pcm;rate=${sampleRate}` },
    },
  };
}

// Kök neden bulundu (2026-07-30, gerçek seansta doğrulandı): setup
// tamamlansa bile model kendiliğinden konuşmaya başlamıyor — bidi API bir
// "turn" bekliyor. Bu, setup tamamlanır tamamlanmaz gönderilen minik bir
// tetikleyici turn — sistem promptundaki "Einstieg" talimatı Max'ın
// gerçekte ne söyleyeceğini belirliyor, bu turn sadece modele "şimdi
// konuş" sinyali. Devir (relay) bağlantılarında GÖNDERİLMEMELİ (bkz.
// çağıran taraf) — Max'ın ortasında olduğu konuyu unutup yeni bir şey
// açmasına yol açıyordu (kullanıcı fark etti, 2026-07-30).
export function buildBeginConversationMessage() {
  return {
    clientContent: {
      turns: [{ role: "user", parts: [{ text: "(Regie-Notiz, kein Gesprächsbeitrag: beginne jetzt das Gespräch. Diese Notiz ist auf Hochdeutsch — sie sagt nichts über die Sprache, in der du sprichst.)" }] }],
      turnComplete: true,
    },
  };
}

// Kök neden bulundu (2026-08-31, kullanıcı bildirdi — "8. dakikada cümle
// ortasında sustu, 10. dakikada 'bis bald' deyip bitirdi"): Live API
// kullanıcı susunca KENDİLİĞİNDEN konuşmaya devam etmiyor — sunucu VAD'ı
// bir kullanıcı turu bekliyor. Devir (relay) bağlantılarında hiç
// tetikleyici gönderilmediği için (haklı olarak, bkz. üstteki not) devir
// anında sohbet ölüyordu; ayrıca uzun bir sessizlikte de Max hiç
// konuşmuyordu. Bu mesaj o boşluğu dolduruyor: "başla" değil "devam et"
// sinyali — konuyu SIFIRLAMAZ, sistem promptundaki carryover neyse onun
// üstüne devam ettirir.
//
// Kullanıcı bildirdi (2026-09-16): "Max aynı anda 3-4 soru soruyor,
// yetişemiyorum." Kök neden: Max soru sorup susunca kullanıcı Almanca
// cevabını kurarken (sessiz düşünme) 10 sn sonra bu dürtme gidiyordu ve
// mesaj "ODER eine kurze Frage" diyerek YENİ soruya izin veriyordu —
// cevaplanmamış sorunun üstüne ikinci, üçüncü soru biniyordu. Soru açıksa
// (`openQuestion`) Max yeni soru/konu açmaz, AYNI soruyu kolaylaştırır.
export function buildKeepGoingMessage(opts: { openQuestion?: boolean } = {}) {
  const text = opts.openQuestion
    ? "(Regie-Notiz, kein Gesprächsbeitrag: deine letzte Frage ist noch offen — er denkt wahrscheinlich nach und sucht die Wörter. Stell KEINE neue Frage und fang KEIN neues Thema an. Hilf ihm bei DERSELBEN Frage: sag sie kürzer und einfacher nochmal, oder gib in einem Satz ein kleines Beispiel von dir als Anstoss. Höchstens zwei kurze Sätze. Erwähne die Stille NICHT, dräng ihn nicht. Diese Notiz ist auf Hochdeutsch — das ist KEIN Sprachwechsel: du redest in derselben Sprache und im selben Ton weiter wie bisher.)"
    : "(Regie-Notiz, kein Gesprächsbeitrag: er sagt gerade nichts. Rede von dir aus weiter — EIN kurzer Beitrag, zwei, drei Sätze: entweder etwas Neues aus deinem Tag, ODER ein offener Faden, ODER eine kurze Frage. Nicht zwei davon. Erwähne die Stille NICHT, entschuldige dich nicht, verabschiede dich nicht. Diese Notiz ist auf Hochdeutsch — das ist KEIN Sprachwechsel: du redest in derselben Sprache und im selben Ton weiter wie bisher.)";
  return {
    clientContent: {
      turns: [{ role: "user", parts: [{ text }] }],
      turnComplete: true,
    },
  };
}

export interface GeminiServerMessage {
  setupComplete?: Record<string, never>;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] };
    turnComplete?: boolean;
    generationComplete?: boolean;
    interrupted?: boolean;
  };
}

export interface ParsedServerMessage {
  setupComplete: boolean;
  /** Gelen ses parçalarının base64 PCM16 verisi, sırayla. */
  audioChunksBase64: string[];
  /** Modelin turu bitti mi (turnComplete/generationComplete/interrupted).
   *  Devir (relay) yalnız bu sınırda yapılıyor — cümle ortasında kesmemek
   *  için (bkz. session-relay.ts, 2026-08-31 bug'ı). */
  turnEnded: boolean;
  /** provider.normalizeEvent'e olduğu gibi geçirilecek ham payload. */
  rawPayload: unknown;
}

/** JSON.parse başarısız olursa null döner — çağıran taraf loglar. */
export function parseServerMessage(raw: string): ParsedServerMessage | null {
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return null;
  }
  const msg = payload as GeminiServerMessage;
  const audioChunksBase64 = (msg.serverContent?.modelTurn?.parts ?? [])
    .map((p) => p.inlineData?.data)
    .filter((d): d is string => Boolean(d));

  return {
    setupComplete: Boolean(msg.setupComplete),
    audioChunksBase64,
    turnEnded: Boolean(
      msg.serverContent?.turnComplete || msg.serverContent?.generationComplete || msg.serverContent?.interrupted,
    ),
    rawPayload: payload,
  };
}
