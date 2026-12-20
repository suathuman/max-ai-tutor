// ÇİFT KAVRAM — web ilerleme sayaçları (2026-11-21, REGELN.ciftKavram).
// Edge (fix/cift-kavram, REGELN_EDGE.ciftKavram) Lernen'de eski ikizi (bio-p01 ↔ bio-p01b, aynı alt konu + aynı term_de) artık
// planlamıyor; eski ikizin ilerlemesi eşlenen yeni birimde okunuyor. Web sayaçları eski ikizin Lernen birimlerini de sayınca bu
// birimler bir daha «sitzt» olamayacağı için yüzde %100'e ulaşamıyordu (/api/exam/fortschritt, lib/exam-plan.ts kalanBirim,
// lib/prognose.ts einheiten, app/exam/[subject]/page.tsx).
//
// TEK TANIM: eşleme kuralı edge'in saf fonksiyonlarıdır (supabase/functions/_shared/lern-auswahl.ts — importsuz dosya;
// next.config externalDir + tsconfig allowImportingTsExtensions). Burada yalnız okuma ve uygulama var, kopya mantık yok.
// Uygulama YALNIZ phase «lernen» birimlerine: eski ikizin Lernen birimi paydadan çıkar, eşlenen yeni Lernen birimi
// zwillingsStatus sonucunu alır. Prüfung birimleri ve sayımları değişmez (edge kuralı da Prüfung'a uygulanmıyor).
// Kural kapalıysa ya da kapsamda ikiz yoksa yükleyici null döner → çağıran yer eski hesabı aynen çalıştırır.
import { sql } from "drizzle-orm";
import { ciftKavramlar, zwillingsEinheiten, zwillingsKapsama, zwillingsStatus, type EinheitKurz, type KavramZeile } from "../../../supabase/functions/_shared/lern-auswahl.ts";
import { REGELN, type Regeln } from "./lern-ablauf.ts";

export type Stand = { status: string; sitzt_am?: string | null };
export interface IkizEinheit extends EinheitKurz { subtopic_id: string }
export interface IkizSicht {
  /** eski kavram id → yeni ikizin id (ciftKavramlar) */
  ersetzt: Map<string, string>;
  /** paydadan çıkan birimler: eski ikizin phase «lernen» birimleri */
  ohne: Set<string>;
  /** yeni ikizin phase «lernen» birimlerinin birlikte okunan durumu (yalnız eşlenen ve bir kaydı olan birimler) */
  status: Map<string, string>;
  /** ikiz kavramların bütün birimleri + kayıttaki ham durum — toplam sayım düzeltmesi (ikizDelta) için */
  einheiten: (IkizEinheit & { roh: string })[];
}
type Schalter = Pick<Regeln, "ciftKavram">;

/** Saf çekirdek. units = ikiz kavramların (eski + yeni) BÜTÜN birimleri — edge ladeEinheitenplan'daki gibi her phase;
 *  sonuç yalnız Lernen birimlerine uygulanır. Kapalı ya da ikiz yok → null. */
export function ikizSicht(concepts: KavramZeile[], kaynak: Record<string, string>, units: IkizEinheit[], fortschritt: Map<string, Stand>, regeln: Schalter = REGELN): IkizSicht | null {
  if (!regeln.ciftKavram) return null;
  const ersetzt = ciftKavramlar(concepts, kaynak);
  if (!ersetzt.size) return null;
  const neuIds = new Set(ersetzt.values());
  const neu = units.filter((u) => neuIds.has(u.concept_id)), alt = units.filter((u) => ersetzt.has(u.concept_id));
  const { paare } = zwillingsEinheiten(neu, alt, ersetzt);
  const P = zwillingsStatus(fortschritt, paare);
  const status = new Map<string, string>();
  for (const u of neu) if (u.phase === "lernen" && paare.has(u.id) && P.get(u.id)) status.set(u.id, P.get(u.id)!.status);
  return {
    ersetzt,
    ohne: new Set(alt.filter((u) => u.phase === "lernen").map((u) => u.id)),
    status,
    einheiten: [...neu, ...alt].map((u) => ({ ...u, roh: fortschritt.get(u.id)?.status ?? "offen" })),
  };
}

/** Birim satırlarına uygulama: eski ikizin Lernen birimi düşer, yeni Lernen birimi birlikte okunan durumu alır. Prüfung satırı aynen. */
export function ikizAnwenden<T extends { phase: string; status: string }>(rows: T[], uid: (r: T) => string, sicht: IkizSicht | null): T[] {
  if (!sicht) return rows;
  return rows.filter((r) => !(r.phase === "lernen" && sicht.ohne.has(uid(r))))
    .map((r) => (r.phase === "lernen" && sicht.status.has(uid(r)) ? { ...r, status: sicht.status.get(uid(r))! } : r));
}

const SITZT = (s: string) => s === "sitzt" || s === "gefestigt";
/** Toplam sayımın düzeltmesi (prognose: ders başına lernen / sitzt / gefestigt), alt konu başına fark. Yalnız Lernen birimleri. */
export function ikizDelta(sicht: IkizSicht | null): Map<string, { lernen: number; sitzt: number; gefestigt: number }> {
  const out = new Map<string, { lernen: number; sitzt: number; gefestigt: number }>();
  if (!sicht) return out;
  const d = (sub: string) => out.get(sub) ?? out.set(sub, { lernen: 0, sitzt: 0, gefestigt: 0 }).get(sub)!;
  for (const u of sicht.einheiten) {
    if (u.phase !== "lernen") continue;
    if (sicht.ohne.has(u.id)) { const x = d(u.subtopic_id); x.lernen--; if (SITZT(u.roh)) x.sitzt--; if (u.roh === "gefestigt") x.gefestigt--; continue; }
    const neu = sicht.status.get(u.id);
    if (neu === undefined || neu === u.roh) continue;
    const x = d(u.subtopic_id);
    x.sitzt += Number(SITZT(neu)) - Number(SITZT(u.roh));
    x.gefestigt += Number(neu === "gefestigt") - Number(u.roh === "gefestigt");
  }
  return out;
}

