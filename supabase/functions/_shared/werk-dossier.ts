// WERK-DOSSIER (2026-10-24, biçim wd-1 — uzh-prep ile kararlaştırıldı; yükleme scripts/werk-sync.mjs).
// exam_knowledge 'werk-dossier:<slug>' (kurz + sayfa sıralı abschnitte), 'werk-text:<slug>:<abschnitt>' (yalnız telifsiz),
// 'werk-lesestand' ({slug: {seite, datum}}). SPOILER SINIRI KODDA: talimata ve material_abrufen'e yalnız bis_seite ≤ Lesestand
// olan bölümler ve sorular girer. Lesestand bilinmiyorsa: künye + bağlam + biçim, olay örgüsü yok.

// deno-lint-ignore no-explicit-any
type SB = any;

export interface WdFrage { id: string; afb?: string; frage: string; erwartet?: string[]; nachfragen?: string[]; bis_seite?: number; leseprufung?: string | boolean }
export interface WdAbschnitt {
  id: string; von_seite: number; bis_seite: number; seite_geschaetzt?: boolean; einheit?: string; zusammenfassung?: string; figuren?: string[];
  schluesselstellen?: { seite?: number; beschreibung?: string; zitat?: string; was_sagen?: string[] }[];
  fragen?: WdFrage[];
  /** Okuma kontrolü: bölümde tek soru (metin ya da WdFrage) ya da fragen[].leseprufung — ikisi de okunur. */
  leseprufung?: string | WdFrage;
}
export interface WerkDossier {
  version: "wd-1"; slug: string; eser: string; yazar?: string; dil: string; tur?: string; jahr?: string | number; epoche?: string;
  ausgabe?: { ean?: string; seiten?: number }; urheberrecht: "frei" | "geschuetzt";
  kurz: {
    inhalt_kurz?: string; themen?: string[]; figuren?: { name: string; rolle?: string }[]; form_stil?: string[]; kontext?: string;
    pruefungsfragen?: WdFrage[]; vergleich?: Record<string, string>; fallen?: string[]; typische_fehler?: string[];
    musterantworten?: unknown; sprachhilfen?: unknown;
  };
  musterantworten?: unknown; sprachhilfen?: unknown;
  abschnitte: WdAbschnitt[];
}
export type Lesestand = Record<string, { seite: number | null; datum?: string; fertig?: boolean }>;

const md = (t: unknown) => String(t ?? "").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();

/** Dossier anahtarı: uzh-prep slug'ı (NFKD) ile MAX werkSlug'ı (ä→ae) farklı olabilir — ikisini de dener. */
export function slugVarianten(eser: string): string[] {
  const a = String(eser).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const b = String(eser).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return [...new Set([a, b])];
}

export async function ladeWerkDossiers(supabase: SB, eserTitel: string[]): Promise<{ dossiers: Map<string, WerkDossier>; lesestand: Lesestand }> {
  const varianten = new Map<string, string>(); // slug-Variante → Titel
  for (const t of eserTitel) for (const s of slugVarianten(t)) varianten.set(s, t);
  const keys = [...[...varianten.keys()].map((s) => `werk-dossier:${s}`), "werk-lesestand"];
  const { data } = await supabase.from("exam_knowledge").select("key, content").in("key", keys);
  const dossiers = new Map<string, WerkDossier>(); let lesestand: Lesestand = {};
  for (const r of (data ?? []) as { key: string; content: string }[]) {
    try {
      if (r.key === "werk-lesestand") { lesestand = JSON.parse(r.content); continue; }
      const d = JSON.parse(r.content) as WerkDossier;
      const titel = varianten.get(r.key.slice(13));
      if (titel && d.version === "wd-1") dossiers.set(titel, d);
    } catch (_) { /* bozuk satır — eski notlara düşülür */ }
  }
  return { dossiers, lesestand };
}

