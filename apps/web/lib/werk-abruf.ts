// material_abrufen «werk <slug> <abschnitt-id | seite N>» (2026-10-24, wd-1). Edge karşılığı: supabase/functions/_shared/werk-dossier.ts
// werkAbschnittAbrufen — aynı kural: yalnız Lesestand içindeki bölüm; telifsiz eserde tam metin parçası da. Spoiler sınırı kodda.
import { sql } from "drizzle-orm";
import { getDb } from "@max/db";

interface Abschnitt { id: string; von_seite: number; bis_seite: number; einheit?: string; zusammenfassung?: string;
  schluesselstellen?: { seite?: number; beschreibung?: string; zitat?: string }[]; fragen?: { id: string; afb?: string; frage: string; erwartet?: string[]; nachfragen?: string[] }[] }
interface Dossier { slug: string; eser: string; urheberrecht: "frei" | "geschuetzt"; abschnitte: Abschnitt[]; ausgabe?: { seiten?: number };
  kurz?: Record<string, unknown>; musterantworten?: unknown; sprachhilfen?: unknown }

const md = (t: unknown) => String(t ?? "").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();

export async function werkAbschnitt(slug: string, was: string): Promise<string> {
  const rows = (await getDb().execute(sql`select key, content from exam_knowledge where key in (${`werk-dossier:${slug}`}, 'werk-lesestand')`)) as unknown as { key: string; content: string }[];
  const d = rows.find((r) => r.key.startsWith("werk-dossier:"));
  if (!d) return `Zu «${slug}» gibt es kein Werkdossier. Erfinde nichts; lass ihn die Stelle nennen.`;
  const dos = JSON.parse(d.content) as Dossier;
  const ls = JSON.parse(rows.find((r) => r.key === "werk-lesestand")?.content ?? "{}") as Record<string, { seite?: number | null; fertig?: boolean }>;
  // «fertig gelesen» öffnet alles (seite_geschaetzt ist aufgerundet → letzter Abschnitt sonst zu spät).
  const seite = ls[dos.slug]?.fertig ? Math.max(dos.ausgabe?.seiten ?? 0, ...dos.abschnitte.map((a) => a.bis_seite)) : ls[dos.slug]?.seite ?? null;
  if (/^(muster|sprache)$/i.test(was.trim())) {
    const feld = /^muster/i.test(was.trim()) ? "musterantworten" : "sprachhilfen";
    const roh = (dos as unknown as Record<string, unknown>)[feld] ?? dos.kurz?.[feld];
    if (!roh) return `Keine ${feld} zu «${dos.eser}».`;
    const fertig = seite != null && !!dos.ausgabe?.seiten && seite >= dos.ausgabe.seiten * 0.95;
    const gelesenIds = new Set(dos.abschnitte.filter((a) => seite != null && a.bis_seite <= seite).flatMap((a) => [a.id, ...(a.fragen ?? []).map((q) => q.id)]));
    const items = (Array.isArray(roh) ? roh : [roh]) as Record<string, unknown>[];
    const erlaubt = items.filter((x) => {
      if (feld === "sprachhilfen") return true;
      if (typeof x?.bis_seite === "number") return seite != null && x.bis_seite <= seite;
      const ref = (x?.frage_id ?? x?.abschnitt_id) as string | undefined;
      return ref ? gelesenIds.has(ref) : fertig;
    });
    if (!erlaubt.length) return `SPOILER-GRENZE: die ${feld} zu «${dos.eser}» gehen über seinen Lesestand${seite != null ? ` (S. ${seite})` : ""} hinaus.`;
    return `WERK «${dos.eser}» — ${feld} (nur für dich, nicht vorlesen):\n${erlaubt.map((x) => typeof x === "string" ? `- ${md(x)}` : `- ${Object.entries(x).filter(([k]) => !/^(bis_seite|abschnitt_id|frage_id)$/.test(k)).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.map(md).join(" · ") : md(v)}`).join(" | ")}`).join("\n")}`;
  }
  const tm = /\s+teil\s*(\d+)\s*$/i.exec(was), teilWunsch = tm ? +tm[1] : null;
  const wo = tm ? was.slice(0, tm.index) : was;
  const m = /seite\s*(\d+)/i.exec(wo);
  const a = m ? dos.abschnitte.find((x) => x.von_seite <= +m[1] && x.bis_seite >= +m[1]) : dos.abschnitte.find((x) => x.id === wo.trim() || x.id === `${dos.slug}:${wo.trim()}`);
  if (!a) return `Abschnitt «${was}» gibt es in «${dos.eser}» nicht. Nimm einen aus GELESENE ABSCHNITTE.`;
  if (seite == null || a.bis_seite > seite) return `SPOILER-GRENZE: «${a.einheit ?? a.id}» (bis S. ${a.bis_seite}) hat er noch nicht gelesen${seite != null ? ` (Lesestand S. ${seite})` : " (Lesestand unbekannt)"}. Nichts davon sagen.`;
  let text = "", teilHinweis = "";
  if (dos.urheberrecht === "frei") {
    // Teil: «teil N» > Anteil von «seite N» im Abschnitt > 1; alter Schlüssel ohne Teil als Rückfall (wie edge werkAbschnittAbrufen).
    const basis = `werk-text:${dos.slug}:${a.id}`;
    const teile = ((await getDb().execute(sql`select key, content from exam_knowledge where key = ${basis} or key like ${`${basis}:%`}`)) as unknown as { key: string; content: string }[]);
    const n = Math.max(1, teile.length);
    const nr = Math.min(n, Math.max(1, teilWunsch ?? (m ? Math.ceil(((+m[1] - a.von_seite + 1) / (a.bis_seite - a.von_seite + 1)) * n) : 1)));
    const row = teile.find((r) => r.key === `${basis}:${nr}`) ?? (nr === 1 ? teile.find((r) => r.key === basis) : undefined);
    let tt = { text: row?.content ?? "", teil: 1, teile: 1 };
    try { const j = JSON.parse(row?.content ?? ""); if (typeof j?.text === "string") tt = { text: j.text, teil: j.teil ?? nr, teile: j.teile ?? 1 }; } catch { /* alter Klartext */ }
    text = tt.text;
    if (text && tt.teile > 1) teilHinweis = ` — Teil ${tt.teil}/${tt.teile}${tt.teil < tt.teile ? ` — weiter mit «werk ${dos.slug} ${a.id} teil ${tt.teil + 1}»` : " (letzter Teil)"}`;
  }
  const st = (a.schluesselstellen ?? []).map((s) => `${s.seite ? `S. ${s.seite} ` : ""}${md(s.beschreibung)}${s.zitat ? ` — «${md(s.zitat)}»` : ""}`).join(" | ");
  const fr = (a.fragen ?? []).map((q) => `- [${q.id}]${q.afb ? ` AFB ${q.afb} ·` : ""} ${md(q.frage)}${q.erwartet?.length ? `\n  ERWARTET: ${q.erwartet.map(md).join(" · ")}` : ""}`).join("\n");
  return `WERK «${dos.eser}» — ${a.einheit ?? a.id} (S. ${a.von_seite}–${a.bis_seite}) — nur für dich:\n${md(a.zusammenfassung)}${st ? `\nSCHLÜSSELSTELLEN: ${st}` : ""}${fr ? `\nFRAGEN:\n${fr}` : ""}${text ? `\n\nTEXT${teilHinweis} (wörtlich, gemeinfrei — nur daraus zitieren):\n${text}` : dos.urheberrecht === "geschuetzt" ? "\n\n(Geschützter Text — keinen Wortlaut zitieren, nur was oben in «» steht.)" : ""}`;
}
