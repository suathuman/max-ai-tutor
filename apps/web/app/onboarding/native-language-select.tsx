"use client";
// SPRACHEN.md §7.2 — ana dil seçimi. Arama ZORUNLU (21 seçenek), hem
// kendi yazımı hem Almanca adı aranabilir (§7.2 uyarısı — Arapça
// klavyesi olmayan biri "arabisch" yazabilmeli). Kademe A üstte, ince
// çizgi, sonra Kademe B.
import { useEffect, useMemo, useState } from "react";

interface LanguageRow {
  code: string;
  nameNative: string;
  nameDe: string;
  kind: string;
  tier: number;
  sortOrder: number;
}

export function NativeLanguageSelect({ onSelect }: { onSelect: (code: string) => void }) {
  const [languages, setLanguages] = useState<LanguageRow[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/languages")
      .then((r) => r.json())
      .then((data: { languages: LanguageRow[] }) => {
        setLanguages(data.languages.filter((l) => l.kind === "native" || l.kind === "both").sort((a, b) => a.sortOrder - b.sortOrder));
      })
      .catch(() => setLanguages([]));
  }, []);

  const filtered = useMemo(() => {
    if (!languages) return [];
    const q = query.trim().toLowerCase();
    if (!q) return languages;
    return languages.filter((l) => l.nameNative.toLowerCase().includes(q) || l.nameDe.toLowerCase().includes(q));
  }, [languages, query]);

  const tierA = filtered.filter((l) => l.tier === 1);
  const tierB = filtered.filter((l) => l.tier !== 1);

  function pick(code: string) {
    setSelected(code);
    onSelect(code);
  }

  if (!languages) return null;

  return (
    <div className="natsel">
      <input
        type="search"
        className="natsel__search"
        placeholder="suchen"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Dil ara"
      />
      <div className="natsel__list">
        {tierA.map((lang) => (
          <button
            key={lang.code}
            type="button"
            className={`natsel__row ${selected === lang.code ? "natsel__row--selected" : ""}`}
            onClick={() => pick(lang.code)}
            lang={lang.code}
          >
            {lang.nameNative}
          </button>
        ))}
        {tierA.length > 0 && tierB.length > 0 && <div className="natsel__divider" />}
        {tierB.map((lang) => (
          <button
            key={lang.code}
            type="button"
            className={`natsel__row ${selected === lang.code ? "natsel__row--selected" : ""}`}
            onClick={() => pick(lang.code)}
            lang={lang.code}
          >
            {lang.nameNative}
          </button>
        ))}
        {filtered.length === 0 && <p className="natsel__empty">Bulunamadı.</p>}
      </div>
      <style>{`
        .natsel { display: grid; gap: var(--s-3); }
        .natsel__search {
          padding: var(--s-3) var(--s-4); border: 1px solid var(--line);
          border-radius: var(--radius-md, 8px); background: none; color: var(--ink);
          font: inherit; width: 100%;
        }
        .natsel__list { display: grid; gap: 2px; max-height: 18rem; overflow-y: auto; }
        .natsel__row {
          padding: var(--s-2) var(--s-3); border: none; background: none;
          text-align: left; cursor: pointer; font: inherit; color: var(--ink);
          border-radius: var(--radius-sm, 4px);
        }
        .natsel__row--selected { background: var(--line); font-weight: 600; }
        .natsel__divider { height: 1px; background: var(--line); margin: var(--s-2) 0; }
        .natsel__empty { color: var(--ink-muted); padding: var(--s-2) var(--s-3); margin: 0; }
      `}</style>
    </div>
  );
}