/** Lesestand: takvim URL'si (seiteBis/gelesenBis) > 'werk-lesestand' > null. */
//  «fertig gelesen» (lesestand[slug].fertig) her şeyi açar: seite_geschaetzt yukarı yuvarlandığı için son bölüm aksi halde geç açılır.
export function seiteFuer(d: WerkDossier, lesestand: Lesestand, urlSeite?: number | null): number | null {
  const eintraege = [d.slug, ...slugVarianten(d.eser)].map((s) => lesestand[s]).filter(Boolean);
  if (eintraege.some((e) => e.fertig)) return Math.max(d.ausgabe?.seiten ?? 0, ...d.abschnitte.map((a) => a.bis_seite));
  if (urlSeite && urlSeite > 0) return urlSeite;
  for (const e of eintraege) if (e.seite) return e.seite;
  return null;
}

/** werk-text satırı: {teil, teile, text} (2026-10-24, >12k bölüm parçalı) ya da eski düz metin. */
export function werkTextTeil(content: string | undefined, teil: number): { text: string; teil: number; teile: number } {
  if (!content) return { text: "", teil, teile: 0 };
  try { const j = JSON.parse(content); if (j && typeof j.text === "string") return { text: j.text, teil: j.teil ?? teil, teile: j.teile ?? 1 }; } catch { /* düz metin */ }
  return { text: content, teil: 1, teile: 1 };
}

/** Bölümün okuma kontrol sorusu (2026-10-24, uzh-prep): bölüm alanı ya da fragen[].leseprufung. */
export function leseFrage(a: WdAbschnitt): string | null {
  const lp = a.leseprufung;
  if (typeof lp === "string" && lp.trim()) return md(lp);
  if (lp && typeof lp === "object" && (lp as WdFrage).frage) return md((lp as WdFrage).frage);
  const q = (a.fragen ?? []).find((x) => x.leseprufung);
  return q ? (typeof q.leseprufung === "string" ? md(q.leseprufung) : md(q.frage)) : null;
}
const frageZeile = (q: WdFrage) => `- [${q.id}]${q.afb ? ` AFB ${q.afb} ·` : ""} ${md(q.frage)}${q.erwartet?.length ? `\n  ERWARTET: ${q.erwartet.map(md).join(" · ")}` : ""}${q.nachfragen?.length ? `\n  NACHFRAGEN: ${q.nachfragen.map(md).join(" | ")}` : ""}`;

/** Talimat bloğu. mode: «voll» (Prüfung/werkkurz/werkprova/werk), «begleitung» (yalnız okunan bölümler, soru az),
 *  «kurz» (dil Lernen'i — yalnız künye + okunan kısımdan 1–2 kilit yer). maxChars: bölüm listesinin bütçesi. */
