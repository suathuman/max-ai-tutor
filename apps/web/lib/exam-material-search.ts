// «MATERYALE BAK» ARAMASI — KAYIPSIZ (2026-10-11). Önceki sürüm yalnız exam_units (phase=lernen) içinde
// arıyordu; kayıpsızlık denetimi (scripts/lossless-check.mjs) kavram tam metinlerinin %49'unun ve PDF
// materyalinin %36'sının bu yoldan HİÇ ulaşılamaz olduğunu gösterdi (jüri soruları + cevapları, Nachfrage,
// sözlü cümleler, Plattentektonik bölümü…). Artık dört kaynağın hepsi aranır:
//   1. exam_units (bütün fazlar) — inhalt + Prüffrage + Erwartung
//   2. exam_concepts — full_content_de (yoksa tek tek alanlar)
//   3. exam_materials — PDF/materyal metni, paragraf düzeyinde (+ komşu paragraflar)
//   4. exam_questions — gerçek sınav soruları + beklenen iskelet + sık hata + Nachfragen
// Metin KESİLMEZ: sonuç sayfalara bölünür (teil=1,2,…), model gerekirse sonraki sayfayı ister.
import { sql } from "drizzle-orm";
import { getDb } from "@max/db";

export const PAGE_CHARS = 7000;
// Üst sınır yok: sonuçlar sayfalanıyor; eski 40 sınırı birimler öne geçince PDF paragraflarını dışarıda bırakıyordu (denetim 2026-10-11).
const MAX_BLOCKS = Infinity;

// Ders → alt konular exam_syllabus_topics'ten (önceki sabit önek listesi yanlıştı: «ges-»/«wr-»/«ve-» gerçekte
// «gesch-»/«wirt-»/«vert-» — Geschichte ile Wirtschaft & Recht'te araç HİÇBİR birim bulamıyordu).
const STOP = new Set([
  "der", "die", "das", "den", "dem", "des", "ein", "eine", "einer", "eines", "einem", "einen", "und", "oder", "mit",
  "von", "vom", "zum", "zur", "für", "fuer", "bei", "über", "ueber", "unter", "wie", "was", "warum", "wieso", "ist",
  "sind", "im", "in", "am", "an", "zu", "es", "er", "so", "ob", "um", "da", "wo", "ja", "ab", "to", "of", "is", "it", "le", "la", "de", "et", "un", "auf", "aus", "als", "auch", "nicht", "the", "and", "les", "des", "une",
]);

/** Sorgudan arama kalıpları: tam ifade + anlamlı kelimeler (en çok 6). */
export function searchTokens(q: string): string[] {
  const words = (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 2 && !STOP.has(w));
  return [...new Set(words)].slice(0, 6);
}

type Block = { score: number; text: string; kapsama?: number };

const count = (text: string, toks: string[]) => {
  const t = text.toLowerCase();
  return toks.reduce((n, k) => n + (t.includes(k) ? 1 : 0), 0);
};

/** Uzun metinden eşleşen paragraflar + birer komşu; aradaki atlanan kısım «[…]» ile işaretlenir. */
function excerpt(text: string, toks: string[], phrase: string): string {
  const paras = text.split(/\n\s*\n/);
  if (text.length <= PAGE_CHARS) return text;
  const keep = new Set<number>();
  paras.forEach((p, i) => {
    const lp = p.toLowerCase();
    if ((phrase && lp.includes(phrase)) || count(p, toks) >= Math.min(2, toks.length)) [i - 1, i, i + 1].forEach((j) => j >= 0 && j < paras.length && keep.add(j));
  });
  if (!keep.size) paras.forEach((p, i) => count(p, toks) > 0 && [i - 1, i, i + 1].forEach((j) => j >= 0 && j < paras.length && keep.add(j)));
  const idx = [...keep].sort((a, b) => a - b);
  let out = "", prev = -1;
  for (const i of idx) { out += (prev >= 0 && i !== prev + 1 ? "[…]\n\n" : "") + paras[i] + "\n\n"; prev = i; }
  return out.trim() || text;
}

