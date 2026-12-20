// Source: MAX-LEAN.md §L5 "Gemini Live oturum limitleri" — verbatim kod
// iskeletinin bu projenin gerçek tiplerine uyarlanmış hali.
//
// Bağlantı süresi limiti ~10dk, oturum (audio) süresi 15dk. Hedef seans 15dk
// olduğu için bu tam limitte — session relay opsiyonel değil, zorunlu.
// Kural: devir kullanıcıya HİÇ belli edilmez. Max "wo waren wir?" demez.
// Devir anında ses kesilirse deneme başarısız sayılır ve eski bağlantı korunur.
//
// Yan fayda (§L8 madde 1): devir aynı zamanda context'i sıfırlayarak Live
// API'nin kuadratik token birikimini kırıyor — maliyetin yarısı burada.
import type { NormalizedEvent, RealtimeProvider } from "@max/voice/provider";
import type { SessionStartResponse } from "@max/core/api";
import { connectRealtime, type RealtimeConnection } from "./webrtc-client";
import { logLatency } from "./latency-log";
import { carryoverAlt, carryoverKompakt, letzteMaxFragen } from "./relay-devir";
/** DALGA 5 (2026-12-13): carryover without MAX's earlier sentences word for word. false = old summarizeForCarryover. */
export const CARRYOVER_KOMPAKT = true;
import { getStoredLanguageMode, SPEECH_LANGUAGE_CODE } from "../language-mode";

const CONNECTION_BUDGET_MS = 8 * 60 * 1000; // 10 dk limitten önce devret
// Kök neden bulundu (2026-08-01, kullanıcı bildirdi — 11. dakikada ~1 dakika
// sessizlik): bu sabit, "yeni bağlantı 400ms içinde kesin açılmış olur"
// varsayımıyla yazılmıştı ama HİÇBİR doğrulama yoktu — eski bağlantı süre
// dolar dolmaz kapatılıyordu, yeni bağlantının WebSocket'i gerçekten açılıp
// Gemini "setupComplete" göndermiş olsun ya da olmasın. Yavaş bir ağ/API
// anında (ya da büyümüş sistem promptunun işlenme süresi uzadığında) bu,
// mikrofonun HİÇBİR bağlantıya bağlı olmadığı bir boşluk yaratıyordu —
// kullanıcı konuşuyordu ama hiçbir yere gitmiyordu. Dosyanın kendi başlık
// yorumu zaten "devir anında ses kesilirse deneme başarısız sayılır ve eski
// bağlantı korunur" diyordu ama kod bunu hiç UYGULAMIYORDU. Şimdi gerçekten
// uygulanıyor: bkz. relaySession() — READY_TIMEOUT_MS içinde yeni bağlantı
// setupComplete göndermezse devir iptal edilir, eski bağlantı korunur.
const READY_TIMEOUT_MS = 5000;
// Kök neden bulundu (2026-08-31, kullanıcı bildirdi — 10 dakikalık seansta
// "8. dakikada tam konuşurken bir anda cümle ortasında sustu, sonra kendini
// yeniden başlattı"): devir, yeni bağlantı hazır olur olmaz ESKİSİNİ ANINDA
// kapatıyordu — Max'ın o an söylemekte olduğu cümlenin ortasında. Üstelik
// yeni bağlantı devir olduğu için hiç tetikleyici turn almıyor (haklı
// olarak, bkz. webrtc-client.ts), yani kesilen cümleden sonra ORTAYA
// SESSİZLİK çıkıyordu — kullanıcının "sustu, sonra kendini yeniden
// başlattı" dediği şey tam olarak bu.
//
// Düzeltme: devir yalnız KONUŞMA SINIRINDA yapılır — Max'ın turu bitmiş ve
// çalınmayı bekleyen ses kuyruğu boşalmış olmalı. O ana kadar eski bağlantı
// çalışmaya devam eder. Bu bekleyiş sınırsız olamaz (Gemini'nin kendi ~10dk
// bağlantı limiti var, bütçe 8dk → ~2dk pay); bu süre dolarsa yine de
// devredilir ama eski bağlantı closeAfterDrain() ile kapatılır, yani
// kuyruktaki ses sonuna kadar çalar.
const BOUNDARY_MAX_WAIT_MS = 75_000;
const BOUNDARY_POLL_MS = 250;

