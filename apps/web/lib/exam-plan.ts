// Kullanıcı isteği (2026-09-06): "hangi gün ne çalışmalıyım, Max'ten ne
// kadar" + "dokuz ders de dönsün, hiçbirinden hiçbir şey atlama" + "biten
// konu bir daha sorulmamazlık etmesin".
//
// NEDEN BURADA (Edge Function'da değil): konuyu kullanıcı ekrandan seçiyor
// (karar 2026-09-06), yani planı yalnız /exam sayfası okuyor. session-start
// plana bakmıyor — ne seçildiyse onu çalıştırıyor. Edge Function'lar
// workspace paketlerini import edemediği için ortak bir modül de mümkün
// değildi; tek tüketici varken tek yerde durması doğrusu.
import { and, asc, desc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { ikizAnwenden, ikizKonzeptStand, ladeErsetzt, ladeIkizSicht } from "./ikiz-ilerleme.ts";
import { REGELN, type Regeln } from "./lern-ablauf.ts";

export type SessionKind = "lernprobe" | "pruefung" | "blitz" | "werk" | "vertiefung" | "lernen" | "werkkurz";

export const KIND_MINUTES: Record<SessionKind, number> = {
  lernprobe: 15,
  pruefung: 20,
  blitz: 18,
  werk: 20,
  vertiefung: 20,
  lernen: 30,
  werkkurz: 20,
};

/* GÜN TÜRÜ (2026-10-17, uzh-cb + Suat: uzh-prep takvimi haftada 5 KÂĞIT + 2 YOĞUN gün — tools/gun-turu.js; senkron
   exam_knowledge 'gun-turu'ya yazar). Kâğıt günü → o gün okunan/çalışılan maddelerin Lernen'i (2 oturum, 2026-10-17); yoğun gün → Prüfung + birikmiş Lernen, Werk
   konuşması, Vertiefung/Fall simülasyonu. Her iki günde: Almanca sözlü (20 dk, Cumartesi 45) + dil konuşması (takvimden).
   Tür bilinmiyorsa ya da «karma» ise (2026-10-18 öncesi) eski kurallar aynen. */
export type GunTuru = "kagit" | "agir" | "karma";
let gunCache: { at: number; map: Record<string, GunTuru> } | null = null;
async function gunTuru(day: string): Promise<GunTuru | null> {
  if (!gunCache || Date.now() - gunCache.at > 5 * 60_000) {
    let map: Record<string, GunTuru> = {};
    try {
      const r = await getDb().execute(sql`select content from exam_knowledge where key = 'gun-turu'`);
      const rows = ((r as unknown as { rows?: { content: string }[] }).rows ?? (r as unknown as { content: string }[]));
      map = JSON.parse(rows[0]?.content ?? "{}");
    } catch { /* yok — eski kurallar */ }
    gunCache = { at: Date.now(), map };
  }
  return gunCache.map[day] ?? null;
}

/** uzh-prep tools/max-gunluk.js çıktısı (exam-sync 4d). */
interface MaxGunlukEintrag { kind: "lernen" | "pruefung"; ad: string; pdfId: string; borc: string | null; maddeler: number[]; terim: string[]; href: string }
interface MaxGunluk { tarih: string; liste: MaxGunlukEintrag[]; tavan: Record<string, { tur: string; gerek: number; tavan: number }> }
let mgCache: { at: number; v: MaxGunluk | null } | null = null;
async function maxGunluk(): Promise<MaxGunluk | null> {
  if (!mgCache || Date.now() - mgCache.at > 5 * 60_000) {
    let v: MaxGunluk | null = null;
    try {
      const r = await getDb().execute(sql`select content from exam_knowledge where key = 'max-gunluk'`);
      const rows = ((r as unknown as { rows?: { content: string }[] }).rows ?? (r as unknown as { content: string }[]));
      v = rows[0] ? JSON.parse(rows[0].content) : null;
    } catch { /* yok — yerel tahmin */ }
    mgCache = { at: Date.now(), v };
  }
  return mgCache.v;
}

export interface PlannedSession {
  subjectCode: string;
  subjectName: string;
  subtopicId: string | null;
  topicTitle: string | null;
  kind: SessionKind;
  minutes: number;
  /** Ekranda gösteriliyor — plan kendini açıklasın. */
  reason: string;
  /** 2026-10-17: aynı günün EK oturumları (kâğıt gün: 2. Lernen; yoğun gün: birikmiş Lernen, Werk, Vertiefung; her gün: Almanca sözlü). */
  extras?: { label: string; href: string | null; minutes: number; note: string }[];
  gunTuru?: GunTuru | null;
  /** uzh-prep listesinden gelen ana oturumun tam bağlantısı (terms dahil). */
  href?: string;
}

/** Haftanın hangi günü sabit ne var. 0 = Pazar. */
function weeklyFixture(date: Date): SessionKind | null {
  const d = date.getDay();
  if (d === 0) return "werk"; // Pazar: Werkliste (DE→FR→EN dönüşümlü)
  if (d === 6) return "blitz"; // Cumartesi: tekrar turu
  return null;
}

/** Werkliste dersleri üç haftada bir dönüyor (kayıt 2027-04-01'de kilitleniyor). */
function werkSubject(date: Date): string {
  const week = Math.floor(date.getTime() / (7 * 86400000));
  return ["deutsch", "franzoesisch", "englisch"][week % 3];
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Bir günün önerisi. İlk eşleşen kural kazanır.
 *
 * 1. Bağlama — dün/bugün çalıştığı ve henüz yoklanmamış konu
 * 2. Vadesi gelmiş tekrar — hedefin altında kalmış konu
 * 3. Haftalık sabitler — Pazar Werkliste, Cumartesi Blitz
 * 4. Kapsama borcu — hiç yoklanmamış konu, sadece-sözlü dersler önce
 * 5. Yedek — en düşük notlu dersten blitz
 */
/**
 * İleri günleri hesaplarken taşınan varsayım: önceki günlerin önerileri
 * gerçekleşmiş sayılıyor. Bu olmadan planWeek aynı konuyu yedi kez yazar —
 * çünkü hiçbir gün bir öncekinin sonucunu görmez.
 */
export interface PlanAssumption {
  /** Bu hafta içinde zaten önerilmiş alt konular. */
  covered: Set<string>;
  /** Ders kodu → o dersin en son önerildiği gün (ms). */
  lastRun: Map<string, number>;
}

/* GESAMTPRÜFUNG HAFTALIK (2026-10-20, Suat onayı): her ders haftada bir kez bütün dersten 20 dk sınav (RAP §20). Dersler
   haftanın günlerine dönüşümlü dağılır (9 ders / 7 gün → bazı günler 2). Ana öneriye EK oturum olarak eklenir; plan
   kurallarına dokunmaz. */
async function gesamtExtras(date: Date): Promise<NonNullable<PlannedSession["extras"]>> {
  try {
    const r = await getDb().execute(sql`select code, name_de from exam_subjects where active order by sort_order`);
    const subs = ((r as unknown as { rows?: { code: string; name_de: string }[] }).rows ?? (r as unknown as { code: string; name_de: string }[]));
    const tag = Math.floor(date.getTime() / 86400000) % 7;
    // Yalnız ≥3 OKUNMUŞ konusu olan ders (uzh-cb, 2026-10-20): okuma ölçümü (uzh-prep-olcum) ya da ≥5 dk oturum. Panel butonu her zaman var.
    const okunmus = new Map<string, Set<string>>();
    const add = (fach: string, sub: string) => (okunmus.get(fach) ?? okunmus.set(fach, new Set()).get(fach)!).add(sub);
    const sr = await getDb().execute(sql`select distinct metrics->>'exam_subject' as fach, metrics->>'exam_subtopic' as sub from sessions
      where mode = 'assessment' and status = 'ended' and coalesce(duration_sec, 0) >= 300 and metrics->>'exam_subtopic' is not null`);
    for (const x of ((sr as unknown as { rows?: { fach: string; sub: string }[] }).rows ?? (sr as unknown as { fach: string; sub: string }[]))) add(x.fach, x.sub);
    try {
      const kr = await getDb().execute(sql`select k.content, (select json_object_agg(subtopic_id, subject_code) from exam_syllabus_topics) as map from exam_knowledge k where k.key = 'uzh-prep-olcum'`);
      const row = ((kr as unknown as { rows?: { content: string; map: Record<string, string> }[] }).rows ?? (kr as unknown as { content: string; map: Record<string, string> }[]))[0];
      const ok = (JSON.parse(row?.content ?? "{}") as { okuma?: Record<string, { okunan: number }> }).okuma ?? {};
      for (const [sub, v] of Object.entries(ok)) if (v?.okunan > 0 && row?.map?.[sub]) add(row.map[sub], sub);
    } catch { /* ölçüm yok */ }
    return subs.filter((_, i) => i % 7 === tag).filter((x) => (okunmus.get(x.code)?.size ?? 0) >= 3).map((x) => ({ label: `Gesamtprüfung: ${x.name_de}`, href: `/call?exam=${x.code}&kind=gesamt`, minutes: 20, note: "haftada bir — bütün dersten, konu atlamalı (RAP §20)" }));
  } catch { return []; }
}

export async function planDay(
  userId: string,
  date: Date = new Date(),
  assume?: PlanAssumption,
  regeln: Pick<Regeln, "ciftKavram"> = REGELN, // ÇK (2026-11-21): tests pass REGELN_ALT for the old plan
): Promise<PlannedSession | null> {
  const p = await planDayCore(userId, date, assume, regeln);
  if (!p) return p;
  const g = await gesamtExtras(date);
  return g.length ? { ...p, extras: [...(p.extras ?? []), ...g] } : p;
}

async function planDayCore(
  userId: string,
  date: Date = new Date(),
  assume?: PlanAssumption,
  regeln: Pick<Regeln, "ciftKavram"> = REGELN,
): Promise<PlannedSession | null> {
  const tur = await gunTuru(isoDay(date));
  // yoğun gün de Lernen önce (2026-10-17): ana öneri kâğıt günü kuralıyla; Prüfung yalnız uzh-prep listesinde yer kalırsa
  const s0 = await planDayInner(userId, date, assume, tur === "agir" ? "kagit" : tur, regeln);
  const glHeute = await maxGunluk();
  if (!s0 || ((!tur || tur === "karma") && !(glHeute?.tarih === isoDay(date) && glHeute.liste.length))) return s0; // bugünün uzh-prep listesi tür bilinmese de geçerli
  // EK OTURUMLAR — takvimin gün türüne göre
  const sat = date.getDay() === 6;
  const extras: NonNullable<PlannedSession["extras"]> = [
    { label: "Almanca sözlü (Werk)", href: sat ? "/call?exam=deutsch&kind=werkprova" : "/call?exam=deutsch&kind=werkkurz", minutes: sat ? 45 : 20, note: sat ? "Cumartesi tam prova — 20 dk hazırlık önce, kitapla" : "4 dk konuşma + Nachfrage" },
    { label: "Dil konuşması (EN/FR)", href: null, minutes: 20, note: "takvimdeki bağlantıyla (uzh-prep)" },
  ];
  /* 2026-10-17 (Suat, kesin): «10 Şubat'tan önce her maddenin her konusu 1'er kere MAX'ta; vakit olursa 2.'ler».
     Günün adedine uzh-prep tools/max-gunluk.js karar verir (exam-sync 4d → exam_knowledge 'max-gunluk'):
     tavan = kâğıt 3 / yoğun 10 (Suat 2026-10-17); Lernen önce, Prüfung yalnız boş yere.
     BUGÜN: o listenin kendisi (aynı bağlantılar, terms dahil). İLERİ GÜN: bir somut 2. Lernen + kalan adet. */
  const gl = glHeute;
  const gun = isoDay(date);
  const lernHref = (x: PlannedSession) => `/call?exam=${x.subjectCode}&kind=lernen${x.subtopicId ? `&topic=${x.subtopicId}` : ""}`;
  const listeExtra = (m: MaxGunlukEintrag, i: number, n: number) => ({
    label: `${m.kind === "lernen" ? "Lernen" : "Prüfung"}: ${m.ad} · ${m.pdfId} M${m.maddeler.join(",")}${m.terim[0] ? ` — ${m.terim[0]}` : ""}`,
    href: m.href, minutes: m.kind === "lernen" ? KIND_MINUTES.lernen : KIND_MINUTES.pruefung,
    note: `uzh-prep listesi ${i + 1}/${n}${m.borc ? ` · borç ${m.borc}` : ""}`,
  });
  let ana: PlannedSession = s0;
  if (gl && gl.tarih === gun && gl.liste.length) {
    const [m0, ...rest] = gl.liste;
    const q = new URLSearchParams(m0.href.split("?")[1] ?? "");
    ana = { ...s0, subjectCode: q.get("exam") ?? s0.subjectCode, subjectName: m0.ad, subtopicId: q.get("topic"), topicTitle: m0.terim[0] ?? m0.pdfId,
      kind: m0.kind === "pruefung" ? "pruefung" : "lernen", minutes: m0.kind === "pruefung" ? KIND_MINUTES.pruefung : KIND_MINUTES.lernen,
      reason: `uzh-prep listesi 1/${gl.liste.length}${m0.borc ? ` · borç ${m0.borc}` : ""}`, href: m0.href };
    extras.unshift(...rest.map((m, i) => listeExtra(m, i + 1, gl.liste.length)));
  } else {
    const tavan = gl?.tavan?.[gun]?.tavan ?? (tur === "kagit" ? 3 : 10); // uzh-prep max-gunluk: kâğıt 3, ağır 10 (2026-10-17)
    const covered = new Set(assume?.covered ?? []);
    if (s0.subtopicId) covered.add(s0.subtopicId);
    let ikinci: PlannedSession | null = null;
    let not = "2. Lernen — kalan birimler";
    if (s0.kind === "lernen" && s0.subtopicId && (await kalanBirim(userId, s0.subtopicId, regeln)) > LERN_PLAN_BIRIM) ikinci = s0;
    else {
      const n = await planDayInner(userId, date, { covered, lastRun: assume?.lastRun ?? new Map() }, "kagit", regeln);
      ikinci = n && n.kind === "lernen" ? n : null; not = "2. Lernen — sıradaki konu";
    }
    const add: NonNullable<PlannedSession["extras"]> = [];
    if (ikinci) add.push({ label: `Lernen: ${ikinci.topicTitle ?? ikinci.subjectName}`, href: lernHref(ikinci), minutes: KIND_MINUTES.lernen, note: not });
    const kalan = tavan - 1 - add.length;
    if (kalan > 0) add.push({ label: `${kalan} Lernen daha`, href: null, minutes: kalan * KIND_MINUTES.lernen,
      note: `günlük liste o sabah uzh-prep'ten${tur === "agir" ? " · Prüfung yalnız boş yer kalırsa" : ""}` });
    extras.unshift(...add);
  }
  if (tur === "agir") {
    const wc = werkSubject(date);
    extras.unshift(
      { label: `Werkliste-Gespräch (${wc})`, href: `/call?exam=${wc}&kind=werk`, minutes: KIND_MINUTES.werk, note: "yoğun gün" },
      { label: "Vertiefung — Fallsimulation", href: "/call?exam=wirtschaft_recht&kind=vertiefung", minutes: KIND_MINUTES.vertiefung, note: "yoğun gün" },
    );
  }
  return { ...ana, extras, gunTuru: tur && tur !== "karma" ? tur : null };
}

/** session-start Lernen planı ≈ 50/6,5 → 8 birim (exam-mode.ts ladeEinheitenplan). */
const LERN_PLAN_BIRIM = 8;
/** Konuda henüz «sitzt» olmayan Lernen birimi sayısı.
 *  ÇK (2026-11-21, REGELN.ciftKavram): eski ikizin Lernen birimleri sayılmaz, yeni ikizinkiler edge'in zwillingsStatus'uyla
 *  (lib/ikiz-ilerleme.ts). Kapalıyken ya da konuda ikiz yoksa eski sorgu aynen. Ölçüt aynen: status <> 'sitzt' (gefestigt de
 *  «kalan» sayılır — eski davranış, burada değiştirilmedi). */
export async function kalanBirim(userId: string, subtopicId: string, regeln: Pick<Regeln, "ciftKavram"> = REGELN): Promise<number> {
  try {
    const sicht = await ladeIkizSicht(getDb(), userId, [subtopicId], regeln);
    if (sicht) {
      const r = await getDb().execute(sql`select u.id as uid, u.phase, coalesce(p.status, 'offen') as status from exam_units u
        left join exam_unit_progress p on p.unit_id = u.id and p.user_id = ${userId}
        where u.subtopic_id = ${subtopicId} and u.phase = 'lernen' and u.id not like '%-vertiefung'`);
      const rows = ((r as unknown as { rows?: { uid: string; phase: string; status: string }[] }).rows ?? (r as unknown as { uid: string; phase: string; status: string }[]));
      return ikizAnwenden(rows, (x) => x.uid, sicht).filter((x) => x.status !== "sitzt").length;
    }
    const r = await getDb().execute(sql`select count(*)::int as n from exam_units u
      left join exam_unit_progress p on p.unit_id = u.id and p.user_id = ${userId}
      where u.subtopic_id = ${subtopicId} and u.phase = 'lernen' and u.id not like '%-vertiefung' and coalesce(p.status, 'offen') <> 'sitzt'`);
    const rows = ((r as unknown as { rows?: { n: number }[] }).rows ?? (r as unknown as { n: number }[]));
    return Number(rows[0]?.n ?? 0);
  } catch { return 0; }
}

/** 4. adım: konunun kavramlarından kaçının kapsama satırı var (n) ve kaç kavram sayılıyor (gesamt); n < gesamt → önce Lernen.
 *  ÇK (2026-11-21, REGELN.ciftKavram): eski ikiz kavram paydadan çıkar, yeni ikizin kapsama satırı yoksa eskininki sayılır
 *  (lib/ikiz-ilerleme.ts ikizKonzeptStand = edge zwillingsKapsama). Kapalı / ikiz yok → eski sorgu aynen, gesamt = hasConcepts. */
export async function lernStand(userId: string, subtopicId: string, hasConcepts: number, regeln: Pick<Regeln, "ciftKavram"> = REGELN): Promise<{ n: number; gesamt: number }> {
  const db = getDb();
  const ik = hasConcepts > 0 ? await ladeErsetzt(db, [subtopicId], regeln) : null;
  if (ik) {
    const cov = await db.select({ id: schema.examConceptCoverage.conceptId }).from(schema.examConceptCoverage)
      .innerJoin(schema.examConcepts, eq(schema.examConceptCoverage.conceptId, schema.examConcepts.id))
      .where(and(eq(schema.examConceptCoverage.userId, userId), eq(schema.examConcepts.subtopicId, subtopicId)));
    const st = ikizKonzeptStand(ik.concepts.filter((c) => c.subtopic_id === subtopicId).map((c) => c.id), new Set(cov.map((c) => String(c.id))), ik.ersetzt);
    return { n: st.touched, gesamt: st.gesamt };
  }
  const [touched] =
    Number(hasConcepts) > 0
      ? await db
          .select({ n: sql<number>`count(*)` })
          .from(schema.examConceptCoverage)
          .innerJoin(schema.examConcepts, eq(schema.examConceptCoverage.conceptId, schema.examConcepts.id))
          .where(
            and(
              eq(schema.examConceptCoverage.userId, userId),
              eq(schema.examConcepts.subtopicId, subtopicId),
            ),
          )
      : [{ n: 1 }];
  // Konunun HENÜZ işlenmemiş kavramı kaldıkça önce Lernen: büyük bir
  // konu (20 kavram) tek Lernen'de (8 kavram) bitmiyor.
  return { n: Number(touched?.n ?? 0), gesamt: hasConcepts };
}

async function planDayInner(
  userId: string,
  date: Date,
  assume: PlanAssumption | undefined,
  tur: GunTuru | null,
  regeln: Pick<Regeln, "ciftKavram"> = REGELN,
): Promise<PlannedSession | null> {
  const yeniDuzen = tur === "kagit" || tur === "agir";
  const db = getDb();
  const today = isoDay(date);
  const yesterday = isoDay(new Date(date.getTime() - 86400000));

  const subjects = await db
    .select({
      code: schema.examSubjects.code,
      nameDe: schema.examSubjects.nameDe,
      priority: schema.examSubjects.priority,
      examFormat: schema.examSubjects.examFormat,
      targetGrade: schema.examSubjects.targetGrade,
    })
    .from(schema.examSubjects)
    .where(eq(schema.examSubjects.active, true))
    .orderBy(asc(schema.examSubjects.sortOrder));
  const subjectBy = new Map(subjects.map((s) => [s.code, s]));
  const name = (code: string) => subjectBy.get(code)?.nameDe ?? code;

  // ── 1) Bağlama: dün ya da bugün çalıştığı, henüz yoklanmamış konu ────
  const studied = await db
    .select({
      subtopicId: schema.examStudyLog.subtopicId,
      studiedOn: schema.examStudyLog.studiedOn,
      subjectCode: schema.examSyllabusTopics.subjectCode,
      titleDe: schema.examSyllabusTopics.titleDe,
      titleTr: schema.examSyllabusTopics.titleTr,
    })
    .from(schema.examStudyLog)
    .innerJoin(
      schema.examSyllabusTopics,
      eq(schema.examStudyLog.subtopicId, schema.examSyllabusTopics.subtopicId),
    )
    .where(
      and(
        eq(schema.examStudyLog.userId, userId),
        inArray(schema.examStudyLog.studiedOn, [today, yesterday]),
      ),
    )
    // EN SON çalışılan önce: bugün çalıştığı konu, dün çalıştığının önüne
    // geçmeli. (asc iken tersi oluyordu — "dün çalıştın" bugünü yeniyordu.)
    .orderBy(desc(schema.examStudyLog.studiedOn));

  if (studied.length > 0) {
    const examined = await db
      .select({ subtopicId: schema.examTopicCoverage.subtopicId })
      .from(schema.examTopicCoverage)
      .where(
        and(
          eq(schema.examTopicCoverage.userId, userId),
          isNotNull(schema.examTopicCoverage.subtopicId),
        ),
      );
    const done = new Set(examined.map((e) => e.subtopicId));
    for (const id of assume?.covered ?? []) done.add(id);
    const fresh = studied
      .filter((s) => !done.has(s.subtopicId))
      .sort((a, b) => (subjectBy.get(a.subjectCode)?.priority ?? 3) - (subjectBy.get(b.subjectCode)?.priority ?? 3))[0];
    if (fresh) {
      return {
        subjectCode: fresh.subjectCode,
        subjectName: name(fresh.subjectCode),
        subtopicId: fresh.subtopicId,
        topicTitle: fresh.titleDe ?? fresh.titleTr,
        kind: tur === "kagit" ? "lernen" : tur === "agir" ? "pruefung" : "lernprobe",
        minutes: KIND_MINUTES[tur === "kagit" ? "lernen" : tur === "agir" ? "pruefung" : "lernprobe"],
        reason: `${fresh.studiedOn === today ? "bugün çalıştın" : "dün çalıştın"}`,
      };
    }
  }

  // ── 2) Vadesi gelmiş tekrar, hedefin altında ────────────────────────
  const dueRows = await db
    .select({
      subtopicId: schema.examConcepts.subtopicId,
      subjectCode: schema.examSyllabusTopics.subjectCode,
      titleDe: schema.examSyllabusTopics.titleDe,
      titleTr: schema.examSyllabusTopics.titleTr,
      lastGrade: schema.examConceptCoverage.lastGrade,
      dueAt: schema.examConceptCoverage.dueAt,
    })
    .from(schema.examConceptCoverage)
    .innerJoin(schema.examConcepts, eq(schema.examConceptCoverage.conceptId, schema.examConcepts.id))
    .innerJoin(
      schema.examSyllabusTopics,
      eq(schema.examConcepts.subtopicId, schema.examSyllabusTopics.subtopicId),
    )
    .where(
      and(
        eq(schema.examConceptCoverage.userId, userId),
        lte(schema.examConceptCoverage.dueAt, new Date()),
      ),
    )
    .orderBy(asc(schema.examConceptCoverage.dueAt))
    .limit(20);

  const weak = tur === "kagit" ? undefined : dueRows.find((r) => { // kâğıt günü Prüfung yok — vadesi gelen yoğun güne kalır
    const target = Number(subjectBy.get(r.subjectCode)?.targetGrade ?? 5);
    return r.lastGrade != null && Number(r.lastGrade) < target;
  });
  if (weak) {
    const days = weak.dueAt ? Math.round((date.getTime() - weak.dueAt.getTime()) / 86400000) : 0;
    return {
      subjectCode: weak.subjectCode,
      subjectName: name(weak.subjectCode),
      subtopicId: weak.subtopicId,
      topicTitle: weak.titleDe ?? weak.titleTr,
      kind: "pruefung",
      minutes: KIND_MINUTES.pruefung,
      reason: `notu hedefin altında${days > 0 ? ` · ${days} gündür bekliyor` : ""}`,
    };
  }

  // ── 3) Haftalık sabitler ────────────────────────────────────────────
  const fixture = yeniDuzen ? null : weeklyFixture(date); // yeni düzende Werk/Blitz yoğun günün ek oturumları
  if (fixture === "werk") {
    const code = werkSubject(date);
    return {
      subjectCode: code,
      subjectName: name(code),
      subtopicId: null,
      topicTitle: null,
      kind: "werk",
      minutes: KIND_MINUTES.werk,
      reason: "Werkliste sırası (Pazar)",
    };
  }
  if (fixture === "blitz" && dueRows.length > 0) {
    return {
      subjectCode: dueRows[0].subjectCode,
      subjectName: name(dueRows[0].subjectCode),
      subtopicId: null,
      topicTitle: null,
      kind: "blitz",
      minutes: KIND_MINUTES.blitz,
      reason: "haftalık tekrar turu (Cumartesi)",
    };
  }

  // ── 4) Kapsama borcu — her ders dönsün, sadece-sözlü önce ───────────
  // "Hiçbirinden hiçbir şey atlama" kararının karşılığı: en uzun süredir
  // sıraya girmemiş ders seçiliyor, o dersin hiç yoklanmamış konusu.
  const lastBySubject = await db
    .select({
      subjectCode: schema.examRuns.subjectCode,
      last: sql<Date>`max(${schema.examRuns.createdAt})`.as("last"),
    })
    .from(schema.examRuns)
    // 2026-10-08: Lernen artık ölçülüyor (yardımlı Lernstand) — «yoklandı» sayılmaz.
    .where(and(eq(schema.examRuns.userId, userId), sql`${schema.examRuns.sessionKind} <> 'lernen'`))
    .groupBy(schema.examRuns.subjectCode);
  const lastBy = new Map(lastBySubject.map((r) => [r.subjectCode, r.last]));

  // Simülasyonda "bu hafta zaten önerildi" gerçek son koşudan daha yenidir —
  // aksi halde aynı ders haftanın her günü sıranın başında kalır.
  const lastAt = (code: string) =>
    Math.max(lastBy.get(code)?.getTime() ?? 0, assume?.lastRun.get(code) ?? 0);

  const ordered = [...subjects].sort((a, b) => {
    const la = lastAt(a.code);
    const lb = lastAt(b.code);
    if (la !== lb) return la - lb; // en uzun süredir sırası gelmeyen önce
    const oralOnly = (x: string) => (x === "oral_only" ? 0 : 1);
    if (oralOnly(a.examFormat) !== oralOnly(b.examFormat)) return oralOnly(a.examFormat) - oralOnly(b.examFormat);
    return a.priority - b.priority;
  });

  const covered = await db
    .select({ subtopicId: schema.examTopicCoverage.subtopicId })
    .from(schema.examTopicCoverage)
    .where(eq(schema.examTopicCoverage.userId, userId));
  const coveredSet = new Set(covered.map((c) => c.subtopicId).filter(Boolean) as string[]);
  for (const id of assume?.covered ?? []) coveredSet.add(id);

  for (const s of ordered) {
    // Kavramı olan konular önce (gerçek materyal var), yoksa herhangi biri.
    // Sıra: resmî programda geçenler önce, sonra materyali olanlar.
    //
    // Kullanıcı kararı (2026-09-07): resmî programda geçmeyen konular
    // (ör. Vorwissen — math-arith-01..07) yoklansın ama DÜŞÜK ÖNCELİKLE.
    // Rotasyon bütçesi sınırlı; sınavda sorulmayacak konu, sorulacak
    // olanın önüne geçmemeli. Bu bir bayrak değil, resmî program
    // tablosundan türetiliyor — elle bakım gerektirmiyor.
    const candidates = await db
      .select({
        subtopicId: schema.examSyllabusTopics.subtopicId,
        titleDe: schema.examSyllabusTopics.titleDe,
        titleTr: schema.examSyllabusTopics.titleTr,
        // VAR/YOK olarak — madde SAYISI değil. Sayıyla sıralamak, üç maddede
        // anılan konuyu bir maddede anılanın önüne geçiriyor ve materyali
        // olan konuyu eziyordu (2026-09-07'de ölçüldü: Ionenbindung,
        // kavramları olan Atommodelle'nin önüne geçti).
        isOfficial: sql<number>`(select case when exists (select 1 from exam_official_items o where exam_syllabus_topics.subtopic_id = any(o.covers)) then 1 else 0 end)`.as("is_official"),
        hasConcepts: sql<number>`(select count(*) from exam_concepts c where c.subtopic_id = exam_syllabus_topics.subtopic_id)`.as("has_concepts"),
      })
      .from(schema.examSyllabusTopics)
      .where(
        and(eq(schema.examSyllabusTopics.subjectCode, s.code), eq(schema.examSyllabusTopics.inScope, true)),
      )
      .orderBy(desc(sql`is_official`), desc(sql`has_concepts`), asc(schema.examSyllabusTopics.sortOrder))
      .limit(80);
    const next = candidates.find((c) => !coveredSet.has(c.subtopicId));
    if (next) {
      // Kullanıcı isteği (2026-09-30): işlenmemiş konu önce ÖĞRENİLSİN.
      // Kavramlarının hepsi en az bir kez anlatılmış ya da sorulmuş olana
      // kadar (coverage satırı) Lernen; sonra Lernprobe — önce öğren, sonra sına.
      const touched = await lernStand(userId, next.subtopicId, Number(next.hasConcepts), regeln);
      const learnFirst = touched.n < touched.gesamt;
      // Kâğıt günü hep Lernen; yoğun gün öğrenilmişse Prüfung (öğrenilmemişse yine önce Lernen — sınanacak bir şey yok)
      const kind: SessionKind = tur === "kagit" ? "lernen" : learnFirst ? "lernen" : tur === "agir" ? "pruefung" : "lernprobe";
      return {
        subjectCode: s.code,
        subjectName: s.nameDe,
        subtopicId: next.subtopicId,
        topicTitle: next.titleDe ?? next.titleTr,
        kind,
        minutes: KIND_MINUTES[kind],
        reason: (learnFirst
          ? touched.n === 0
            ? "bu konu hiç işlenmedi — önce öğren"
            : "konunun işlenmemiş kavramları var — öğrenmeye devam"
          : Number(next.isOfficial) === 0
            ? "resmî programda yok — sıra en sona kalmıştı"
            : lastBy.has(s.code)
              ? "bu dersin sırası"
              : "bu derse hiç sıra gelmedi"),
      };
    }
  }

  // ── 5) Yedek ────────────────────────────────────────────────────────
  if (dueRows.length > 0) {
    return {
      subjectCode: dueRows[0].subjectCode,
      subjectName: name(dueRows[0].subjectCode),
      subtopicId: null,
      topicTitle: null,
      kind: "blitz",
      minutes: KIND_MINUTES.blitz,
      reason: "tüm konular yoklandı — tekrar turu",
    };
  }
  return null;
}

/**
 * Önümüzdeki N günün önerisi (yalnız gösterim; kaydetmiyor).
 *
 * Her gün, kendinden önceki günlerin önerisi GERÇEKLEŞMİŞ sayılarak
 * hesaplanıyor — yoksa liste aynı konuyu yedi kez tekrarlar. Yine de bir
 * takvim değil: yarın gerçekten bir konu çalışırsan 1. kural devreye girer
 * ve liste baştan kurulur.
 */
export async function planWeek(userId: string, days = 7): Promise<{ date: Date; session: PlannedSession | null }[]> {
  const out: { date: Date; session: PlannedSession | null }[] = [];
  const assume: PlanAssumption = { covered: new Set(), lastRun: new Map() };
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() + i * 86400000);
    const session = await planDay(userId, d, assume);
    if (session) {
      if (session.subtopicId) assume.covered.add(session.subtopicId);
      assume.lastRun.set(session.subjectCode, d.getTime());
    }
    out.push({ date: d, session });
  }
  return out;
}
