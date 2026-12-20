// Realtime transport client for the Gemini Live provider.
//
// Doğrulandı (2026-07-29) — ai.google.dev/api/live,
// ai.google.dev/gemini-api/docs/live-api/get-started-websocket,
// ai.google.dev/gemini-api/docs/live-api/ephemeral-tokens. Önceki placeholder
// (MAX.md §4'ün yazıldığı sırada WebRTC/OpenAI Realtime varsayımıyla
// kurulmuştu) yerine gerçek wire format: WebSocket, PCM16 giriş/çıkış.
//
// Kalan belirsizlik (ilk gerçek seansta doğrulanacak, DECISIONS.md'ye not
// düşüldü): serverContent.inputTranscription.text her mesajda DELTA mı yoksa
// o ana kadarki CUMULATIVE metin mi veriyor, dokümantasyonda net değil. Şu an
// her chunk'ı hem canlı altyazı hem transcript birikimi için "final" gibi
// işliyoruz (bkz. gemini-live.ts normalizeEvent) — kümülatifse transcript'te
// tekrar oluşur, düzeltmesi kolay ama gerçek trafik görülmeden kesinleşmez.
import { holdEntscheid, holdStimme, NACHHOL_NOTIZ, nachholenFaellig } from "./hold-karar";
import { stummEntscheid, STUMM_TOOL_HAENGT_MS } from "./stumm-karar";
import { idleNudgeErlaubt, replyNudgeErlaubt } from "./nudge-karar";
import { mitFrist, TOOL_FRIST_ASYNC_MS, TOOL_FRIST_MS } from "./tool-frist";
import { diagFormat, nachrichtSchluessel, zaehle } from "./stumm-diag";
import type { NormalizedEvent, RealtimeProvider } from "@max/voice/provider";
import type { EphemeralCredentials, SystemPromptLayers } from "@max/voice/types";
import { captureException } from "../monitoring/sentry";
import { recordLiveUsage, type GeminiUsageMetadata } from "./live-usage";
import { logLatency, nextLatencyConnection } from "./latency-log";
// NATIVE.md §3.2 (2026-08-04) — wire format mesaj inşası/ayrıştırması ve
// PCM/base64 matematiği artık @max/core/voice'ta, native istemcisiyle
// PAYLAŞILAN saf fonksiyonlar. Davranış BİREBİR korunuyor (gerçek Node
// Buffer'a karşı byte-byte doğrulandı) — burada yalnız AudioContext/
// WebSocket orkestrasyonu kalıyor.
import {
  GEMINI_INPUT_SAMPLE_RATE,
  GEMINI_OUTPUT_SAMPLE_RATE,
  DEFAULT_VOICE_NAME,
  buildSetupMessage,
  buildAudioChunkMessage,
  buildBeginConversationMessage,
  buildKeepGoingMessage,
  parseServerMessage,
  floatTo16BitPCM,
  arrayBufferToBase64,
  base64ToInt16Array,
  int16ToFloat32,
} from "@max/core/voice";
import { nachRelayAktiv, nachRelayFenster, nachRelayNotiz, type IdleZustand } from "./relay-devir";

export interface RealtimeConnection {
  remoteStream: MediaStream | null;
  /** DESIGN-BRIEF.md §C1 — İz (Trace) bileşeninin gerçek genlik verisi kaynağı.
   * Mevcut PCM gönderme/oynatma akışına ek (paralel) bağlanır, onu değiştirmez. */
  analysers: { you: AnalyserNode; max: AnalyserNode };
  /** Gemini "setupComplete" gönderdiğinde çözülür — bağlantının GERÇEKTEN
   * dinlemeye hazır olduğunun tek güvenilir işareti (bkz. session-relay.ts
   * içindeki kullanım notu, 2026-08-01 devir sessizliği bug'ı). */
  ready: Promise<void>;
  /** "Görüşmeyi duraklat" düğmesi (2026-08-01). Web Audio API'nin kendi
   * AudioContext.suspend()/resume()'u — hem mikrofonun Gemini'ye ses
   * göndermesini (input context durunca ScriptProcessorNode callback'i
   * hiç tetiklenmiyor) hem Max'ın çalmakta olan sesini (output context
   * durunca zaten planlanmış chunk'lar tam o örnekte donuyor) aynı anda
   * durdurur/devam ettirir — sokete hiç dokunmadan, sıfır context kaybı. */
  pause: () => void;
  resume: () => void;
  close: () => void;
  /** 2026-10-09 — Regie notu (respond=false: model hemen konuşmaz, bağlama eklenir). */
  sendContext?: (text: string, respond?: boolean) => void;
  /** 2026-10-14 — sessizlik gözcüsü bu süre boyunca dürtmez (Vorbereitung/Redeplan sessizliği bilerek). */
  holdIdle?: (ms: number) => void;
  /** Max şu an konuşuyor mu — model turu sürüyor VEYA çalınmayı bekleyen
   *  ses kuyruğu var. Devir (relay) bunun `false` olduğu ana kadar bekler
   *  (bkz. session-relay.ts, 2026-08-31 "cümle ortasında sustu" bug'ı). */
  isSpeaking: () => boolean;
  /** 2026-10-23 — devir sınırı: konuşuyor / araç bekleniyor / Suat'ın cevabı henüz cevaplanmadı. */
  isBusy: () => boolean;
  /** Sessizlik gözcüsünü başlat. Devir bağlantılarında devir GERÇEKTEN
   *  tamamlanana kadar başlatılmaz — yoksa eski bağlantı hâlâ konuşurken
   *  yeni bağlantı da konuşmaya başlar (üst üste iki Max). */
  /** 2026-11-24 — watchdog state handed to the NEXT connection at a relay (lib/voice/relay-devir.ts). */
  idleZustand?: () => IdleZustand;
  /** `start` (relay only): the old connection's state — open question → long window, first nudge = nachRelayNotiz. */
  armIdleWatchdog: (start?: IdleZustand) => void;
  /** Devir bağlantısı, devir GERÇEKTEN tamamlanana kadar mikrofonu Gemini'ye
   *  GÖNDERMEZ (sessiz açılır) — yoksa devir sınırını beklerken kullanıcının
   *  sesi iki bağlantıya birden gider ve İKİ Max aynı anda cevap verir.
   *  session-relay.ts eski bağlantıyı kapattığı anda bunu çağırır. */
  unmuteInput: () => void;
  /** Soketi ve mikrofonu ANINDA bırakır ama zaten kuyruğa alınmış sesin
   *  sonuna kadar çalmasına izin verir — devirde son yarım cümlenin
   *  kesilmemesi için. */
  closeAfterDrain: () => void;
}