export interface RelayContext {
  userId: string;
  sessionId: string;
  modelId: string;
  localStream: MediaStream;
  onEvent: (event: NormalizedEvent) => void;
  /** Devam eden düz metin transkript (relay'de özetlenip carryover'a girer). */
  getTranscriptSoFar: () => string;
  /** DALGA 1b · D5: carry MAX's last 3 questions into the first post-relay note as «schon gestellt». */
  relayFragen?: boolean;
  sessionStartUrl: string; // `${NEXT_PUBLIC_SUPABASE_URL}/functions/v1/session-start`
  /** 2026-10-09 — şema gösterimi devirde de çalışsın. */
  onShowVisual?: (id: string) => void;
  /** 2026-10-09 — ekran yönetimli Lernen devirde de çalışsın. */
  onPunktAbschliessen?: (args: { status?: string; letzte_antwort_ohne_korrektur_richtig?: boolean; hilfe_gebraucht?: boolean; stufe?: string; frage_id?: string[]; eigenes_beispiel?: boolean }) => Record<string, unknown> | Promise<Record<string, unknown>>;
  onFrageBewerten?: (args: { nr?: number; status?: string; grund?: string; interventionen?: number; eigenes_beispiel?: boolean; urteil_mit_schluss?: boolean }) => Record<string, unknown>;
  onMaterialAbrufen?: (begriff: string, teil?: number) => Promise<string>;
  onZeitStarten?: (args: { phase?: string; minuten?: number }) => Record<string, unknown>;
  onSitzungAbschliessen?: (args: { zusammenfassung?: string }) => Record<string, unknown> | Promise<Record<string, unknown>>; // 2026-11-20: may await the simulation Prüfer
  compressHistory?: boolean;
  /** 2026-10-17 — ücretsiz kota bu oturumda doldu mu (true → devir ücretli anahtarla). */
  keyTierWunsch?: () => "free" | "free2" | "free3" | "free4" | "paid";
  compressionTokens?: { trigger: number; target: number };
  onRecherche?: (frage: string) => Promise<string>;
  onPromptTokens?: (n: number) => void;
  /** 2026-10-17 — yeni bağlantının anahtar katmanı (ekran sonraki kota olayında buna bakar). */
  onKeyTier?: (tier: "free" | "free2" | "free3" | "free4" | "paid") => void;
  liveModel?: string;
  /** 2026-10-20 — EN/FR: Regie notlarına sınav dilinde hatırlatma (webrtc-client regieSuffix). */
  regieSuffix?: string;
  /** 2026-10-20 — sınav dersi kodu (devirde giriş dökümü ipucu). */
  examFach?: string | null;
  /** 2026-10-23 — sessizlik eşiği (Lernen 1200, diğer sınav kipleri 2200) ve uzun cevap kipi; ilk bağlantıyla aynı. */
  silenceMs?: number;
  longPhase?: () => boolean;
  /** 2026-11-20 — long-phase hold dropped MAX's turn (see webrtc-client onHoldVerworfen). */
  onHoldVerworfen?: (turnEnde?: boolean) => void;
  /** 2026-12-02 — model silent on an open socket (stumm-karar.ts); carried to the new connection so a second stall is caught too. */
  onStumm?: (info: { versuch: number }) => void;
  onStummHinweis?: (aktiv: boolean) => void;
  onNachfrage?: (aktiv: boolean) => void;
  stummTest?: boolean;
}

function summarizeForCarryover(transcript: string): string {
  // Basit özet: son ~8000 karakteri taşı. LLM tabanlı özetleme Faz 2'nin
  // context-trimming çalışmasıyla birleştirilebilir (§17.2 madde 2).
  //
  // Kök neden bulundu (2026-08-01, kullanıcı bildirdi): sohbet ortasında
  // sorulan bir soru birkaç dakika sonra TEKRAR soruldu — cevap zaten
  // verilmişti. Önceki sınır 2000 karakterdi; ortalama konuşma hızında
  // (~150 kelime/dk, iki taraf) bu yalnızca CONNECTION_BUDGET_MS'in
  // (8 dk) son ~1 dakikasını kapsıyordu — devrin hemen öncesindeki
  // 7 dakikalık konuşmanın TAMAMI carryover'dan düşüyordu, yeni bağlantı
  // o kısımda konuşulanları (dolayısıyla zaten cevaplanmış soruları) hiç
  // görmüyordu. 8000 karakter ~8 dakikalık segmentin tamamına daha yakın
  // bir kapsam sağlıyor (kaba tahmin, LLM özetleme kadar güvenilir değil
  // ama mevcut "son N karakter" yaklaşımıyla aynı basitlikte, sadece
  // isabetli boyutta).
  /* TEKRAR OYNATMA (2026-10-21, 620c7cb2 + 005a169a): «Max: … / Suat: …» satırları talimata «mach GENAU da weiter» ile girince
     model senaryoyu SIRAYLA yeniden oynuyordu (L36=L8, L38=L10, L41=L13 … — Suat'ın cevapları yeni, MAX'ınkiler kelimesi
     kelimesine eski). Satırlar «schon gesagt» diye etiketlenir; Bildschirm satırları kısa kalır. */
  return carryoverAlt(transcript); // the same lines, moved to relay-devir.ts so the tests can replay it (DALGA 5)
}

