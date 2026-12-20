// Source: MAX-LEAN.md §L10 "Tier 0 zinciri — fallback implementasyonu".
// Client-side orchestration: webkitSpeechRecognition -> POST
// /api/voice/chained-llm (key sunucuda kalır, Örtük karar 3) ->
// SpeechSynthesisUtterance cümle cümle -> kullanıcı konuşmaya başlarsa
// cancel() ile sahte barge-in.
//
// Bilinen sınırlar — dokümante edildi, çözülmeye çalışılmadı (§L10 kuralı):
// gecikme 1.2-2.5s; SpeechSynthesis sesleri OS'a bağlı; iOS Safari'de
// webkitSpeechRecognition bağlantı koparsa sessizce durur (onend'de
// yeniden başlatılıyor); gerçek barge-in yok, cancel() ile taklit;
// kelime bazlı ts vermiyor (analiz için kullanılamaz, o Groq/Whisper'dan geçer).

import type { NormalizedEvent } from "@max/voice/provider";

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: any) => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: any) => void) | null;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as unknown as {
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    SpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.webkitSpeechRecognition ?? w.SpeechRecognition ?? null;
}

export interface Tier0ChainHandle {
  stop: () => void;
  /** MAX-GELISTIRME.md — "Görüşmeyi duraklat" düğmesi. SpeechSynthesis'in
   * kendi pause()/resume()'u tam olarak o kelimede donduruyor/devam
   * ettiriyor; recognition da durdurulup (Gemini yoluyla aynı mantık)
   * mikrofonun paused iken hiçbir şey göndermemesi sağlanıyor. */
  pause: () => void;
  resume: () => void;
}

export function startTier0Chain(opts: {
  userId: string;
  sessionId: string;
  systemPromptCached: string;
  systemPromptDynamic: string;
  onEvent: (event: NormalizedEvent) => void;
}): Tier0ChainHandle {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    opts.onEvent({
      t: "error",
      code: "no_speech_recognition",
      message: "webkitSpeechRecognition not available in this browser",
      ts: Date.now(),
    });
    return { stop: () => {}, pause: () => {}, resume: () => {} };
  }

  let stopped = false;
  let paused = false;
  let currentUtterance: SpeechSynthesisUtterance | null = null;

  const recognition = new Ctor();
  recognition.lang = "de-DE";
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (ev: any) => {
    const result = ev.results[ev.results.length - 1];
    const text = result[0]?.transcript ?? "";
    if (!result.isFinal) {
      opts.onEvent({ t: "user_transcript_delta", text, ts: Date.now() });
      return;
    }
    opts.onEvent({ t: "user_transcript_final", text, ts: Date.now() });

    // Kullanıcı konuşurken Max'ın önceki cümlesi çalıyorsa kes — sahte barge-in.
    if (currentUtterance) {
      speechSynthesis.cancel();
      opts.onEvent({ t: "barge_in", ts: Date.now() });
    }

    void handleUserUtterance(text);
  };

  recognition.onerror = (ev: any) => {
    opts.onEvent({ t: "error", code: "speech_recognition", message: String(ev?.error ?? "unknown"), ts: Date.now() });
  };

  // iOS Safari'de bağlantı koparsa webkitSpeechRecognition sessizce durur —
  // onend'de yeniden başlat (§L10 bilinen sınır, çözülmeye çalışılmıyor).
  // Duraklatılmışken YENİDEN BAŞLATMA — resume() zaten kendi start()'ını
  // çağıracak, aksi halde pause() sırasındaki bilinçli recognition.stop()
  // hemen kendini iptal ederdi.
  recognition.onend = () => {
    if (!stopped && !paused) recognition.start();
  };

  async function handleUserUtterance(userText: string) {
    opts.onEvent({ t: "assistant_speech_start", ts: Date.now() });
    try {
      const res = await fetch("/api/voice/chained-llm", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          userId: opts.userId,
          sessionId: opts.sessionId,
          systemPromptCached: opts.systemPromptCached,
          systemPromptDynamic: opts.systemPromptDynamic,
          userText,
        }),
      });
      if (!res.ok) throw new Error(`chained-llm failed: ${res.status}`);
      const { text } = (await res.json()) as { text: string };

      speakSentenceBySentence(text);
    } catch (err) {
      opts.onEvent({ t: "error", code: "chained_llm", message: String(err), ts: Date.now() });
    }
  }

  // Kullanıcı bildirdi (2026-08-01): altyazı sesle aynı hızda değil, "çok
  // hızlı geliyor" — aynı kök sebep webrtc-client.ts'te de bulundu. Burada
  // tüm metin `speakSentenceBySentence` başlamadan ÖNCE tek seferde
  // `assistant_transcript_final` ile gönderiliyordu, halbuki
  // SpeechSynthesis cümleleri TEK TEK, arka arkaya (her biri saniyeler
  // sürebilir) okuyor. Düzeltme: transcript event'i artık her cümle için
  // AYRI AYRI, o cümlenin `speechSynthesis.speak()`'i tam çağrıldığı anda
  // (yani gerçekten okunmaya başladığı anda) gönderiliyor — tüm metin
  // yerine yalnız o cümle (call/page.tsx zaten her event.text'i "şu an
  // ekranda görünen" olarak REPLACE ediyor, biriktirmiyor).
  function speakSentenceBySentence(text: string) {
    const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
    let i = 0;
    function speakNext() {
      if (stopped || i >= sentences.length) {
        currentUtterance = null;
        opts.onEvent({ t: "assistant_speech_end", ts: Date.now() });
        return;
      }
      const sentence = sentences[i];
      i += 1;
      opts.onEvent({ t: "assistant_transcript_final", text: sentence, ts: Date.now() });
      const utterance = new SpeechSynthesisUtterance(sentence);
      utterance.lang = "de-DE";
      currentUtterance = utterance;
      utterance.onend = speakNext;
      speechSynthesis.speak(utterance);
    }
    speakNext();
  }

  recognition.start();
  // 2026-10-20 (465144a8): ekonomik modda MAX hiç konuşmuyordu — zincir kullanıcının ilk cümlesini bekliyordu. Live'daki
  // «beginne jetzt» tetikleyicisinin karşılığı: ilk tur MAX'tan.
  void handleUserUtterance("(Regie-Notiz, kein Gesprächsbeitrag: beginne jetzt das Gespräch.)");

  return {
    stop: () => {
      stopped = true;
      recognition.stop();
      speechSynthesis.cancel();
    },
    pause: () => {
      if (paused) return;
      paused = true;
      speechSynthesis.pause(); // tam o kelimede donar, cancel() değil
      recognition.stop(); // mikrofon paused iken hiçbir şey göndermesin
    },
    resume: () => {
      if (!paused) return;
      paused = false;
      speechSynthesis.resume(); // donduğu yerden devam
      recognition.start();
    },
  };
}
