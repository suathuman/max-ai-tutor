// KADEME 3 — question-type PAYDA + COVERAGE + TAG FILE (read-only on the DB: GET only; 2026-11-21).
//   deno run -A --env-file=~/max/.env.local scripts/kademe3-kapsam.ts [--out <dir>]
// Writes ONE new file in uzh-prep: data/max-soru-tipi-etiket-genel.json
//   etiketler : rule label (lern-auswahl.frageTyp) of every generiert / realitaetsnah / material / oral_card / sidecar_jury row and
//               every paket (Tagespaket) fragenleiter + fragetypen item, keyed by kademe3-lib.etikettSchluessel
//   hedef     : target types per subtopic (module's real exam types ∪ UZH programme operators) — exam-sync carries it to
//               exam_knowledge «typhedef:<subtopic>», the edge reads it there (absent → Kademe 2 behaviour)
//   kapsam    : subtopic × target type → sources with that MAIN type; secondary types separately
//   luecken   : real gaps (no source at all), in calendar order (data/ders-pdf-takvimi.json)
import { ECHT_QUELLEN, frageTyp as frageTypR, frageTypen as frageTypenR, quelleRef, verweistAufAbbildung, verweistAufText } from "../supabase/functions/_shared/lern-auswahl.ts";
import { DAUERHAFT, gedecktDauerhaft, konzeptGruppen, konzeptGruppenV2, ordneZu, ordneZuV2, programmTypenV2, type KonzeptGruppe, arbeitetMitAbbildung, MATERIAL_TYP, programmTypen, etikett, etikettSchluessel, type Etikett, type Frage, hedefTypen, kapsam, echteLuecke, modulVon, normText, nurNeben, type Quelle, QUELLEN_GENERIERT } from "./kademe3-lib.ts";