export function renderWerkDossier(d: WerkDossier, seite: number | null, mode: "voll" | "begleitung" | "kurz" = "voll", maxChars = 8000): string {
  const k = d.kurz ?? {};
  const fertig = seite != null && !!d.ausgabe?.seiten && seite >= d.ausgabe.seiten * 0.95;
  const kopf = `### ${d.yazar ? `${md(d.yazar)} — ` : ""}${md(d.eser)}${d.tur ? ` (${md(d.tur)}${d.jahr ? `, ${d.jahr}` : ""}${d.epoche ? `, ${md(d.epoche)}` : ""})` : ""}`;
  const lese = seite == null
    ? "LESESTAND: unbekannt — frag ihn zuerst, bis wohin er gelesen hat. Bis dahin NICHTS zur Handlung (nur Kontext, Gattung, Form)."
    : `LESESTAND: bis Seite ${seite}${fertig ? " (fertig gelesen)" : ""} — SPOILER-GRENZE: nichts nach Seite ${seite}, auch nicht angedeutet.`;
  const kontext = [k.kontext && `KONTEXT: ${md(k.kontext)}`, k.form_stil?.length && `FORM UND STIL: ${k.form_stil.map(md).join(" · ")}`].filter(Boolean).join("\n");
  if (seite == null) return [kopf, lese, kontext].filter(Boolean).join("\n");

  const gelesen = d.abschnitte.filter((a) => a.bis_seite <= seite);
  const offenTeil = d.abschnitte.find((a) => a.von_seite <= seite && a.bis_seite > seite);
  const figurenGelesen = new Set(gelesen.flatMap((a) => a.figuren ?? []).map((x) => x.toLowerCase()));
  const figuren = (k.figuren ?? []).filter((f) => fertig || figurenGelesen.has(f.name.toLowerCase()));
  if (mode === "kurz") {
    const stellen = gelesen.flatMap((a) => (a.schluesselstellen ?? []).map((s) => ({ a, s }))).slice(-2);
    return [kopf, lese, stellen.length && `SCHLÜSSELSTELLEN (gelesen): ${stellen.map(({ a, s }) => `${a.einheit ?? a.id}${s.seite ? `, S. ${s.seite}` : ""}: ${md(s.beschreibung)}`).join(" | ")}`]
      .filter(Boolean).join("\n");
  }
  // Bölümler: en yeniden geriye, bütçe dolana kadar (en son okunan kısım en önemlisi); sonra sayfa sırasına çevrilir.
  const secili: string[] = []; let budget = maxChars;
  for (const a of [...gelesen].reverse()) {
    const t = `- ${a.einheit ?? a.id} (S. ${a.von_seite}–${a.bis_seite}${a.seite_geschaetzt ? ", geschätzt" : ""}): ${md(a.zusammenfassung)}${(a.schluesselstellen ?? []).length ? `\n  SCHLÜSSELSTELLEN: ${(a.schluesselstellen ?? []).map((s) => `${s.seite ? `S. ${s.seite} ` : ""}${md(s.beschreibung)}${s.zitat ? ` — «${md(s.zitat)}»` : ""}${s.was_sagen?.length ? ` [Gerüst: ${s.was_sagen.map(md).join(" · ")}]` : ""}`).join(" | ")}` : ""}`;
    if (t.length > budget && secili.length) break;
    secili.unshift(t); budget -= t.length;
  }
  const ausgelassen = gelesen.length - secili.length;
  const fragen = [...(k.pruefungsfragen ?? []).filter((q) => (q.bis_seite ?? Infinity) <= seite),
    ...gelesen.flatMap((a) => a.fragen ?? [])].slice(mode === "begleitung" ? -3 : -10);
  return [kopf, lese,
    fertig && k.inhalt_kurz && `INHALT: ${md(k.inhalt_kurz)}`,
    k.themen?.length && `THEMEN: ${k.themen.map(md).join(" · ")}`,
    figuren.length && `FIGUREN (bisher): ${figuren.map((f) => `${md(f.name)}${f.rolle ? ` — ${md(f.rolle)}` : ""}`).join(" · ")}`,
    kontext,
    secili.length && `GELESENE ABSCHNITTE${ausgelassen ? ` (die ${ausgelassen} früheren über material_abrufen «werk ${d.slug} <abschnitt-id>»)` : ""}:\n${secili.join("\n")}`,
    offenTeil && `Er ist mitten in ${offenTeil.einheit ?? offenTeil.id} (S. ${offenTeil.von_seite}–${offenTeil.bis_seite}) — davon NICHTS vorwegnehmen.`,
    fragen.length && `PRÜFUNGSFRAGEN ZUM GELESENEN (KI-generiert nach echten Protokollen; jede höchstens einmal):\n${fragen.map(frageZeile).join("\n")}`,
    fertig && k.vergleich && Object.keys(k.vergleich).length && `VERGLEICH MIT SEINEN ANDEREN WERKEN: ${Object.entries(k.vergleich).map(([s, t]) => `${s}: ${md(t)}`).join(" | ")}`,
    k.fallen?.length && `FALLEN: ${k.fallen.map(md).join(" · ")}`,
    k.typische_fehler?.length && `TYPISCHE FEHLER: ${k.typische_fehler.slice(0, 3).map(md).join(" · ")}`,
    // LESEPRÜFUNG: Prüfung/werkkurz/werkprova früh EINE Kontrollfrage zum ersten gelesenen Abschnitt; Begleitung am Ende jedes fertig
    // gelesenen Abschnitts (die letzten zwei). Kann er sie nicht beantworten → Werk wohl nicht gelesen (Note höchstens 3).
    mode === "voll" && gelesen.length && leseFrage(gelesen[0]) && `LESEPRÜFUNG (früh stellen, ohne Hilfe; kann er sie nicht beantworten, hat er das Werk wohl nicht gelesen — das deckelt die Note bei 3): ${leseFrage(gelesen[0])}`,
    mode === "begleitung" && gelesen.slice(-2).map((a) => leseFrage(a) && `LESEPRÜFUNG am Ende von ${a.einheit ?? a.id}: ${leseFrage(a)}`).filter(Boolean).join("\n"),
    "Musterantworten und Sprachhilfen zu diesem Werk: nur bei Bedarf über material_abrufen «werk " + d.slug + " muster» bzw. «werk " + d.slug + " sprache».",
  ].filter(Boolean).join("\n");
}

