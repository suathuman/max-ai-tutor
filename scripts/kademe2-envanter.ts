// KADEME 2 — INVENTORY (read-only, 2026-11-20). Every subtopic: real exam questions (sbfi_aufgabe / sbfi / ETH) and their types
// (lern-auswahl.frageTyp, taxonomy ids), material rows (visual / freigegeben / stumm), real questions with a solution, Einstieg
// units with/without ERWARTET, where the asking history lives. Types with ZERO real questions = content gap (not solvable by
// selection). Also writes the type tag file keyed by quelleRef (B1).
//
//   deno run -A --env-file=~/max/.env.local scripts/kademe2-envanter.ts [--dump <MAX_SYNC_DUMP after>] [--out <dir>]
// Writes only NEW files in uzh-prep: data/max-kademe2-envanter.json, data/max-soru-tipi-etiket.json (GET only on the DB).
import { ECHT_QUELLEN, frageTyp, frageTypen, quelleRef, verweistAufAbbildung } from "../supabase/functions/_shared/lern-auswahl.ts";

const U = Deno.env.get("SUPABASE_URL")!, K = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const UZH = Deno.env.get("UZH_PREP_DIR") ?? "~/UZH/uzh-prep";
const arg = (n: string) => (Deno.args.includes(n) ? Deno.args[Deno.args.indexOf(n) + 1] : null);
const outDir = arg("--out") ?? `${UZH}/data`;
async function all<T>(table: string, select: string, filter = ""): Promise<T[]> {
  const rows: T[] = [];
  for (let off = 0; ; off += 1000) {
    const r = await fetch(`${U}/rest/v1/${table}?select=${encodeURIComponent(select)}${filter}`, { method: "GET", headers: { apikey: K, Authorization: `Bearer ${K}`, Range: `${off}-${off + 999}` } });
    if (!r.ok) throw new Error(`${table}: ${r.status} ${await r.text()}`);
    const j = await r.json() as T[]; rows.push(...j); if (j.length < 1000) break;
  }
  return rows;
}
type QRow = { id: string; subject_code: string; subtopic_id: string | null; source: string; source_ref: string | null; year: number | null; question_de: string; expected_skeleton: unknown; meta: Record<string, unknown> | null };
const [Q, V, T, UN, S, C] = await Promise.all([
  all<QRow>("exam_questions", "id,subject_code,subtopic_id,source,source_ref,year,question_de,expected_skeleton,meta"),
  all<{ id: string; concept_id: string }>("exam_visuals", "id,concept_id"),
  all<{ subtopic_id: string; subject_code: string; sort_order: number; title_de: string | null; in_scope: boolean | null }>("exam_syllabus_topics", "subtopic_id,subject_code,sort_order,title_de,in_scope"),
  all<{ id: string; subtopic_id: string; concept_id: string; art: string; erwartet: string | null }>("exam_units", "id,subtopic_id,concept_id,art,erwartet", "&art=eq.vor"),
  all<{ id: string; started_at: string; metrics: { exam_subtopic?: string; exam_kind?: string; exam_fragen?: string[]; exam_unit_results?: { frage_typ?: string; quelle_ref?: string; frage_id?: string[] }[] } | null }>("sessions", "id,started_at,metrics", "&mode=eq.assessment"),
  all<{ id: string; subtopic_id: string }>("exam_concepts", "id,subtopic_id"),
]);
const taxo = JSON.parse(Deno.readTextFileSync(`${UZH}/data/soru-tipi-taksonomisi.json`));
const TAXO_KEY: Record<string, string> = { geografie: "geographie", wirtschaft_recht: "wirtschaft" };
const erwartbar = (fach: string): string[] => taxo.dersler?.[TAXO_KEY[fach] ?? fach]?.esikUstuTipler ?? [];
const alleTypen: string[] = taxo.tipler.map((t: { id: string }) => t.id);

