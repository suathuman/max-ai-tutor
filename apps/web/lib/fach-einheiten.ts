// /exam/[subject] — madde satırlarının birim sayımı (2026-11-21: app/exam/[subject]/page.tsx'ten buraya taşındı; sorgular ve
// hesap aynı, sayfa bu fonksiyonu çağırıyor). Taşınma nedeni: ÇK (çift kavram) kuralının gerçek sorguyla önce/sonra sınanması
// — ladeFachEinheiten(db, userId, fach, REGELN_ALT) = eski sayım.
// ÇK (REGELN.ciftKavram): eski ikizin Lernen birimleri satır sayımından çıkar, yeni ikizinkiler edge'in zwillingsStatus'uyla
// okunur (lib/ikiz-ilerleme.ts); aynı içerik (hash) birleştirmesi ondan SONRA, kalan birimler üzerinde aynen çalışır.
// unitConcept süzülmez: eski oturumların exam_unit_results'ı eski ikizin birimlerini taşır, madde notu (islendi) onları okur.
import { sql } from "drizzle-orm";
import { ikizAnwenden, ladeIkizSicht } from "./ikiz-ilerleme.ts";
import { REGELN, type Regeln } from "./lern-ablauf.ts";

export interface Units { sitzt: number; unsicher: number; offen: number }
type Row<T> = T[];
const rowsOf = <T,>(r: unknown) => ((r as { rows?: T[] }).rows ?? (r as T[])) as Row<T>;
// deno-lint-ignore no-explicit-any
type Db = { execute: (q: any) => Promise<unknown> };

/** mitKonzepten = false → sorgu atılmaz, boş satırlar (sayfanın eski «[[], [], []]» dalı). */
export async function ladeFachEinheiten(db: Db, userId: string | undefined, subjectCode: string, mitKonzepten: boolean, regeln: Pick<Regeln, "ciftKavram"> = REGELN) {
  const inScope = sql`(select subtopic_id from exam_syllabus_topics where subject_code = ${subjectCode} and in_scope)`;
  const [cRows, uRows, kRows] = userId && mitKonzepten ? await Promise.all([
    db.execute(sql`select c.id, c.subtopic_id as sub, c.idx, c.term_de as term from exam_concepts c where c.subtopic_id in ${inScope} order by c.subtopic_id, c.idx`),
    db.execute(sql`
      select u.id as uid, u.concept_id as cid, md5(u.art || '|' || u.phase || '|' || lower(regexp_replace(coalesce(u.inhalt, ''), '\s+', ' ', 'g'))) as h, coalesce(p.status, 'offen') as st
      from exam_units u left join exam_unit_progress p on p.unit_id = u.id and p.user_id = ${userId}
      where u.phase = 'lernen' and u.subtopic_id in ${inScope} and u.id not like '%-vertiefung'`),
    db.execute(sql`select content from exam_knowledge where key = 'kavram-kaynak'`),
  ]) : [[], [], []];
  let kaynak: Record<string, string> = {};
  try { kaynak = JSON.parse(rowsOf<{ content: string }>(kRows)[0]?.content ?? "{}"); } catch { kaynak = {}; }
  const concepts = rowsOf<{ id: string; sub: string; idx: number; term: string }>(cRows);
  const keyOf = new Map(concepts.map((c) => [c.id, `${c.sub}|${c.term}`]));
  const unitConcept = new Map(rowsOf<{ uid: string; cid: string }>(uRows).map((u) => [u.uid, u.cid]));

  /* ÇK: counting rows without the older twin's Lernen units, newer twin's units with the status read together. Off / no twin in
     this subject → zRows = the query rows (old count). */
  const sicht = userId ? await ladeIkizSicht(db, userId, [...new Set(concepts.map((c) => c.sub))], regeln) : null;
  const zRows = sicht ? ikizAnwenden(rowsOf<{ uid: string; cid: string; h: string; st: string }>(uRows).map((u) => ({ ...u, phase: "lernen", status: u.st })), (u) => u.uid, sicht).map((u) => ({ ...u, st: u.status }))
    : rowsOf<{ uid: string; cid: string; h: string; st: string }>(uRows);
  // Birim durumu: aynı içerik (hash) satır içinde en iyi durumu alır.
  const RANG: Record<string, number> = { offen: 0, unsicher: 1, sitzt: 2, gefestigt: 3 };
  const unitsBy = new Map<string, Map<string, string>>();
  for (const u of zRows) {
    const k = keyOf.get(u.cid); if (!k) continue;
    const m = unitsBy.get(k) ?? unitsBy.set(k, new Map()).get(k)!;
    const alt = m.get(u.h); if (!alt || RANG[u.st] > RANG[alt]) m.set(u.h, u.st);
  }
  // Ham birim sayısı (birleşik satırın iki kavramı da sayılır), durum hash'ten.
  const rawCount = new Map<string, { h: string }[]>();
  for (const u of zRows) { const k = keyOf.get(u.cid); if (k) (rawCount.get(k) ?? rawCount.set(k, []).get(k)!).push(u); }
  const unitsOf = (k: string): Units => {
    const st = unitsBy.get(k); const raw = rawCount.get(k) ?? [];
    const out = { sitzt: 0, unsicher: 0, offen: 0 };
    for (const u of raw) { const s = st?.get(u.h) ?? "offen"; if (s === "sitzt" || s === "gefestigt") out.sitzt++; else if (s === "unsicher") out.unsicher++; else out.offen++; }
    return out;
  };
  return { kaynak, concepts, keyOf, unitConcept, unitsOf, sicht };
}
