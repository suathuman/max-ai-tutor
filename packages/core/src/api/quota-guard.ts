// Source: MAX-LEAN.md §L9 "Kota koruma katmanı".
//
// Örtük karar (plan §5): the guard's "brain" lives server-side, in the
// session-start Edge Function (supabase/functions/_shared/quota.ts) — it's
// the only place that can see real quota state and holds the API keys.
// This file is just the client-side reflection: it types the server's
// response shape and renders the honest notice to the user (§L9 kuralı:
// "Bugün konuşamıyorsun" demek yerine dürüstçe söyle, seansı engelleme).
//
// NATIVE.md §1.3 (2026-08-04) — apps/web/lib/quota/guard.ts'ten AYNEN
// taşındı, hem web hem native session-start çağrısı bu tipi kullanıyor.

export interface SessionStartResponse {
  sessionId: string;
  provider: "gemini-live" | "browser-chained";
  notice?: string;
  systemPrompt: { cached: string; dynamic: string };
  modelId?: string;
  /** 2026-10-17 — bu bağlantının token'ını hangi anahtar üretti (ücretsiz MAX_FREE_KEY / ücretli). Anahtarın kendisi asla gelmez. */
  keyTier?: "free" | "free2" | "paid";
  token?: string;
  expiresAt?: string | null;
  /** FUNDAMENT.md §2.7 (2026-08-03) — persona_templates.voice_id. Yoksa
   *  webrtc-client.ts kendi sabit varsayılanına (Charon) düşer. */
  voiceId?: string;
  /** 2026-10-08 — YALNIZ sınav oturumunda true: Live setup'ına Google Search
   *  aracı eklenir (Suat: «MAX bizim kurallarımıza göre ekstra araştırsın»).
   *  Klasik sohbette alan hiç gelmiyor → setup birebir eskisi gibi. */
  googleSearch?: boolean;
  /** 2026-10-17 — Lernen: Live'ın yerleşik araması yerine recherche aracı (sunucu, ücretli anahtar) — MAX_RECHERCHE_TOOL=1. */
  recherche?: boolean;
  /** 2026-10-08 — sınav oturumunda sesin telaffuz dili SINAVIN dilinden gelir
   *  (Chemie → de-DE, Französisch → fr-FR). Yoksa tarayıcıda kayıtlı son
   *  sohbet dili kullanılıyordu: Fransızca sohbetten sonra Kimya sınavı
   *  Fransız fonetiğiyle konuşulurdu. Klasik sohbette alan yok. */
  speechLanguageCode?: string;
  /** 2026-10-09 — sınav oturumunda altyazıda vurgulanacak Begriffe (Almanca terim + kısa Türkçe). */
  captionTerms?: { terim: string; tr?: string }[];
  /** 2026-10-09 — bu oturumda ekranda açılabilecek şemalar (zeige_abbildung). */
  visuals?: { id: string; titel: string }[];
  /** 2026-10-09 — ekran yönetimli Lernen: birimler tek tek (Regie notu + punkt_abschliessen). */
  lernplan?: { nr: number; von: number; unitId: string; art: string; titel: string; text: string; visualId: string | null; visualTitel: string | null; rolle: string; /** İstemci: Nochmal-turundaki kopyanın asıl numarası. */ orig?: number }[];
  /** 2026-10-20: Lernen sonu Prüfungssimulation metni (ekran son ~8 dk'da ya da plan bitince verir). */
  pruefungssimulation?: string;
  /** 2026-10-23: önceki Lernen oturumlarında (aynı alt konu) MAX'ın soruları — istemci tekrar sayacına önceden yüklenir. */
  fruehereFragen?: string[];
  /** 2026-11-15 — sınav kiplerinde gerçek saat: hazırlık (0 ya da 20 dk; dil sözlüsü / Vertiefung) + 20 dk sınav. Ekran tutar. */
  pruefungsZeit?: { vorbereitungMin: number; pruefungMin: number };
  /** 2026-11-15 — ekranda gösterilecek sınav materyali: pasaj (Textauszug), kitap yeri, Aufgabenstellung, simülasyon adımı materyali. */
  pruefungsMaterial?: {
    vorbereitung?: { art: "text" | "buchstelle" | "aufgabe"; titel: string; text?: string; hinweis?: string } | null;
    schritte?: { nr: number; material: string }[];
  };
}

export const DEFAULT_ECONOMY_NOTICE = "Max bugün ekonomik modda — sesi biraz garip.";
