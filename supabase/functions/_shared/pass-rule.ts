// ⚠ ÜRETİLMİŞ DOSYA — ELLE DÜZENLEME.
// Kaynak: packages/core/src/util/pass-rule.ts
// Üreten: scripts/sync-pass-rule.mjs  (pnpm sync-pass-rule)
// Sapma CI'da `pnpm sync-pass-rule:check` ile yakalanır.

// UZH Aufnahmeprüfung §19 (Verordnung 415.311) geçme kuralı.
//
// KAYNAK: ~/UZH/uzh-prep/js/pass-rule.js — BİREBİR PORT, yeniden
// türetme DEĞİL. O dosya kuralı zaten doğru uyguluyor ve gerekçesi orada
// yazılı; burada yeniden yorumlamak iki uygulamanın sessizce ayrışması
// demek olurdu. Formüller, eşikler ve yuvarlama davranışı aynen korundu.
//
// Kural dört koşullu ve hepsi AYNI ANDA sağlanmak zorunda:
//   1) Dokuz notun ortalaması >= 4.0
//   2) Hiçbir not 2'nin altında olmayacak
//   3) En fazla BİR not 3'ün altında olacak
//   4) En fazla ÜÇ not 4'ün altında olacak
//
// Neden tek sayı yetmiyor: ortalaman 4.2 olup KALABİLİRSİN. İki dersin 2.5
// ise 3. koşul kırılır ve ortalama seni kurtarmaz.

/** MAX'ın ders kodları (uzh-prep'te 'geographie'/'wirtschaft'). */
export const PASS_SUBJECTS = [
  "deutsch",
  "franzoesisch",
  "englisch",
  "mathematik",
  "geschichte",
  "biologie",
  "chemie",
  "geografie",
  "wirtschaft_recht",
] as const;

export const PASS_RULE = { ortalama: 4.0, mutlakAlt: 2, ucAlti: 1, dortAlti: 3 } as const;

/** Notlar yalnızca tam ve yarım olur (§18). */
export function yarimaYuvarla(x: number | null | undefined): number | null {
  if (x == null || Number.isNaN(x)) return null;
  return Math.min(6, Math.max(1, Math.round(x * 2) / 2));
}

/** Yazılı+sözlü derslerde iki not ortalanır ve ÇEYREK notlar YUKARI
 *  yuvarlanır (§18): 4.25 → 4.5, 4.75 → 5.0. Aşağı yuvarlamak adayın
 *  aleyhine olur ve yönetmeliğe aykırıdır. */
export function ceyrekYukari(a: number | null | undefined): number | null {
  if (a == null || Number.isNaN(a)) return null;
  const dort = Math.round(a * 4) / 4;
  return Math.min(6, Math.max(1, (dort * 4) % 2 === 1 ? Math.ceil(dort * 2) / 2 : dort));
}

export function yaziliSozluBirlestir(
  yazili: number | null | undefined,
  sozlu: number | null | undefined,
): number | null {
  if (yazili == null && sozlu == null) return null;
  if (yazili == null) return yarimaYuvarla(sozlu);
  if (sozlu == null) return yarimaYuvarla(yazili);
  return ceyrekYukari((yazili + sozlu) / 2);
}

export interface PassCondition {
  id: "ortalama" | "ikiAlti" | "ucAlti" | "dortAlti";
  ad: string;
  saglandi: boolean;
  deger: number | null;
  sinir: number;
  dersler?: string[];
  aciklama: string;
}

export interface PassVerdict {
  gecer: boolean;
  eksikDers: number;
  bilinenSayi: number;
  ortalama: number | null;
  kosullar: PassCondition[];
  ihlaller: PassCondition[];
  /** Kaç dersin daha 4'ün altına düşmesine tahammül var. */
  marj: number;
  kritikMarj: number;
}

function hak(kalan: number): string {
  if (kalan > 0) return `${kalan} hak kaldı`;
  if (kalan === 0) return "hak kalmadı — sınırdasın";
  return `${Math.abs(kalan)} ders fazla — bu koşul kırık`;
}