// Solutions that exist in uzh-prep (B4 source): SBFI archive cozum by id; paper (konu-pdf) solution layer by question text.
const v2 = JSON.parse(Deno.readTextFileSync(`${UZH}/data/exam_tasks_v2.json`)).gorevler as { id: string; cozum: unknown }[];
const cozumId = new Set(v2.filter((g) => g.cozum).map((g) => g.id));
const tr = /[ışğİ]/;
const hatLoesung = (q: Record<string, unknown>): boolean => {
  const sc = (q.soruCozumleme ?? {}) as Record<string, unknown>;
  if (sc.neIsteniyorDe || (sc.verilenler as unknown[] | undefined)?.length || (sc.aranan as unknown[] | undefined)?.length) return true;
  const ad = Array.isArray(q.adimlar) ? q.adimlar : Array.isArray(q.cozum) ? q.cozum : [];
  if (ad.some((a: unknown) => typeof a === "string" ? a.trim() && !tr.test(a) : a && typeof a === "object" && ((a as Record<string, unknown>).neDe || (a as Record<string, unknown>).de || (a as Record<string, unknown>).hesap || ((a as Record<string, unknown>).basligiDe && !/^Schritt\s*\d+$/i.test(String((a as Record<string, unknown>).basligiDe)))))) return true;
  const ma = q.muendlicheAntwort as unknown; const mt = typeof ma === "string" ? ma : (ma as { de?: string } | null)?.de;
  return Boolean((typeof q.sonuc === "string" && q.sonuc.trim()) || (typeof mt === "string" && mt.trim()));
};
const kagitLoesung = new Map<string, boolean>();
for (const f of Deno.readDirSync(`${UZH}/data/konu-pdf`)) {
  if (!f.name.endsWith(".json")) continue;
  try { const j = JSON.parse(Deno.readTextFileSync(`${UZH}/data/konu-pdf/${f.name}`)); for (const q of j.sinavSorulari ?? []) if (q?.soruMetni) kagitLoesung.set(q.soruMetni, (kagitLoesung.get(q.soruMetni) ?? false) || hatLoesung(q)); } catch { /* kein JSON */ }
}
const hatCozum = (q: QRow) => q.source === "sbfi_aufgabe" ? cozumId.has(q.source_ref ?? "") : q.source === "sbfi" ? kagitLoesung.get(q.question_de) === true : false;

// Einstieg ERWARTET after the content sync (MAX_SYNC_DUMP of the new exam-sync, optional).
const dumpPfad = arg("--dump");
const nachSync = new Map<string, string | null>();
if (dumpPfad) for (const [id, , erw] of JSON.parse(Deno.readTextFileSync(dumpPfad)) as [string, string, string | null][]) if (id.endsWith(":vor")) nachSync.set(id, erw);

// Asking history per subtopic.
const hist = new Map<string, { sitzungen: number; mitFrageTyp: number; examFragen: number; frageIdTagespaket: number }>();
for (const s of S) {
  const sub = s.metrics?.exam_subtopic; if (!sub) continue;
  const h = hist.get(sub) ?? { sitzungen: 0, mitFrageTyp: 0, examFragen: 0, frageIdTagespaket: 0 }; h.sitzungen++;
  const r = s.metrics?.exam_unit_results ?? [];
  if (r.some((x) => x.frage_typ || x.quelle_ref)) h.mitFrageTyp++;
  h.examFragen += (s.metrics?.exam_fragen ?? []).length; h.frageIdTagespaket += r.reduce((n, x) => n + (x.frage_id?.length ?? 0), 0);
  hist.set(sub, h);
}

