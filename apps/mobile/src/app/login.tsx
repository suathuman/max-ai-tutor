// NATIVE.md §7.1/§7.2 — OTP akışı (magic link DEĞİL — "bağlam hiç
// değişmiyor, şifre yok", kullanıcı e-postayı başka cihazda açsa bile
// kodu girebiliyor).
//
// ⚠ Cihazda test EDİLMEDİ. Ayrıca ⚠ Resend/SMTP kurulmadıkça (§7.3 —
// Supabase'in yerleşik SMTP'si saatte 4 e-posta, kabul edilemez) bu
// ekran GERÇEKTE e-posta göndermeyecek/çok yavaş gönderecek — bu,
// yalnız kod tarafıyla çözülemeyen, kullanıcının kendi Resend hesabı
// açmasını gerektiren bir önkoşul (bkz. DESIGN-NOTES.md).
import { useState } from "react";
import { View, Text, TextInput, StyleSheet, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { color, space, type as typeScale } from "@max/core/design";
import { supabase } from "../lib/supabase";

type Step = "email" | "code";

export default function LoginScreen() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setStep("code");
  }

  async function verifyCode() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.replace("/");
  }

  return (
    <View style={styles.container}>
      {step === "email" ? (
        <>
          <Text style={styles.title}>Anmelden (Giriş yap)</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="E-Mail"
            placeholderTextColor={color.inkFaint}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Text style={styles.button} onPress={busy ? undefined : sendCode} accessibilityRole="button">
            {busy ? <ActivityIndicator color={color.ink} /> : "Code senden (Kod gönder)"}
          </Text>
        </>
      ) : (
        <>
          <Text style={styles.title}>Code eingeben (Kodu gir)</Text>
          <Text style={styles.subtitle}>An {email} gesendet. (E-postana gönderildi.)</Text>
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={setCode}
            placeholder="123456"
            placeholderTextColor={color.inkFaint}
            keyboardType="number-pad"
            maxLength={6}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Text style={styles.button} onPress={busy ? undefined : verifyCode} accessibilityRole="button">
            {busy ? <ActivityIndicator color={color.ink} /> : "Bestätigen (Onayla)"}
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.backdrop, justifyContent: "center", padding: space.s8, gap: space.s4 },
  title: { fontSize: typeScale.title, color: color.ink },
  subtitle: { fontSize: typeScale.label, color: color.inkMuted },
  input: {
    borderWidth: 1,
    borderColor: color.hairline,
    borderRadius: 8,
    padding: space.s4,
    fontSize: typeScale.body,
    color: color.ink,
    backgroundColor: color.surface,
  },
  error: { color: color.sever, fontSize: typeScale.label },
  button: {
    textAlign: "center",
    fontSize: typeScale.label,
    color: color.surface,
    backgroundColor: color.ink,
    padding: space.s4,
    borderRadius: 8,
    overflow: "hidden",
  },
});