type Rows<T> = T[];
const rowsOf = <T,>(r: unknown): Rows<T> => ((r as { rows?: T[] }).rows ?? (r as T[])) as T[];

// Sayfa önbelleği: teil=2,3… aynı aramayı baştan yapmasın (canlı seansta MAX beklemesin). 10 dk, en çok 200 arama.
const CACHE_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; pages: string[]; treffer: number }>();

export async function searchMaterial(qRaw: string, fach: string, teil = 1): Promise<{ text: string; teile: number; treffer: number }> {
  const key = `${fach}|${qRaw.trim().toLowerCase()}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    const n = Math.min(Math.max(1, teil), Math.max(1, hit.pages.length));
    return { text: hit.pages[n - 1] ?? "", teile: hit.pages.length, treffer: hit.treffer };
  }
  const r = await searchUncached(qRaw, fach);
  if (cache.size >= 200) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), ...r });
  const n = Math.min(Math.max(1, teil), Math.max(1, r.pages.length));
  return { text: r.pages[n - 1] ?? "", teile: r.pages.length, treffer: r.treffer };
}

// KÂĞIT DENETİMİ DÜZELTMELERİ (2026-10-16): exam_knowledge 'birim-korrektur' — sonuç bloğuna «hat Vorrang» notu (10 dk önbellek).
let korrCache: { at: number; map: Record<string, string> } | null = null;
async function korrekturMap(): Promise<Record<string, string>> {
  if (korrCache && Date.now() - korrCache.at < CACHE_MS) return korrCache.map;
  let map: Record<string, string> = {};
  try { const r = rowsOf<{ content: string }>(await getDb().execute(sql`select content from exam_knowledge where key = 'birim-korrektur'`)); map = JSON.parse(r[0]?.content ?? "{}"); } catch { /* yok */ }
  korrCache = { at: Date.now(), map };
  return map;
}
const korrNot = (n: string | undefined) => (n ? `\nKORREKTUR (geprüft — hat Vorrang vor dem Text oben): ${n}` : "");

async function searchUncached(qRaw: string, fach: string): Promise<{ pages: string[]; treffer: number }> {
  const korr = await korrekturMap();
  const q = qRaw.trim().slice(0, 120);
  const phrase = q.toLowerCase();
  const toks = searchTokens(q);
  if (!toks.length) return { pages: [], treffer: 0 };
  const pats = [`%${phrase.replace(/[%_]/g, "")}%`, ...toks.map((t) => `%${t.replace(/[%_]/g, "")}%`)];
  const patArr = sql`array[${sql.join(pats.map((p) => sql`${p}`), sql`, `)}]::text[]`;
  const known = /^[a-z_]{2,30}$/.test(fach);
  const subIn = known ? sql`subtopic_id in (select subtopic_id from exam_syllabus_topics where subject_code = ${fach})` : sql`true`;
  const fachCond = known ? sql`subject_code = ${fach}` : sql`true`;
  const db = getDb();

  // TAM TERİM MODU (2026-10-11): begriff bir kavramın adıyla birebir aynıysa o kavramın Lernheft bölümü
  // (full_content_de) BAŞTAN SONA, kesilmeden, sayfa sayfa döner. Prüfung talimatı tam Lernheft'i artık her turda
  // taşımıyor (fitSections kavramların %83'ünü kırpıyordu); MAX bir Begriff'e geçerken onu buradan eksiksiz alır.
  const exact = rowsOf<{ id: string; term_de: string; subtopic_id: string; full_content_de: string | null; formula: string | null; definition_de: string | null; model_answer_de: string | null; model_answer_hint: string | null; trap: string | null; oral: string | null; jury: string | null; fol: string | null; glo: string | null }>(await db.execute(sql`
    select id, term_de, subtopic_id, full_content_de, formula, definition_de, model_answer_de, model_answer_hint, trap,
      oral_sentences::text as oral, jury_questions::text as jury, followups::text as fol, glossary::text as glo
    from exam_concepts
    where lower(regexp_replace(term_de, '\\s+', ' ', 'g')) = lower(regexp_replace(${q}, '\\s+', ' ', 'g'))
      and ${known ? sql`subtopic_id in (select subtopic_id from exam_syllabus_topics where subject_code = ${fach})` : sql`true`}
    order by idx`));
  // Konusuz kâğıt maddesi (exam_materials, topic 'kagit:…', ör. fr-p03 «la consigne de l'examen»): tam adla
  // istenince o da BAŞTAN SONA döner (2026-10-11).
  const exactMat = rowsOf<{ title: string; content: string; source_file: string | null; topic: string }>(await db.execute(sql`
    select title, content, source_file, topic from exam_materials
    where topic like 'kagit:%' and ${fachCond}
      and lower(regexp_replace(title, '\\s+', ' ', 'g')) = lower(regexp_replace(${q}, '\\s+', ' ', 'g'))
    order by topic`));
  // Aynı adı taşıyan birden çok kavram olabiliyor (örn. bio-mol-02 «Enzyme I» — ana kâğıt + Nachtrag): HEPSİ döner.
  if (!exact.length && exactMat.length) {
    return { pages: paginate(exactMat.map((m) => `### Begriff (ganzes Kapitel, ohne Syllabus-Thema): ${m.title}${m.source_file ? ` (${m.source_file})` : ""}\n${m.content}${korrNot(korr["m:" + m.topic])}`)), treffer: exactMat.length };
  }
  if (exact.length) {
    const kapitel = exact.map((c) => {
      const body = c.full_content_de
        ?? [c.formula && `Formel: ${c.formula}`, c.definition_de && `Definition: ${c.definition_de}`, c.model_answer_de && `Musterantwort: ${c.model_answer_de}`,
          c.model_answer_hint, c.trap && `Falle: ${c.trap}`, c.oral && `Sätze: ${c.oral}`, c.jury && `Prüfungsfragen: ${c.jury}`, c.fol && `Nachfragen: ${c.fol}`, c.glo && `Glossar: ${c.glo}`]
          .filter(Boolean).join("\n\n");
      // Falle alanı birleşik (tuzak | Achtung | Merksatz) — bölümde parça parça; tam terim modunda da BÜTÜN gelsin (2026-10-14 ölçüm: 5 kavramda %58–89).
      // Bölümün BAŞINA: uzun bölümde sonda 13.+ sayfaya düşüyordu.
      const falle = c.full_content_de && c.trap && !body.includes(c.trap) ? `Falle (vollständig): ${c.trap}\n\n` : "";
      return `### Begriff (ganzes Kapitel${exact.length > 1 ? ` ${exact.indexOf(c) + 1}/${exact.length}` : ""}): ${c.term_de} (${c.subtopic_id})${korrNot(korr["c:" + c.id])}\n${falle}${body}`;
    });
    // Kavramın sınav birimleri (kern = 4–5 dk REDEPLAN, prüfung soruları): Prüffrage + Erwartung Lernheft metninde
    // yok — tam terim modunda da eksiksiz gelsin (uzh-cb denetimi 2026-10-11: math-alg-03 kern birimi hiç dönmüyordu).
    const pruefEinheiten = rowsOf<{ id: string; titel: string; inhalt: string; pruef_frage: string | null; erwartet: string | null; art: string; phase: string }>(await db.execute(sql`
      select id, titel, inhalt, pruef_frage, erwartet, art, phase from exam_units
      where concept_id in (${sql.join(exact.map((c) => sql`${c.id}`), sql`, `)}) and (phase <> 'lernen' or art = 'kern') order by idx`));
    for (const u of pruefEinheiten) kapitel.push(`### Prüfungseinheit (${u.art}): ${u.titel}\n${u.inhalt}${korrNot(korr[u.id])}${u.pruef_frage ? `\nPRÜFFRAGE: ${u.pruef_frage}` : ""}${u.erwartet ? `\nERWARTET: ${u.erwartet}` : ""}`);
    return { pages: paginate(kapitel), treffer: exact.length };
  }

  const score = (expr: ReturnType<typeof sql>) => sql`(select count(*) from unnest(${patArr}) p where ${expr} ilike p)`;

  const [units, concepts, mats, qs] = await Promise.all([
    db.execute(sql`
      select u.id, u.titel, u.inhalt, u.pruef_frage, u.erwartet, u.phase, u.subtopic_id, c.term_de,
        ${score(sql`u.titel`)} * 2 + ${score(sql`c.term_de`)} + ${score(sql`concat_ws(' ', u.titel, c.term_de, u.inhalt, u.pruef_frage, u.erwartet)`)} * 3 as s
      from exam_units u join exam_concepts c on c.id = u.concept_id
      where (${known ? sql`u.subtopic_id in (select subtopic_id from exam_syllabus_topics where subject_code = ${fach})` : sql`true`})
        and (u.titel ilike any(${patArr}) or c.term_de ilike any(${patArr}) or u.inhalt ilike any(${patArr})
             or coalesce(u.pruef_frage,'') ilike any(${patArr}) or coalesce(u.erwartet,'') ilike any(${patArr}))
      order by s desc, (u.art = 'kern') desc, (u.phase <> 'lernen') desc, u.idx limit 60`),
    db.execute(sql`
      select id, term_de, subtopic_id, full_content_de, formula, definition_de, model_answer_de, model_answer_hint, trap,
        oral_sentences::text as oral, jury_questions::text as jury, followups::text as fol, glossary::text as glo,
        ${score(sql`term_de`)} * 2 + ${score(sql`concat_ws(' ', term_de, full_content_de, definition_de, model_answer_de, trap, oral_sentences::text, jury_questions::text, followups::text, glossary::text)`)} * 3 as s
      from exam_concepts
      where (${subIn}) and (term_de ilike any(${patArr}) or coalesce(full_content_de,'') ilike any(${patArr})
             or coalesce(definition_de,'') ilike any(${patArr}) or coalesce(model_answer_de,'') ilike any(${patArr})
             or coalesce(trap,'') ilike any(${patArr}) or concat(oral_sentences::text, jury_questions::text, followups::text, glossary::text) ilike any(${patArr}))
      order by s desc, idx limit 20`),
    db.execute(sql`
      with m as (select id, title, topic, content from exam_materials where ${fachCond} and content ilike any(${patArr})),
      p as (select m.id, m.title, m.topic, t.para, t.n from m, regexp_split_to_table(m.content, E'\\n\\s*\\n') with ordinality t(para, n)),
      -- Nadirlik ağırlığı: sık geçen kelime (örn. «kimya» her TR satırında) az, nadir kelime çok puan alır; eşit puanlı
      -- yüzlerce paragraf arasından doğrusu seçilsin (denetim 2026-10-11: «atomda kimya neutralen» hedefi kaçırıyordu).
      df as (select pat, count(*)::float as c from p, unnest(${patArr}) pat where para ilike pat group by pat),
      hit as (select p.id, p.n, sum(1.0 / df.c) * 1000 as s from p join df on p.para ilike df.pat group by p.id, p.n order by s desc limit 40)
      select p.id as mid, p.title, p.topic, p.n, p.para, hit.n as hn, hit.s from hit join p on p.id = hit.id and p.n between hit.n - 1 and hit.n + 1
      order by hit.s desc, p.id, p.n`),
    db.execute(sql`
      select source, year, source_ref, question_de, expected_skeleton::text as exp, followups::text as fol, common_error,
        ${score(sql`question_de`)} + ${score(sql`concat_ws(' ', question_de, expected_skeleton::text, followups::text, common_error)`)} * 3 as s
      from exam_questions
      where ${fachCond} and concat_ws(' ', question_de, expected_skeleton::text, followups::text, common_error) ilike any(${patArr})
      order by s desc, year desc nulls last limit 30`),
  ]);

  const blocks: Block[] = [];
  for (const u of rowsOf<{ id: string; titel: string; inhalt: string; pruef_frage: string | null; erwartet: string | null; phase: string; subtopic_id: string; term_de: string; s: number }>(units)) {
    blocks.push({ score: Number(u.s) + 1, text: `### ${u.term_de} — ${u.titel} (${u.subtopic_id}${u.phase !== "lernen" ? ", " + u.phase : ""})\n${u.inhalt}${korrNot(korr[u.id])}${u.pruef_frage ? `\nPRÜFFRAGE: ${u.pruef_frage}` : ""}${u.erwartet ? `\nERWARTET: ${u.erwartet}` : ""}` });
  }
  for (const c of rowsOf<{ id: string; term_de: string; subtopic_id: string; full_content_de: string | null; formula: string | null; definition_de: string | null; model_answer_de: string | null; model_answer_hint: string | null; trap: string | null; oral: string | null; jury: string | null; fol: string | null; glo: string | null; s: number }>(concepts)) {
    const body = c.full_content_de
      ?? [c.formula && `Formel: ${c.formula}`, c.definition_de && `Definition: ${c.definition_de}`, c.model_answer_de && `Musterantwort: ${c.model_answer_de}`,
        c.model_answer_hint, c.trap && `Falle: ${c.trap}`, c.oral && `Sätze: ${c.oral}`, c.jury && `Prüfungsfragen: ${c.jury}`, c.fol && `Nachfragen: ${c.fol}`, c.glo && `Glossar: ${c.glo}`]
        .filter(Boolean).join("\n\n");
    // Falle alanı birleşik (tuzak | Achtung | Merksatz): parçalar full_content_de'de dağınık; aranan kelime Falle'de geçiyorsa
    // alan BÜTÜN olarak gelir — yoksa Türkçe tuzakla bulunan Falle'nin Almanca Merksatz'ı dönmüyordu (denetim 2026-10-14).
    const ex = excerpt(body, toks, phrase);
    const falle = c.full_content_de && c.trap && count(c.trap, toks) > 0 && !ex.includes(c.trap) ? `\n\nFalle (vollständig): ${c.trap}` : "";
    blocks.push({ score: Number(c.s), text: `### Begriff: ${c.term_de} (${c.subtopic_id})${korrNot(korr["c:" + c.id])}\n${ex}${falle}` });
  }
  const matGroups = new Map<string, { title: string; topic: string; s: number; paras: Map<number, string> }>();
  for (const m of rowsOf<{ mid: string; title: string; topic: string; n: number; para: string; hn: number; s: number }>(mats)) {
    const key = `${m.mid}#${m.hn}`; // başlık değil belge kimliği: aynı başlıklı iki belge birbirini ezmesin
    const g = matGroups.get(key) ?? { title: m.title, topic: m.topic, s: Number(m.s), paras: new Map() };
    g.paras.set(Number(m.n), m.para);
    matGroups.set(key, g);
  }
  // Aynı belgede birbirine değen eşleşmeler TEK blok (2026-10-14): formül paragrafının kelimeleri iki komşusunda ayrı ayrı
  // geçince iki yarım blok oluşuyor, hiçbiri sorgunun tamamını taşımıyordu (math-p08 «polinomu … bestimmen», sayfa 20).
  const byDoc = new Map<string, { title: string; topic: string; s: number; paras: Map<number, string> }[]>();
  for (const [key, g] of matGroups) { const mid = key.slice(0, key.lastIndexOf("#")); (byDoc.get(mid) ?? byDoc.set(mid, []).get(mid)!).push(g); }
  for (const gs of byDoc.values()) {
    const sorted = gs.map((g) => ({ ...g, lo: Math.min(...g.paras.keys()), hi: Math.max(...g.paras.keys()) })).sort((a, b) => a.lo - b.lo);
    const merged: typeof sorted = [];
    for (const g of sorted) {
      const last = merged[merged.length - 1];
      if (last && g.lo <= last.hi + 1) { for (const [n, p] of g.paras) last.paras.set(n, p); last.hi = Math.max(last.hi, g.hi); last.s = Math.max(last.s, g.s); }
      else merged.push({ ...g, paras: new Map(g.paras) });
    }
    for (const g of merged) {
      const ordered = [...g.paras.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p).join("\n\n");
      blocks.push({ score: g.s, text: `### Material: ${g.title}\n${ordered}${korrNot(korr["m:" + g.topic])}` });
    }
  }
  for (const x of rowsOf<{ source: string; year: number | null; source_ref: string | null; question_de: string; exp: string | null; fol: string | null; common_error: string | null; s: number }>(qs)) {
    blocks.push({ score: Number(x.s), text: `### Prüfungsfrage (${x.source}${x.year ? " " + x.year : ""}${x.source_ref ? ", " + x.source_ref : ""})\n${x.question_de}${x.exp && x.exp !== "null" ? `\nERWARTET: ${x.exp}` : ""}${x.fol && x.fol !== "null" && x.fol !== "[]" ? `\nNACHFRAGEN: ${x.fol}` : ""}${x.common_error ? `\nHÄUFIGER FEHLER: ${x.common_error}` : ""}` });
  }

  // SIRALAMA KAPSAMA GÖRE (2026-10-14, kayıpsızlık denetimi seed 7: 24/600 ulaşılamaz). Kaynak puanları birbiriyle
  // kıyaslanamıyordu (birim ×2/×3, soru ×1/×3, materyal nadirlik×1000): aranan üç kelimenin ÜÇÜNÜ de içeren sınav sorusu,
  // birini içeren onlarca birimin altında 29.–62. sayfaya düşüyordu — MAX oraya hiç bakmaz. Önce tam ifade, sonra kaç
  // farklı arama kelimesinin blokta geçtiği, sonra kaynağın kendi puanı. Hiçbir blok atılmaz, yalnız sıra değişir.
  const kapsama = (t: string) => { const l = t.toLowerCase(); return (phrase && l.includes(phrase) ? 1000 : 0) + toks.filter((k) => l.includes(k)).length; };
  for (const b of blocks) b.kapsama = kapsama(b.text);
  // Eşit kapsamada: kelimeler kısa bir blokta toplanmışsa o daha isabetli (uzun bölümde dağınık geçiş değil).
  // Yoğunluk EN İYİ PARAGRAFA göre: uzun bir Begriff bölümünün içindeki kısa, tam eşleşen paragraf (ör. [formul]) cezalanmasın.
  // Blok bütünü de sayılır (kısa, öz blok — ör. tek bir sınav sorusu — öne geçsin); ikisinin ortalaması.
  const dens = (p: string) => { const l = p.toLowerCase(); return toks.filter((k) => l.includes(k)).length / Math.log(200 + p.length); };
  const yogunluk = (b: Block) => (Math.max(...b.text.split(/\n\s*\n/).map(dens)) + dens(b.text)) / 2;
  // Aynı metin iki kaynaktan gelirse (birim ↔ kavram ↔ materyal) bir kez gösterilir.
  const seen = new Set<string>();
  const ordered = blocks.sort((a, b) => (b.kapsama! - a.kapsama!) || (yogunluk(b) - yogunluk(a)) || (b.score - a.score)).filter((b) => {
    const k = b.text.split("\n").slice(1).join("\n").replace(/\s+/g, " ").slice(0, 300);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, MAX_BLOCKS);

  return { pages: paginate(ordered.map((b) => b.text)), treffer: ordered.length };
}

/** Blokları ≤PAGE_CHARS sayfalara böler; tek blok/paragraf sayfadan uzunsa cümle sınırından bölünür — hiçbir şey atılmaz. */
export function paginate(blocks: string[]): string[] {
  const pieces: string[] = [];
  for (const b of blocks) {
    if (b.length <= PAGE_CHARS) { pieces.push(b); continue; }
    let rest = b;
    while (rest.length > PAGE_CHARS) {
      let cut = rest.lastIndexOf("\n\n", PAGE_CHARS);
      if (cut < PAGE_CHARS * 0.5) cut = rest.lastIndexOf(". ", PAGE_CHARS) + 1;
      if (cut < PAGE_CHARS * 0.5) cut = PAGE_CHARS;
      pieces.push(rest.slice(0, cut));
      rest = rest.slice(cut).replace(/^\s+/, "");
    }
    if (rest) pieces.push(rest);
  }
  const pages: string[] = [];
  let cur = "";
  for (const p of pieces) {
    if (cur && cur.length + p.length + 2 > PAGE_CHARS) { pages.push(cur); cur = ""; }
    cur += (cur ? "\n\n" : "") + p;
  }
  if (cur) pages.push(cur);
  return pages;
}
