"use client";
// MAX-GELISTIRME.md §5.9 /onboarding — dört adım, atlanamaz ama kısa.
// Kasıtlı olarak ana ekrana otomatik yönlendirme YOK (kurulum bittiğinde
// buraya girmek isteğe bağlı) — mevcut kullanıcıyı kilitleme riski almadan
// ekranı hazır bulunduruyoruz.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Trace } from "../../components/Trace/Trace";
import { Button } from "../../components/Button/Button";
import { getUserAudioStream } from "../../lib/voice/recorder";
import { TargetLanguageSelect } from "./target-language-select";
import { NativeLanguageSelect } from "./native-language-select";

// SPRACHEN.md §7 (2026-08-04) — 4 → 6 adım: mikrofon izninden sonra
// öğrenilen dil (4) ve ana dil (5) seçimi eklendi, eski "bitiş" adımı
// 6'ya kaydı.
type Step = 1 | 2 | 3 | 4 | 5 | 6;

function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(1);
  const [micState, setMicState] = useState<"idle" | "requesting" | "granted" | "denied">("idle");
  const [showAddHome, setShowAddHome] = useState(false);
  const [targetLanguage, setTargetLanguage] = useState("de");
  const [nativeLanguage, setNativeLanguage] = useState<string | null>(null);

  useEffect(() => {
    setShowAddHome(isIosSafari());
  }, []);

  async function requestMic() {
    setMicState("requesting");
    try {
      const stream = await getUserAudioStream();
      stream.getTracks().forEach((t) => t.stop()); // izin testi, hemen bırak
      setMicState("granted");
      setStep(4);
    } catch {
      setMicState("denied");
    }
  }

  // SPRACHEN.md §5 — seçimler tek PATCH ile yazılır, adım 5'ten 6'ya
  // geçerken (native dil seçildikten hemen sonra). Ağ hatası olsa bile
  // akış durmaz — /settings'ten sonra da düzeltilebilir (§0'ın "hiçbir
  // şey kilitlemez" ilkesi).
  async function saveLanguages(native: string) {
    try {
      await fetch("/api/settings/language", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetLanguage, nativeLanguage: native }),
      });
    } catch {
      // sessiz — kritik değil, /settings'ten sonradan düzeltilebilir
    }
  }

  function finish() {
    router.push("/");
  }

  return (
    <main className="ob safe-b safe-x">
      {step === 1 && (
        <div className="ob__step">
          <div className="ob__trace">
            <Trace mode="idle" />
          </div>
          <p className="ob__text">
            Du wirst jeden Tag mit Max Deutsch sprechen. Kein Unterricht, ein Gespräch. Am Ende jeder Sitzung
            siehst du, wie weit du gekommen bist.
            <br />
            <em>
              (Max&apos;la her gün Almanca konuşacaksın. Ders değil, sohbet. Seans sonunda ne kadar ilerlediğini
              görürsün.)
            </em>
          </p>
          <Button onClick={() => setStep(2)}>WEITER (İLERİ)</Button>
        </div>
      )}

      {step === 2 && (
        <div className="ob__step">
          <h1 className="label ob__title">AUFNAHME UND DATENSCHUTZ (Kayıt ve Gizlilik)</h1>
          <p className="ob__text">
            Deine Gespräche werden aufgezeichnet und analysiert. Das Transkript wird dauerhaft gespeichert. Du
            kannst in den Einstellungen alles löschen — das Gedächtnis einzeln oder komplett zurücksetzen, dein
            Konto vollständig löschen.
            <br />
            <em>
              (Konuşmalarınız kaydedilir ve analiz edilir. Metin dökümü kalıcı olarak saklanır. Her şeyi
              ayarlardan silebilirsiniz — hafızayı tek tek veya toptan sıfırlayabilir, hesabınızı tamamen
              silebilirsiniz.)
            </em>
          </p>
          <p className="ob__text">
            Dienste, an die zur Verarbeitung gesendet wird: Google Gemini, Supabase.
            <br />
            <em>(İşlenmesi için gönderilen servisler: Google Gemini, Supabase.)</em>
          </p>
          <Button onClick={() => setStep(3)}>VERSTANDEN, WEITER (Anlıyorum, Devam)</Button>
        </div>
      )}

      {step === 3 && (
        <div className="ob__step">
          <h1 className="label ob__title">MIKROFON (Mikrofon)</h1>
          <p className="ob__text">
            Max braucht dein Mikrofon, um dich hören zu können.
            <br />
            <em>(Max seni duyabilmek için mikrofonuna ihtiyaç duyuyor.)</em>
          </p>
          {micState === "denied" && (
            <p className="ob__text ob__text--warn">
              Nicht erlaubt. Kannst du die Mikrofonberechtigung in den Browsereinstellungen aktivieren und es
              nochmal versuchen?
              <br />
              <em>(İzin verilmedi. Tarayıcı ayarlarından mikrofon iznini açıp tekrar dener misin?)</em>
            </p>
          )}
          <Button onClick={() => void requestMic()} disabled={micState === "requesting"}>
            {micState === "requesting" ? "BERECHTIGUNG WIRD ANGEFRAGT… (İzin isteniyor…)" : "MIKROFON ERLAUBEN (Mikrofona izin ver)"}
          </Button>
        </div>
      )}

      {step === 4 && (
        <div className="ob__step">
          <h1 className="label ob__title">WAS MÖCHTEST DU LERNEN? (Ne öğrenmek istiyorsun?)</h1>
          <TargetLanguageSelect onSelect={setTargetLanguage} />
          <Button onClick={() => setStep(5)}>WEITER (İleri)</Button>
        </div>
      )}

      {step === 5 && (
        <div className="ob__step">
          <h1 className="label ob__title">DEINE MUTTERSPRACHE? (Ana dilin?)</h1>
          <NativeLanguageSelect onSelect={setNativeLanguage} />
          <p className="ob__text ob__text--muted">
            Erstes Gespräch in deiner Sprache. Danach Deutsch.
            <br />
            <em>(Tanışma sohbeti ana dilinde. Sonrasında Almanca.)</em>
          </p>
          <Button
            onClick={() => {
              if (nativeLanguage) void saveLanguages(nativeLanguage);
              setStep(6);
            }}
            disabled={!nativeLanguage}
          >
            WEITER (İleri)
          </Button>
        </div>
      )}

      {step === 6 && (
        <div className="ob__step">
          {showAddHome ? (
            <>
              <h1 className="label ob__title">ZUM HOME-BILDSCHIRM HINZUFÜGEN (Ana Ekrana Ekle)</h1>
              <p className="ob__text">
                Damit du Benachrichtigungen erhalten kannst, musst du die App zum Home-Bildschirm hinzufügen.
                Teilen → Zum Home-Bildschirm.
                <br />
                <em>
                  (Bildirim alabilmen için uygulamayı ana ekrana eklemen gerekiyor. Paylaş → Ana Ekrana Ekle.)
                </em>
              </p>
              <div className="ob__row">
                <Button onClick={finish}>OK (Tamam)</Button>
                <Button variant="quiet" onClick={finish}>
                  JETZT NICHT (Şimdi değil)
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="ob__text">Du bist bereit. (Hazırsın.)</p>
              <Button onClick={finish}>START (Başla)</Button>
            </>
          )}
        </div>
      )}

      <style>{`
        .ob { min-height: 100dvh; display: grid; place-items: center; padding: var(--s-8) var(--gutter); }
        .ob__step { max-width: 28rem; display: grid; gap: var(--s-6); }
        .ob__trace { height: 84px; }
        .ob__title { color: var(--ink-muted); }
        .ob__text { margin: 0; color: var(--ink); line-height: var(--lh-normal); }
        .ob__text--muted { color: var(--ink-muted); font-size: 0.9em; }
        .ob__text--warn { color: var(--sever); }
        .ob__row { display: flex; gap: var(--s-4); }
      `}</style>
    </main>
  );
}