export function degerlendir(notlar: Record<string, number | null | undefined>): PassVerdict {
  const n = notlar ?? {};
  const bilinen = PASS_SUBJECTS.map((d) => ({ ders: d as string, not: typeof n[d] === "number" ? (n[d] as number) : null })).filter(
    (x): x is { ders: string; not: number } => x.not != null,
  );

  const eksik = PASS_SUBJECTS.length - bilinen.length;
  const ort = bilinen.length ? bilinen.reduce((a, x) => a + x.not, 0) / bilinen.length : null;

  const ikiAlti = bilinen.filter((x) => x.not < 2);
  const ucAlti = bilinen.filter((x) => x.not < 3);
  const dortAlti = bilinen.filter((x) => x.not < 4);

  const kosullar: PassCondition[] = [
    {
      id: "ortalama",
      ad: "Ortalama ≥ 4.0",
      saglandi: ort != null && ort >= PASS_RULE.ortalama,
      deger: ort == null ? null : Math.round(ort * 100) / 100,
      sinir: PASS_RULE.ortalama,
      aciklama:
        ort == null
          ? "henüz not yok"
          : ort >= 4
            ? `${(ort - 4).toFixed(2)} puan pay var`
            : `${(4 - ort).toFixed(2)} puan eksik`,
    },
    {
      id: "ikiAlti",
      ad: "Hiçbir not < 2",
      saglandi: ikiAlti.length === 0,
      deger: ikiAlti.length,
      sinir: 0,
      dersler: ikiAlti.map((x) => x.ders),
      aciklama: ikiAlti.length ? "bu tek başına eler" : "temiz",
    },
    {
      id: "ucAlti",
      ad: "En fazla 1 not < 3",
      saglandi: ucAlti.length <= PASS_RULE.ucAlti,
      deger: ucAlti.length,
      sinir: PASS_RULE.ucAlti,
      dersler: ucAlti.map((x) => x.ders),
      aciklama: hak(PASS_RULE.ucAlti - ucAlti.length),
    },
    {
      id: "dortAlti",
      ad: "En fazla 3 not < 4",
      saglandi: dortAlti.length <= PASS_RULE.dortAlti,
      deger: dortAlti.length,
      sinir: PASS_RULE.dortAlti,
      dersler: dortAlti.map((x) => x.ders),
      aciklama: hak(PASS_RULE.dortAlti - dortAlti.length),
    },
  ];

  const ihlaller = kosullar.filter((k) => !k.saglandi);

  return {
    // Eksik ders varsa "geçer" DEMİYORUZ — dört dersle hüküm vermek,
    // kalan beşi hiç görmeden karar vermek olur.
    gecer: eksik === 0 && ihlaller.length === 0,
    eksikDers: eksik,
    bilinenSayi: bilinen.length,
    ortalama: ort == null ? null : Math.round(ort * 100) / 100,
    kosullar,
    ihlaller,
    marj: Math.max(0, PASS_RULE.dortAlti - dortAlti.length),
    kritikMarj: Math.max(0, PASS_RULE.ucAlti - ucAlti.length),
  };
}

export interface SacrificeCost {
  fedaSayisi: number;
  fedaNotu: number;
  kalanDersSayisi: number;
  gerekenOrtalama: number;
  pratikNot: number | null;
  kalanMarj: number;
  uyari: string | null;
}

/** "Üç ders 4'ün altında olabilir" bedava değil — bu, bedelini söyler. */
export function fedaMaliyeti(fedaSayisi: number, fedaNotu: number | null = null): SacrificeCost | null {
  const k = Math.max(0, Math.min(3, fedaSayisi || 0));
  const f = fedaNotu == null ? 3.5 : fedaNotu;
  const kalan = 9 - k;
  if (kalan <= 0) return null;
  const gereken = (4.0 * 9 - k * f) / kalan;
  const pratik = yarimaYuvarla(Math.ceil(gereken * 2) / 2);
  return {
    fedaSayisi: k,
    fedaNotu: f,
    kalanDersSayisi: kalan,
    gerekenOrtalama: Math.round(gereken * 100) / 100,
    pratikNot: pratik,
    kalanMarj: 3 - k,
    uyari:
      k >= 3
        ? "Üç fedanın üçü de kullanıldı — dördüncü bir ders 4'ün altına düşerse sınav kalır."
        : k === 0
          ? null
          : `Her ${f} notu, başka bir derste ${pratik} gerektiriyor.`,
  };
}

// ─────────────────────────────────────────────────────────────────────────
// Hazırlık projeksiyonu — kuraldan TÜREYEN kısım.
//
// Neden aynı dosyada: bu türetme hem web'de (@max/core) hem Edge Function'da
// (gecelik anlık görüntü) çalışıyor ve Edge workspace paketi import edemiyor.
// scripts/sync-pass-rule.mjs bu dosyayı düz kopyayla Deno'ya aynalıyor, bu da
// dosyanın import'suz kalmasını gerektiriyor. Ayrı dosya = ikinci jeneratör
// ya da elle kopya; ikisi de sapma riski. Kural ve ondan çıkan projeksiyon
// zaten tek bir fikir.