/** material_abrufen «werk <slug> <abschnitt-id | seite N>» — yalnız Lesestand içindeki bölüm (telifsizse tam metin parçası da). */
export async function werkAbschnittAbrufen(supabase: SB, slug: string, was: string): Promise<string> {
  const { data } = await supabase.from("exam_knowledge").select("key, content").in("key", [`werk-dossier:${slug}`, "werk-lesestand"]);
  const rows = (data ?? []) as { key: string; content: string }[];
  const d = rows.find((r) => r.key.startsWith("werk-dossier:"));
  if (!d) return `Zu «${slug}» gibt es kein Werkdossier. Erfinde nichts; lass ihn die Stelle nennen.`;
  const dos = JSON.parse(d.content) as WerkDossier;
  const ls = JSON.parse(rows.find((r) => r.key === "werk-lesestand")?.content ?? "{}") as Lesestand;
  const seite = seiteFuer(dos, ls, null);
  if (/^(muster|sprache)$/i.test(was.trim())) {
    const feld = /^muster/i.test(was.trim()) ? "musterantworten" : "sprachhilfen";
    const roh = (dos as unknown as Record<string, unknown>)[feld] ?? (dos.kurz as unknown as Record<string, unknown>)[feld];
    if (!roh) return `Keine ${feld} zu «${dos.eser}».`;
    const fertig = seite != null && !!dos.ausgabe?.seiten && seite >= dos.ausgabe.seiten * 0.95;
    const gelesenIds = new Set(dos.abschnitte.filter((a) => seite != null && a.bis_seite <= seite).flatMap((a) => [a.id, ...(a.fragen ?? []).map((q) => q.id)]));
    // Spoiler: öğe bis_seite / abschnitt_id / frage_id taşıyorsa ona göre süzülür; taşımıyorsa musterantworten yalnız eser bitince.
    const items = Array.isArray(roh) ? roh as Record<string, unknown>[] : [roh as Record<string, unknown>];
    const erlaubt = items.filter((x) => {
      if (feld === "sprachhilfen") return true;
      if (typeof x?.bis_seite === "number") return seite != null && x.bis_seite <= seite;
      const ref = (x?.frage_id ?? x?.abschnitt_id) as string | undefined;
      return ref ? gelesenIds.has(ref) : fertig;
    });
    if (!erlaubt.length) return `SPOILER-GRENZE: die ${feld} zu «${dos.eser}» gehen über seinen Lesestand${seite != null ? ` (S. ${seite})` : ""} hinaus.`;
    return `WERK «${dos.eser}» — ${feld} (nur für dich, nicht vorlesen):\n${erlaubt.map((x) => typeof x === "string" ? `- ${md(x)}` : `- ${Object.entries(x).filter(([k2]) => !/^(bis_seite|abschnitt_id|frage_id)$/.test(k2)).map(([k2, v]) => `${k2}: ${Array.isArray(v) ? v.map(md).join(" · ") : md(v)}`).join(" | ")}`).join("\n")}`;
  }
  const tm = /\s+teil\s*(\d+)\s*$/i.exec(was), teilWunsch = tm ? +tm[1] : null;
  const wo = tm ? was.slice(0, tm.index) : was;
  const m = /seite\s*(\d+)/i.exec(wo);
  const a = m ? dos.abschnitte.find((x) => x.von_seite <= +m[1] && x.bis_seite >= +m[1]) : dos.abschnitte.find((x) => x.id === wo.trim() || x.id === `${dos.slug}:${wo.trim()}`);
  if (!a) return `Abschnitt «${was}» gibt es in «${dos.eser}» nicht. Nimm einen aus GELESENE ABSCHNITTE.`;
  if (seite == null || a.bis_seite > seite) return `SPOILER-GRENZE: «${a.einheit ?? a.id}» (bis S. ${a.bis_seite}) hat er noch nicht gelesen${seite != null ? ` (Lesestand S. ${seite})` : " (Lesestand unbekannt)"}. Nichts davon sagen.`;
  let text = "", teilHinweis = "";
  if (dos.urheberrecht === "frei") {
    // Parça: açık «teil N» > «seite N» bölüm içindeki orana göre > 1. Eski parçasız anahtar yedek.
    const { data: t } = await supabase.from("exam_knowledge").select("key, content").like("key", `werk-text:${dos.slug}:${a.id}%`);
    const teile = ((t ?? []) as { key: string; content: string }[]).filter((r) => r.key === `werk-text:${dos.slug}:${a.id}` || r.key.startsWith(`werk-text:${dos.slug}:${a.id}:`));
    const n = Math.max(1, teile.length);
    const nr = Math.min(n, Math.max(1, teilWunsch ?? (m ? Math.ceil(((+m[1] - a.von_seite + 1) / (a.bis_seite - a.von_seite + 1)) * n) : 1)));
    const row = teile.find((r) => r.key === `werk-text:${dos.slug}:${a.id}:${nr}`) ?? (nr === 1 ? teile.find((r) => r.key === `werk-text:${dos.slug}:${a.id}`) : undefined);
    const tt = werkTextTeil(row?.content, nr);
    text = tt.text;
    if (text && tt.teile > 1) teilHinweis = ` — Teil ${tt.teil}/${tt.teile}${tt.teil < tt.teile ? ` — weiter mit «werk ${dos.slug} ${a.id} teil ${tt.teil + 1}»` : " (letzter Teil)"}`;
  }
  return `WERK «${dos.eser}» — ${a.einheit ?? a.id} (S. ${a.von_seite}–${a.bis_seite}) — nur für dich:\n${md(a.zusammenfassung)}${(a.schluesselstellen ?? []).length ? `\nSCHLÜSSELSTELLEN: ${(a.schluesselstellen ?? []).map((s) => `${s.seite ? `S. ${s.seite} ` : ""}${md(s.beschreibung)}${s.zitat ? ` — «${md(s.zitat)}»` : ""}`).join(" | ")}` : ""}${(a.fragen ?? []).length ? `\nFRAGEN:\n${(a.fragen ?? []).map(frageZeile).join("\n")}` : ""}${text ? `\n\nTEXT${teilHinweis} (wörtlich, gemeinfrei — nur daraus zitieren):\n${text}` : dos.urheberrecht === "geschuetzt" ? "\n\n(Geschützter Text — keinen Wortlaut zitieren, nur was oben in «» steht.)" : ""}`;
}