/** Kavram düzeyi (exam-plan 4. adım «işlenmemiş kavram kaldı mı»): eski ikiz kavram paydadan çıkar; yeni ikizin kapsama satırı
 *  yoksa eskininki sayılır — edge buildExamDirective'in kuralı (zwillingsKapsama, tek tanım). conceptIds = alt konunun kavramları,
 *  covered = kapsama satırı olan kavram id'leri. */
export function ikizKonzeptStand(conceptIds: string[], covered: Set<string>, ersetzt: Map<string, string>): { touched: number; gesamt: number } {
  const da = new Set(conceptIds);
  const cov = zwillingsKapsama(new Map([...covered].map((id) => [id, true] as const)), ersetzt);
  const zaehlt = conceptIds.filter((id) => !(ersetzt.has(id) && da.has(ersetzt.get(id)!)));
  return { touched: zaehlt.filter((id) => cov.has(id)).length, gesamt: zaehlt.length };
}

// ── Yükleyici (sunucu, yalnız SELECT) ──────────────────────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;
const rowsOf = (r: unknown) => ((r as { rows?: Row[] }).rows ?? (r as Row[])) as Row[];
// deno-lint-ignore no-explicit-any
type Db = { execute: (q: any) => Promise<unknown> };
const iso = (v: unknown) => (v == null ? null : v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString());

/** subtopics = null → bütün alt konular (prognose). Kapalıyken hiçbir sorgu atılmaz; ikiz yoksa yalnız kavram satırları okunur.
 *  Okuma hatası → null + console.error: ekran eski sayımı gösterir (ekran düşmez, sayaç da yarım kalmaz). */
export async function ladeIkizSicht(db: Db, userId: string, subtopics: string[] | null, regeln: Schalter = REGELN): Promise<IkizSicht | null> {
  if (!regeln.ciftKavram) return null;
  if (subtopics && !subtopics.length) return null;
  try { return await ladeIkizSichtRoh(db, userId, subtopics, regeln); } catch (e) { console.error("[ikiz-ilerleme] twin rule not applied (old counts shown):", e); return null; }
}
/** Kavram satırları + ikiz eşlemesi (eski id → yeni id). Kapalı / ikiz yok → null. Okuma hatası → null + console.error. */
export async function ladeErsetzt(db: Db, subtopics: string[] | null, regeln: Schalter = REGELN): Promise<{ concepts: KavramZeile[]; kaynak: Record<string, string>; ersetzt: Map<string, string> } | null> {
  if (!regeln.ciftKavram) return null;
  if (subtopics && !subtopics.length) return null;
  try { return await ladeErsetztRoh(db, subtopics); } catch (e) { console.error("[ikiz-ilerleme] twin rule not applied (old counts shown):", e); return null; }
}
async function ladeErsetztRoh(db: Db, subtopics: string[] | null) {
  const subFilter = subtopics ? sql`where c.subtopic_id in (${sql.join(subtopics.map((s) => sql`${s}`), sql`, `)})` : sql``;
  const concepts = rowsOf(await db.execute(sql`select c.id, c.subtopic_id, c.idx, c.term_de from exam_concepts c ${subFilter}`))
    .map((c) => ({ id: String(c.id), subtopic_id: String(c.subtopic_id), idx: Number(c.idx), term_de: String(c.term_de ?? "") }));
  let kaynak: Record<string, string> = {};
  try { kaynak = JSON.parse(String(rowsOf(await db.execute(sql`select content from exam_knowledge where key = 'kavram-kaynak'`))[0]?.content ?? "{}")); } catch { kaynak = {}; }
  const ersetzt = ciftKavramlar(concepts, kaynak);
  return ersetzt.size ? { concepts, kaynak, ersetzt } : null;
}
async function ladeIkizSichtRoh(db: Db, userId: string, subtopics: string[] | null, regeln: Schalter): Promise<IkizSicht | null> {
  const e = await ladeErsetztRoh(db, subtopics);
  if (!e) return null;
  const { concepts, kaynak, ersetzt } = e;
  const ids = [...new Set([...ersetzt.keys(), ...ersetzt.values()])];
  const units = rowsOf(await db.execute(sql`select u.id, u.concept_id, u.art, u.phase, u.titel, u.subtopic_id, p.status, p.sitzt_am
    from exam_units u left join exam_unit_progress p on p.unit_id = u.id and p.user_id = ${userId}
    where u.concept_id in (${sql.join(ids.map((x) => sql`${x}`), sql`, `)}) and u.id not like '%-vertiefung' order by u.idx`));
  const fortschritt = new Map<string, Stand>();
  for (const u of units) if (u.status != null) fortschritt.set(String(u.id), { status: String(u.status), sitzt_am: iso(u.sitzt_am) });
  return ikizSicht(concepts, kaynak,
    units.map((u) => ({ id: String(u.id), concept_id: String(u.concept_id), art: String(u.art), phase: u.phase == null ? null : String(u.phase), titel: u.titel == null ? null : String(u.titel), subtopic_id: String(u.subtopic_id) })),
    fortschritt, regeln);
}