const visuals = new Set(V.map((v) => v.id));
const konzepte = new Map<string, number>(); for (const c of C) konzepte.set(c.subtopic_id, (konzepte.get(c.subtopic_id) ?? 0) + 1);
const etiketten: Record<string, { source: string; subject: string; subtopic: string | null; frageTyp: string | null; typen: string[]; verweistAufAbbildung: boolean }> = {};
for (const q of Q) {
  if (!ECHT_QUELLEN.has(q.source) && q.source !== "material") continue;
  const ref = q.source === "material" ? q.source_ref ?? q.id : quelleRef(q)!;
  etiketten[ref] = { source: q.source, subject: q.subject_code, subtopic: q.subtopic_id, frageTyp: frageTyp(q), typen: q.source === "material" ? ["materyal-onunde-serbest-anlatim"] : frageTypen(q.question_de), verweistAufAbbildung: q.source !== "material" && verweistAufAbbildung(q.question_de) };
}

const themen = T.filter((t) => t.in_scope !== false).sort((a, b) => a.subject_code.localeCompare(b.subject_code) || a.sort_order - b.sort_order);
const proThema = themen.map((t) => {
  const qs = Q.filter((q) => q.subtopic_id === t.subtopic_id);
  const echt = qs.filter((q) => ECHT_QUELLEN.has(q.source));
  const nachQuelle: Record<string, number> = {}; for (const q of echt) nachQuelle[q.source] = (nachQuelle[q.source] ?? 0) + 1;
  const typen: Record<string, number> = {}; let ohneTyp = 0;
  for (const q of echt) { const ty = frageTyp(q); if (ty) typen[ty] = (typen[ty] ?? 0) + 1; else ohneTyp++; }
  const mat = qs.filter((q) => q.source === "material");
  const m = (q: QRow) => (q.meta ?? {}) as { freigegeben?: boolean; stumm?: boolean };
  const nutzbar = mat.filter((q) => m(q).freigegeben === true && m(q).stumm === true && visuals.has(q.source_ref ?? ""));
  const matKonzepte = new Set(nutzbar.map((q) => String(q.source_ref ?? "").split(":")[0]));
  const vor = UN.filter((u) => u.subtopic_id === t.subtopic_id);
  const soll = erwartbar(t.subject_code);
  const h = hist.get(t.subtopic_id);
  return {
    subtopic: t.subtopic_id, fach: t.subject_code, titel: t.title_de,
    echt: { gesamt: echt.length, nachQuelle, mitCozum: echt.filter(hatCozum).length, mitBildverweis: echt.filter((q) => verweistAufAbbildung(q.question_de)).length,
      oralTauglich: echt.filter((q) => !verweistAufAbbildung(q.question_de) && q.question_de.length <= 6000).length },
    typen, ohneTyp,
    leereTypen: soll.filter((x) => !typen[x]), // content gap: selection cannot solve this
    material: { zeilen: mat.length, visualDa: mat.filter((q) => visuals.has(q.source_ref ?? "")).length, freigegeben: mat.filter((q) => m(q).freigegeben === true).length,
      stumm: mat.filter((q) => m(q).stumm === true).length, nutzbar: nutzbar.length, konzepteMitMaterial: matKonzepte.size, konzepte: konzepte.get(t.subtopic_id) ?? 0 },
    einstieg: { einheiten: vor.length, mitErwartetLive: vor.filter((u) => u.erwartet).length, mitErwartetNachSync: dumpPfad ? vor.filter((u) => nachSync.get(u.id)).length : null },
    verlauf: h ?? { sitzungen: 0, mitFrageTyp: 0, examFragen: 0, frageIdTagespaket: 0 },
  };
});

