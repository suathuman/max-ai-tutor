// NATIVE.md §3.4 (iOS ses oturumu) + §3.6 (kesinti yönetimi) — ikisi de
// `react-native-audio-api`'nin AYNI `AudioManager` singleton'ından
// geliyor, o yüzden tek dosyada. `mode: .voiceChat` ZORUNLU (§3.4'ün
// kendi uyarısı: "Olmadan Max kendi sesini duyuyor ve kendini kesiyor —
// bu, native'e geçerken en sık yapılan hata").
//
// ⚠ Cihazda TEST EDİLMEDİ — yalnız gerçek yüklü paketin tip tanımlarına
// (node_modules/react-native-audio-api/lib/typescript/system/types.d.ts)
// karşı doğru yazıldığı doğrulandı.
import { AudioManager } from "react-native-audio-api";

// Bu iki tip react-native-audio-api'nin paket kökünden export EDİLMİYOR
// (yalnız iç `events/types.d.ts`'te var) — gerçek şekline birebir göre
// burada elle tanımlandı.
export interface InterruptionEvent {
  type: "began" | "ended";
  shouldResume: boolean;
}
export interface RouteChangeEvent {
  reason: "Unknown" | "Override" | "CategoryChange" | "WakeFromSleep" | "NewDeviceAvailable" | "OldDeviceUnavailable" | "ConfigurationChange" | "NoSuitableRouteForCategory";
}

export async function configureVoiceSession(): Promise<void> {
  // NATIVE.md §3.4 — Swift karşılığı:
  //   setCategory(.playAndRecord, mode: .voiceChat,
  //     options: [.defaultToSpeaker, .allowBluetooth, .allowBluetoothA2DP, .duckOthers])
  AudioManager.setAudioSessionOptions({
    iosCategory: "playAndRecord",
    iosMode: "voiceChat", // ZORUNLU — donanımsal echo cancellation bunsuz açılmıyor
    iosOptions: ["defaultToSpeaker", "allowBluetoothHFP", "allowBluetoothA2DP", "duckOthers"],
  });
  await AudioManager.setAudioSessionActivity(true);
  // ⚠ Android tarafı DOĞRULANAMADI: kütüphanenin Android native kaynağında
  // (android/src) `MODE_IN_COMMUNICATION`/`AcousticEchoCanceler`/
  // `NoiseSuppressor` için grep yapıldı, HİÇBİR eşleşme çıkmadı — yani
  // NATIVE.md §3.4'ün Android snippet'indeki (audioManager.mode =
  // MODE_IN_COMMUNICATION + AEC/NS create) davranışın bu kütüphane
  // tarafından otomatik sağlandığı İDDİA EDİLEMEZ, uydurulmadı. Gerçek
  // cihazda (Android) Max'ın kendi sesini duyup duymadığı AYRICA test
  // edilmeli — sorun çıkarsa `expo-build-properties`/native bir modülle
  // elle `AudioManager.MODE_IN_COMMUNICATION` ayarlamak gerekebilir.
}

export function deactivateVoiceSession(): Promise<void> {
  return AudioManager.setAudioSessionActivity(false);
}

// NATIVE.md §3.6 — kesinti senaryoları (telefon, Siri, alarm, başka
// uygulama). Burada yalnız ham olay aboneliği sağlanıyor; "seansı
// duraklat / devam et" orkestrasyonu HAFTA 3'te gerçek /call ekranıyla
// birlikte kurulacak (bkz. NATIVE.md §3.6 tablosu — kulaklık çıkarma,
// Bluetooth kopması gibi ayrımlar UI state'ine bağlı).
export function onInterruption(cb: (event: InterruptionEvent) => void): () => void {
  const subscription = AudioManager.addSystemEventListener("interruption", cb);
  return () => subscription.remove();
}

export function onRouteChange(cb: (event: RouteChangeEvent) => void): () => void {
  const subscription = AudioManager.addSystemEventListener("routeChange", cb);
  return () => subscription.remove();
}
