// KADEME 3 (2026-11-21) — question-type coverage as PURE functions (no network, no model). Used by scripts/kademe3-kapsam.ts,
// proved by tests/kademe3.test.ts. The labeller is the ONE rule of the edge (lern-auswahl.frageTyp / frageTypen) — no second copy.
//
//   Payda (target types of a subtopic) = main types of the real exam questions (SBFI + ETH) of the subtopic's MODULE
//   (module = subtopic id without its trailing number: bio-mol-02 → bio-mol, the convention of uzh-prep max-seviye-kalite)
//   ∪ operator types of the UZH programme items (resmi_program.json) that cover the subtopic. NOT «every type × every subtopic».
//   Coverage = per (subtopic × target type) the sources whose MAIN type is that type; a secondary type (a trailing
//   «… und erklären Sie») is listed separately and never fills a cell. Real gap = no source at all with that main type.
import { fnv8, frageTyp, frageTypen, verweistAufAbbildung } from "../supabase/functions/_shared/lern-auswahl.ts";

export const modulVon = (subtopic: string) => subtopic.replace(/-\d+[a-z]?$/i, "");
export const normText = (t: string) => String(t ?? "").replace(/\s+/g, " ").trim();

/** Stable key of a NON-real question. Measured 2026-11-21: oral_card rows are deleted and re-inserted by every exam-sync
 *  (new uuid), paket ids (bio-mol-02:c3:q1) are positions in a daily regenerated file — so the key is the text, as quelleRef
 *  does for eth_protocol/sbfi. material keeps its source_ref (= exam_visuals.id, stable). */
export function etikettSchluessel(source: string, text: string, sourceRef?: string | null): string {
  if (source === "material" && sourceRef) return `material#${sourceRef}`;
  return `${source}#${fnv8(normText(text))}`;
}

export const QUELLEN_GENERIERT = ["generiert", "realitaetsnah", "material", "oral_card", "sidecar_jury"] as const;
export type Quelle = "real" | "real_bild" | "real_text" | "mehrdeutig" | "material_nutzbar" | "generiert" | "realitaetsnah" | "paket" | "material" | "oral_card" | "sidecar_jury";

export interface Etikett { source: string; subtopic: string | null; frageTyp: string | null; typen: string[]; paketTyp?: string | null; concept?: string | null; regelTyp?: string | null; etikettQuelle?: "regel" | "paket"; gruppen?: string[] }
/** Rule label of one question. A paket fragetypen item carries its generator's taxonomy id (paketTyp) — kept next to the rule
 *  label (for the precision report), the rule label stays the label. */
export function etikett(source: string, text: string, subtopic: string | null, extra: { paketTyp?: string | null; concept?: string | null } = {}, version: 1 | 2 = 1): Etikett {
  const typen = frageTypen(text, version);
  const e: Etikett = { source, subtopic, frageTyp: frageTyp({ question_de: text, source }, version), typen };
  if (extra.paketTyp !== undefined) e.paketTyp = extra.paketTyp;
  if (extra.concept !== undefined) e.concept = extra.concept;
  return e;
}

export interface HedefTyp { typ: string; echtModul: number; eth: number; uzh: string[] }
/**
 * Target types of one subtopic. echt = main types of the module's real questions (count), eth = main types of ETH oral
 * questions mapped to the module (count), uzh = programme items whose text has the operator. Order = real frequency in the
 * module (desc), then programme-only types — the rotation asks the type most often examined first. Types without an operator in
 * the taxonomy can never appear (no label) — they are reported, never counted as covered.
 */
export function hedefTypen(echt: Map<string, number>, eth: Map<string, number>, uzh: Map<string, string[]>): HedefTyp[] {
  const alle = new Set([...echt.keys(), ...eth.keys(), ...uzh.keys()]);
  return [...alle].map((typ) => ({ typ, echtModul: echt.get(typ) ?? 0, eth: eth.get(typ) ?? 0, uzh: uzh.get(typ) ?? [] }))
    .sort((a, b) => (b.echtModul + b.eth) - (a.echtModul + a.eth) || b.uzh.length - a.uzh.length || a.typ.localeCompare(b.typ));
}