/** Altında projeksiyon yapılmayan kapsama eşiği. */
export const PROJECTION_MIN_COVERAGE = 0.3;
/** Yoklanmamış konular için kötümser varsayım. */
export const PESSIMISTIC_GRADE = 3.5;

export interface SubjectInput {
  code: string;
  nameDe: string;
  examFormat: string;
  examLanguage: string;
  priority: number;
  targetGrade: number;
  /** Kapsam içi alt konu sayısı. */
  total: number;
  /** Yoklanmış (tekil) alt konu sayısı. */
  examined: number;
  /** Yoklanmış konuların son notları. */
  grades: number[];
}

export interface SubjectReadiness {
  code: string;
  nameDe: string;
  examFormat: string;
  examLanguage: string;
  priority: number;
  total: number;
  examined: number;
  coverage: number;
  target: number;
  /** Yoklanmış konuların ortalaması — hiç not yoksa null (uydurma yok). */
  measured: number | null;
  /** Kapsama eşiği aşıldıysa bant, yoksa null. */
  optimistic: number | null;
  pessimistic: number | null;
  /** Yazılı+sözlü derste ölçülen yalnız sözlü tarafı. */
  oralOnlyMeasurement: boolean;
}

export interface ExamReadiness {
  subjects: SubjectReadiness[];
  projectable: number;
  totalSubjects: number;
  totalTopics: number;
  totalExamined: number;
  best: PassVerdict | null;
  worst: PassVerdict | null;
  sacrifice: SacrificeCost | null;
}

/**
 * Ders başına iki dürüst sayı — ölçülen not ve kapsama — ve bunlardan
 * §19'un iyimser/kötümser bandı.
 *
 * Kapsama %30'un altındaysa PROJEKSİYON YOK: üç konu yoklayıp "Biologie 5.2"
 * demek, ölçmediğin kırk konu hakkında hüküm vermektir.
 */
export function hesaplaHazirlik(input: SubjectInput[]): ExamReadiness {
  const subjects: SubjectReadiness[] = input.map((s) => {
    const measured =
      s.grades.length > 0 ? s.grades.reduce((a, b) => a + b, 0) / s.grades.length : null;
    const coverage = s.total > 0 ? s.examined / s.total : 0;
    const canProject = measured !== null && s.total > 0 && coverage >= PROJECTION_MIN_COVERAGE;
    const pessRaw =
      canProject && measured !== null
        ? (s.examined * measured + (s.total - s.examined) * PESSIMISTIC_GRADE) / s.total
        : null;
    return {
      code: s.code,
      nameDe: s.nameDe,
      examFormat: s.examFormat,
      examLanguage: s.examLanguage,
      priority: s.priority,
      total: s.total,
      examined: s.examined,
      coverage,
      target: s.targetGrade,
      measured: measured === null ? null : Math.round(measured * 100) / 100,
      // Sınav notu ara değer almaz (§18) — bant da yarıma yuvarlanıyor.
      optimistic: canProject ? yarimaYuvarla(measured) : null,
      pessimistic: pessRaw === null ? null : yarimaYuvarla(pessRaw),
      // MAX yazılıyı ölçmüyor; bu derslerde gösterilen sayı notun yarısı.
      oralOnlyMeasurement: s.examFormat === "written_oral",
    };
  });

  const projectable = subjects.filter((r) => r.optimistic !== null).length;
  const pick = (key: "optimistic" | "pessimistic") =>
    Object.fromEntries(
      subjects.filter((r) => r[key] !== null).map((r) => [r.code, r[key] as number]),
    );

  const below4 = subjects.filter((r) => r.pessimistic !== null && r.pessimistic < 4).length;

  return {
    subjects,
    projectable,
    totalSubjects: subjects.length,
    totalTopics: subjects.reduce((a, r) => a + r.total, 0),
    totalExamined: subjects.reduce((a, r) => a + r.examined, 0),
    // degerlendir eksik dersi biliyor ve eksikken "geçer" demiyor; bant yine
    // de hangi koşulun kırıldığını gösteriyor — asıl değerli bilgi o.
    best: projectable > 0 ? degerlendir(pick("optimistic")) : null,
    worst: projectable > 0 ? degerlendir(pick("pessimistic")) : null,
    sacrifice: projectable > 0 ? fedaMaliyeti(below4, PESSIMISTIC_GRADE) : null,
  };
}
