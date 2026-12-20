// UZH-PROGNOSE — «sınav BUGÜN olsaydı» ders başına not ve geçme ihtimali (2026-10-08).
//
// Suat: «her ders için geçme oranımı, ne kadar anladığımı, anlatabildiğimi, ne kadar yeterli olduğunu
// tamamen bir UZH değerlendiricisi gözünden … cömert değil, gerçekçi.»
//
// RESMÎ: 1–6 ölçeği, yarım notlar; yazılı+sözlü 50/50, çeyrek YUKARI yuvarlanır (VO 415.311 §18);
//        geçme = dört koşul birden (§19). Sözlü 20 dk, birkaç konu.
// YAKLAŞIM (ekranda öyle yazar): konu başına not dağılımı ve sınavda kaç konu çekildiği (3, resmî
//        madde sayısına göre ağırlıklı); okunmamış konu = 2 («anlatamazsın»); okunmuş ama ölçülmemiş =
//        ölçülen düzeyin 0,5 altı; dil sözlüsü ölçülmediyse yazılı dil seviyesi; Matematik yazılısı
//        ölçülmediyse 3,0 ± 1 ve «ölçülmedi».
//
// Saf hesap: girdi → çıktı. Yükleyici (ladePrognose) aşağıda, DB'den okur, yazmaz.

import { sql } from "drizzle-orm";
import { ikizDelta, ladeIkizSicht } from "./ikiz-ilerleme.ts";
import { REGELN, type Regeln } from "./lern-ablauf.ts";

export interface PSubject { code: string; nameDe: string; examFormat: string; oralProcedure: string; targetGrade: number }
export interface PTopic { subtopicId: string; subjectCode: string; titleDe: string; officialWeight: number }
export interface PRun {
  subjectCode: string; subtopicId: string | null; sessionKind: string; grade: number | null; createdAt: string;
  // deno-lint-ignore no-explicit-any
  feedback: any;
}
export interface POlcum {
  okuma: Record<string, { okunan: number; toplam: number }>;
  yazili: Record<string, { ortalama: number; sd: number; n: number; kaynak: string } | null>;
}

export interface SubjectPrognose {
  code: string; nameDe: string; examFormat: string;
  erwartet: number; p10: number; p90: number; pAb4: number; pUnter3: number; pUnter2: number;
  muendlich: { erwartet: number; quelle: string };
  schriftlich: { erwartet: number; quelle: string; gemessen: boolean } | null;
  dims: Record<string, number | null>; selbststaendigkeit: number | null;
  themen: { total: number; gemessen: number; gelesen: number; ungelesen: number };
  items: { total: number; gezeigt: number; fehlerhaft: number };
  datenbasis: "keine" | "gering" | "mittel" | "gut"; pruefungen: number; lernmessungen: number;
  luecken: string[];
  /** 2026-10-09: ustalık döngüsü — öğrenme birimleri ve soru varyasyonları (exam_units/exam_unit_progress). */
  einheiten?: { lernen: number; sitzt: number; gefestigt: number; fragen: number; fragenSitzt: number };
}
export interface Prognose {
  stand: string; n: number; subjects: SubjectPrognose[];
  /** «Alles gelesen auf deinem jetzigen Niveau» — misst die QUALITÄT unabhängig von der Abdeckung. */
  niveau: { bestehen: number; subjects: { code: string; erwartet: number; pAb4: number }[] };
  bestehen: number; bedingungen: { schnitt: number; unter2: number; mehrAlsEinUnter3: number; mehrAlsDreiUnter4: number };
  hebel: { code: string; nameDe: string; plus: number }[];
  annahmen: string[];
}

const half = (x: number) => Math.min(6, Math.max(1, Math.round(x * 2) / 2));
/** §18: Mittel aus schriftlich und mündlich, Viertelnoten AUFgerundet. */
const kombiniere = (w: number, o: number) => Math.min(6, Math.ceil(((w + o) / 2) * 2 - 1e-9) / 2);

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r: () => number) => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