/* TEXTAUSZUG AUF DEM BILDSCHIRM (2026-11-15, Suat: «ekranda gerçek pasaj»; denetim MAX-SINAV-BIREBIRLIK §5 P1-6).
   Sınavda Prüfende bir eserden pasaj seçer, aday 20 dk hazırlanır ve pasaj önünde durur. Seçim KODDA: Lesestand içindeki
   SCHLÜSSELSTELLEN'den (önemli yer — rastgele sayfa değil), deterministik tohumla (gün + ders + kip → devirde aynı pasaj).
   Telifsiz eserde (urheberrecht «frei») werk-text'ten zitat'ın yeri bulunur, çevresindeki ~12–18 satır AYNEN alınır
   (ölçüldü 2026-11-15: 74 zitat'ın 72'si metinde bulunuyor). Telifli eserde metin yok → «Buch aufschlagen, S. N» kartı. */
export interface Textauszug { werk: string; autor?: string; slug: string; einheit: string; ort?: string; seite?: string; beschreibung?: string; text: string | null; frei: boolean }
const tohum = (s: string) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; } return x; };
export function stelleImText(text: string, zitat: string): string | null {
  const w = String(zitat).replace(/[«»"„“”‹›]/g, " ").replace(/[.…]+\s*$/, "").split(/\s+/).filter(Boolean).slice(0, 7);
  if (w.length < 3) return null;
  const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’]/g, "['’]");
  const m = new RegExp(w.map(esc).join("[\\s\\-–—,;:]+"), "i").exec(text);
  if (!m) return null;
  const zeilen = text.split("\n"); let pos = 0, zi = 0;
  for (; zi < zeilen.length; zi++) { if (pos + zeilen[zi].length >= m.index) break; pos += zeilen[zi].length + 1; }
  let von = Math.max(0, zi - 5);
  while (von > 0 && von > zi - 9 && zeilen[von - 1].trim() !== "") von--; // Absatz-/Replikanfang
  const out: string[] = []; let len = 0;
  for (let i = von; i < zeilen.length; i++) {
    if (i > zi && out.filter((z) => z.trim()).length >= 14 && len >= 700) break;
    if (len + zeilen[i].length > 1900 && i > zi) break;
    out.push(zeilen[i]); len += zeilen[i].length + 1;
  }
  // Satzende: nicht mitten im Satz abbrechen (bis zu 4 Zeilen weiter, solange die letzte Zeile nicht mit . ! ? endet)
  for (let i = von + out.length, n = 0; n < 4 && i < zeilen.length && out.length && !/[.!?»"“]\s*$|^\s*$/.test(out[out.length - 1]); i++, n++) out.push(zeilen[i]);
  return out.join("\n").replace(/^\s*\n+|\n+\s*$/g, "").replace(/\n{3,}/g, "\n\n") || null;
}
export async function waehleTextauszug(supabase: SB, dossiers: Map<string, WerkDossier>, lesestand: Lesestand,
  opts: { seed: string; nurWerk?: string | null; lesestandSeite?: number | null; stelleSeite?: number | null }): Promise<Textauszug | null> {
  const kand: { d: WerkDossier; a: WdAbschnitt; s: NonNullable<WdAbschnitt["schluesselstellen"]>[number] }[] = [];
  for (const [titel, d] of dossiers) {
    if (opts.nurWerk && !slugVarianten(titel).includes(opts.nurWerk) && d.slug !== opts.nurWerk && !d.slug.startsWith(opts.nurWerk)) continue;
    const seite = seiteFuer(d, lesestand, opts.nurWerk ? opts.lesestandSeite ?? null : null);
    if (seite == null) continue; // SPOILER-GRENZE: ohne Lesestand keine Stelle
    for (const a of d.abschnitte) if (a.bis_seite <= seite) for (const s of a.schluesselstellen ?? []) kand.push({ d, a, s });
  }
  if (!kand.length) return null;
  // werkprova: Seite aus dem Lernplan → Schlüsselstelle des Abschnitts dieser Seite bevorzugt (Prüfende wählt eine wichtige Stelle)
  const p = opts.stelleSeite ?? null;
  const naheSeite = p ? kand.filter((k) => k.a.von_seite <= p && k.a.bis_seite >= p) : [];
  const pool = naheSeite.length ? naheSeite : kand;
  const start = tohum(opts.seed) % pool.length;
  for (let i = 0; i < pool.length; i++) {
    const k = pool[(start + i) % pool.length];
    const basis = { werk: k.d.eser, autor: k.d.yazar, slug: k.d.slug, einheit: k.a.einheit ?? k.a.id, ort: (k.s as { ort?: string }).ort ? md((k.s as { ort?: string }).ort) : undefined,
      seite: k.s.seite != null ? String(k.s.seite) : `${k.a.von_seite}–${k.a.bis_seite}`, beschreibung: k.s.beschreibung ? md(k.s.beschreibung) : undefined };
    if (k.d.urheberrecht !== "frei") { if (i === 0) return { ...basis, text: null, frei: false }; continue; }
    if (!k.s.zitat) continue;
    const { data: t } = await supabase.from("exam_knowledge").select("key, content").like("key", `werk-text:${k.d.slug}:${k.a.id}%`);
    const teile = ((t ?? []) as { key: string; content: string }[]).filter((r) => r.key === `werk-text:${k.d.slug}:${k.a.id}` || r.key.startsWith(`werk-text:${k.d.slug}:${k.a.id}:`))
      .map((r) => werkTextTeil(r.content, Number(r.key.split(":").pop()) || 1)).sort((x, y) => x.teil - y.teil);
    const text = stelleImText(teile.map((x) => x.text).join("\n"), k.s.zitat);
    if (text) return { ...basis, text, frei: true };
  }
  const k = pool[start];
  return { werk: k.d.eser, autor: k.d.yazar, slug: k.d.slug, einheit: k.a.einheit ?? k.a.id, seite: k.s.seite != null ? String(k.s.seite) : undefined, beschreibung: k.s.beschreibung ? md(k.s.beschreibung) : undefined, text: null, frei: k.d.urheberrecht === "frei" };
}
/** Talimat bloğu: ekrandaki pasaj (ya da kitap yeri) — model ve ekran AYNI metni görür. */
export function renderTextauszug(t: Textauszug): string {
  const kopf = `Werk: ${t.autor ? `${md(t.autor)} — ` : ""}${md(t.werk)} · ${md(t.einheit)}${t.ort ? ` · ${t.ort}` : ""}${t.seite ? ` · S. ${t.seite}` : ""}`;
  return t.text
    ? `## TEXTAUSZUG — steht WÖRTLICH auf seinem Bildschirm (die Prüferin hat ihn gewählt)
${kopf}
Das ist der Ausschnitt, den er für die Vorbereitung bekommt und während der Prüfung vor sich hat. Die Prüfung beginnt an
DIESER Stelle (Werk und Stelle nennst du; du fragst ihn nicht, welche Stelle er möchte). Zitiere nur aus diesem Wortlaut
oder aus dem, was er selbst vorliest. Danach weitest du auf das ganze Werk und auf ein zweites Werk aus.
«${t.text}»`
    : `## STELLE FÜR HEUTE — auf seinem Bildschirm steht nur der Ort, nicht der Wortlaut (${t.frei ? "Text nicht gefunden" : "urheberrechtlich geschützt"})
${kopf}${t.beschreibung ? `\nWorum es dort geht (nur für dich): ${t.beschreibung}` : ""}
Er schlägt die Stelle in seinem Buch auf. DEN WORTLAUT HAST DU NICHT: zitiere nichts aus dem Gedächtnis. Bitte ihn zu Beginn
der Prüfung, die ersten zwei Sätze der Stelle vorzulesen; zitieren darfst du danach nur, was er vorgelesen hat.`;
}