// Sessizlik gözcüsü (2026-08-31, kullanıcı bildirdi: "ben bitirene kadar
// sürekli konuşmalı, yeni konu bulmalı"). Live API kullanıcı susunca
// kendiliğinden konuşmaz — bir kullanıcı turu bekler. Bu kadar süre HİÇ
// ses (ne mikrofonda, ne Max'ta) yoksa modele "kendinden devam et"
// tetikleyicisi gönderiliyor.
const IDLE_NUDGE_MS = 10_000;
// Max'ın son sözü cevaplanmamış bir soruysa (2026-09-16, kullanıcı: "aynı
// anda 3-4 soru soruyor, yetişemiyorum") kullanıcı büyük ihtimalle cevabı
// kuruyor — B1'de bu 10 sn'den uzun sürüyor. Bu durumda ilk dürtme çok daha
// geç gelir ve yeni soru değil, aynı sorunun kolaylaştırılmasını ister.
const OPEN_QUESTION_NUDGE_MS = 25_000;
const AWAITING_REPLY_RE = /\?|sag['’]?s\b|probier|jetzt du|— du\b/i;
// Kullanıcı hiç konuşmuyorsa arka arkaya dürtmeler uzayarak seyrekleşir —
// Max sonsuza kadar monolog çekmesin, ama sohbet de ölmesin. Kullanıcı bir
// kez konuşunca pencere yine IDLE_NUDGE_MS'e döner.
const IDLE_NUDGE_MAX_MS = 30_000;
// Mikrofonda "konuşuyor" sayılan RMS eşiği — Trace'in readRMS'iyle aynı
// ölçek. Sessiz odada taban gürültü ~0.005, normal konuşma > 0.02.
const MIC_ACTIVE_RMS = 0.012;
// Kuyrukta bu kadar sesten azı kaldıysa "Max konuşmuyor" sayılır (son
// chunk'ın kuyruk matematiğindeki yuvarlama payı).
const PLAYBACK_IDLE_MS = 150;
// CEVAP BEKÇİSİ (2026-10-23, Suat: «benden sonra hep 20–30 saniyede cevap veriyo»). 10bf31f9'da iki boşluk tam 10,4 sn
// (IDLE_NUDGE_MS + tik), geç dakikalardaki 16/22/51 sn büyüyen dürtme penceresine uyuyor: model Suat'ın cevabına hiç tur
// üretmiyor, MAX'ı ancak sessizlik gözcüsü uyandırıyordu. Gemini'nin kendisi hızlı (ölçüldü: ilk ses 0,6–1,5 sn).
// Suat konuştu, MAX ondan sonra hiç ses üretmedi, araç beklenmiyor → bu kadar sonra «cevap ver» notu (uzun cevapta daha geç).
// 2026-10-27: 6 → 3,5 sn. Dil Lernen'inde (englisch, 10:25) Gemini iki kez (52–67 sn, 94–100 sn) Suat'tan sonra hiç tur üretmedi;
// 6 sn + notun işlenmesi = 13–19 sn sessizlik. Gemini normalde konuşma bitiminden ~1,7 sn sonra başlıyor, 3,5 sn güvenli pay.
const REPLY_NUDGE_MS = 6_500; // 2026-10-30: 3_500 → 6_500 (Lernen sessizlik eşiği 2_500 ms; model cevabı gelmeden dürtme araya girmesin)
const REPLY_NUDGE_LONG_MS = 12_000;
// UZUN CEVAP TAMPONU (2026-10-23). Sessizlik eşiği yalnız bağlantı kurulurken ayarlanabiliyor; Lernen'de 2200 → 1200 ms
// (kısa cevaptan sonra beklemesin). Uzun cevap kipinde (Langantwort/Fall/simülasyon) MAX, Suat sustuktan sonraki
// LONG_HOLD_WINDOW_MS içinde konuşmaya başlarsa ses LONG_HOLD_MS tutulur: Suat bu arada yeniden konuşursa tur hiç çalınmaz
// (21.10 uzh-cb: cevap ortasında «Mhm, weiter»), konuşmazsa çalar. Fiili eşik uzun kipte ≈ 2,4 sn kalır.
const LONG_HOLD_WINDOW_MS = 3_000;
const LONG_HOLD_MS = 1_200;

// INPUT/OUTPUT örnekleme hızı ve varsayılan ses adı artık
// @max/core/voice'ta (GEMINI_INPUT_SAMPLE_RATE/GEMINI_OUTPUT_SAMPLE_RATE/
// DEFAULT_VOICE_NAME) — FUNDAMENT.md §2.7: `opts.voiceName` (session-
// start'ın persona_templates.voice_id'sinden) varsa o kullanılıyor,
// yoksa paylaşılan varsayılana (Charon) düşülüyor, davranış AYNI.

// Fault injection fires ONCE per page load (the relay connection must not be dropped as well).
let stummTestGebraucht = false;

export async function connectRealtime(opts: {
  provider: RealtimeProvider;
  credentials: EphemeralCredentials;
  modelId: string;
  systemPrompt: SystemPromptLayers;
  localStream: MediaStream;
  onEvent: (event: NormalizedEvent) => void;
  /** session-relay.ts'ten gelen sessiz devir bağlantısı mı? (§L5) */
  isContinuation?: boolean;
  /** FUNDAMENT.md §2.7 — session-start'ın döndürdüğü persona sesi. Yoksa MAX_VOICE_NAME. */
  voiceName?: string;
  /** 'fr-FR' gibi. Verilirse ses o dilin telaffuzuyla konuşuyor —
   *  Fransızca seansta şart (bkz. gemini-messages.ts'teki gerekçe). */
  languageCode?: string;
  /** Yalnız sınav oturumu — session-start `googleSearch: true` döndürürse. */
  googleSearch?: boolean;
  /** 2026-10-20 — giriş dökümü ipucu (Almanca anlatılan sınav dersi): dil + Begriff listesi. */
  transcriptionLanguageCodes?: string[];
  transcriptionVocabulary?: string[];
  /** 2026-10-10 — sınav oturumu: susma eşiği (ms). Uzun sözlü cevapta (4–5 dk) düşünme duraklaması ~0,8 sn'lik
   *  varsayılanı aşınca MAX araya giriyordu. Verilmezse eski davranış (env ya da Gemini varsayılanı). */
  silenceDurationMs?: number;
  /** 2026-10-09 — şema gösterimi: model zeige_abbildung çağırınca. Dönüş modele «angezeigt» olarak gider. */
  visuals?: { id: string; titel: string }[];
  onShowVisual?: (id: string) => void;
  /** 2026-10-09 — ekran yönetimli Lernen: punkt_abschliessen aracı. Dönüş modele toolResponse olarak gider
   *  (sıradaki birim ya da ret gerekçesi). Verilmezse araç tanımlanmaz. */
  onPunktAbschliessen?: (args: { status?: string; letzte_antwort_ohne_korrektur_richtig?: boolean; hilfe_gebraucht?: boolean; stufe?: string; frage_id?: string[]; eigenes_beispiel?: boolean }) => Record<string, unknown> | Promise<Record<string, unknown>>;
  /** 2026-10-11 — Prüfung: her soru bitince MAX sessizce çağırır; ekran «[Bildschirm: Frage n abgeschlossen — …]» yazar
   *  (exam-assess bunu okur — Besprechung'da «Frage X: sitzt» satırları modelde unutuluyordu, e2e-pruefung 3b). */
  onFrageBewerten?: (args: { nr?: number; status?: string; grund?: string; interventionen?: number; eigenes_beispiel?: boolean; urteil_mit_schluss?: boolean }) => Record<string, unknown>;
  /** 2026-10-14 — sessiz faz (Redeplan/Vorbereitung/Rede) — werkkurz/werkprova. Ekran süreyi tutar, bitince Regie-Notiz. */
  onZeitStarten?: (args: { phase?: string; minuten?: number }) => Record<string, unknown>;
  /** 2026-10-14 — doğal sonda otomatik kapanış (Suat: «her şey bitince kendiliğinden kapansın»). Ekran koşulu denetler. */
  onSitzungAbschliessen?: (args: { zusammenfassung?: string }) => Record<string, unknown> | Promise<Record<string, unknown>>; // 2026-11-20: may await the simulation Prüfer
  /** 2026-10-14 — KREDİ (L3): geçmişi kayan pencereyle sınırla (sınav oturumları). Eşikler talimat boyutundan. */
  compressHistory?: boolean;
  /** 2026-10-17 — SIKIŞTIRMA v2: eşikler sistem talimatının ÜSTÜNE eklenen token (tetik/hedef). */
  compressionTokens?: { trigger: number; target: number };
  /** 2026-10-17 — her turun promptTokenCount'u (sıkıştırma v2 gözcüsü: eşiğe yaklaşınca / düşüşte Punkt yeniden gönderilir). */
  onPromptTokens?: (n: number) => void;
  /** 2026-10-17 — token'ı üreten anahtar katmanı; her tur bununla kaydedilir (live-usage free payı). */
  keyTier?: "free" | "free2" | "free3" | "free4" | "paid";
  /** 2026-10-11 «Materyale bak»: başka bölümden soru gelince MAX dersin öğrenme birimlerinden tam metni çeker. */
  onMaterialAbrufen?: (begriff: string, teil?: number) => Promise<string>;
  /** 2026-10-17 — Websuche Live DIŞINDA (ücretsiz anahtar uyumu): sunucu /api/exam/recherche, ücretli anahtar + google_search. */
  onRecherche?: (frage: string) => Promise<string>;
  /** 2026-10-20 — EN/FR oturumu: Almanca Regie notları ve araç cevapları modeli Almancaya çekiyordu (3adc00fa: ilk Lob-Hinweis'ten
   *  sonra oturum sonuna kadar Almanca). Her nota ve punkt_abschliessen cevabına sınav dilinde bu hatırlatma eklenir. */
  regieSuffix?: string;
  /** Açılışta varsayılan «başla» notu yerine gönderilecek Regie metni (örn. 1. birim). */
  beginText?: string;
  /** 2026-10-23 — şu an uzun cevap kipi mi (Langantwort/Fall/simülasyon): tampon + geç cevap bekçisi. */
  longPhase?: () => boolean;
  /** 2026-11-20 — the long-phase hold dropped MAX's turn (he spoke on): the page marks it «nicht abgespielt» and tells the model. */
  onHoldVerworfen?: (turnEnde?: boolean) => void;
  /** 2026-12-02 — the model is SILENT on an open socket (lib/voice/stumm-karar.ts): the page starts an urgent relay (reason «stumm»). */
  onStumm?: (info: { versuch: number }) => void;
  /** 2026-12-02 — the new connections stay silent too: show (true) / clear (false) the visible message. */
  onStummHinweis?: (aktiv: boolean) => void;
  /** 2026-12-02 — the first reply nudge went out (Suat spoke, no answer yet): show (true) / clear (false) «Max yeniden bağlanıyor…». */
  onNachfrage?: (aktiv: boolean) => void;
  /** 2026-12-02 — fault injection (?stummtest=1): the model's replies after Suat's next utterance are dropped on the client, ONCE per page load,
   *  so the real nudge → stumm → relay path can be exercised. Never set in a normal session. */
  stummTest?: boolean;
}): Promise<RealtimeConnection> {
  // Kök neden bulundu (2026-07-30, gerçek seansta doğrulandı): iki ayrı metod
  // var — BidiGenerateContent (ham API key, sunucu-sunucu için) ve
  // BidiGenerateContentConstrained (ephemeral token ile tarayıcı istemcileri
  // için). İlk denemede yanlışlıkla BidiGenerateContent kullanılmıştı, Google
  // "1008 Method doesn't allow unregistered callers" diye reddediyordu. v1beta
  // (v1alpha değil) + Constrained doğru kombinasyon.
  const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${opts.credentials.token}`;
  const socket = new WebSocket(wsUrl);
  // 2026-10-22 — gecikme zaman çizelgesi (latency-log.ts): bu bağlantının sırası.
  const lc = nextLatencyConnection();
  let resolveReady: () => void;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });

  const inputAudioContext = new AudioContext({ sampleRate: GEMINI_INPUT_SAMPLE_RATE });
  const outputAudioContext = new AudioContext({ sampleRate: GEMINI_OUTPUT_SAMPLE_RATE });
  const remoteDestination = outputAudioContext.createMediaStreamDestination();
  let nextPlaybackTime = 0;

  // İz (Trace) için genlik uçları — mevcut ses gönderme/oynatma grafiğine
  // PARALEL bağlanıyor (fan-out), var olan bağlantıları değiştirmiyor.
  // fftSize/smoothingTimeConstant MAX-DESIGN.md §8.1 değerleri: 0.8 fazla
  // yumuşak, 0.4 fazla titrek.
  const youAnalyser = inputAudioContext.createAnalyser();
  youAnalyser.fftSize = 2048;
  youAnalyser.smoothingTimeConstant = 0.6;
  const maxAnalyser = outputAudioContext.createAnalyser();
  /* BLUETOOTH PROFİL DEĞİŞİMİ (2026-10-14, Suat: «ses yok, yalnız altyazı» — JBL hem mikrofon hem çıkış). Mikrofon açılınca
     kulaklık A2DP'den HFP'ye geçiyor; çıkış bağlamı eski uç noktada kalıp sessiz çalıyordu. Cihaz değişince bağlam
     yeniden başlatılır ve (destekleniyorsa) o anki varsayılan çıkışa yeniden bağlanır. Sesin kendisine dokunmaz. */
  const cihazDegisti = () => {
    const ctx = outputAudioContext as AudioContext & { setSinkId?: (id: string) => Promise<void> };
    if (ctx.state === "closed") return;
    void ctx.setSinkId?.("").catch(() => {});
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
  };
  navigator.mediaDevices?.addEventListener?.("devicechange", cihazDegisti);
  const cihazDinleKapat = () => navigator.mediaDevices?.removeEventListener?.("devicechange", cihazDegisti);
  maxAnalyser.fftSize = 2048;
  maxAnalyser.smoothingTimeConstant = 0.6;

  let micSource: MediaStreamAudioSourceNode | null = null;
  // ScriptProcessorNode deprecated ama AudioWorklet kurulumu (ayrı worklet
  // dosyası + module olarak yükleme) Faz 1'in "önce konuşma döngüsünü
  // çalıştır" hedefini aşan bir yatırım — ilk çalışan versiyon için yeterli,
  // Faz 5'te ("olgunlaşma") AudioWorklet'e geçilebilir.
  let micProcessor: ScriptProcessorNode | null = null;

  // --- Sessizlik gözcüsü + "Max konuşuyor mu" durumu (2026-08-31) ---
  let modelTurnActive = false;
  let lastVoiceActivityMs = Date.now();
  let idleWatchdog: ReturnType<typeof setInterval> | null = null;
  let idleWatchdogArmed = false;
  let idleWindowMs = IDLE_NUDGE_MS;
  // Max'ın son turunda soru vardı ve kullanıcı henüz konuşmadı.
  let openQuestion = false;
  let verworfenAt = 0; // DALGA 7: a dropped MAX turn not yet made up for (hold-karar.ts nachholenFaellig)
  let isPaused = false;
  let idleHoldUntil = 0;
  // Devir bağlantıları sessiz açılır — bkz. unmuteInput yorumu.
  let inputMuted = opts.isContinuation === true;
  const micRmsBuf = new Uint8Array(youAnalyser.fftSize);
  // Cevap bekçisi + uzun cevap tamponu (2026-10-23) — bkz. REPLY_NUDGE_MS / LONG_HOLD_MS.
  let maxAudioPlaying = false, userSpeechOn = false; // tepki ölçümü (latency-log max_audio_end / user_speech_*)
  let lastUserVoiceMs = 0; // mikrofon seviyesi (MAX çalmıyorken) — tampon ve zamanlama için
  let lastUserTxMs = 0; // sunucunun giriş dökümü — dürtme şartı (öksürük/klavye «konuştu» sayılmasın)
  let lastModelAudioMs = 0;
  let replyNudgedFor = 0;
  // 2026-12-02 model-silent escalation (stumm-karar.ts)
  let lastModelActMs = 0; // audio / max_tx / gen_complete
  let unansweredSince = 0; // first (gated) user transcript since the model's last activity
  let lastNudgeAt = 0;
  let stummVersuch = 0, lastStummAt = 0, stummHinweis = false, stummPending = false;
  let toolPending = 0;
  let toolPendingSeit = 0; // when toolPending went 0 → >0
  let lastToolRespAt = 0;
  let lastModelSignalMs = 0; // any server generation signal (modelTurn / outputTranscription / generationComplete / turnComplete)
  const cancelledToolIds = new Set<string>();
  // Stall self-diagnosis (stumm-diag.ts): server messages by key since the model last did something + mic frames sent since then.
  const rxKeys: Record<string, number> = {};
  let audioGesendet = 0;
  let stummTestDropping = false;
  let nachfrageZeigt = false;
  let audioInTurn = false;
  let dropTurn = false;
  let hold: { chunks: string[]; startedAt: number; ended: boolean; voiceMs: number } | null = null;
  let lastUserTxAnyMs = 0; // every input transcript (lastUserTxMs is gated for the nudge) — hold decision lib/voice/hold-karar.ts

  function playbackBacklogMs(): number {
    return Math.max(0, (nextPlaybackTime - outputAudioContext.currentTime) * 1000);
  }

  function isSpeaking(): boolean {
    return modelTurnActive || hold !== null || playbackBacklogMs() > PLAYBACK_IDLE_MS;
  }

  /** Devir için: MAX konuşuyor, araç bekleniyor ya da Suat konuştu ve cevabı henüz gelmedi. Eskiden devir yalnız
   *  isSpeaking()'e bakıyordu — Suat'ın cevabından hemen sonra eski bağlantı kapanınca cevap kayboluyordu. */
  function isBusy(): boolean {
    return isSpeaking() || toolPending > 0 || micIsActive()
      || (lastUserTxMs > lastModelAudioMs && Date.now() - lastUserTxMs < 15_000);
  }

  function resolveHold(play: boolean) {
    if (!hold) return;
    const h = hold;
    hold = null;
    if (play) {
      logLatency("hold_played", lc);
      verworfenAt = 0;
      for (const c of h.chunks) playIncomingAudioChunk(c);
    } else {
      logLatency("hold_dropped", lc, `voice_ms=${Math.round(h.voiceMs)}${lastUserTxAnyMs > h.startedAt ? " tx" : ""}`);
      dropTurn = !h.ended;
      verworfenAt = Date.now();
      try { opts.onHoldVerworfen?.(false); if (h.ended) opts.onHoldVerworfen?.(true); } catch { /* UI note only */ }
    }
  }

  function enqueueAudio(c: string) {
    if (dropTurn) return;
    if (hold) {
      if (hold.ended) resolveHold(true); // tutulan tur bitti, yenisi geliyor: öncekini çal, yenisini normal işle
      else { hold.chunks.push(c); return; }
    }
    const turnStart = !audioInTurn;
    audioInTurn = true;
    if (turnStart && opts.longPhase?.() && lastUserVoiceMs > 0 && Date.now() - lastUserVoiceMs < LONG_HOLD_WINDOW_MS) {
      const h = (hold = { chunks: [c], startedAt: Date.now(), ended: false, voiceMs: 0 });
      logLatency("hold", lc);
      const t = setInterval(() => {
        if (hold !== h) { clearInterval(t); return; }
        const e = holdEntscheid(h, { now: Date.now(), lastUserVoiceMs, lastUserTxMs: lastUserTxAnyMs, holdMs: LONG_HOLD_MS });
        if (e !== "warten") { clearInterval(t); resolveHold(e === "abspielen"); }
      }, 100);
      return;
    }
    playIncomingAudioChunk(c);
  }

  function micIsActive(): boolean {
    youAnalyser.getByteTimeDomainData(micRmsBuf as Uint8Array<ArrayBuffer>);
    let sumSquares = 0;
    for (let i = 0; i < micRmsBuf.length; i++) {
      const v = (micRmsBuf[i] - 128) / 128;
      sumSquares += v * v;
    }
    return Math.sqrt(sumSquares / micRmsBuf.length) > MIC_ACTIVE_RMS;
  }

  /* 2026-11-24 (79c5e4d8): the first nudge on a relay connection replayed the carryover («die wasserliebenden Köpfe …» at 13.25 min,
     0.23 min after relay_switch) — the new connection did not know MAX's question was still open and used the 10-s window. */
  let nachRelay: IdleZustand | null = null;
  let nachRelaySeit = 0;
  function startIdleWatchdog(start?: IdleZustand) {
    if (idleWatchdog) return;
    idleWatchdogArmed = true;
    lastVoiceActivityMs = Date.now();
    if (start) { stummVersuch = start.stummVersuch ?? 0; lastStummAt = start.stummVersuch ? Date.now() : 0; }
    if (start?.sofort) { // the old connection was silent: the new one gets the «react ONLY to his last statement» note right away
      try {
        const text = nachRelayNotiz(start);
        socket.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: opts.regieSuffix ? `${text}\n${opts.regieSuffix}` : text }] }], turnComplete: true } }));
        logLatency("nudge", lc, "nach_relay_stumm");
        lastNudgeAt = Date.now(); unansweredSince = lastNudgeAt - 1; // the unanswered utterance travels with the carryover
      } catch { /* socket closed: the old connection's watchdog logic was lost anyway */ }
    } else
    if (start) { nachRelay = start; nachRelaySeit = Date.now(); openQuestion = start.offeneFrage; idleWindowMs = nachRelayFenster(start, IDLE_NUDGE_MS, OPEN_QUESTION_NUDGE_MS); }
    idleWatchdog = setInterval(() => {
      if (!idleWatchdogArmed || isPaused) return;
      if (socket.readyState !== WebSocket.OPEN) return;
      if (Date.now() < idleHoldUntil) { lastVoiceActivityMs = Date.now(); return; } // bilerek sessiz faz

      // 2026-12-02 stall escalation: nudged, still nothing from the model on an OPEN socket → urgent relay (or a visible message).
      const stumm = stummEntscheid({
        now: Date.now(), unbeantwortetSeit: unansweredSince, letzteModellAktivitaet: Math.max(lastModelActMs, lastModelAudioMs), letzterNudge: lastNudgeAt,
        letzteNutzerAktivitaet: Math.max(lastUserVoiceMs, lastUserTxAnyMs), nutzerSpricht: micIsActive(), modellSpricht: isSpeaking(), toolPending,
        pausiert: isPaused, stillHalten: false, relayLaeuft: false, versuch: stummVersuch, letzterStummAt: lastStummAt, hinweisGezeigt: stummHinweis, toolPendingSeit,
      });
      if (stumm === "relay") {
        lastStummAt = Date.now(); stummPending = true; stummVersuch += 1; // counted even if the relay fails → bounded, then the visible message
        logLatency("stumm", lc, `versuch=${stummVersuch}`);
        logDiag("stumm");
        try { opts.onStumm?.({ versuch: stummVersuch }); } catch { /* the relay is best-effort */ }
        return;
      }
      if (stumm === "hinweis") {
        stummHinweis = true;
        logLatency("stumm", lc, "hinweis");
        try { opts.onStummHinweis?.(true); } catch { /* UI note only */ }
        return;
      }

      // Cevap bekçisi: Suat konuştu, MAX ondan sonra hiç ses üretmedi, araç beklenmiyor.
      const replyAfter = opts.longPhase?.() ? REPLY_NUDGE_LONG_MS : REPLY_NUDGE_MS;
      const toolFest = toolPending > 0 && toolPendingSeit > 0 && Date.now() - toolPendingSeit > STUMM_TOOL_HAENGT_MS; // a stuck tool must not block the nudge for ever
      if (lastUserTxMs > lastModelAudioMs && lastUserTxMs > replyNudgedFor && (toolPending === 0 || toolFest)
          && !isSpeaking() && !micIsActive() && Date.now() - Math.max(lastUserVoiceMs, lastUserTxMs) >= replyAfter
          && replyNudgeErlaubt({ now: Date.now(), letzterNudge: lastNudgeAt, antwortOffen: true, letzteToolAntwort: lastToolRespAt, letztesModellSignal: lastModelSignalMs, replyNach: replyAfter })) {
        replyNudgedFor = lastUserTxMs;
        lastVoiceActivityMs = Date.now();
        const text = "(Regie-Notiz, kein Gesprächsbeitrag: Er hat gerade etwas gesagt, und du hast noch nicht reagiert. Reagiere JETZT auf seine letzte Äusserung und mach mit dem nächsten Schritt weiter. Hat er eine lange Prüfungsantwort nur kurz unterbrochen, sag nur «Mhm» oder «Weiter.». Sprach er hörbar mit jemand anderem, sag nichts. Erwähne diese Notiz nicht.)";
        socket.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: opts.regieSuffix ? `${text}\n${opts.regieSuffix}` : text }] }], turnComplete: true } }));
        logLatency("nudge", lc, "reply");
        logDiag("reply");
        lastNudgeAt = Date.now();
        if (!nachfrageZeigt) { nachfrageZeigt = true; try { opts.onNachfrage?.(true); } catch { /* UI note only */ } }
        return;
      }

      // Max konuşuyorsa ya da kullanıcı konuşuyorsa sessizlik yok.
      if (isSpeaking() || micIsActive()) {
        lastVoiceActivityMs = Date.now();
        if (micIsActive()) idleWindowMs = IDLE_NUDGE_MS; // kullanıcı döndü, pencere sıfırlanır
        return;
      }
      if (verworfenAt && lastUserTxAnyMs > verworfenAt) verworfenAt = 0; // he did speak: MAX answers that
      if (toolPending === 0 && nachholenFaellig({ verworfenAt, now: Date.now(), lastUserVoiceMs, lastUserTxMs: lastUserTxAnyMs, modelAktiv: modelTurnActive || dropTurn, micAktiv: false })) {
        verworfenAt = 0;
        socket.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: NACHHOL_NOTIZ }] }], turnComplete: true } }));
        logLatency("nudge", lc, "nachholen");
        lastNudgeAt = Date.now(); lastVoiceActivityMs = Date.now();
        return;
      }
      const windowMs = openQuestion ? Math.max(idleWindowMs, OPEN_QUESTION_NUDGE_MS) : idleWindowMs;
      if (Date.now() - lastVoiceActivityMs < windowMs) return;
      // 2026-12-02: «he says nothing» is WRONG while an answer of his is unanswered (the reply nudge / stall relay own that case), and a second
      // turnComplete:true nudge right after the first cancels what the first started (nudge-karar.ts).
      if (!idleNudgeErlaubt({ now: Date.now(), letzterNudge: lastNudgeAt, antwortOffen: lastUserTxMs > lastModelAudioMs, letzteToolAntwort: lastToolRespAt, letztesModellSignal: lastModelSignalMs, replyNach: REPLY_NUDGE_MS })) return;
      if (nachRelay && !nachRelayAktiv(nachRelaySeit, Date.now(), false)) nachRelay = null; // too late: ordinary nudge
      if (nachRelay) { // first nudge after a relay: explicit no-replay note instead of «keep going»
        const text = nachRelayNotiz(nachRelay);
        nachRelay = null;
        socket.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: opts.regieSuffix ? `${text}\n${opts.regieSuffix}` : text }] }], turnComplete: true } }));
        logLatency("nudge", lc, "nach_relay");
        lastNudgeAt = Date.now();
        lastVoiceActivityMs = Date.now();
        idleWindowMs = Math.min(IDLE_NUDGE_MAX_MS, idleWindowMs + IDLE_NUDGE_MS);
        return;
      }
      socket.send(JSON.stringify(buildKeepGoingMessage({ openQuestion })));
      logLatency("nudge", lc, openQuestion ? "open_question" : "idle");
      lastNudgeAt = Date.now();
      lastVoiceActivityMs = Date.now();
      idleWindowMs = Math.min(IDLE_NUDGE_MAX_MS, idleWindowMs + IDLE_NUDGE_MS);
    }, 1000);
  }

  /** The model produced something: the stall counters start over, a shown «Max antwortet nicht» message goes away. */
  function logDiag(grund: string) {
    try {
      logLatency("diag", lc, diagFormat({ rx: rxKeys, audioGesendet, buffered: socket.bufferedAmount, seitMs: unansweredSince ? Date.now() - unansweredSince : 0, grund }));
    } catch { /* diagnostics only */ }
  }
  function toolEnde(n: number) {
    toolPending = Math.max(0, toolPending - n);
    if (toolPending === 0) toolPendingSeit = 0;
  }
  function modelAktiv() {
    lastModelActMs = Date.now();
    for (const k of Object.keys(rxKeys)) delete rxKeys[k];
    audioGesendet = 0;
    if (nachfrageZeigt) { nachfrageZeigt = false; try { opts.onNachfrage?.(false); } catch { /* UI note only */ } }
    stummVersuch = 0; stummPending = false;
    if (stummHinweis) { stummHinweis = false; try { opts.onStummHinweis?.(false); } catch { /* UI note only */ } }
  }

  /** Altyazı: önceki döküm parçasından sonra kuyruğa giren ilk ses parçasının başlangıcı (AudioContext saati). */
  let pendingFragmentStart: number | null = null;
  /* ALTYAZI ZAMANI = TURDAKİ KARAKTER KONUMU (2026-10-11). Suat: «MAX'te altyazı sürekli sese uymuyor, uyum tam değil.»
     Eski eşleme «parçadan sonraki ilk ses parçası»ydı; Gemini dökümü sesten bazen önce bazen birkaç parça SONRA
     gönderdiği için kayma tur boyunca birikiyordu. Artık: parçanın sesi = turun ilk ses anı + (turda ondan önceki
     karakter sayısı × karakter başına konuşma süresi). Süre her biten turda gerçek ses süresi / karakterden ölçülür
     (üstel ortalama) — MAX'ın hızına ve dile kendiliğinden uyar. Tur, sinyalle değil YENİ turun ilk sesiyle sıfırlanır:
     generationComplete son döküm parçalarından önce gelebiliyor. */
  const ILK_HIZ: Record<string, number> = { "de-DE": 0.072, "fr-FR": 0.068, "en-US": 0.066 };
  let sPerChar = ILK_HIZ[opts.languageCode ?? "de-DE"] ?? 0.07;
  let turStart: number | null = null, turChars = 0, turEnde = 0, turBitti = false;
  function yeniTurSesi(startAt: number) {
    if (turStart !== null && turChars > 40 && turEnde - turStart > 2) {
      const olc = (turEnde - turStart) / turChars;
      if (olc > 0.03 && olc < 0.2) sPerChar = 0.7 * sPerChar + 0.3 * olc;
    }
    turStart = startAt; turChars = 0; turBitti = false;
  }
  // 2026-10-30: planlanmış (henüz çalmamış) ses parçaları. Sunucu gerçek zamandan hızlı üretiyor (12 sn'de ~40 sn ses) →
  // istemci kuyruğunda onlarca saniye birikebilir. Suat gerçekten konuşup sunucu `interrupted` dediğinde kuyruk BOŞALTILMIYORDU:
  // MAX eski cümlesini bitirene kadar konuşuyor, yeni cevabı onun ARKASINA düşüyordu (uzun sessizlik/«duyulmuyor» hissi).
  const activeSources = new Set<AudioBufferSourceNode>();
  function flushPlayback() {
    for (const src of activeSources) { try { src.stop(); } catch { /* zaten bitti */ } }
    activeSources.clear();
    nextPlaybackTime = 0;
    pendingFragmentStart = null;
  }
  const JITTER_LEAD_MAX = 0.5;
  let jitterLead = 0.12;
  function playIncomingAudioChunk(base64Data: string) {
    const int16 = base64ToInt16Array(base64Data);
    const float32 = int16ToFloat32(int16);

    const audioBuffer = outputAudioContext.createBuffer(1, float32.length, GEMINI_OUTPUT_SAMPLE_RATE);
    // packages/core (dom lib yok) ile apps/web (dom lib var) arasında
    // Float32Array<ArrayBuffer> vs Float32Array<ArrayBufferLike> tip
    // uyuşmazlığı — Float32Array.from ile burada, DOM tipli tarafta,
    // tazeden inşa edilip kesinleştiriliyor.
    audioBuffer.copyToChannel(Float32Array.from(float32), 0);

    const source = outputAudioContext.createBufferSource();
    source.buffer = audioBuffer;
    // İki hedefe birden bağlanıyor: remoteDestination (recorder.ts'in kaydettiği
    // sanal stream) VE outputAudioContext.destination (kullanıcının gerçekten
    // duyduğu hoparlör/kulaklık). İlk implementasyonda sadece remoteDestination'a
    // bağlanmıştı — ses kaydediliyordu ama hiç çalınmıyordu (bulundu: 2026-07-30,
    // gerçek bir seansta ses gelmedi).
    source.connect(remoteDestination);
    source.connect(outputAudioContext.destination);
    source.connect(maxAnalyser);
    activeSources.add(source);
    source.addEventListener("ended", () => activeSources.delete(source));

    // Ardışık chunk'ları boşluksuz sıraya koy (kuyruklama), her chunk kendi
    // başına çalınırsa parçalar arası tık/gecikme oluşur.
    const now = outputAudioContext.currentTime;
    // Jitter tamponu (2026-10-25, Suat: «internet gider gibi kesilip kesilip geliyo», kulaklıkla): kuyruk
    // boşken gelen parça hemen çalınırsa ağdan bir sonraki parça biraz geç geldiğinde araya boşluk girer.
    // Konuşma başında küçük bir ön tampon bırakılır; tur ortasında kuyruk boşalırsa (underrun) tampon büyür.
    const kuyrukBos = nextPlaybackTime <= now + 0.005;
    if (kuyrukBos && nextPlaybackTime > 0 && turStart !== null && !turBitti && now - nextPlaybackTime < 1.5) {
      jitterLead = Math.min(JITTER_LEAD_MAX, jitterLead + 0.06);
    }
    const startAt = kuyrukBos ? now + jitterLead : nextPlaybackTime;
    source.start(startAt);
    nextPlaybackTime = startAt + audioBuffer.duration;
    if (turStart === null || turBitti) yeniTurSesi(startAt);
    turEnde = nextPlaybackTime;
    // Altyazı zamanlaması (2026-10-09): önceki döküm parçasından sonra kuyruğa giren İLK ses
    // parçasının başlangıcı = bir sonraki döküm parçasının sesli başlangıcı.
    if (pendingFragmentStart === null) pendingFragmentStart = startAt;
  }

  socket.addEventListener("open", () => {
    // Setup mesajı — MAX.md §7.1: L0+L1+L2 (cached) + L3+L4 (dynamic) tek
    // systemInstruction'da birleştiriliyor. Live API'nin client-side setup
    // mesajında ayrı bir "cached content" alanı yok; prompt caching (varsa)
    // sunucu tarafında aynı prefix tekrar gönderildiğinde otomatik uygulanır
    // (MAX-LEAN §L8 madde 2) — client'ın tek yapması gereken iki katmanı
    // birleştirip göndermek.
    const setupMessage = buildSetupMessage({
      modelId: opts.modelId,
      voiceName: opts.voiceName ?? DEFAULT_VOICE_NAME,
      systemPromptCached: opts.systemPrompt.cached,
      systemPromptDynamic: opts.systemPrompt.dynamic,
      // Boşsa Gemini'nin kendi eşiği (~800ms) geçerli — bkz.
      // gemini-messages.ts'teki gerekçe (öğrenciyi cümle ortasında
      // kesmemek). Denemek için: NEXT_PUBLIC_VAD_SILENCE_MS=600
      silenceDurationMs: opts.silenceDurationMs || Number(process.env.NEXT_PUBLIC_VAD_SILENCE_MS) || undefined,
      // Talimat ≈ karakter/3,4 token (2026-10-14 ölçüldü: 90 400 karakter = 26 342 token). Geçmiş talimatın +12k'sını
      // geçince +4k'ya iner — birimin son konuşması kalır, eski birimlerin metni ve sesi her turda yeniden faturalanmaz.
      ...(opts.compressHistory
        ? (() => { const sys = Math.round((opts.systemPrompt.cached.length + opts.systemPrompt.dynamic.length) / 3.4);
            return { contextCompression: opts.compressionTokens ? { triggerTokens: sys + 2000 + opts.compressionTokens.trigger, targetTokens: sys + 2000 + opts.compressionTokens.target }
              : { triggerTokens: sys + 12_000, targetTokens: sys + 4_000 } }; })()
        : {}),
      languageCode: opts.languageCode,
      googleSearch: opts.googleSearch,
      transcriptionLanguageCodes: opts.transcriptionLanguageCodes,
      transcriptionVocabulary: opts.transcriptionVocabulary,
      // behavior BLOCKING (2026-10-14): gemini-3.8-live'da araç çağrısı varsayılan olarak BEKLEMESİZ — punkt_abschliessen,
      // sitzt-Prüfer ve kapanış MAX'ın cevabı beklemesine dayanıyor. 3.1'de de kabul ediliyor (setup ölçümü, ikisi setupComplete).
      functions: [
        ...(opts.visuals?.length
          ? [{ name: "zeige_abbildung", behavior: "BLOCKING", description: "Zeigt dem Schüler eine Abbildung aus seinem Lernheft auf dem Bildschirm. Nur ids aus der Liste ABBILDUNG im Lernplan.",
              parameters: { type: "OBJECT", properties: { id: { type: "STRING", description: "id der Abbildung" } }, required: ["id"] } }]
          : []),
        ...(opts.onMaterialAbrufen
          ? [{ name: "material_abrufen", behavior: "BLOCKING", description: "Holt den WÖRTLICHEN Lernheft-Text zu einem Begriff oder Thema dieses Fachs — auch aus einem anderen Kapitel. Fragt er nach einem Begriff, der NICHT im aktuellen Punkt steht (z. B. «Was ist eigentlich ein Ion?»), rufst du IMMER ZUERST dieses Werkzeug auf und antwortest erst danach — nie aus dem Gedächtnis, auch wenn du die Antwort zu kennen glaubst. Kündige den Aufruf NICHT an (kein «ich schaue nach», kein «Material anfordern») — antworte danach einfach.",
              parameters: { type: "OBJECT", properties: { begriff: { type: "STRING", description: "Fachbegriff oder Thema, z. B. «gesättigte Fettsäuren»" },
                teil: { type: "INTEGER", description: "Seite des Ergebnisses (1, 2, …) — nur wenn die vorige Antwort auf weitere Teile verweist" } }, required: ["begriff"] } }]
          : []),
        ...(opts.onRecherche
          ? [{ name: "recherche", behavior: "BLOCKING", description: "Websuche (Google) für das, was NICHT in seinem Lernheft steht: eine Frage von ihm darüber hinaus, ein aktuelles Beispiel, eine Zahl, die du nicht sicher weisst. SPARSAM — steht es im Lernheft, suchst du nicht (dafür material_abrufen). Kündige die Suche NICHT an und lies nie einen Suchbefehl vor — antworte danach einfach.",
              parameters: { type: "OBJECT", properties: { frage: { type: "STRING", description: "präzise Suchfrage auf Deutsch" } }, required: ["frage"] } }]
          : []),
        ...(opts.onFrageBewerten
          ? [{ name: "frage_bewerten", behavior: "BLOCKING", description: "Hält STILL fest, wie er die GERADE ABGESCHLOSSENE Hauptfrage beantwortet hat. Jedes Mal, wenn du zur nächsten Hauptfrage wechselst, rufst du es UNMITTELBAR VORHER für die abgeschlossene auf — auch beim letzten Wechsel zur Besprechung. Wechseln tust du erst, nachdem du nachgehakt hast; das Werkzeug ist kein Signal zum Wechseln und beendet nichts. Sag es NICHT laut, kündige es nicht an. Gemessen am ERWARTET: 'sitzt' nur, wenn er es selbst, richtig und vollständig gesagt hat — Umlenkung oder Hilfe nötig heisst 'unsicher'.",
              parameters: { type: "OBJECT", properties: {
                nr: { type: "INTEGER", description: "Nummer n der Frage in PRÜFUNGSFRAGEN HEUTE («### Punkt n/N»)" },
                status: { type: "STRING", enum: ["sitzt", "unsicher"] },
                grund: { type: "STRING", description: "ein kurzer Satz: was fehlte oder falsch war (bei 'sitzt' leer)" },
                interventionen: { type: "INTEGER", description: "Wie oft du ihm bei dieser Frage geholfen hast (Teilfrage, Hinweis, Korrektur) — 0 wenn nie." },
                eigenes_beispiel: { type: "BOOLEAN", description: "Hat er ein EIGENES Beispiel gebracht (nicht aus deiner Frage)?" },
                urteil_mit_schluss: { type: "BOOLEAN", description: "Hat er ein begründetes Urteil mit Schlussfolgerung gegeben?" } }, required: ["nr", "status"] } }]
          : []),
        ...(opts.onZeitStarten
          ? [{ name: "zeit_starten", behavior: "BLOCKING", description: "Startet eine STILLE Phase mit fester Dauer (Redeplan, Vorbereitung oder Redezeit). Rufe es UNMITTELBAR auf, nachdem du die Zeit angesagt hast — ohne es zu erwähnen. Danach schweigst du; eine Regie-Notiz meldet, wenn die Zeit um ist.",
              parameters: { type: "OBJECT", properties: {
                phase: { type: "STRING", enum: ["redeplan", "vorbereitung", "rede"] },
                minuten: { type: "INTEGER", description: "angesagte Dauer in Minuten" } }, required: ["phase"] } }]
          : []),
        ...(opts.onSitzungAbschliessen
          ? [{ name: "sitzung_abschliessen", behavior: "BLOCKING", description: "Beendet die Sitzung am NATÜRLICHEN Ende: rufe es erst auf, NACHDEM du deine abschliessende Rückmeldung bzw. Zusammenfassung VOLLSTÄNDIG gesagt hast — nie mitten in der Arbeit, nie weil er schweigt. Danach sagst du nichts mehr. Lehnt das System ab, machst du einfach weiter.",
              parameters: { type: "OBJECT", properties: { zusammenfassung: { type: "STRING", description: "ein Satz: was sass, was offen ist" } } } }]
          : []),
        ...(opts.onPunktAbschliessen
          ? [{ name: "punkt_abschliessen", behavior: "BLOCKING", description: "Schliesst den aktuellen Lernpunkt ab und liefert den nächsten Punkt. 'sitzt' NUR, wenn er die letzte Prüffrage ohne deine Korrektur und ohne Hilfe richtig beantwortet hat.",
              parameters: { type: "OBJECT", properties: {
                status: { type: "STRING", enum: ["sitzt", "unsicher"] },
                letzte_antwort_ohne_korrektur_richtig: { type: "BOOLEAN", description: "Hat er die LETZTE Prüffrage richtig beantwortet, ohne dass du etwas korrigieren musstest?" },
                hilfe_gebraucht: { type: "BOOLEAN", description: "Hast du ihm bei der letzten Prüffrage geholfen (Hinweis, Vorgabe, Korrektur)?" },
                eigenes_beispiel: { type: "BOOLEAN", description: "Hat er in diesem Punkt mindestens ein EIGENES fachliches Beispiel gebracht (nicht aus deiner Erklärung oder Frage)? Ohne eigenes Beispiel kein «sitzt»." },
                stufe: { type: "STRING", enum: ["I", "II", "III"], description: "Höchste AFB-Stufe, die er in diesem Punkt OHNE Hilfe richtig beantwortet hat: I Verständnis, II Anwendung (Zahlen, Fall, Aufgabe), III Prüfungsfrage." },
                frage_id: { type: "ARRAY", items: { type: "STRING" }, description: "Die [ids] der FRAGENLEITER-Fragen, die du in diesem Punkt gestellt hast (leer, wenn keine)." },
              }, required: ["status", "letzte_antwort_ohne_korrektur_richtig", "hilfe_gebraucht", "stufe", "eigenes_beispiel"] } }]
          : []),
      ],
    });
    socket.send(JSON.stringify(setupMessage));
    logLatency("setup_sent", lc);

    // Mikrofon -> PCM16 16kHz -> realtimeInput (base64).
    micSource = inputAudioContext.createMediaStreamSource(opts.localStream);
    micProcessor = inputAudioContext.createScriptProcessor(4096, 1, 1);
    micSource.connect(micProcessor);
    micProcessor.connect(inputAudioContext.destination);
    micSource.connect(youAnalyser);
    micProcessor.onaudioprocess = (event) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      const data = event.inputBuffer.getChannelData(0);
      // Cevap bekçisi için kullanıcı sesi; MAX çalarken sayılmaz (yankı iptali kaçırırsa kendi sesi Suat sanılmasın).
      const backlog = playbackBacklogMs();
      // Tepki ölçümü (2026-10-24): çalma kuyruğu boşaldı → MAX'ın sesinin planlanan bitiş anı.
      if (maxAudioPlaying && backlog <= 0) { maxAudioPlaying = false; logLatency("max_audio_end", lc, undefined, Date.now() - Math.max(0, (outputAudioContext.currentTime - nextPlaybackTime) * 1000)); }
      else if (backlog > PLAYBACK_IDLE_MS) maxAudioPlaying = true;
      if (backlog <= PLAYBACK_IDLE_MS) {
        let sq = 0;
        for (let i = 0; i < data.length; i += 4) sq += data[i] * data[i];
        const now = Date.now();
        const stimmhaft = Math.sqrt(sq / Math.ceil(data.length / 4)) > MIC_ACTIVE_RMS;
        if (hold) holdStimme(hold, event.inputBuffer.duration * 1000, stimmhaft);
        if (stimmhaft) {
          lastUserVoiceMs = now;
          if (!userSpeechOn) { userSpeechOn = true; logLatency("user_speech_start", lc, undefined, now - event.inputBuffer.duration * 1000); }
        } else if (userSpeechOn && now - lastUserVoiceMs > 700) { userSpeechOn = false; logLatency("user_speech_end", lc, undefined, lastUserVoiceMs); }
      } else if (userSpeechOn) { userSpeechOn = false; logLatency("user_speech_end", lc, undefined, lastUserVoiceMs); }
      if (inputMuted) return;
      const pcm = floatTo16BitPCM(data);
      audioGesendet += 1;
      socket.send(JSON.stringify(buildAudioChunkMessage(arrayBufferToBase64(pcm), GEMINI_INPUT_SAMPLE_RATE)));
    };
  });

  async function handleServerMessage(raw: string) {
    const parsed = parseServerMessage(raw);
    if (!parsed) {
      console.error("gemini-live message parse failed", raw);
      return;
    }
    // 2026-12-02 fault injection (?stummtest=1): once Suat has spoken, strip the MODEL's output from every message on this connection
    // (audio, output transcript, generation/turn complete) BEFORE anything reads it — input transcripts and tool calls still pass.
    if (opts.stummTest && !stummTestGebraucht && !stummTestDropping && (parsed.rawPayload as { serverContent?: { inputTranscription?: { text?: string } } })?.serverContent?.inputTranscription?.text && lastModelActMs > 0) {
      stummTestGebraucht = true; stummTestDropping = true; logLatency("stummtest", lc, "drop_start");
    }
    if (stummTestDropping) {
      parsed.audioChunksBase64 = [];
      const sc0 = (parsed.rawPayload as { serverContent?: Record<string, unknown> })?.serverContent;
      if (sc0) { delete sc0.modelTurn; delete sc0.outputTranscription; delete sc0.generationComplete; delete sc0.turnComplete; }
    }
    { const sc1 = (parsed.rawPayload as { serverContent?: { generationComplete?: boolean; turnComplete?: boolean; outputTranscription?: unknown; modelTurn?: unknown } })?.serverContent;
      if (sc1?.generationComplete || sc1?.turnComplete || sc1?.outputTranscription || sc1?.modelTurn || parsed.audioChunksBase64.length) lastModelSignalMs = Date.now();
      zaehle(rxKeys, nachrichtSchluessel(parsed.rawPayload)); }
    // 2026-10-11 — gerçek maliyet: her turun token sayımı (bkz. live-usage.ts).
    recordLiveUsage((parsed.rawPayload as { usageMetadata?: GeminiUsageMetadata })?.usageMetadata, opts.modelId, opts.keyTier);
    { const pt = (parsed.rawPayload as { usageMetadata?: GeminiUsageMetadata })?.usageMetadata?.promptTokenCount; if (pt && opts.onPromptTokens) opts.onPromptTokens(pt); if (pt) logLatency("prompt_tokens", lc, pt); }
    {
      const p = parsed.rawPayload as { goAway?: unknown; toolCall?: { functionCalls?: { name: string }[] }; serverContent?: { inputTranscription?: { text?: string }; outputTranscription?: { text?: string }; turnComplete?: boolean; generationComplete?: boolean; interrupted?: boolean } };
      const sc = p?.serverContent;
      if (sc?.inputTranscription?.text) logLatency("user_tx", lc);
      if (sc?.outputTranscription?.text) logLatency("max_tx", lc);
      if (sc?.outputTranscription?.text || sc?.generationComplete || parsed.audioChunksBase64.length) modelAktiv();
      if (parsed.audioChunksBase64.length) logLatency("audio", lc);
      if (sc?.generationComplete) logLatency("gen_complete", lc);
      if (sc?.turnComplete) logLatency("turn_complete", lc);
      if (sc?.interrupted) logLatency("interrupted", lc);
      for (const fc of p?.toolCall?.functionCalls ?? []) logLatency("tool_call", lc, fc.name);
      if (p?.goAway) logLatency("go_away", lc);
    }

    // Kök neden bulundu (2026-07-30, gerçek seansta doğrulandı): setup
    // tamamlansa bile model kendiliğinden konuşmaya başlamıyor — bidi API bir
    // "turn" bekliyor. Max'ın ilk sözü alması (I4, §6.2 opener) için setup
    // tamamlanır tamamlanmaz minik bir tetikleyici turn gönderiyoruz; sistem
    // promptundaki "Einstieg" talimatı Max'ın gerçekte ne söyleyeceğini
    // belirliyor, bu turn sadece modele "şimdi konuş" sinyali.
    // Kök neden bulundu (2026-07-30, gerçek 10dk'lık seansta): bu tetikleyici
    // devir (relay) bağlantılarında da gönderiliyordu — Max'a "şimdi konuşmaya
    // başla" demek, ortasında olduğu konuyu unutup yeni bir şey açmasına yol
    // açıyordu (kullanıcı fark etti: ~8. dakikada konu birden değişti, tam
    // CONNECTION_BUDGET_MS'in dolduğu an). Devir bağlantılarında hiç
    // tetiklenmiyor — yeni bağlantı sessizce mikrofonu dinlemeye devam eder,
    // sistem promptundaki "nahtlos weiter" talimatı yeterli.
    // 2026-10-09 — Live function calling: zeige_abbildung → ekranda şema; model cevap bekler.
    {
      const tc = (parsed.rawPayload as { toolCall?: { functionCalls?: { id: string; name: string; args?: { id?: string; status?: string; begriff?: string; teil?: number; nr?: number; grund?: string; letzte_antwort_ohne_korrektur_richtig?: boolean; hilfe_gebraucht?: boolean; phase?: string; minuten?: number; zusammenfassung?: string } }[] } })?.toolCall;
      // Yalnız cevabı GERÇEKTEN gönderilecek çağrılar sayılır (işleyicisi olmayan araç sayacı takılı bırakmasın).
      const neu = (tc?.functionCalls ?? []).filter((fc) =>
        fc.name === "material_abrufen" ? Boolean(opts.onMaterialAbrufen) : fc.name === "recherche" ? Boolean(opts.onRecherche) : true).length;
      if (neu > 0) { if (toolPending === 0) toolPendingSeit = Date.now(); toolPending += neu; }
      const tcc = (parsed.rawPayload as { toolCallCancellation?: { ids?: string[] } })?.toolCallCancellation;
      for (const id of tcc?.ids ?? []) cancelledToolIds.add(id);
      if (tc?.functionCalls?.some((fc) => fc.name === "material_abrufen") && opts.onMaterialAbrufen) {
        /* zaman uyumsuz araç: cevap gelince ayrı gönderilir (öteki araçlar aşağıda hemen cevaplanır) */
        for (const fc of tc.functionCalls.filter((f) => f.name === "material_abrufen")) {
          void mitFrist(() => opts.onMaterialAbrufen!(String(fc.args?.begriff ?? ""), Number(fc.args?.teil ?? 1) || 1), TOOL_FRIST_ASYNC_MS, "Lernheft gerade nicht erreichbar — antworte vorsichtig und sag, dass du es nicht nachschlagen konntest.")
            .then((text) => { toolEnde(1); if (cancelledToolIds.has(fc.id)) return; try { socket.send(JSON.stringify({ toolResponse: { functionResponses: [{ id: fc.id, name: fc.name, response: { result: text } }] } })); lastToolRespAt = Date.now(); logLatency("tool_resp", lc, fc.name); } catch { /* kapalı */ } });
        }
      }
      if (tc?.functionCalls?.some((fc) => fc.name === "recherche") && opts.onRecherche) {
        for (const fc of tc.functionCalls.filter((f) => f.name === "recherche")) {
          void mitFrist(() => opts.onRecherche!(String((fc.args as { frage?: string } | undefined)?.frage ?? "")), TOOL_FRIST_ASYNC_MS, "Websuche gerade nicht erreichbar — antworte vorsichtig.")
            .then((text) => { toolEnde(1); if (cancelledToolIds.has(fc.id)) return; try { socket.send(JSON.stringify({ toolResponse: { functionResponses: [{ id: fc.id, name: fc.name, response: { result: text } }] } })); lastToolRespAt = Date.now(); logLatency("tool_resp", lc, fc.name); } catch { /* kapalı */ } });
        }
      }
      const tcSenk = tc?.functionCalls?.filter((fc) => fc.name !== "material_abrufen" && fc.name !== "recherche");
      if (tcSenk?.length) {
        // 2026-10-14: punkt_abschliessen «sitzt» sunucuda sınanıyor (sitzt-pruefen) → cevap Promise olabilir; hepsi beklenir.
        const responses = await Promise.all(tcSenk.map((fc) => mitFrist(async () => {
          if (fc.name === "frage_bewerten" && opts.onFrageBewerten) return { id: fc.id, name: fc.name, response: opts.onFrageBewerten(fc.args ?? {}) };
          if (fc.name === "punkt_abschliessen" && opts.onPunktAbschliessen) {
            const r = await opts.onPunktAbschliessen(fc.args ?? {}) as Record<string, unknown>;
            return { id: fc.id, name: fc.name, response: opts.regieSuffix ? { ...r, sprache: opts.regieSuffix } : r };
          }
          if (fc.name === "zeit_starten" && opts.onZeitStarten) return { id: fc.id, name: fc.name, response: opts.onZeitStarten(fc.args ?? {}) };
          if (fc.name === "sitzung_abschliessen" && opts.onSitzungAbschliessen) return { id: fc.id, name: fc.name, response: await opts.onSitzungAbschliessen(fc.args ?? {}) };
          const ok = fc.name === "zeige_abbildung" && !!opts.visuals?.some((v) => v.id === fc.args?.id);
          if (ok) opts.onShowVisual?.(fc.args!.id!);
          return { id: fc.id, name: fc.name, response: { result: ok ? "angezeigt" : "unbekannte Abbildung — nicht angezeigt" } as Record<string, unknown> };
        }, TOOL_FRIST_MS, { id: fc.id, name: fc.name, response: { result: "gespeichert", hinweis: "Die Prüfung war nicht erreichbar — mach normal weiter, der Punkt wird nachgetragen." } as Record<string, unknown> })));
        toolEnde(tcSenk.length);
        const zuSenden = responses.filter((r) => !cancelledToolIds.has(r.id));
        if (zuSenden.length) try { socket.send(JSON.stringify({ toolResponse: { functionResponses: zuSenden } })); lastToolRespAt = Date.now(); logLatency("tool_resp", lc, zuSenden.map((r) => r.name).join(",")); } catch { /* kapalı */ }
      }
    }
    if (parsed.setupComplete) {
      logLatency("setup_complete", lc);
      resolveReady();
      if (!opts.isContinuation) {
        socket.send(JSON.stringify(opts.beginText
          ? { clientContent: { turns: [{ role: "user", parts: [{ text: opts.beginText }] }], turnComplete: true } }
          : buildBeginConversationMessage()));
        logLatency("client_content", lc, "begin");
        // Devir bağlantılarında gözcü, devir tamamlandıktan SONRA
        // (session-relay.ts armIdleWatchdog()) başlatılır — eski bağlantı
        // hâlâ konuşurken ikinci bir Max sesi doğmasın diye.
        startIdleWatchdog();
      }
    }

    if (parsed.audioChunksBase64.length > 0) {
      modelTurnActive = true;
      lastVoiceActivityMs = Date.now();
      lastModelAudioMs = Date.now();
      nachRelay = null; // MAX spoke on this connection — the post-relay note is no longer about the first silence
    }
    if ((parsed.rawPayload as { serverContent?: { interrupted?: boolean } })?.serverContent?.interrupted && hold) resolveHold(false);
    // Yalnız mikrofon GERÇEKTEN konuşma seviyesindeyse boşalt: gürültü/yankıyla gelen `interrupted`ta MAX cümle ortasında
    // kesilmesin (mevcut davranış korunur). Boşaltınca tur durumu da kapanır (kuyruk artık yok).
    if ((parsed.rawPayload as { serverContent?: { interrupted?: boolean } })?.serverContent?.interrupted && !hold && micIsActive() && playbackBacklogMs() > 1500) {
      flushPlayback();
      logLatency("playback_flushed", lc);
    }

    for (const audioBase64 of parsed.audioChunksBase64) enqueueAudio(audioBase64);

    if (parsed.turnEnded) {
      modelTurnActive = false;
      turBitti = true;
      audioInTurn = false;
      if (hold) hold.ended = true;
      else {
        if (dropTurn) { try { opts.onHoldVerworfen?.(true); } catch { /* UI note only */ } } // the dropped turn is over
        dropTurn = false;
      }
    }

    const normalized = opts.provider.normalizeEvent(parsed.rawPayload);
    if (normalized) {
      // Sunucu kullanıcının konuştuğunu bildirdiyse sessizlik sayacı sıfırlanır
      // — mikrofon RMS eşiği (sessiz konuşan/uzak mikrofon) kaçırabilir,
      // burası ikinci güvence: sessizlik gözcüsü konuşmanın üstüne dürtmesin.
      if (normalized.t === "user_transcript_final" || normalized.t === "barge_in") {
        nachRelay = null; // Suat spoke on this connection — ordinary nudges again
        lastVoiceActivityMs = Date.now();
        if (normalized.t === "user_transcript_final") lastUserTxAnyMs = Date.now();
        // Döküm sesten sonra gelebilir: MAX'ın cevabının ardından geç gelen parça «cevapsız konuşma» sayılmasın.
        if (normalized.t === "user_transcript_final" && !isSpeaking() && !audioInTurn && Date.now() - lastModelAudioMs > 3_000) { lastUserTxMs = Date.now(); if (unansweredSince <= lastModelActMs) unansweredSince = lastUserTxMs; }
        idleWindowMs = IDLE_NUDGE_MS;
        openQuestion = false;
      }
      // Gemini çıktı transkripti parça parça geliyor; turdaki herhangi bir
      // parçada soru ya da "şimdi sen söyle" isteği (öğretme anı, bkz.
      // academic-lift.de.md §3) varsa cevap bekleniyor sayılır. Kullanıcı
      // konuşunca yukarıda kapanır.
      if (normalized.t === "assistant_transcript_final" && AWAITING_REPLY_RE.test(normalized.text)) {
        openQuestion = true;
      }
      // Kullanıcı bildirdi (2026-08-01): altyazılar sesle aynı hızda değil,
      // "çok hızlı geliyor". Kök sebep: Gemini metni sesin gerçekte
      // çalınacağı andan ÖNCE gönderiyor (server, gerçek zamandan daha hızlı
      // üretebiliyor — bkz. üstteki nextPlaybackTime kuyruğu, zaten bunun
      // için var). onEvent hemen çağrılınca setCaptionText de hemen
      // tetikleniyordu, altyazı karşılık gelen ses başlamadan ekranda
      // beliriyordu. Düzeltme: yalnız Max'ın konuşma metni (assistant_
      // transcript_final) için, o anki ses kuyruğu birikintisi kadar (ses
      // gerçekten çalmaya başlayana kadar) geciktiriliyor. Kullanıcının
      // KENDİ transkripti (user_transcript_final) senkronize edilecek bir
      // sese sahip değil (kendi sesini zaten gerçek zamanda duyuyor) —
      // dokunulmadı.
      // 2026-10-09 (Suat: «altyazılar çok hızlı, kelime kelime akıyor, sese uymuyor»): eski gecikme
      // kuyruğun SONUNA göre ölçüyordu — parça kendi sesinin başında değil, kuyruk bitince çıkıyordu.
      // Artık parça hemen iletilir ve kendi sesinin başlangıç anı (playAt) eklenir; cümleleri
      // birleştirip o ana göre gösteren altyazı katmanıdır (app/call/caption-composer.ts).
      if (normalized.t === "assistant_transcript_final") {
        const eskiTahmin = pendingFragmentStart ?? Math.max(nextPlaybackTime, outputAudioContext.currentTime);
        pendingFragmentStart = null;
        let start = eskiTahmin;
        if (turStart !== null) {
          /* konum tahmini; turun sesli aralığına sıkıştırılır (henüz gelmemiş sesin sonuna, turun başından önceye düşmez) */
          start = Math.min(Math.max(turStart + turChars * sPerChar, turStart), Math.max(turStart, turEnde));
        }
        turChars += normalized.text.length;
        // + ÇIKIŞ GECİKMESİ (2026-10-14, Suat: «altyazı ve ses eşzamanlı oynamıyor», JBL Bluetooth): currentTime sesin
        // tarayıcıdan ÇIKTIĞI an; kulaklık onu 0,15–0,3 sn (HFP'de daha da) sonra çalıyor. Altyazı o kadar önden gidiyordu.
        const cikis = Math.min(1000, Math.max(0, (((outputAudioContext as AudioContext & { outputLatency?: number }).outputLatency ?? 0) + (outputAudioContext.baseLatency ?? 0)) * 1000));
        const playAt = Date.now() + cikis + Math.min(8000, Math.max(0, (start - outputAudioContext.currentTime) * 1000));
        opts.onEvent({ ...normalized, playAt, msPerChar: Math.round(sPerChar * 1000) });
      } else {
        opts.onEvent(normalized);
      }
    }
  }

  socket.addEventListener("message", (ev) => {
    // Gemini Live WebSocket, JSON metnini BINARY frame olarak gönderiyor —
    // tarayıcı bunu (binaryType='blob' varsayılanıyla) string değil Blob
    // olarak teslim ediyor. Blob.text() ile önce metne çevirmek gerekiyor
    // (bulundu: 2026-07-30, mesajlar geliyordu ama hiç işlenmiyordu).
    if (typeof ev.data === "string") {
      void handleServerMessage(ev.data);
    } else if (ev.data instanceof Blob) {
      void ev.data.text().then(handleServerMessage);
    } else {
      console.error("gemini-live message: unexpected data type", ev.data);
    }
  });

  socket.addEventListener("error", (ev) => {
    console.error("gemini-live socket error", ev);
    captureException(new Error("gemini-live WebSocket error"), { tags: { source: "webrtc-client:socket_error" } });
    opts.onEvent({ t: "error", code: "socket_error", message: "WebSocket error", ts: Date.now() });
  });

  socket.addEventListener("close", (ev) => {
    logLatency("close", lc, ev.code);
    // 2026-11-24: 79c5e4d8 connections 1 and 2 died with 1008 ~4.6 min after setup — the reason was not kept. Now it is.
    if (ev.code !== 1000 && ev.reason) logLatency("close_reason", lc, String(ev.reason).slice(0, 160));
    // code=1000 normal kapanış (kullanıcı kapattı / close() bizim tarafımızdan
    // çağrıldı) — hata değil, sadece logla. Anormal kapanışlar (1008 gibi)
    // gerçek hata sayılıp onEvent('error') ile UI'a bildiriliyor.
    if (ev.code === 1000) {
      console.log(`gemini-live socket closed normally (code=1000)`);
      return;
    }
    console.error(
      `gemini-live socket closed abnormally :: code=${ev.code} reason="${ev.reason}" wasClean=${ev.wasClean}`,
    );
    // Kök neden (2026-09-03, kullanıcı bildirdi — "Max çalışmıyor"): Live
    // API'nin ücretsiz kotası dolunca bağlantı setup'tan SONRA code=1011
    // ile kapanıyor. Bu, "bir şeyler ters gitti" değil, ÖNGÖRÜLMÜŞ bir
    // durum: quota.ts'in preflight'ı son 60 dakikada bir quota_events
    // satırı görürse seansı browser-chained'e düşürüyor. O satırı yazan
    // kimse yoktu (recordQuotaEvent yalnız Edge Function tarafında
    // çağrılabiliyor, hata ise burada patlıyor) — güvenlik ağı hiç
    // kurulmuyordu. Şimdi kuruluyor: bir sonraki arama otomatik olarak
    // ekonomik modda ama ÇALIŞIR halde başlıyor.
    const isQuota = ev.code === 1011 || /quota|exceeded|billing|resource.?exhausted/i.test(ev.reason ?? "");
    if (isQuota) {
      void fetch("/api/voice/quota-event", {
        method: "POST",
        headers: { "content-type": "application/json" },
        // 2026-10-20: katman etiketli — ücretsiz anahtarın kotası (free/free2) ertesi oturumu ekonomik moda DÜŞÜRMEZ (quota.ts).
        body: JSON.stringify({ provider: `gemini-live:${opts.keyTier ?? "paid"}`, detail: `ws_close_${ev.code}: ${(ev.reason ?? "").slice(0, 300)}` }),
      }).catch(() => {});
      opts.onEvent({
        t: "error",
        code: "quota_exhausted",
        message: `quota: ${ev.code} ${ev.reason}`,
        ts: Date.now(),
      });
      return;
    }
    captureException(new Error(`gemini-live socket closed abnormally: ${ev.code}`), {
      tags: { source: "webrtc-client:socket_closed" },
      extra: { code: ev.code, wasClean: ev.wasClean },
    });
    opts.onEvent({
      t: "error",
      code: "socket_closed",
      message: `closed: ${ev.code} ${ev.reason}`,
      ts: Date.now(),
    });
  });

  return {
    remoteStream: remoteDestination.stream,
    analysers: { you: youAnalyser, max: maxAnalyser },
    ready,
    pause: () => {
      isPaused = true;
      void inputAudioContext.suspend();
      void outputAudioContext.suspend();
    },
    resume: () => {
      isPaused = false;
      lastVoiceActivityMs = Date.now();
      void inputAudioContext.resume();
      void outputAudioContext.resume();
    },
    isSpeaking,
    isBusy,
    /** 2026-10-09 — modeli konuşturmadan bağlam notu (Regie): turnComplete false. */
    sendContext: (text: string, respond = false) => {
      const t = opts.regieSuffix ? `${text}\n${opts.regieSuffix}` : text;
      try { socket.send(JSON.stringify({ clientContent: { turns: [{ role: "user", parts: [{ text: t }] }], turnComplete: respond } })); logLatency("client_content", lc, `${respond ? "respond" : "silent"}: ${text.replace(/^\(Regie-Notiz[^:]*:\s*/, "")}`); } catch { /* kapalı */ }
    },
    holdIdle: (ms: number) => { idleHoldUntil = Date.now() + Math.max(0, ms); },
    armIdleWatchdog: startIdleWatchdog,
    idleZustand: () => ({ offeneFrage: openQuestion, antwortOffen: lastUserTxMs > lastModelAudioMs && toolPending === 0, ...(stummPending ? { sofort: true, antwortOffen: true, stummVersuch } : {}) }),
    unmuteInput: () => {
      inputMuted = false;
      logLatency("unmute", lc);
    },
    closeAfterDrain: () => {
      cihazDinleKapat();
      // Mikrofon ve soket hemen bırakılır (bu bağlantı artık hiçbir şey
      // ALMAMALI), ama çıkış context'i kuyruktaki ses bitene kadar yaşar —
      // devir anında Max'ın son yarım cümlesi kesilmez.
      idleWatchdogArmed = false;
      if (idleWatchdog) clearInterval(idleWatchdog);
      micProcessor?.disconnect();
      micSource?.disconnect();
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
      inputAudioContext.close().catch(() => {});
      const drainMs = playbackBacklogMs();
      setTimeout(
        () => {
          outputAudioContext.close().catch(() => {});
        },
        Math.min(drainMs + 250, 15_000),
      );
    },
    close: () => {
      cihazDinleKapat();
      idleWatchdogArmed = false;
      if (idleWatchdog) clearInterval(idleWatchdog);
      micProcessor?.disconnect();
      micSource?.disconnect();
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
      inputAudioContext.close().catch(() => {});
      outputAudioContext.close().catch(() => {});
    },
  };
}