const KIND_W: Record<string, number> = { pruefung: 1, vertiefung: 1, werk: 1, gesamt: 1, lernprobe: 0.8, lernen: 0.5 }; // gesamt (2026-10-20): ders düzeyi Prüfung
const HALBWERT_TAGE = 30;

export function berechnePrognose(subjects: PSubject[], topics: PTopic[], runs: PRun[], olcum: POlcum | null, heute = new Date(), N = 4000): Prognose {
  const heuteP = rechne(subjects, topics, runs, olcum, heute, N, false);
  const niv = rechne(subjects, topics, runs, olcum, heute, N, true);
  return { ...heuteP, hebel: niv.hebel, niveau: { bestehen: niv.bestehen, subjects: niv.subjects.map((s) => ({ code: s.code, erwartet: s.erwartet, pAb4: s.pAb4 })) } };
}

function rechne(subjects: PSubject[], topics: PTopic[], runs: PRun[], olcum: POlcum | null, heute: Date, N: number, alleGelesen: boolean): Omit<Prognose, "niveau"> {
  const r = rng(Math.floor(heute.getTime() / 864e5) * 7919 + runs.length);
  const tage = (d: string) => Math.max(0, (heute.getTime() - new Date(d).getTime()) / 864e5);
  const w = (run: PRun) => (KIND_W[run.sessionKind] ?? 0.5) * Math.pow(0.5, tage(run.createdAt) / HALBWERT_TAGE);

  // ── ders başına sözlü konu modeli ──────────────────────────────────────
  interface TModel { mean: number; sd: number; weight: number }
  const modelle = new Map<string, { topics: TModel[]; textExcerpt: TModel | null; written: TModel | null; meta: SubjectPrognose }>();
  for (const s of subjects) {
    const sRuns = runs.filter((x) => x.subjectCode === s.code && x.grade != null);
    const gew = (L: PRun[]) => { const ws = L.map(w); const sw = ws.reduce((a, b) => a + b, 0); return sw ? { m: L.reduce((a, x, i) => a + ws[i] * Number(x.grade), 0) / sw, sw } : null; };
    const fachNiveau = gew(sRuns);
    const ts = topics.filter((t) => t.subjectCode === s.code);
    const luecken: string[] = [];
    let gemessen = 0, gelesen = 0, ungelesen = 0;
    // Ölçüm yokken konunun varsayımı (okunma oranından ya da okunmamış = 2.0).
    const vorher = (t: PTopic): { mean: number; sd: number; gelesen: boolean } => {
      const ok = olcum?.okuma?.[t.subtopicId];
      if (ok && ok.okunan > 0) {
        const basis = fachNiveau ? fachNiveau.m - 0.5 : 3.0;
        const anteil = ok.toplam ? ok.okunan / ok.toplam : 1;
        return { mean: 2 + anteil * (basis - 2), sd: 0.9, gelesen: true };
      }
      // Niveau-Szenario: ungelesen wie gelesen-ungeprüft (Qualität ohne Abdeckungslücke)
      if (alleGelesen) return { mean: fachNiveau ? fachNiveau.m - 0.5 : 3.0, sd: 0.9, gelesen: false };
      return { mean: 2.0, sd: 0.6, gelesen: false };
    };
    const tm: TModel[] = ts.map((t) => {
      const tr = sRuns.filter((x) => x.subtopicId === t.subtopicId);
      const g = gew(tr);
      if (g) {
        gemessen++;
        // GÜVEN PAYI (2026-10-09): ağırlıklı ortalamada KIND_W paydada sadeleşiyordu — yalnız Lernen'i olan konuda
        // yardımlı Lernstand (ör. 4.5) varsayımın yerine TAM geçiyordu. Güven = tür ağırlıklarının toplamı (≤1):
        // bir Prüfung → tam ölçüm (eskisi gibi); bir Lernen → yarı yolda (varsayım ile not arası); iki Lernen → tam.
        // Eskime dahil (w = tür × yarı ömür 30 gün): altı aylık tek Prüfung artık tam güven vermez (inceleme 2026-10-10).
        const guven = Math.min(1, tr.reduce((a, x) => a + w(x), 0));
        const v = vorher(t);
        return { mean: guven * g.m + (1 - guven) * v.mean, sd: tr.length >= 2 ? 0.5 : 0.7, weight: t.officialWeight + 1 };
      }
      const v = vorher(t);
      if (v.gelesen) gelesen++;
      else { ungelesen++; if (t.officialWeight > 0 && luecken.length < 4) luecken.push(t.titleDe); }
      return { mean: v.mean, sd: v.sd, weight: t.officialWeight + 1 };
    });
    // Sprachfächer: mündlich = Werkliste (Textauszug). Gemessen → Werk-Läufe; sonst Sprachniveau.
    let textExcerpt: TModel | null = null; let mQuelle = "Themen-Ziehung (3 Themen, nach offiziellen Punkten gewichtet)";
    if (s.oralProcedure === "text_excerpt") {
      const wr = gew(sRuns.filter((x) => x.sessionKind === "werk" || x.sessionKind === "werkprova")); // werkprova = tam Werkliste provası (2026-10-14); werkkurz 4 dk antrenman, sınav ölçüsü değil
      if (wr) { textExcerpt = { mean: wr.m, sd: 0.5, weight: 1 }; mQuelle = "Werkliste-Prüfungen bei MAX"; }
      else if (s.code !== "deutsch" && olcum?.yazili?.[s.code]) { textExcerpt = { mean: olcum.yazili[s.code]!.ortalama, sd: 0.6, weight: 1 }; mQuelle = "nicht gemessen — Sprachniveau aus den Essays (Annahme)"; }
      else { textExcerpt = { mean: alleGelesen ? 3.5 : 3.0, sd: 0.8, weight: 1 }; mQuelle = "nicht gemessen — Annahme 3.0 (Werke grösstenteils ungelesen)"; }
    }
    let written: TModel | null = null; let schriftlich: SubjectPrognose["schriftlich"] = null;
    if (s.examFormat === "written_oral") {
      const y = olcum?.yazili?.[s.code];
      if (y) { written = { mean: y.ortalama, sd: Math.max(0.4, y.sd), weight: 1 }; schriftlich = { erwartet: y.ortalama, quelle: y.kaynak, gemessen: true }; }
      else { written = { mean: 3.0, sd: 1.0, weight: 1 }; schriftlich = { erwartet: 3.0, quelle: "nicht gemessen — Annahme 3.0 ± 1", gemessen: false }; }
    }
    // Dimensionen, Selbstständigkeit, offizielle Punkte (nur gemessene Läufe mit Prüferblick)
    const pb = sRuns.filter((x) => x.feedback?.version === "prueferblick-1");
    const dims: Record<string, number | null> = {};
    for (const d of ["verstaendnis", "anwendung", "darstellung", "fachsprache"]) {
      const L = pb.filter((x) => typeof x.feedback?.dims?.[d] === "number");
      const ws = L.map(w); const sw = ws.reduce((a, b) => a + b, 0);
      dims[d] = sw ? Math.round((L.reduce((a, x, i) => a + ws[i] * x.feedback.dims[d], 0) / sw) * 10) / 10 : null;
    }
    const sl = pb.filter((x) => typeof x.feedback?.selbststaendigkeit === "number");
    const selbst = sl.length ? Math.round(sl.reduce((a, x) => a + x.feedback.selbststaendigkeit, 0) / sl.length) : null;
    const itemStatus = new Map<string, string>();
    // «gezeigt» yalnız Prüfung'dan (yardımlı Lernen bir maddeyi «sınavda gösterilmiş» yapmaz); «fehlerhaft» her yerden.
    for (const x of pb.slice().sort((a, b) => a.createdAt.localeCompare(b.createdAt))) for (const i of x.feedback?.items ?? []) {
      if (x.sessionKind === "lernen" && i.status !== "fehlerhaft") continue; // Lernen yalnız HATAYI kaydeder; Prüfung'un «gezeigt»ini ezmez
      itemStatus.set(i.id, i.status);
    }
    const pruef = sRuns.filter((x) => x.sessionKind !== "lernen").length, lern = sRuns.filter((x) => x.sessionKind === "lernen").length;
    modelle.set(s.code, {
      topics: tm, textExcerpt, written,
      meta: {
        code: s.code, nameDe: s.nameDe, examFormat: s.examFormat, erwartet: 0, p10: 0, p90: 0, pAb4: 0, pUnter3: 0, pUnter2: 0,
        muendlich: { erwartet: 0, quelle: mQuelle }, schriftlich, dims, selbststaendigkeit: selbst,
        themen: { total: ts.length, gemessen, gelesen, ungelesen },
        items: { total: ts.reduce((a, t) => a + t.officialWeight, 0), gezeigt: [...itemStatus.values()].filter((v) => v === "gezeigt").length, fehlerhaft: [...itemStatus.values()].filter((v) => v === "fehlerhaft").length },
        datenbasis: pruef === 0 ? (lern ? "gering" : "keine") : pruef <= 2 ? "gering" : pruef <= 5 ? "mittel" : "gut",
        pruefungen: pruef, lernmessungen: lern, luecken,
      },
    });
  }

  // ── Ziehung: eine simulierte Prüfung pro Fach ─────────────────────────
  const ziehe = (code: string, shift: number, c: number): { note: number; oral: number } => {
    const M = modelle.get(code)!;
    let oral: number;
    if (M.textExcerpt) oral = M.textExcerpt.mean + shift + M.textExcerpt.sd * gauss(r) + c;
    else if (M.topics.length) {
      const sum = M.topics.reduce((a, t) => a + t.weight, 0); let acc = 0;
      for (let k = 0; k < 3; k++) { let x = r() * sum, t = M.topics[0]; for (const tt of M.topics) { x -= tt.weight; if (x <= 0) { t = tt; break; } } acc += t.mean + shift + t.sd * gauss(r); }
      oral = acc / 3 + 0.3 * gauss(r) + c;
    } else oral = 3 + shift + c;
    const o = half(oral);
    if (!M.written) return { note: o, oral: o };
    const wr = half(M.written.mean + shift + M.written.sd * gauss(r) + c);
    return { note: kombiniere(wr, o), oral: o };
  };
  const codes = subjects.map((s) => s.code);
  const lauf = (shiftCode: string | null) => {
    let pass = 0; const cond = { schnitt: 0, unter2: 0, mehrAlsEinUnter3: 0, mehrAlsDreiUnter4: 0 };
    const noten: Record<string, number[]> = {}; const orale: Record<string, number[]> = {};
    for (const c of codes) { noten[c] = []; orale[c] = []; }
    for (let i = 0; i < N; i++) {
      const common = 0.25 * gauss(r);
      const g = codes.map((code) => { const z = ziehe(code, code === shiftCode ? 0.5 : 0, common); noten[code].push(z.note); orale[code].push(z.oral); return z.note; });
      const avg = g.reduce((a, b) => a + b, 0) / g.length;
      const a = avg >= 4, b = g.every((x) => x >= 2), c3 = g.filter((x) => x < 3).length <= 1, c4 = g.filter((x) => x < 4).length <= 3;
      if (a && b && c3 && c4) pass++;
      if (!a) cond.schnitt++; if (!b) cond.unter2++; if (!c3) cond.mehrAlsEinUnter3++; if (!c4) cond.mehrAlsDreiUnter4++;
    }
    return { pass: pass / N, cond, noten, orale };
  };
  const basis = lauf(null);
  const pct = (L: number[], q: number) => { const s = L.slice().sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  const out: SubjectPrognose[] = subjects.map((s) => {
    const m = modelle.get(s.code)!.meta, L = basis.noten[s.code], O = basis.orale[s.code];
    const mean = (x: number[]) => Math.round((x.reduce((a, b) => a + b, 0) / x.length) * 100) / 100;
    return { ...m, erwartet: mean(L), p10: pct(L, 0.1), p90: pct(L, 0.9), pAb4: L.filter((x) => x >= 4).length / L.length,
      pUnter3: L.filter((x) => x < 3).length / L.length, pUnter2: L.filter((x) => x < 2).length / L.length,
      muendlich: { ...m.muendlich, erwartet: mean(O) } };
  });
  const hebel = subjects.map((s) => ({ code: s.code, nameDe: s.nameDe, plus: lauf(s.code).pass - basis.pass })).sort((a, b) => b.plus - a.plus);
  return {
    stand: heute.toISOString().slice(0, 10), n: N, subjects: out, bestehen: basis.pass,
    bedingungen: { schnitt: basis.cond.schnitt / N, unter2: basis.cond.unter2 / N, mehrAlsEinUnter3: basis.cond.mehrAlsEinUnter3 / N, mehrAlsDreiUnter4: basis.cond.mehrAlsDreiUnter4 / N },
    hebel,
    annahmen: [
      "Offiziell: Notenskala 1–6 in halben Noten; schriftlich und mündlich je 50 %, Viertelnoten aufgerundet (VO 415.311 §18); Bestehen = vier Bedingungen (§19).",
      "Annahme: Die mündliche Prüfung zieht 3 Themen, gewichtet nach der Zahl der offiziellen Programmpunkte.",
      "Annahme: Ungelesenes Thema = 2.0; gelesen, aber nicht geprüft = gemessenes Niveau − 0.5 (ohne Messung 3.0).",
      "Annahme: Lernsitzungen zählen halb (mit Hilfe), ältere Messungen verlieren alle 30 Tage die Hälfte ihres Gewichts.",
      "Annahme: Englisch/Französisch-Essays wurden an Tagesaufgaben (A1/A2) benotet — Prüfungsniveau aus dem Sprachniveau (CEFR → Note).",
      "Stand: wenn die Prüfung HEUTE wäre — keine Vorhersage für Mai.",
      "«Niveau»: dieselbe Rechnung, als hättest du alles gelesen und könntest es so gut wie das bisher Gelernte — misst die Qualität, nicht die Abdeckung.",
    ],
  };
}

// ── Lader (Server) ───────────────────────────────────────────────────────
// deno-lint-ignore no-explicit-any
export async function ladePrognose(db: any, userId: string, regeln: Pick<Regeln, "ciftKavram"> = REGELN): Promise<Prognose> {
  const rows = async <T,>(q: ReturnType<typeof sql>) => { const r = await db.execute(q); return ((r as { rows?: T[] }).rows ?? (r as T[])) as T[]; };
  const subjects = (await rows<{ code: string; name_de: string; exam_format: string; oral_procedure: string; target_grade: string }>(
    sql`select code, name_de, exam_format, oral_procedure, target_grade from exam_subjects where active order by sort_order`)).map((s) => ({
    code: s.code, nameDe: s.name_de, examFormat: s.exam_format, oralProcedure: s.oral_procedure, targetGrade: Number(s.target_grade),
  }));
  const topics = (await rows<{ subtopic_id: string; subject_code: string; title_de: string; w: number }>(
    sql`select t.subtopic_id, t.subject_code, coalesce(t.title_de, t.title_tr) as title_de,
          (select count(*)::int from exam_official_items o where t.subtopic_id = any(o.covers)) as w
        from exam_syllabus_topics t where t.in_scope`)).map((t) => ({ subtopicId: t.subtopic_id, subjectCode: t.subject_code, titleDe: t.title_de, officialWeight: Number(t.w) }));
  const runs = (await rows<{ subject_code: string; subtopic_id: string | null; session_kind: string; grade: string | null; created_at: string; feedback: unknown }>(
    sql`select subject_code, subtopic_id, session_kind, grade, created_at, feedback from exam_runs where user_id = ${userId} and grade is not null`)).map((x) => ({
    subjectCode: x.subject_code, subtopicId: x.subtopic_id, sessionKind: x.session_kind, grade: x.grade == null ? null : Number(x.grade), createdAt: new Date(x.created_at).toISOString(), feedback: x.feedback,
  }));
  const k = await rows<{ content: string }>(sql`select content from exam_knowledge where key = 'uzh-prep-olcum'`);
  let olcum: POlcum | null = null;
  try { olcum = k[0] ? (JSON.parse(k[0].content) as POlcum) : null; } catch { olcum = null; }
  const p = berechnePrognose(subjects, topics, runs, olcum);
  // Birim ustalığı (tablo yoksa atlanır)
  try {
    const e = await rows<{ subject_code: string; phase: string; status: string | null; n: number }>(
      sql`select s.subject_code, u.phase, pr.status, count(*)::int as n
          from exam_units u join exam_syllabus_topics s on s.subtopic_id = u.subtopic_id
          left join exam_unit_progress pr on pr.unit_id = u.id and pr.user_id = ${userId}
          where u.id not like '%-vertiefung'
          group by 1, 2, 3`);
    /* ÇK (2026-11-21, REGELN.ciftKavram): the older twin's Lernen units leave lernen/sitzt/gefestigt, the newer twin's are read
       with the edge's zwillingsStatus (lib/ikiz-ilerleme.ts) — a per-subject correction on top of the unchanged aggregate.
       fragen / fragenSitzt (Prüfung) unchanged. Off or no twins → no correction (old numbers). */
    const delta = ikizDelta(await ladeIkizSicht(db, userId, null, regeln));
    const fachDelta = new Map<string, { lernen: number; sitzt: number; gefestigt: number }>();
    if (delta.size) {
      const fachOf = new Map((await rows<{ subtopic_id: string; subject_code: string }>(sql`select subtopic_id, subject_code from exam_syllabus_topics`)).map((x) => [x.subtopic_id, x.subject_code]));
      for (const [sub, d] of delta) {
        const f = fachOf.get(sub); if (!f) continue; // the aggregate joins exam_syllabus_topics too — a unit without a topic row is not counted there
        const x = fachDelta.get(f) ?? fachDelta.set(f, { lernen: 0, sitzt: 0, gefestigt: 0 }).get(f)!;
        x.lernen += d.lernen; x.sitzt += d.sitzt; x.gefestigt += d.gefestigt;
      }
    }
    for (const sp of p.subjects) {
      const L = e.filter((x) => x.subject_code === sp.code);
      const sum = (f: (x: { phase: string; status: string | null }) => boolean) => L.filter(f).reduce((a, x) => a + Number(x.n), 0);
      sp.einheiten = { lernen: sum((x) => x.phase === "lernen"), sitzt: sum((x) => x.phase === "lernen" && (x.status === "sitzt" || x.status === "gefestigt")),
        gefestigt: sum((x) => x.phase === "lernen" && x.status === "gefestigt"), fragen: sum((x) => x.phase === "pruefung"),
        fragenSitzt: sum((x) => x.phase === "pruefung" && (x.status === "sitzt" || x.status === "gefestigt")) };
      const d = fachDelta.get(sp.code);
      if (d) sp.einheiten = { ...sp.einheiten, lernen: sp.einheiten.lernen + d.lernen, sitzt: sp.einheiten.sitzt + d.sitzt, gefestigt: sp.einheiten.gefestigt + d.gefestigt };
    }
  } catch { /* migration 0050 öncesi */ }
  return p;
}