export interface Zelle { haupt: Partial<Record<Quelle, number>>; neben: Partial<Record<Quelle, number>> }
export interface Frage { quelle: Quelle; typen: string[]; haupt: string | null; gruppen?: string[] }
/** Coverage of one subtopic: target type → sources with that MAIN type (haupt) and sources having it only as a secondary type. */
export function kapsam(hedef: string[], fragen: Frage[]): Record<string, Zelle> {
  const out: Record<string, Zelle> = {};
  for (const t of hedef) {
    const z: Zelle = { haupt: {}, neben: {} };
    for (const f of fragen) {
      if (f.haupt === t) z.haupt[f.quelle] = (z.haupt[f.quelle] ?? 0) + 1;
      else if (f.typen.includes(t)) z.neben[f.quelle] = (z.neben[f.quelle] ?? 0) + 1;
    }
    out[t] = z;
  }
  return out;
}
export const echteLuecke = (z: Zelle) => Object.keys(z.haupt).length === 0;
export const nurNeben = (z: Zelle) => echteLuecke(z) && Object.keys(z.neben).length > 0;

/* PAYDA CORRECTIONS (2026-11-21, measured against the hand matrix bio-mol-02, documents/max-oturum-denetim-2026-11-20.md):
   1. A programme item is an infinitive objective, not a Sie-task: «die Funktionsweise der Enzyme erklären» gave only aciklama, but
      «Funktionsweise / Ablauf / Mechanismus / wie … funktioniert» IS the taxonomy's mekanizma-nasil («Bir süreci sırasıyla …
      anlatmak»). Only for programme texts — the edge labeller is unchanged.
   2. A real exam question that works on a figure («Bild rechts», «Abbildung unten») is an exam on material: the module's count of
      such questions makes materyal-onunde-serbest-anlatim a target type (covered only by material rows; B3 opens them). */
const FUNKTIONSWEISE = /(?<!\p{L})(?:funktionsweise|ablauf|abläufe|mechanismus|mechanismen|wirkungsweise|arbeitsweise|wie [\p{L} ]{0,40}funktionier)/iu;
export function programmTypen(metin: string, version: 1 | 2 = 1): string[] {
  const t = frageTypen(metin, version);
  if (FUNKTIONSWEISE.test(metin) && !t.includes("mekanizma-nasil")) t.push("mekanizma-nasil");
  return t;
}
export const MATERIAL_TYP = "materyal-onunde-serbest-anlatim";
export const arbeitetMitAbbildung = (text: string) => verweistAufAbbildung(text);
/** 3c: a programme item that relates a work to its author and time (UZH en-pr-4, fr-pr-4, de-mue-2) is the eser-baglam type. */
const WERK_ZEIT = /beziehungen zum autor|in das werk des autors|geistesleben der zeit|(?:seiner|ihrer) zeit herzustellen/iu;
export function programmTypenV2(metin: string): string[] {
  const t = programmTypen(metin, 2);
  if (WERK_ZEIT.test(metin) && !t.includes("eser-baglam")) t.push("eser-baglam");
  return t;
}

/* KADEME 3b (2026-11-21, koordinatör): anahtar KAVRAM × tip. Alt konu × tip bio-mol-02'de üç farklı çizimi (Energiediagramm,
   v–[S]-Kurve, Aminosäure-Strukturformel) tek hücrede topluyordu. Kavram grubu = aynı alt konuda aynı term_de'li kavramlar (iki kâğıdın
   ikiz kavramı tek grup). Soru → grup: grubun ayırt edici kelime kökleri (term_de + Begriff birimlerinin başlıkları; alt konunun
   gruplarının yarısından fazlasında geçen kök ayırt edici sayılmaz) metinde en çok geçen grup(lar); hiç geçmezse grupsuz.
   paket ve material zaten kavram başına (concept_id / source_ref). Model yok. */