const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const UZH = Deno.env.get("UZH_PREP_DIR") ?? "~/UZH/uzh-prep";
const arg = (n: string) => (Deno.args.includes(n) ? Deno.args[Deno.args.indexOf(n) + 1] : null);
const outDir = arg("--out") ?? `${UZH}/data`;
// KADEME 3c: --regel 1 reproduces the 3b file (rule 1, assignment v1); default 2 = rule version 2 + concept assignment v2 + text-bound
// real tasks as their own source (real_text). The version is written into the file (_regel) and printed.
const REGEL: 1 | 2 = arg("--regel") === "1" ? 1 : 2;
const frageTyp = (q: { question_de: string; source?: string }) => frageTypR(q, REGEL);
const frageTypen = (t: string) => frageTypenR(t, REGEL);
console.error(`kademe3-kapsam: Regelversion ${REGEL}`);
async function all<T>(table: string, select: string, filter = ""): Promise<T[]> {
  const rows: T[] = [];
  for (let off = 0; ; off += 1000) {
    const r = await fetch(`${U}/rest/v1/${table}?select=${encodeURIComponent(select)}${filter}`, { method: "GET", headers: { apikey: K, Authorization: `Bearer ${K}`, Range: `${off}-${off + 999}` } });
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`);
    const j = await r.json() as T[]; rows.push(...j); if (j.length < 1000) break;
  }
  return rows;
}
type QRow = { id: string; subject_code: string; subtopic_id: string | null; source: string; source_ref: string | null; question_de: string; meta: Record<string, unknown> | null };
type Paket = { konzepte?: { concept_id: string; term_de?: string; takma_von?: string; fragenleiter?: { id: string; afb: string; frage: string }[]; fragetypen?: { id: string; typ?: string; afb?: string; frage: string }[]; live?: { fragenleiter?: { id: string; afb: string; frage: string }[] } }[] };

const [Q, T, V, KN] = await Promise.all([
  all<QRow>("exam_questions", "id,subject_code,subtopic_id,source,source_ref,question_de,meta"),
  all<{ subtopic_id: string; subject_code: string; sort_order: number; title_de: string | null; in_scope: boolean | null }>("exam_syllabus_topics", "subtopic_id,subject_code,sort_order,title_de,in_scope"),
  all<{ id: string }>("exam_visuals", "id"),
  all<{ key: string }>("exam_knowledge", "key", "&key=like.tagespaket:*"),
]);
const [KZ, BG] = await Promise.all([
  all<{ id: string; subtopic_id: string; term_de: string; glossary: { terim?: string }[] | null; oral_sentences: { de?: string }[] | null; jury_questions: { de?: string }[] | null }>("exam_concepts", "id,subtopic_id,term_de,glossary,oral_sentences,jury_questions"),
  all<{ concept_id: string; titel: string }>("exam_units", "concept_id,titel", "&art=eq.begriff"),
]);
const GRUPPEN = REGEL >= 2 ? konzeptGruppenV2(KZ, BG) : konzeptGruppen(KZ, BG);
const gruppeVonKonzept = new Map<string, string>(); for (const gs of GRUPPEN.values()) for (const g of gs) for (const id of g.ids) gruppeVonKonzept.set(id, g.key);
// deno-lint-ignore no-explicit-any
const zuordnen = (st: string | null, text: string) => (st ? (REGEL >= 2 ? ordneZuV2(text, (GRUPPEN.get(st) ?? []) as any) : ordneZu(text, GRUPPEN.get(st) ?? [])) : []);
// newest paket per subtopic (the edge loads only the last days — the date is reported per subtopic)
const neuester = new Map<string, string>();
for (const { key } of KN) { const [, st, tag] = key.split(":"); if (!st || !tag) continue; if (!neuester.has(st) || key > neuester.get(st)!) neuester.set(st, key); }
const pakete = new Map<string, { key: string; p: Paket }>();
const keys = [...neuester.values()];
for (let i = 0; i < keys.length; i += 40) {
  const part = keys.slice(i, i + 40);
  const rows = await all<{ key: string; content: string }>("exam_knowledge", "key,content", `&key=in.(${part.map((k) => `"${k}"`).join(",")})`);
  for (const r of rows) { try { pakete.set(r.key.split(":")[1], { key: r.key, p: JSON.parse(r.content) as Paket }); } catch { /* broken JSON: counted below */ } }
}

const programm = JSON.parse(Deno.readTextFileSync(`${UZH}/data/resmi_program.json`)).dersler as Record<string, { bloklar?: { ad: string; maddeler: { id: string; metin: string; kapsayan?: string[] }[] }[] }>;
const ethSozlu = JSON.parse(Deno.readTextFileSync(`${UZH}/data/eth_sozlu.json`)).kayitlar as { id: string; ders: string; sorular: string[]; soruKonulari?: string[][] }[];
const takvim = JSON.parse(Deno.readTextFileSync(`${UZH}/data/ders-pdf-takvimi.json`)).plan as { tarih: string; pdfId: string; ders: string; durum: string; konular?: string[] }[];

// ── labels of the non-real sources + paket ──────────────────────────────────────────────────────────────────────────
const etiketten: Record<string, Etikett> = {};
const fragenVon = new Map<string, Frage[]>(); // subtopic → questions of every source (main + all types)
const push = (st: string | null, f: Frage) => { if (!st) return; const l = fragenVon.get(st) ?? []; l.push(f); fragenVon.set(st, l); };
const visuals = new Set(V.map((v) => v.id));
const echtTexte = new Set<string>();
let matNutzbar = 0;
for (const q of Q) {
  if (ECHT_QUELLEN.has(q.source)) {
    echtTexte.add(normText(q.question_de));
    // a real task that points at a figure the screen does not have is NOT askable orally (lern-auswahl skips it) → own source
    const gr = zuordnen(q.subtopic_id, q.question_de);
    // 3c: a task that needs its own text (line refs, cloze, V/F «( ) Justification») is not askable orally either → real_text
    push(q.subtopic_id, { quelle: verweistAufAbbildung(q.question_de) ? "real_bild" : REGEL >= 2 && verweistAufText(q.question_de) ? "real_text" : "real", haupt: frageTyp(q), typen: frageTypen(q.question_de), gruppen: gr });
    // real labels too (keyed by quelleRef): the edge derives the type of an asked question at READ time from this map (Kademe 3b, 3.)
    etiketten[quelleRef(q)!] = { ...etikett(q.source, q.question_de, q.subtopic_id, {}, REGEL), gruppen: gr, etikettQuelle: "regel" };
    continue;
  }
  if (!(QUELLEN_GENERIERT as readonly string[]).includes(q.source)) continue;
  const e: Etikett = { ...etikett(q.source, q.question_de, q.subtopic_id, {}, REGEL), etikettQuelle: "regel" };
  let quelle = q.source as Quelle;
  if (q.source === "material") {
    const m = (q.meta ?? {}) as { freigegeben?: boolean; stumm?: boolean };
    if (m.freigegeben === true && m.stumm === true && visuals.has(q.source_ref ?? "")) { matNutzbar++; quelle = "material_nutzbar"; }
    const g = gruppeVonKonzept.get(String(q.source_ref ?? "").split(":")[0]); e.gruppen = g ? [g] : [];
  } else e.gruppen = zuordnen(q.subtopic_id, q.question_de);
  etiketten[etikettSchluessel(q.source, q.question_de, q.source_ref)] = e;
  push(q.subtopic_id, { quelle, haupt: e.frageTyp, typen: e.typen, gruppen: e.gruppen });
}
const paketAbgleich = { fragetypen: 0, mitTaxonomieTyp: 0, gleich: 0, regelNull: 0, ungleich: [] as { paketTyp: string; regel: string | null; frage: string }[] };
const taxo = JSON.parse(Deno.readTextFileSync(`${UZH}/data/soru-tipi-taksonomisi.json`));
const TAXO_IDS = new Set<string>(taxo.tipler.map((t: { id: string }) => t.id));
// types without an operator in the taxonomy: the rule can never give them — the generator's paketTyp is kept, not compared
const OHNE_OPERATOR = new Set<string>(taxo.tipler.filter((t: { operatorler?: string[] }) => !(t.operatorler ?? []).length).map((t: { id: string }) => t.id));
let paketOhneOperatorTyp = 0;
for (const [st, { p }] of pakete) {
  for (const k of p.konzepte ?? []) {
    if (k.takma_von) continue;
    const leiter = [...(k.fragenleiter ?? []), ...(k.live?.fragenleiter ?? [])];
    const seen = new Set<string>();
    for (const f of leiter) {
      const n = normText(f.frage); if (!n || seen.has(n)) continue; seen.add(n);
      const g = gruppeVonKonzept.get(k.concept_id);
      const e: Etikett = { ...etikett("paket", f.frage, st, { concept: k.concept_id }, REGEL), etikettQuelle: "regel", gruppen: g ? [g] : [] };
      etiketten[etikettSchluessel("paket", f.frage)] = e;
      push(st, { quelle: "paket", haupt: e.frageTyp, typen: e.typen, gruppen: e.gruppen });
    }
    for (const f of k.fragetypen ?? []) {
      const n = normText(f.frage); if (!n || seen.has(n)) continue; seen.add(n);
      const pt = f.typ && TAXO_IDS.has(f.typ) ? f.typ : null;
      const g = gruppeVonKonzept.get(k.concept_id);
      const e: Etikett = { ...etikett("paket", f.frage, st, { paketTyp: f.typ ?? null, concept: k.concept_id }, REGEL), etikettQuelle: "regel", gruppen: g ? [g] : [] };
      const regel = e.frageTyp;
      /* HAKEMLİK (2026-11-21, documents/max-oneri/KADEME3B-…): 40 kör örnekte kural 13, paket 10, hiçbiri 17 → kural kalır; ama kuralın
         null olduğu 8 örnekte paket 7 doğru → kural null + paket operatörlü taksonomi tipi ise paket etiketi. */
      if (regel === null && pt && !OHNE_OPERATOR.has(pt)) { e.frageTyp = pt; e.etikettQuelle = "paket"; }
      etiketten[etikettSchluessel("paket", f.frage)] = e;
      push(st, { quelle: "paket", haupt: e.frageTyp, typen: e.typen, gruppen: e.gruppen });
      paketAbgleich.fragetypen++; if (pt && OHNE_OPERATOR.has(pt)) paketOhneOperatorTyp++;
      if (pt && !OHNE_OPERATOR.has(pt)) {
        paketAbgleich.mitTaxonomieTyp++;
        if (regel === pt) paketAbgleich.gleich++;
        else if (regel === null) paketAbgleich.regelNull++;
        else if (paketAbgleich.ungleich.length < 400) paketAbgleich.ungleich.push({ paketTyp: pt, regel, frage: normText(f.frage).slice(0, 160) });
      }
    }
  }
}

// ── payda ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const themen = T.filter((t) => t.in_scope !== false);
const modulEcht = new Map<string, Map<string, number>>(); // module → main type → n (DB real questions with a subtopic)
// eth_protocol rows of the DB are the same memory protocols as eth_sozlu.json (mostly without subtopic) → ETH is counted ONCE, from
// eth_sozlu.json's per-question soruKonulari mapping; the DB part is SBFI (sbfi_aufgabe, sbfi) + ETH written.
for (const q of Q) {
  if (!ECHT_QUELLEN.has(q.source) || q.source === "eth_protocol" || !q.subtopic_id) continue;
  const m = modulVon(q.subtopic_id); const mm = modulEcht.get(m) ?? new Map(); modulEcht.set(m, mm);
  if (arbeitetMitAbbildung(q.question_de)) mm.set(MATERIAL_TYP, (mm.get(MATERIAL_TYP) ?? 0) + 1);
  const t = frageTyp(q); if (!t) continue;
  mm.set(t, (mm.get(t) ?? 0) + 1);
}
const modulEth = new Map<string, Map<string, number>>(); // ETH oral memory protocols mapped by soruKonulari
let ethOhneTyp = 0, ethGezaehlt = 0;
for (const r of ethSozlu) (r.sorular ?? []).forEach((s, i) => {
  const subs = r.soruKonulari?.[i] ?? []; if (!subs.length) return;
  const t = frageTyp({ question_de: s }); if (!t) { ethOhneTyp++; return; } ethGezaehlt++;
  for (const m of new Set(subs.map(modulVon))) { const mm = modulEth.get(m) ?? new Map(); mm.set(t, (mm.get(t) ?? 0) + 1); modulEth.set(m, mm); }
});
const uzhVon = new Map<string, Map<string, string[]>>(); // subtopic → type → programme item ids
const uzhOhneTyp: { id: string; metin: string }[] = [];
for (const d of Object.values(programm)) for (const b of d.bloklar ?? []) for (const m of b.maddeler ?? []) {
  const typen = REGEL >= 2 ? programmTypenV2(m.metin) : programmTypen(m.metin);
  if (!typen.length) uzhOhneTyp.push({ id: m.id, metin: m.metin });
  for (const st of m.kapsayan ?? []) { const mm = uzhVon.get(st) ?? new Map<string, string[]>(); for (const t of typen) mm.set(t, [...(mm.get(t) ?? []), m.id]); uzhVon.set(st, mm); }
}

// ── calendar order ──────────────────────────────────────────────────────────────────────────────────────────────────
const kagitDa = (id: string) => { try { Deno.statSync(`${UZH}/data/konu-pdf/${id}.json`); return true; } catch { return false; } };
const imTakvim = new Map<string, { pdfId: string; tarih: string; durum: string; kagit: boolean }>();
for (const p of [...takvim].sort((a, b) => a.tarih.localeCompare(b.tarih))) for (const st of p.konular ?? []) if (!imTakvim.has(st)) imTakvim.set(st, { pdfId: p.pdfId, tarih: p.tarih, durum: p.durum, kagit: kagitDa(p.pdfId) });

const hedef: Record<string, ReturnType<typeof hedefTypen>> = {};
const kapsamOut: Record<string, ReturnType<typeof kapsam>> = {};
type Takvim = { pdfId: string; tarih: string; durum: string; kagit: boolean } | null;
// subtopic level: a gap = no DURABLE askable source with that main type (paket ≤3 days, real_bild, unreleased material do not cover)
const luecken: { subtopic: string; fach: string; titel: string | null; typ: string; nurNebentyp: boolean; nurFluechtig: string[]; echtModul: number; eth: number; uzh: string[]; takvim: Takvim }[] = [];
// concept level (KEY of Kademe 3b): concept group × target type
const kapsamKonzept: Record<string, Record<string, { term: string; ids: string[]; zellen: ReturnType<typeof kapsam> }>> = {};
const lueckenKonzept: { subtopic: string; gruppe: string; term: string; typ: string; nurNebentyp: boolean; nurFluechtig: string[]; takvim: Takvim }[] = [];
const fluechtig = (z: { haupt: Record<string, number> }) => Object.keys(z.haupt).filter((q) => !DAUERHAFT.has(q));
for (const t of themen) {
  const m = modulVon(t.subtopic_id);
  const h = hedefTypen(modulEcht.get(m) ?? new Map(), modulEth.get(m) ?? new Map(), uzhVon.get(t.subtopic_id) ?? new Map());
  hedef[t.subtopic_id] = h;
  const fr = fragenVon.get(t.subtopic_id) ?? [];
  const k = kapsam(h.map((x) => x.typ), fr);
  kapsamOut[t.subtopic_id] = k;
  const tk = imTakvim.get(t.subtopic_id) ?? null;
  for (const x of h) if (!gedecktDauerhaft(k[x.typ])) luecken.push({ subtopic: t.subtopic_id, fach: t.subject_code, titel: t.title_de, typ: x.typ, nurNebentyp: nurNeben(k[x.typ]) && !fluechtig(k[x.typ]).length, nurFluechtig: fluechtig(k[x.typ]), echtModul: x.echtModul, eth: x.eth, uzh: x.uzh, takvim: tk });
  const kk: typeof kapsamKonzept[string] = {};
  for (const g of GRUPPEN.get(t.subtopic_id) ?? []) {
    // a question tied between several groups (e.g. SBFI 2022a a12: «substratspezifisch» + v–[S]-Kurve → Enzyme I AND Hemmung/Enzymklassen)
    // is listed as «mehrdeutig» and does NOT cover — otherwise it falsely closes a cell of the wrong drawing (Energiediagramm).
    const zellen = kapsam(h.map((x) => x.typ), fr.filter((f) => f.gruppen?.includes(g.key)).map((f) => (f.gruppen!.length > 1 ? { ...f, quelle: "mehrdeutig" as Quelle } : f)));
    kk[g.key] = { term: g.term, ids: g.ids, zellen };
    for (const x of h) if (!gedecktDauerhaft(zellen[x.typ])) lueckenKonzept.push({ subtopic: t.subtopic_id, gruppe: g.key, term: g.term, typ: x.typ, nurNebentyp: nurNeben(zellen[x.typ]), nurFluechtig: fluechtig(zellen[x.typ]), takvim: tk });
  }
  kapsamKonzept[t.subtopic_id] = kk;
}
luecken.sort((a, b) => (a.takvim?.tarih ?? "9999").localeCompare(b.takvim?.tarih ?? "9999") || a.subtopic.localeCompare(b.subtopic) || b.echtModul - a.echtModul);
lueckenKonzept.sort((a, b) => (a.takvim?.tarih ?? "9999").localeCompare(b.takvim?.tarih ?? "9999") || a.subtopic.localeCompare(b.subtopic) || a.term.localeCompare(b.term));
const konzeptPaare = Object.values(kapsamKonzept).reduce((n, kk) => n + Object.values(kk).reduce((m, g) => m + Object.keys(g.zellen).length, 0), 0);
const fragenOhneGruppe = [...fragenVon.values()].flat().filter((f) => !(f.gruppen ?? []).length).length;

const paare = Object.values(hedef).reduce((n, h) => n + h.length, 0);
const proQuelle: Record<string, number> = {};
for (const k of Object.values(kapsamOut)) for (const z of Object.values(k)) for (const q of Object.keys(z.haupt)) proQuelle[q] = (proQuelle[q] ?? 0) + 1;
// paket coverage is ephemeral: the edge loads a paket only ≤ 3 days old (exam-mode «tage»). Cells covered ONLY by a paket:
const nurPaket = Object.values(kapsamOut).reduce((n, k) => n + Object.values(k).filter((z) => Object.keys(z.haupt).length === 1 && z.haupt.paket).length, 0);
// askable today: a cell whose only main-type sources are real_bild (figure missing) and/or paket (≤ 3 days) is not durably askable
const nichtDauerhaft = Object.values(kapsamOut).reduce((n, k) => n + Object.values(k).filter((z) => Object.keys(z.haupt).length > 0 && Object.keys(z.haupt).every((q) => q === "real_bild" || q === "real_text" || q === "paket")).length, 0);
const heute = new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" });
const paketAlt = [...pakete.values()].filter((x) => (Date.parse(heute) - Date.parse(x.key.split(":")[2])) / 864e5 > 3).length;
const etW = Object.values(etiketten);
const ozet = {
  altKonu: themen.length, altKonuMitHedef: Object.values(hedef).filter((h) => h.length).length, hedefPaare: paare,
  hedefNurUzh: Object.values(hedef).reduce((n, h) => n + h.filter((x) => !x.echtModul && !x.eth).length, 0),
  gedecktDauerhaftPaare: paare - luecken.length, lueckePaare: luecken.length, lueckeNurNebentyp: luecken.filter((l) => l.nurNebentyp).length, lueckeNurFluechtig: luecken.filter((l) => l.nurFluechtig.length).length,
  konzept: { gruppen: Object.values(kapsamKonzept).reduce((n, kk) => n + Object.keys(kk).length, 0), paare: konzeptPaare, luecken: lueckenKonzept.length, nurFluechtig: lueckenKonzept.filter((l) => l.nurFluechtig.length).length, fragenOhneGruppe, fragenGesamt: [...fragenVon.values()].flat().length },
  paareMitQuelle: proQuelle, paareNurPaket: nurPaket, paareNurBildOderPaket: nichtDauerhaft, paketeAelterAls3Tage: paketAlt,
  luecken: { mitKagit: luecken.filter((l) => l.takvim?.kagit).length, ohneKalender: luecken.filter((l) => !l.takvim).length },
  etiketten: { gesamt: etW.length, nachQuelle: Object.fromEntries([...new Set(etW.map((e) => e.source))].map((s) => [s, etW.filter((e) => e.source === s).length])),
    null: Object.fromEntries([...new Set(etW.map((e) => e.source))].map((s) => [s, etW.filter((e) => e.source === s && !e.frageTyp).length])) },
  paketAbgleich: { fragetypen: paketAbgleich.fragetypen, paketTypOhneOperator: paketOhneOperatorTyp, mitOperatorTyp: paketAbgleich.mitTaxonomieTyp, gleich: paketAbgleich.gleich, regelNull: paketAbgleich.regelNull, ungleich: paketAbgleich.mitTaxonomieTyp - paketAbgleich.gleich - paketAbgleich.regelNull },
  pakete: pakete.size, materialNutzbar: matNutzbar, ethGezaehlt, ethOhneTyp, uzhMaddeOhneTyp: uzhOhneTyp.length,
  echteMitBildverweis: Q.filter((q) => ECHT_QUELLEN.has(q.source) && q.subtopic_id && verweistAufAbbildung(q.question_de)).length,
  regel: REGEL, echteMitTextverweis: REGEL >= 2 ? Q.filter((q) => ECHT_QUELLEN.has(q.source) && q.subtopic_id && !verweistAufAbbildung(q.question_de) && verweistAufText(q.question_de)).length : null,
  fragenOhneGruppeInThemenMitKonzept: [...fragenVon.entries()].filter(([st]) => (GRUPPEN.get(st) ?? []).length).flatMap(([, l]) => l).filter((f) => !(f.gruppen ?? []).length).length,
  fragenInThemenMitKonzept: [...fragenVon.entries()].filter(([st]) => (GRUPPEN.get(st) ?? []).length).flatMap(([, l]) => l).length,
  fragenMehrdeutig: [...fragenVon.values()].flat().filter((f) => (f.gruppen ?? []).length > 1).length,
};
const datei = {
  _not: "KADEME 3 soru tipi etiketi (genel) + payda + kapsam. Etiket = edge'deki TEK kural (supabase/functions/_shared/lern-auswahl.ts frageTyp: talimat cümlesinin ilk operatörü; emin değilse null; material daima materyal-onunde-serbest-anlatim). Anahtar = «<source>#fnv8(metin)» (oral_card her senkronda yeniden yaratılıyor, paket kimliği günlük dosyadaki SIRA), material = «material#<source_ref>». paketTyp = paket üretecinin fragetypen[].typ alanı (kıyas için; etiket kural). Payda (hedef) = alt konunun MODÜLÜNDEKİ (bio-mol-02 → bio-mol-*) gerçek SBFI+ETH sorularının ana tipleri ∪ UZH programının alt konuyu kapsayan maddelerindeki operatör tipleri. Kapsam = ana tipi o tip olan kaynaklar; yan tip (cümlenin ikinci operatörü) ayrı, hücreyi doldurmaz. Boşluk (3b) = KALICI sorulabilir kaynakta (real, generiert, realitaetsnah, oral_card, sidecar_jury, serbest bırakılmış sessiz material) ana tip yok; paket (≤3 gün), şekle bağlı gerçek (real_bild) ve onaysız material kapsamaz, nurFluechtig'te görünür. Anahtar KAVRAM × tip (kapsamKonzept/lueckenKonzept): kavram grubu = aynı alt konuda aynı term_de; soru → grup ayırt edici kelime kökleriyle (kademe3-lib.ordneZu). Etiket hakemliği: kural null ve paket fragetypen operatörlü bir tip veriyorsa paket etiketi (etikettQuelle). Operatörü olmayan 5 tip (tuzak-varyant, zincirleme-nachfrage, gunluk-hayat-girisi, konular-arasi-kopru, cevredeki-nesneye-baglama) hiç etiketlenmez — paydaya da kapsama da girmez (ölçülemez, «kapsandı» değil).",
  _uretildi: new Date().toISOString(), _arac: "max-wt-k3 scripts/kademe3-kapsam.ts (yalnız GET)", _regel: REGEL,
  _3c: REGEL >= 2 ? "KADEME 3c: kural sürümü 2 (lern-auswahl frageTyp(q, 2): iddia → doğru-yanlış, «ob A oder B» → sınıflandırma, dil operatörleri + metin-anlama / eser-baglam / yazili-metin-uretimi); metne bağlı gerçek görev ayrı kaynak real_text (kapsamaz); kavram ataması v2 (kademe3-lib.ordneZuV2: + glossary terimleri, + sözlü cümle/jüri sorusu kökleri ≥2, ayırt edici olmayan kökte eşitlik = mehrdeutig)." : undefined,
  ozet, etiketler: etiketten, hedef, kapsam: kapsamOut, luecken, kapsamKonzept, lueckenKonzept,
  paketUngleich: paketAbgleich.ungleich, uzhMaddeOhneTyp: uzhOhneTyp,
  pakete: Object.fromEntries([...pakete].map(([st, x]) => [st, x.key])),
};
// NO OVERWRITE (coordinator 2026-11-21): the output name is given with --datei and must not exist yet.
const ziel = `${outDir}/${arg("--datei") ?? (REGEL >= 2 ? "max-soru-tipi-etiket-genel-4.json" : "max-soru-tipi-etiket-genel.json")}`;
try { Deno.statSync(ziel); console.error(`${ziel} existiert — nicht überschrieben (anderen --datei wählen)`); Deno.exit(2); } catch { /* frei */ }
Deno.writeTextFileSync(ziel, JSON.stringify(datei, null, 1));
console.log(JSON.stringify(ozet, null, 1));
