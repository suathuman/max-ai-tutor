// NATIVE.md §6 — 2. taşınan ekran (ana ekran). Web'in `(main)/page.tsx`
// tasarım diliyle aynı: %100 Almanca (daldırma tasarımı, §5.5), tek
// büyük CTA ile /call'a gider.
//
// ⚠ Cihazda test EDİLMEDİ. Rapor/istatistik gösterimi (dünkü seans
// özeti, "Bericht von gestern" vb.) BU TURDA YAPILMADI — web'in gerçek
// veri sorgusu (Drizzle + Next.js server component) native'de bir API
// route'una ihtiyaç duyuyor, henüz yok (bkz. DESIGN-NOTES.md HAFTA 5
// girişi). Şimdilik yalnız CTA ve statik başlık.
import { View, Text, StyleSheet } from "react-native";
import { useRouter } from "expo-router";
import { color, space, type as typeScale } from "@max/core/design";

export default function HomeScreen() {
  const router = useRouter();

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <Text style={styles.headerText}>Max</Text>
      </View>

      <View style={styles.hero}>
        <Text style={styles.tagline}>Sprich jeden Tag ein paar Minuten.</Text>
        <Text style={styles.taglineSub}>Kein Grammatikunterricht, keine Korrekturen — einfach ein natürliches Gespräch.</Text>
      </View>

      <View style={styles.dock}>
        <Text style={styles.cta} onPress={() => router.push("/call")} accessibilityRole="button">
          LOS QUATSCHEN
        </Text>
        <Text style={styles.ctaSub}>NUR 5 MINUTEN</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.backdrop, justifyContent: "space-between" },
  top: { padding: space.s6, paddingTop: space.s12 },
  headerText: { fontSize: typeScale.label, color: color.inkMuted },
  hero: { flex: 1, justifyContent: "center", paddingHorizontal: space.s8, gap: space.s3 },
  tagline: { fontSize: typeScale.body, color: color.ink, lineHeight: typeScale.body * 1.35 },
  taglineSub: { fontSize: typeScale.label, color: color.inkMuted, lineHeight: typeScale.label * 1.35 },
  dock: { padding: space.s8, alignItems: "center", gap: space.s2 },
  cta: {
    fontSize: typeScale.title,
    color: color.surface,
    backgroundColor: color.max,
    paddingVertical: space.s4,
    paddingHorizontal: space.s8,
    borderRadius: 12,
    overflow: "hidden",
    textAlign: "center",
  },
  ctaSub: { fontSize: typeScale.micro, color: color.inkMuted, letterSpacing: 1 },
});
