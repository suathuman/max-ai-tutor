"use client";
// SPRACHEN.md §7.3 — arayüz dili, ayarlarda değiştirilebilir (onboarding'de
// SORULMUYOR — "fazla soru = fazla kayıp"). Yalnız GERÇEKTEN çevirisi olan
// diller listelenir (@max/i18n'in SUPPORTED_UI_LOCALES'i) — henüz
// çevrilmemiş bir dile geçip kullanıcıyı yarı-Türkçe yarı-eksik bir
// arayüzde bırakmamak için (§6.4'ün "sessiz fallback en kötü seçenek"
// ilkesiyle aynı gerekçe, burada seçim ekranına kadar taşındı).
import { useEffect, useState } from "react";
import { SUPPORTED_UI_LOCALES } from "@max/i18n";

// Kendi yazımıyla (Almanca isimle değil) — §7.2'nin native-dil ekranıyla
// aynı ilke.
const UI_LOCALE_NAMES: Record<string, string> = {
  tr: "Türkçe",
  sq: "Shqip",
  uk: "Українська",
  es: "Español",
  it: "Italiano",
  en: "English",
};

export function LanguageSetting() {
  const [uiLanguage, setUiLanguageState] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/settings/language")
      .then((r) => r.json())
      .then((data: { uiLanguage?: string }) => setUiLanguageState(data.uiLanguage ?? "tr"))
      .catch(() => setUiLanguageState("tr"));
  }, []);

  async function change(code: string) {
    setUiLanguageState(code);
    setSaving(true);
    try {
      await fetch("/api/settings/language", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uiLanguage: code }),
      });
    } finally {
      setSaving(false);
    }
  }

  if (!uiLanguage) return null;

  return (
    <div className="langsetting">
      <label className="langsetting__label" htmlFor="ui-language-select">
        Arayüz dili
      </label>
      <select
        id="ui-language-select"
        className="langsetting__select"
        value={uiLanguage}
        disabled={saving}
        onChange={(e) => void change(e.target.value)}
      >
        {SUPPORTED_UI_LOCALES.map((code) => (
          <option key={code} value={code}>
            {UI_LOCALE_NAMES[code] ?? code}
          </option>
        ))}
      </select>
      <style>{`
        .langsetting { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); padding: var(--s-3) 0; }
        .langsetting__label { color: var(--ink); }
        .langsetting__select {
          padding: var(--s-2) var(--s-3); border: 1px solid var(--line);
          border-radius: var(--radius-sm, 4px); background: none; color: var(--ink); font: inherit;
        }
      `}</style>
    </div>
  );
}