async function openContinuationConnection(
  provider: RealtimeProvider,
  ctx: RelayContext,
): Promise<RealtimeConnection | null> {
  try {
    const res = await fetch(ctx.sessionStartUrl, {
      method: "POST",
      // Supabase Edge Functions JWT ister (gateway seviyesinde) — bkz.
      // call/page.tsx SUPABASE_FN_HEADERS notu.
      headers: {
        "content-type": "application/json",
        Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""}`,
      },
      body: JSON.stringify({
        userId: ctx.userId,
        sessionId: ctx.sessionId,
        // DALGA 5 (900321ea): MAX's earlier sentences never travel word for word — the model replayed them (relay-devir.ts §5)
        continuation: { carryoverText: CARRYOVER_KOMPAKT ? carryoverKompakt(ctx.getTranscriptSoFar()) : summarizeForCarryover(ctx.getTranscriptSoFar()) },
        languageMode: getStoredLanguageMode(), // devir sırasında da tercih korunsun
        ...(ctx.liveModel ? { liveModel: ctx.liveModel } : {}),
        ...(ctx.keyTierWunsch ? { keyTier: ctx.keyTierWunsch() } : {}),
      }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as SessionStartResponse;
    if (body.provider !== "gemini-live" || !body.token) return null;
    ctx.onKeyTier?.(body.keyTier ?? "paid");

    return await connectRealtime({
      provider,
      credentials: { token: body.token, expiresAt: body.expiresAt ?? "" },
      modelId: body.modelId ?? ctx.modelId,
      systemPrompt: body.systemPrompt,
      localStream: ctx.localStream,
      onEvent: ctx.onEvent,
      isContinuation: true,
      voiceName: body.voiceId,
      // 2026-10-21 (620c7cb2): susma eşiği devirde kayboluyordu (varsayılan ~0,8 sn) → MAX cevabın ortasında söze giriyordu.
      silenceDurationMs: ctx.silenceMs ?? (ctx.examFach ? 2200 : undefined),
      longPhase: ctx.longPhase,
      onHoldVerworfen: ctx.onHoldVerworfen,
      onStumm: ctx.onStumm,
      onStummHinweis: ctx.onStummHinweis,
      onNachfrage: ctx.onNachfrage,
      stummTest: ctx.stummTest,
      // languageMode devirde zaten korunuyor (yukarıdaki body), ama sesin
      // TELAFFUZ dili ayrı bir alan — burada verilmezse devirden sonra
      // Fransızca cümleler Almanca fonetiğe dönüyordu (2026-09-04).
      languageCode: body.speechLanguageCode ?? SPEECH_LANGUAGE_CODE[getStoredLanguageMode()],
      googleSearch: body.googleSearch,
      ...(ctx.examFach && ctx.examFach !== "englisch" && ctx.examFach !== "franzoesisch"
        ? { transcriptionLanguageCodes: ["de-DE"], transcriptionVocabulary: (body.captionTerms ?? []).map((t) => t.terim).slice(0, 100) }
        : !ctx.examFach && (getStoredLanguageMode() === "de-CH" || getStoredLanguageMode() === "de-DE") ? { transcriptionLanguageCodes: ["de-DE"] } : {}),
      visuals: body.visuals,
      onShowVisual: ctx.onShowVisual,
      onPunktAbschliessen: body.lernplan?.length ? ctx.onPunktAbschliessen : undefined,
      onFrageBewerten: body.lernplan?.length ? undefined : ctx.onFrageBewerten,
      onMaterialAbrufen: ctx.onMaterialAbrufen,
      onRecherche: body.recherche ? ctx.onRecherche : undefined,
      onZeitStarten: ctx.onZeitStarten,
      onSitzungAbschliessen: ctx.onSitzungAbschliessen,
      compressHistory: ctx.compressHistory,
      keyTier: body.keyTier ?? "paid",
      compressionTokens: ctx.compressionTokens,
      onPromptTokens: ctx.onPromptTokens,
      regieSuffix: ctx.regieSuffix,
    });
  } catch {
    return null;
  }
}

/**
 * Sessiz oturum devri. Devir başarısız olursa (yeni bağlantı açılamazsa ya
 * da devir anında ses kesilirse) eski bağlantı korunur — §L5 kuralı.
 *
 * Eski bağlantı yalnız YENİ bağlantının GERÇEKTEN hazır olduğu (Gemini
 * "setupComplete" göndermiş) doğrulandıktan SONRA kapatılıyor — READY_
 * TIMEOUT_MS içinde hazır olmazsa devir iptal edilir, yarım kalan yeni
 * bağlantı kapatılır, eski bağlantı hiç dokunulmadan korunur.
 */
export async function relaySession(
  provider: RealtimeProvider,
  current: RealtimeConnection,
  ctx: RelayContext,
  /** Gemini "goAway" gönderdiğinde devir ACİLDİR — bağlantı birazdan
   *  kapanıyor, cümle sınırını dakikalarca bekleyemeyiz. Çağıran taraf
   *  o durumda çok daha kısa bir sınır veriyor. */
  boundaryMaxWaitMs: number = BOUNDARY_MAX_WAIT_MS,
): Promise<RealtimeConnection> {
  // latency-log: devir olaylarında c = -1 (sayfa düzeyi; bağlantı kendi olaylarını kendi sırasıyla yazar).
  logLatency("relay_start", -1, current.isSpeaking() ? "max_speaking" : "max_silent");
  const next = await openContinuationConnection(provider, ctx);
  if (!next) { logLatency("relay_fail", -1, "open"); return current; } // devir başarısız, eski bağlantı korunur

  const becameReady = await Promise.race([
    next.ready.then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), READY_TIMEOUT_MS)),
  ]);
  if (!becameReady) {
    logLatency("relay_fail", -1, "ready_timeout");
    next.close(); // yarım kalan bağlantıyı bırakma, kapat
    return current; // devir başarısız, eski bağlantı korunur
  }

  logLatency("relay_ready", -1);
  // Konuşma sınırını bekle — Max cümlenin ortasındaysa devretme.
  const boundaryDeadline = Date.now() + boundaryMaxWaitMs;
  // 2026-10-23: isBusy — Suat'ın cevabı beklenirken de devretme (eski bağlantı kapanınca cevap kayboluyordu).
  while (current.isBusy() && Date.now() < boundaryDeadline) {
    await new Promise((resolve) => setTimeout(resolve, BOUNDARY_POLL_MS));
  }

  // Eski bağlantı sesi kuyruktaysa sonuna kadar çalsın; soket/mikrofon
  // hemen bırakılır, yani bundan sonra konuşulan her şey YENİ bağlantıya
  // gider — iki bağlantı aynı anda cevap üretmez.
  logLatency("relay_switch", -1);
  // 2026-11-24 (79c5e4d8): the old connection's watchdog state goes to the new one — read it BEFORE the old one is released.
  const idleZustand0 = current.idleZustand?.();
  const idleZustand = idleZustand0 && ctx.relayFragen ? { ...idleZustand0, letzteFragen: letzteMaxFragen(ctx.getTranscriptSoFar(), 3) } : idleZustand0;
  current.closeAfterDrain();
  // Mikrofon artık YENİ bağlantıya akıyor (devir sınırını beklerken sessizdi,
  // yoksa iki bağlantı aynı anda cevap üretirdi).
  next.unmuteInput();
  // Artık gözcü yeni bağlantıda: sessizlik olursa Max kendiliğinden devam
  // eder (devirden sonraki ölü sessizliğin çaresi).
  next.armIdleWatchdog(idleZustand ?? { offeneFrage: false, antwortOffen: false });
  return next;
}

/** call/page.tsx'te CONNECTION_BUDGET_MS dolduğunda relaySession() tetiklenir. */
export { CONNECTION_BUDGET_MS };
