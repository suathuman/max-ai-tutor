// NATIVE.md §6 — 1. taşınan ekran ("en az öğe, en çok kullanılan, ses
// hattı burada kanıtlanıyor"). Web'in `/call`'ıyla aynı sorumluluklar:
// bağlan → mikrofonu aç → Max'ı dinle → "AUFLEGEN" ile kapat.
//
// ⚠ Cihazda test EDİLMEDİ. Gerçek kullanıcı/oturum/model bilgisi env'den
// (EXPO_PUBLIC_*) okunuyor — auth henüz yok (HAFTA 4'ün işi), web'in
// `NEXT_PUBLIC_MAX_USER_ID` desenindeki AYNI geçici tek-kullanıcı modeli.
import { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import * as KeepAwake from "expo-keep-awake";
import { color, space, type as typeScale } from "@max/core/design";
import { callStateReducer, type CallState } from "@max/core/voice";
import { fmtDuration } from "@max/core/util";
import { Trace } from "../components/Trace";
import { connectRealtimeNative, type NativeRealtimeConnection, type AudioAmplitudeHandles } from "../voice/connect-realtime";
import { onInterruption, onRouteChange } from "../voice/audio-session";

const SESSION_START_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/session-start`;
const USER_ID = process.env.EXPO_PUBLIC_MAX_USER_ID ?? "";
const MODEL_ID = process.env.EXPO_PUBLIC_GEMINI_MODEL_ID ?? "gemini-2.5-flash-native-audio-preview-09-2025";

function randomSessionId(): string {
  // expo-crypto olmadan, yalnız benzersizliği yeten basit bir üretici —
  // gerçek UUID gerekiyorsa HAFTA 4'te expo-crypto eklenir.
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function CallScreen() {
  const router = useRouter();
  const [callState, setCallState] = useState<CallState>("idle");
  const [elapsedSec, setElapsedSec] = useState(0);
  const connectionRef = useRef<NativeRealtimeConnection | null>(null);
  const audioHandlesRef = useRef<AudioAmplitudeHandles | null>(null);
  const [, forceRerender] = useState(0); // Trace'e audioHandles hazır olunca geçmek için
  const [interrupted, setInterrupted] = useState(false);

  function dispatch(event: Parameters<typeof callStateReducer>[1]) {
    setCallState((prev) => callStateReducer(prev, event));
  }

  useEffect(() => {
    KeepAwake.activateKeepAwakeAsync("max-call");
    dispatch({ type: "START" });

    let cancelled = false;
    (async () => {
      dispatch({ type: "PERMISSION_GRANTED" }); // izin gerçek capture.start() içinde isteniyor
      try {
        const conn = await connectRealtimeNative({
          sessionStartUrl: SESSION_START_URL,
          userId: USER_ID,
          sessionId: randomSessionId(),
          modelId: MODEL_ID,
          onEvent: () => {
            // NATIVE.md §6'nın kapsamı bu ekranda yalnız ses hattı — altyazı/
            // transkript gösterimi HAFTA 5'te (raporlar ekranlarıyla birlikte).
          },
          onAudioReady: (handles) => {
            audioHandlesRef.current = handles;
            handles.capture.startFileRecording(); // §3.9 — aynı akıştan kayıt
            forceRerender((n) => n + 1);
          },
        });
        if (cancelled) {
          conn.close();
          return;
        }
        connectionRef.current = conn;
        await conn.ready;
        if (!cancelled) dispatch({ type: "CONNECTED" });
      } catch (err) {
        console.error("connectRealtimeNative failed", err);
        if (!cancelled) dispatch({ type: "PROVIDER_ERROR" });
      }
    })();

    // NATIVE.md §3.6 — kesinti (telefon/Siri/alarm/başka uygulama):
    // began → duraklat, ended (shouldResume) → devam. §3.7 — kulaklık
    // çıkarılınca DURAKLA (hoparlörden devam etme, kullanıcı toplu
    // taşımada olabilir). Diğer yönlendirme değişiklikleri (§3.7:
    // "sessizce geç") burada bildirim ÜRETMİYOR.
    const unsubInterruption = onInterruption((event) => {
      if (event.type === "began") {
        connectionRef.current?.pause();
        setInterrupted(true);
      } else if (event.type === "ended") {
        setInterrupted(false);
        if (event.shouldResume) connectionRef.current?.resume();
      }
    });
    // ⚠ Dürüst sınır: `OldDeviceUnavailable` "kulaklık çıkarıldı" DIŞINDA
    // başka nedenlerle de tetiklenebilir (ör. Bluetooth aracı koptu) —
    // routeChange olayının kendisi ayrım sağlamıyor, cihazda ayrıca
    // doğrulanmalı.
    const unsubRoute = onRouteChange((event) => {
      if (event.reason === "OldDeviceUnavailable") {
        connectionRef.current?.pause();
        setInterrupted(true);
      }
    });

    return () => {
      cancelled = true;
      audioHandlesRef.current?.capture.stopFileRecording();
      connectionRef.current?.close();
      KeepAwake.deactivateKeepAwake("max-call");
      unsubInterruption();
      unsubRoute();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (callState !== "live") return;
    const interval = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [callState]);

  function hangup() {
    audioHandlesRef.current?.capture.stopFileRecording();
    connectionRef.current?.close();
    dispatch({ type: "USER_HANGUP" });
    router.back();
  }

  const isConnecting = callState === "connecting" || callState === "requesting_permission";

  return (
    <View style={styles.container}>
      <View style={styles.chrome}>
        {!isConnecting && (
          <>
            <Text style={[styles.mono, styles.elapsed]}>{fmtDuration(elapsedSec)}</Text>
            <Text style={styles.badge}>CH</Text>
          </>
        )}
      </View>

      <View style={styles.stage}>
        {callState === "live" && (
          <Trace
            mode="live"
            youAmplitude={audioHandlesRef.current?.capture ?? null}
            maxAmplitude={audioHandlesRef.current?.playback ?? null}
          />
        )}
        {isConnecting && <Text style={styles.connectingText}>Verbindet… (Bağlanıyor…)</Text>}
        {callState === "error_session" && <Text style={styles.errorText}>Fehler (Hata)</Text>}
        {interrupted && <Text style={styles.connectingText}>Unterbrochen. (Kesintiye uğradı.)</Text>}
      </View>

      <View style={styles.dock}>
        <Text style={styles.hangupButton} onPress={hangup} accessibilityRole="button">
          AUFLEGEN (Kapat)
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.backdrop, justifyContent: "space-between" },
  chrome: { flexDirection: "row", justifyContent: "space-between", padding: space.s6, paddingTop: space.s12 },
  mono: { fontVariant: ["tabular-nums"] },
  elapsed: { fontSize: typeScale.label, color: color.inkMuted },
  badge: { fontSize: typeScale.label, color: color.inkMuted },
  stage: { flex: 1, justifyContent: "center", paddingHorizontal: space.s6 },
  connectingText: { textAlign: "center", fontSize: typeScale.body, color: color.inkMuted },
  errorText: { textAlign: "center", fontSize: typeScale.body, color: color.sever },
  dock: { padding: space.s8, alignItems: "center" },
  hangupButton: {
    fontSize: typeScale.label,
    color: color.sever,
    padding: space.s4,
    borderWidth: 1,
    borderColor: color.sever,
    borderRadius: 8,
    overflow: "hidden",
  },
});
