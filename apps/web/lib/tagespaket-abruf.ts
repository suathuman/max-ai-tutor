// TAGESPAKET AYRINTISI (2026-10-24, uzh-prep E). Punkta yalnız paketin `live` görünümü girer; MAX musterantwort, beispiele,
// fragetypen ve 20-dk aufgabenstellung'u material_abrufen «paket <Begriff> <feld>» ile o an çeker. Kaynak: exam_knowledge
// 'tagespaket:<subtopic>:<tarih>' (scripts/tagespaket-sync.mjs), son 4 gün, en yenisi önce. Bulunamazsa açıkça söyler.
import { sql } from "drizzle-orm";
import { getDb } from "@max/db";

const md = (t: unknown) => String(t ?? "").replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
const norm = (t: string) => t.toLowerCase().normalize("NFC").replace(/[«»"]/g, "").trim();

interface Konzept {
  concept_id: string; term_de: string;
  volle_punktzahl?: { musterantwort?: string };
  beispiele?: { typ?: string; aufgabe?: string; loesung?: string }[];
  fragetypen?: { id?: string; typ?: string; frage?: string; erwartet?: string[]; nachfragen?: string[] }[];
  aufgabenstellung_20min?: { sachverhalt?: string; fragen?: string[]; erwartet?: string[] } | null;
}

export async function paketAbrufen(begriff: string, feld: string): Promise<string> {
  const seit = new Date(Date.now() - 4 * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" });
  const rows = (await getDb().execute(sql`select key, content from exam_knowledge where key like 'tagespaket:%' and split_part(key, ':', 3) >= ${seit} order by split_part(key, ':', 3) desc`)) as unknown as { key: string; content: string }[];
  const b = norm(begriff);
  let k: Konzept | undefined;
  for (const r of rows) {
    const ks = ((JSON.parse(r.content) as { konzepte?: Konzept[] }).konzepte ?? []);
    k = ks.find((x) => norm(x.term_de) === b) ?? ks.find((x) => norm(x.term_de).includes(b) || b.includes(norm(x.term_de)));
    if (k) break;
  }
  if (!k) return `Im Tagespaket steht nichts zu «${begriff}». Arbeite mit dem, was im Punkt steht, und erfinde nichts.`;
  const kopf = `TAGESPAKET «${md(k.term_de)}» — ${feld} (KI-generiert, nur für dich, nicht vorlesen):\n`;
  if (feld === "musterantwort") return k.volle_punktzahl?.musterantwort ? kopf + md(k.volle_punktzahl.musterantwort) : `Keine Musterantwort im Paket zu «${k.term_de}».`;
  if (feld === "beispiele") return k.beispiele?.length ? kopf + k.beispiele.map((x) => `- (${x.typ ?? "aufgabe"}) ${md(x.aufgabe)} — Lösung: ${md(x.loesung)}`).join("\n") : `Keine Beispiele im Paket zu «${k.term_de}».`;
  if (feld === "fragetypen") return k.fragetypen?.length ? kopf + k.fragetypen.map((x) => `- [${x.id ?? ""}] (${x.typ ?? ""}) ${md(x.frage)}${x.erwartet?.length ? `\n  ERWARTET: ${x.erwartet.map(md).join(" · ")}` : ""}${x.nachfragen?.length ? `\n  NACHFRAGEN: ${x.nachfragen.map(md).join(" | ")}` : ""}`).join("\n") : `Keine Fragetypen im Paket zu «${k.term_de}».`;
  const a = k.aufgabenstellung_20min;
  return a?.sachverhalt ? `${kopf}SACHVERHALT: ${md(a.sachverhalt)}${a.fragen?.length ? `\nFRAGEN: ${a.fragen.map(md).join(" | ")}` : ""}${a.erwartet?.length ? `\nERWARTET: ${a.erwartet.map(md).join(" · ")}` : ""}` : `Keine 20-Minuten-Aufgabe im Paket zu «${k.term_de}».`;
}