const sum = (f: (x: typeof proThema[number]) => number) => proThema.reduce((n, x) => n + f(x), 0);
const envanter = {
  _not: "KADEME 2 ENVANTERİ (salt okuma: exam_questions, exam_visuals, exam_syllabus_topics, exam_units art=vor, exam_concepts, sessions — yalnız GET). Tip = lern-auswahl.frageTyp (talimat cümlesindeki operatör → soru-tipi-taksonomisi.json kimliği; emin değilse null). leereTypen = dersin taksonomideki eşik üstü tiplerinden (dersler.<ders>.esikUstuTipler) bu alt konuda HİÇ gerçek sorusu olmayanlar — İÇERİK BOŞLUĞU, seçimle çözülmez. material.nutzbar = freigegeben ∧ stumm ∧ visual var (yalnız bunlar açılır). echt.mitCozum = uzh-prep'te çözümü olan gerçek soru (B4 iskeletinin tek kaynağı). verlauf: sorulma geçmişi sessions.metrics içinde (exam_fragen = soru uuid'leri, her senkronda değişir; exam_unit_results[].frage_id = Tagespaket kimlikleri; frage_typ/quelle_ref = Kademe 2 web'i yazacak, şu an 0); exam_question_usage boş.",
  _uretildi: new Date().toISOString(), _arac: "max-wt-k2edge scripts/kademe2-envanter.ts",
  ozet: {
    altKonu: proThema.length, mitEchterFrage: proThema.filter((x) => x.echt.gesamt > 0).length, ohneEchteFrage: proThema.filter((x) => x.echt.gesamt === 0).length,
    echteFragen: sum((x) => x.echt.gesamt), echteOhneTyp: sum((x) => x.ohneTyp), echteMitCozum: sum((x) => x.echt.mitCozum), echteMitBildverweis: sum((x) => x.echt.mitBildverweis),
    leereTypPaare: sum((x) => x.leereTypen.length), altKonuMitLeererTyp: proThema.filter((x) => x.leereTypen.length).length,
    materialZeilen: sum((x) => x.material.zeilen), materialNutzbar: sum((x) => x.material.nutzbar), altKonuMitNutzbaremMaterial: proThema.filter((x) => x.material.nutzbar > 0).length,
    einstiegEinheiten: sum((x) => x.einstieg.einheiten), einstiegMitErwartetLive: sum((x) => x.einstieg.mitErwartetLive), einstiegMitErwartetNachSync: dumpPfad ? sum((x) => x.einstieg.mitErwartetNachSync ?? 0) : null,
    sitzungenMitFrageTyp: sum((x) => x.verlauf.mitFrageTyp),
    ohneSubtopic: Object.fromEntries([...ECHT_QUELLEN].map((s) => [s, Q.filter((q) => q.source === s && !q.subtopic_id).length])),
  },
  taxonomieTypen: alleTypen,
  operatorEntscheidungen: "nennen/aufzählen → secme-listeleme; ergänzen/complete → tamamlama-donusturme; beurteilen → degerlendirme-gorus, außer bei «richtig oder falsch» → dogru-yanlis-gerekce; tuzak-varyant, zincirleme-nachfrage, gunluk-hayat-girisi, konular-arasi-kopru, cevredeki-nesneye-baglama haben in der Taxonomie keinen Operator → werden nie automatisch vergeben (immer leer, nicht «kapsandı»).",
  altKonular: proThema,
};
Deno.writeTextFileSync(`${outDir}/max-kademe2-envanter.json`, JSON.stringify(envanter, null, 1));
Deno.writeTextFileSync(`${outDir}/max-soru-tipi-etiket.json`, JSON.stringify({
  _not: "B1 soru tipi etiketi — anahtar = quelleRef (lern-auswahl.quelleRef: sbfi_aufgabe/eth_written source_ref; eth_protocol ve sbfi «<ref>#<fnv8(metin)>», çünkü eth_protocol 128 satır 19 ref paylaşıyor, sbfi 387/408 ref'siz; material = source_ref). frageTyp = talimat cümlesinin İLK operatörü; operatör yoksa null (emin değil — uydurma yok). Model kullanılmadı: kural edge'deki aynı saf fonksiyon (supabase/functions/_shared/lern-auswahl.ts), canlıda her oturumda aynısı hesaplanır.",
  _uretildi: new Date().toISOString(), sayi: Object.keys(etiketten).length, nullSayi: Object.values(etiketten).filter((e) => !e.frageTyp).length, etiketler: etiketten,
}, null, 1));
console.log(JSON.stringify(envanter.ozet, null, 1));