export interface KonzeptGruppe { key: string; subtopic: string; term: string; ids: string[]; kw: string[] }
const STOP = /^(?:der|die|das|und|oder|eine?n?|mit|von|für|zur|zum|bei|über|unter|ihre?|sein|werden|wird|nicht|sowie|zwischen|durch|aus|nach)$/i;
export const stamm = (w: string) => w.toLowerCase().replace(/[^\p{L}]/gu, "").slice(0, 7);
const woerterVon = (t: string) => String(t ?? "").replace(/^(der|die|das)\s+/i, "").split(/[\s(),—–:;·/«»"'-]+/).filter((w) => w.length >= 5 && !STOP.test(w)).map(stamm).filter((w) => w.length >= 5);
export function konzeptGruppen(konzepte: { id: string; subtopic_id: string; term_de: string }[], begriffe: { concept_id: string; titel: string }[]): Map<string, KonzeptGruppe[]> {
  const bTitel = new Map<string, string[]>(); for (const b of begriffe) bTitel.set(b.concept_id, [...(bTitel.get(b.concept_id) ?? []), b.titel]);
  const proSt = new Map<string, Map<string, KonzeptGruppe>>();
  for (const c of konzepte) {
    const term = normText(c.term_de); const m = proSt.get(c.subtopic_id) ?? new Map(); proSt.set(c.subtopic_id, m);
    const g = m.get(term) ?? { key: `${c.subtopic_id}#${fnv8(term)}`, subtopic: c.subtopic_id, term, ids: [], kw: [] };
    g.ids.push(c.id); g.kw = [...new Set([...g.kw, ...woerterVon(c.term_de), ...(bTitel.get(c.id) ?? []).flatMap(woerterVon)])]; m.set(term, g);
  }
  const out = new Map<string, KonzeptGruppe[]>();
  for (const [st, m] of proSt) {
    const gs = [...m.values()];
    const df = new Map<string, number>(); for (const g of gs) for (const w of g.kw) df.set(w, (df.get(w) ?? 0) + 1);
    for (const g of gs) g.kw = gs.length > 1 ? g.kw.filter((w) => (df.get(w) ?? 0) <= Math.max(1, Math.floor(gs.length / 2))) : g.kw;
    out.set(st, gs);
  }
  return out;
}
/** Groups a question belongs to: the group(s) with the most distinct stems in the text (≥ 1); [] = none. */
export function ordneZu(text: string, gruppen: KonzeptGruppe[]): string[] {
  const t = String(text ?? "").toLowerCase().replace(/[^\p{L}\s]/gu, " ");
  const tw = new Set(t.split(/\s+/).filter((w) => w.length >= 5).map(stamm));
  let best = 0; let keys: string[] = [];
  for (const g of gruppen) { const n = g.kw.filter((w) => tw.has(w)).length; if (n > best) { best = n; keys = [g.key]; } else if (n === best && n > 0) keys.push(g.key); }
  return best > 0 ? keys : [];
}
/* KADEME 3c (2026-11-21): assignment v2. Measured on 40 of the unassigned questions (documents/max-oneri/KADEME3C-…): the
   stems of the concept are not the only signal the question carries. v2 adds, without a model:
   - PRIMARY stems = term_de + Begriff unit titles + glossary[].terim (the paper's own term list)
   - SECONDARY stems = oral_sentences[].de + jury_questions[].de (only when no primary stem hits, and then ≥ 2 distinct hits);
     a stem in the sentences of > 2 % of all groups is language (nicht, einer, diese), not content, and is dropped
   - a question whose only hits are NON-distinctive stems (shared by more than half of the subtopic's groups — «ökonomische Prinzip»
     in both «Das ökonomische Prinzip» groups) goes to every group with the most such hits → usually «mehrdeutig» (does not cover)
   - board stems of the generator («Kernbegriffe zuerst lernen») are stop words
   Ties stay ties (mehrdeutig never covers a cell). */
const STOP_V2 = /^(?:kernbeg|zuerst|lernen|wiederh|devir)$/;
export interface KonzeptQuelle { id: string; subtopic_id: string; term_de: string; glossary?: { terim?: string }[] | null; oral_sentences?: { de?: string }[] | null; jury_questions?: { de?: string }[] | null }
export interface KonzeptGruppeV2 extends KonzeptGruppe { kwVoll: string[]; kw2: string[] }
export function konzeptGruppenV2(konzepte: KonzeptQuelle[], begriffe: { concept_id: string; titel: string }[]): Map<string, KonzeptGruppeV2[]> {
  const bTitel = new Map<string, string[]>(); for (const b of begriffe) bTitel.set(b.concept_id, [...(bTitel.get(b.concept_id) ?? []), b.titel]);
  const w = (t: string) => woerterVon(t).filter((x) => !STOP_V2.test(x));
  const proSt = new Map<string, Map<string, KonzeptGruppeV2>>();
  for (const c of konzepte) {
    const term = normText(c.term_de); const m = proSt.get(c.subtopic_id) ?? new Map(); proSt.set(c.subtopic_id, m);
    const g = m.get(term) ?? { key: `${c.subtopic_id}#${fnv8(term)}`, subtopic: c.subtopic_id, term, ids: [], kw: [], kwVoll: [], kw2: [] };
    g.ids.push(c.id);
    const glos = (Array.isArray(c.glossary) ? c.glossary : []).map((x) => String(x?.terim ?? ""));
    const saetze = [...(Array.isArray(c.oral_sentences) ? c.oral_sentences : []), ...(Array.isArray(c.jury_questions) ? c.jury_questions : [])].map((x) => String(x?.de ?? ""));
    g.kw = [...new Set([...g.kw, ...w(c.term_de), ...(bTitel.get(c.id) ?? []).flatMap(w), ...glos.flatMap(w)])];
    g.kw2 = [...new Set([...g.kw2, ...saetze.flatMap(w)])];
    m.set(term, g);
  }
  // secondary stems come from whole sentences: a stem found in the sentences of more than 2 % of ALL concept groups (nicht, einer,
  // diese, immer, zeigt …) is language, not content — dropped corpus-wide before the per-subtopic distinctiveness filter.
  const alleG = [...proSt.values()].flatMap((m) => [...m.values()]);
  const dfGlobal = new Map<string, number>(); for (const g of alleG) for (const x of g.kw2) dfGlobal.set(x, (dfGlobal.get(x) ?? 0) + 1);
  const globalGrenze = Math.max(3, Math.floor(alleG.length * 0.02));
  for (const g of alleG) g.kw2 = g.kw2.filter((x) => (dfGlobal.get(x) ?? 0) <= globalGrenze);
  const out = new Map<string, KonzeptGruppeV2[]>();
  for (const [st, m] of proSt) {
    const gs = [...m.values()];
    const grenze = Math.max(1, Math.floor(gs.length / 2));
    const df = new Map<string, number>(); for (const g of gs) for (const x of g.kw) df.set(x, (df.get(x) ?? 0) + 1);
    const df2 = new Map<string, number>(); for (const g of gs) for (const x of g.kw2) df2.set(x, (df2.get(x) ?? 0) + 1);
    for (const g of gs) {
      g.kwVoll = g.kw;
      if (gs.length > 1) { g.kw = g.kw.filter((x) => (df.get(x) ?? 0) <= grenze); g.kw2 = g.kw2.filter((x) => (df2.get(x) ?? 0) <= grenze && !g.kw.includes(x)); }
      else g.kw2 = g.kw2.filter((x) => !g.kw.includes(x));
    }
    out.set(st, gs);
  }
  return out;
}
/** v2 assignment: primary distinctive stems → else ≥ 2 secondary distinctive stems → else non-distinctive primary stems; the
 *  group(s) with the most hits; ties keep every tied group (caller: > 1 group = mehrdeutig). [] = none. */
export function ordneZuV2(text: string, gruppen: KonzeptGruppeV2[]): string[] {
  const t = String(text ?? "").toLowerCase().replace(/[^\p{L}\s]/gu, " ");
  const tw = new Set(t.split(/\s+/).filter((x) => x.length >= 5).map(stamm));
  const beste = (feld: (g: KonzeptGruppeV2) => string[], min: number) => {
    let best = 0; let keys: string[] = [];
    for (const g of gruppen) { const n = feld(g).filter((x) => tw.has(x)).length; if (n > best) { best = n; keys = [g.key]; } else if (n === best && n > 0) keys.push(g.key); }
    return best >= min ? keys : [];
  };
  const p = beste((g) => g.kw, 1); if (p.length) return p;
  const s = beste((g) => g.kw2, 2); if (s.length) return s;
  return beste((g) => g.kwVoll, 1);
}
/** Durable askable sources (count as «covered»). paket lives ≤ 3 days, real_bild needs a figure the screen does not have, material
 *  only when released silent (material_nutzbar) — those three never cover a cell. */
export const DAUERHAFT = new Set(["real", "generiert", "realitaetsnah", "oral_card", "sidecar_jury", "material_nutzbar"]);
export const gedecktDauerhaft = (z: Zelle) => Object.keys(z.haupt).some((q) => DAUERHAFT.has(q));
