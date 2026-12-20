"use client";
// Ana ekranın dock'undaki varyant seçici — MAX-DESIGN.md §9.3 + §14.2.
// SegmentedControl client state (localStorage) istediği için ayrı dosyada;
// HomePage server component olarak kalabiliyor.
import { useEffect, useState } from "react";
import { SegmentedControl } from "../../components/SegmentedControl/SegmentedControl";
import { LANGUAGE_MODE_KEY, getStoredLanguageMode, type LanguageMode } from "../../lib/language-mode";

// Kullanıcı isteği (2026-09-04) — Fransızca (A1) ve İngilizce (A2)
// eklendi. "HOCHDEUTSCH" → "DEUTSCH": dört etiket 402px'e sığsın diye
// (MUNDART zaten İsviçre Almancasını ayırıyor, "Hoch-" öneki gereksiz).
// Etiketler kısaltıldı: 390px'te üç uzun etiket yan yana taşıyordu
// ("SCHWEIZERDEUTSCH" 16 karakterdi, üçe bölünmüş satırda sığmıyor).
const ITEMS = [
  { id: "de-DE" as LanguageMode, label: "DEUTSCH" },
  { id: "de-CH" as LanguageMode, label: "MUNDART" },
  { id: "fr" as LanguageMode, label: "FRANÇAIS" },
  { id: "en" as LanguageMode, label: "ENGLISH" },
];

export function HomeControls() {
  const [mode, setMode] = useState<LanguageMode>("de-CH");

  useEffect(() => {
    setMode(getStoredLanguageMode());
  }, []);

  return (
    <SegmentedControl
      items={ITEMS}
      value={mode}
      onChange={(id) => {
        setMode(id as LanguageMode);
        localStorage.setItem(LANGUAGE_MODE_KEY, id);
      }}
    />
  );
}
