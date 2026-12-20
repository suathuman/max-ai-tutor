// NATIVE.md §1.3/§6 — Expo Router kök layout. Şimdilik minimal: tema/tab
// demo iskeleti kaldırıldı, Shell mantığı (chrome/stage/dock, §5.5)
// HAFTA 3'te gerçek ekranlarla birlikte kurulacak.
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
