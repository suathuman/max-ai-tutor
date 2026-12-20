"use client";
// PANEL v2 (2026-10-20) — gösterim. Veri page.tsx'ten (sunucu). Arayüz Türkçe, Begriff'ler Almanca (lang="de").
// Dürüstlük: Lernen notu «yardımlı çalışma ölçümü, sınav notu değil»; ders tahmini lib/prognose.ts'ten.
import { useMemo, useState, type ReactNode } from "react";

export interface Units { sitzt: number; unsicher: number; offen: number }
export interface RunVM {
  grade: number; kind: string; at: string; sessionId: string | null; minutes: number | null;
  dims: Record<string, number | null> | null; strengths: string[]; gaps: string[]; bestehen: string | null;
}
export interface LastVM { sessionId: string; at: string; minutes: number }
export interface MaddeVM { key: string; term: string; refs: string[]; lSess: number; pSess: number; minutes: number; units: Units; run: RunVM | null; prevGrade: number | null; last: LastVM | null; beruehrtOhneNote?: boolean }
export interface TopicVM {
  id: string; category: string; title: string; conceptsN: number; cardsN: number; official: boolean;
  lernen: number; pruefung: number; minutes: number; units: Units; status: "neu" | "devam" | "oturdu";
  run: RunVM | null; prevGrade: number | null; last: LastVM | null; madde: MaddeVM[];
  /** uzh-prep max-seviye konu tahmini (exam_knowledge 'uzh-prep-seviye', scripts/seviye-sync.mjs) — 2026-10-24. */
  seviye?: SeviyeVM | null;
}
export interface SeviyeVM { tahmin: number; aralik: [number, number]; guven?: string; fuer6?: { lernen?: number; pruefung?: number; dk?: number }; yapilacak?: string[]; stand: string }
const not = (n: number) => n.toFixed(1).replace(".", ",");
function SeviyeZeile({ s }: { s: SeviyeVM }) {
  const f = s.fuer6;
  return (
    <div className="pnl-small">
      <p>Konu tahmini: <strong>{not(s.tahmin)}</strong> ({not(s.aralik[0])}–{not(s.aralik[1])}{s.guven ? `, güven ${s.guven}` : ""})
        {f && (f.lernen || f.pruefung) ? <> · 6 için {f.lernen ?? 0} Lernen + {f.pruefung ?? 0} Prüfung{f.dk ? ` (~${f.dk} dk)` : ""}</> : null}
        <span className="pnl-dim"> · uzh-prep, {s.stand}</span></p>
      {s.yapilacak?.length ? <ul>{s.yapilacak.slice(0, 3).map((y) => <li key={y}>{y}</li>)}</ul> : null}
    </div>
  );
}
export interface PanelData {
  subject: { code: string; nameDe: string; textExcerpt: boolean; targetGrade: number };
  prog: { erwartet: number; p10: number; p90: number; pAb4: number; muendlich: number; themen: { total: number; gemessen: number; gelesen: number; ungelesen: number }; datenbasis: string } | null;
  lastRun: { grade: number; kind: string; at: string; topic: string | null } | null;
  next: { id: string; title: string } | null;
  counts: { total: number; gemessen: number; bearbeitet: number; material: number };
  topics: TopicVM[];
}

const DIM: Record<string, string> = { verstaendnis: "Anlama", anwendung: "Uygulama", darstellung: "Anlatım", fachsprache: "Terim ve dil" };
const KIND: Record<string, string> = { lernen: "Lernen · yardımlı", pruefung: "Prüfung · sınav", lernprobe: "Lernprobe", vertiefung: "Vertiefung · sınav", werk: "Werk · sınav", gesamt: "Gesamtprüfung · sınav" };
const BASIS: Record<string, string> = { keine: "ölçüm yok", gering: "az ölçüm", mittel: "orta veri", gut: "sağlam veri" };
const FILTERS = [
  { id: "hepsi", label: "Hepsi" }, { id: "neu", label: "Başlanmadı" }, { id: "devam", label: "Devam eden" },
  { id: "oturdu", label: "Oturdu" }, { id: "zayif", label: "Zayıf (<4)" },
] as const;
type FilterId = (typeof FILTERS)[number]["id"];

const tarih = (iso: string) => new Date(iso).toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" });
const ton = (g: number) => (g >= 5 ? "ok" : g >= 4 ? "mid" : "bad");
const TON_TEXT: Record<string, string> = { ok: "iyi", mid: "sınırda", bad: "yetersiz" };
const pc = (x: number) => `%${Math.round(x * 100)}`;

function GradeBadge({ run, prev, compact, nichtBearbeitet }: { run: RunVM | null; prev: number | null; compact?: boolean; nichtBearbeitet?: boolean }) {
  if (!run && nichtBearbeitet) return <span className="pnl-grade pnl-grade--none" title="Oturum bu maddeye dokundu ama hiçbir birimi işlenmedi — oturumun notu bu maddeye ait değil">— <small>bu oturumda işlenmedi</small></span>;
  if (!run) return <span className="pnl-grade pnl-grade--none" title="Bu konu/madde henüz notlanmadı">— <small>henüz ölçülmedi</small></span>;
  const t = ton(run.grade);
  const trend = prev == null ? null : run.grade > prev ? "↑" : run.grade < prev ? "↓" : "→";
  const trendText = prev == null ? "" : `, önceki ${prev.toFixed(1)}`;
  const lernen = run.kind === "lernen";
  return (
    <span className={`pnl-grade pnl-grade--${t}`} title={`${KIND[run.kind] ?? run.kind} · ${tarih(run.at)}${trendText}${lernen ? " — yardımlı çalışma ölçümü, sınav notu değil" : ""}`}
      aria-label={`Not ${run.grade.toFixed(1)}, ${TON_TEXT[t]}, ${KIND[run.kind] ?? run.kind}, ${tarih(run.at)}${trendText}`}>
      <b className="mono">{run.grade.toFixed(1)}</b>
      {trend && <span className="pnl-trend" aria-hidden="true">{trend}</span>}
      {!compact && <small>{lernen ? "yardımlı" : "sınav"} · {tarih(run.at)}</small>}
    </span>
  );
}

function UnitBar({ u }: { u: Units }) {
  const total = u.sitzt + u.unsicher + u.offen;
  if (!total) return null;
  const w = (n: number) => `${(n / total) * 100}%`;
  const tip = `${total} Lernen birimi (malzemenin tanım, açıklama, örnek ve görev adımları): ${u.sitzt} oturdu, ${u.unsicher} emin değil, ${u.offen} açık. Bir oturum yalnız o günün planındaki birimleri işler. Oturumda ekranın «sitzt» dediği birim, oturum sonrası değerlendirme dökümde doğrulayamazsa «emin değil»e düşürülebilir. Madde ancak bütün birimleri oturunca «oturdu» sayılır.`;
  return (
    <span className="pnl-units" title={tip}>
      <span className="pnl-bar" role="img" aria-label={tip}>
        <span className="pnl-bar__ok" style={{ width: w(u.sitzt) }} />
        <span className="pnl-bar__mid" style={{ width: w(u.unsicher) }} />
      </span>
      <span className="mono pnl-units__n">{u.sitzt}/{total}</span>
    </span>
  );
}

function RunDetail({ run }: { run: RunVM }) {
  return (
    <div className="pnl-run">
      {run.dims && (
        <ul className="pnl-dims" aria-label="Değerlendirme boyutları">
          {Object.entries(DIM).map(([k, label]) => {
            const v = run.dims?.[k];
            return (
              <li key={k}>
                <span>{label}</span>
                <span className="pnl-dim__bar" aria-hidden="true"><span className={v != null ? `pnl-dim--${ton(v)}` : ""} style={{ width: v != null ? `${((v - 1) / 5) * 100}%` : 0 }} /></span>
                <span className="mono">{v != null ? v.toFixed(1) : "—"}</span>
              </li>
            );
          })}
        </ul>
      )}
      {(run.strengths.length > 0 || run.gaps.length > 0) && (
        <div className="pnl-fb">
          {run.strengths.length > 0 && <div><p className="pnl-fb__h">İyi giden</p><ul>{run.strengths.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
          {run.gaps.length > 0 && <div><p className="pnl-fb__h">Eksik</p><ul>{run.gaps.map((s, i) => <li key={i}>{s}</li>)}</ul></div>}
        </div>
      )}
      <p className="pnl-small">
        {KIND[run.kind] ?? run.kind} · {tarih(run.at)}{run.minutes ? ` · ${run.minutes} dk` : ""}
        {run.bestehen && <> · UZH ölçütüyle geçer mi: <b>{run.bestehen === "ja" ? "evet" : run.bestehen === "nein" ? "hayır" : run.bestehen}</b></>}
        {run.kind === "lernen" && <> · <em>yardımlı çalışma ölçümü, sınav notu değil</em></>}
        {run.sessionId && <> · <a href={`/reports/${run.sessionId}`}>oturum raporu →</a></>}
      </p>
    </div>
  );
}

function Actions({ code, topic, term, label }: { code: string; topic: string; term?: string; label: string }) {
  const q = (kind: string) => `/call?exam=${code}&topic=${topic}&kind=${kind}${term ? `&terms=${encodeURIComponent(term)}` : ""}`;
  return (
    <span className="pnl-acts">
      <a className="pnl-btn pnl-btn--primary" href={q("lernen")} lang="de" aria-label={`${label} — Lernen başlat`}>Lernen</a>
      <a className="pnl-btn" href={q("pruefung")} lang="de" aria-label={`${label} — Prüfung başlat (20 dk)`}>Prüfung</a>
    </span>
  );
}

export function SubjectPanel({ data, children }: { data: PanelData; children?: ReactNode }) {
  const { subject, prog, lastRun, next, counts } = data;
  const [filter, setFilter] = useState<FilterId>("hepsi");
  const [q, setQ] = useState("");
  const match = (t: TopicVM) => {
    const needle = q.trim().toLowerCase();
    const textOk = !needle || t.title.toLowerCase().includes(needle) || t.madde.some((m) => m.term.toLowerCase().includes(needle));
    const fOk = filter === "hepsi" ? true : filter === "zayif" ? (t.run ? t.run.grade < 4 : false) || t.madde.some((m) => m.run && m.run.grade < 4) : t.status === filter;
    return textOk && fOk;
  };
  const groups = useMemo(() => {
    const m = new Map<string, TopicVM[]>();
    for (const t of data.topics) (m.get(t.category) ?? m.set(t.category, []).get(t.category)!).push(t);
    return [...m.entries()];
  }, [data.topics]);
  const sayi = (id: FilterId) => data.topics.filter((t) => (id === "hepsi" ? true : id === "zayif" ? (t.run ? t.run.grade < 4 : false) || t.madde.some((m) => m.run && m.run.grade < 4) : t.status === id)).length;

  return (
    <div className="pnl">
      <header className="pnl-head">
        <h1 className="pnl-h1" lang="de">{subject.nameDe}</h1>
        <div className="pnl-kpis">
          <div className="pnl-kpi">
            <span className="pnl-kpi__l">Tahmini sözlü notu</span>
            {prog ? <><b className={`mono pnl-kpi__v pnl-t--${ton(prog.muendlich)}`}>{prog.muendlich.toFixed(1)}</b>
              <span className="pnl-kpi__s">ders tahmini {prog.erwartet.toFixed(1)} · aralık {prog.p10.toFixed(1)}–{prog.p90.toFixed(1)} · {BASIS[prog.datenbasis] ?? prog.datenbasis}</span></>
              : <><b className="mono pnl-kpi__v">—</b><span className="pnl-kpi__s">henüz tahmin yok</span></>}
          </div>
          <div className="pnl-kpi">
            <span className="pnl-kpi__l">Son ölçüm</span>
            {lastRun ? <><b className={`mono pnl-kpi__v pnl-t--${ton(lastRun.grade)}`}>{lastRun.grade.toFixed(1)}</b>
              <span className="pnl-kpi__s">{KIND[lastRun.kind] ?? lastRun.kind} · {tarih(lastRun.at)}{lastRun.topic ? <> · <span lang="de">{lastRun.topic}</span></> : null}</span></>
              : <><b className="mono pnl-kpi__v">—</b><span className="pnl-kpi__s">henüz ölçülmedi</span></>}
          </div>
          <div className="pnl-kpi">
            <span className="pnl-kpi__l">Bu derste ≥4 olasılığı</span>
            {prog ? <><b className={`mono pnl-kpi__v pnl-t--${prog.pAb4 >= 0.6 ? "ok" : prog.pAb4 >= 0.3 ? "mid" : "bad"}`}>{pc(prog.pAb4)}</b>
              <span className="pnl-kpi__s">§19 geçme koşulları için <a href="/exam/prognose">bütün dersler →</a></span></> : <b className="mono pnl-kpi__v">—</b>}
          </div>
          <div className="pnl-kpi">
            <span className="pnl-kpi__l">Konular</span>
            <b className="mono pnl-kpi__v">{counts.bearbeitet}<small>/{counts.total}</small></b>
            <span className="pnl-kpi__s">çalışıldı (Lernen ya da Prüfung) · {counts.gemessen} notlandı · {counts.material} konuda materyal var</span>
          </div>
        </div>
        {next && (
          <a className="pnl-cta" href={`/call?exam=${subject.code}&topic=${next.id}&kind=lernen`}>
            <span className="pnl-cta__l">Sıradaki</span>
            <span className="pnl-cta__t" lang="de">{next.title}</span>
            <span className="pnl-cta__a">Lernen başlat →</span>
          </a>
        )}
        <p className="pnl-gesamt">
          <a className="pnl-btn" href={`/call?exam=${subject.code}&kind=gesamt`} lang="de">Gesamtprüfung</a>
          <span>20 dk, bütün dersten — sınav günündeki gibi konular arasında atlar (RAP §20). Çoğunlukla okuduğun konulardan; ara sıra okunmamış bir konu gelir ve raporda işaretlenir.</span>
        </p>
        {subject.textExcerpt && (
          <p className="pnl-note">Bu ders metin parçasıyla sınanıyor — konu değil <strong>eser</strong> seçilir. <a href={`/call?exam=${subject.code}&kind=werk`}>Werkliste provası başlat →</a></p>
        )}
        <p className="pnl-honest">UZH sözlü sınavı: 20 dakika, yardımcı malzeme yok. «Yardımlı» notlar Lernen'de MAX'la birlikte çalışırken ölçülür — sınav notu değildir; ders tahmini <a href="/exam/prognose">Prognose</a> hesabından gelir.</p>
      </header>

      {children}

      <div className="pnl-tools" role="search">
        <div className="pnl-chips" role="group" aria-label="Konu filtresi">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" className={`pnl-chip${filter === f.id ? " is-on" : ""}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label} <span className="mono">{sayi(f.id)}</span>
            </button>
          ))}
        </div>
        <label className="pnl-search">
          <span className="pnl-sr">Konu ya da Begriff ara</span>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Konu ya da Begriff ara…" />
        </label>
      </div>

      {groups.map(([category, list]) => {
        const shown = list.filter(match);
        if (!shown.length) return null;
        const graded = list.filter((t) => t.run);
        const avg = graded.length ? graded.reduce((a, t) => a + t.run!.grade, 0) / graded.length : null;
        const u = list.reduce((a, t) => ({ sitzt: a.sitzt + t.units.sitzt, unsicher: a.unsicher + t.units.unsicher, offen: a.offen + t.units.offen }), { sitzt: 0, unsicher: 0, offen: 0 });
        return (
          <section key={category} className="pnl-sec" aria-label={category}>
            <header className="pnl-sec__h">
              <h2 lang="de">{category}</h2>
              <span className="pnl-sec__sum">
                {list.filter((t) => t.status !== "neu").length}/{list.length} konu çalışıldı
                {avg != null && <> · ort. not <b className={`mono pnl-t--${ton(avg)}`}>{avg.toFixed(1)}</b></>}
                <UnitBar u={u} />
              </span>
            </header>
            <ul className="pnl-list">
              {shown.map((t) => (
                <li key={t.id} className="pnl-topic">
                  <details>
                    <summary>
                      <span className="pnl-row">
                        <span className="pnl-row__main">
                          <span className="pnl-row__t" lang="de">{t.title}</span>
                          <span className="pnl-row__s">
                            <span className={`pnl-st pnl-st--${t.status}`}>{t.status === "neu" ? "başlanmadı" : t.status === "devam" ? "devam ediyor" : "oturdu"}</span>
                            {t.lernen + t.pruefung > 0 && <span>{t.lernen + t.pruefung} oturum · {t.minutes} dk</span>}
                            {t.conceptsN === 0 && (t.cardsN > 0 ? <span>{t.cardsN} soru kartı</span> : <span className="pnl-warn">materyal yok</span>)}
                            {!t.official && <span className="pnl-dim">resmî programda yok</span>}
                          </span>
                        </span>
                        <span className="pnl-row__r">
                          <UnitBar u={t.units} />
                          <GradeBadge run={t.run} prev={t.prevGrade} />
                        </span>
                      </span>
                    </summary>
                    <div className="pnl-body">
                      {t.seviye && <SeviyeZeile s={t.seviye} />}
                      {t.run ? <RunDetail run={t.run} /> : <p className="pnl-small">Bu konu henüz notlanmadı — bir Lernen ya da Prüfung oturumundan sonra burada not, dört boyut ve geri bildirim görünür.</p>}
                      <p className="pnl-small">
                        Lernen {t.lernen}× · Prüfung {t.pruefung}×
                        {t.last && <> · son oturum {tarih(t.last.at)}, {t.last.minutes} dk · <a href={`/reports/${t.last.sessionId}`}>rapor →</a></>}
                      </p>
                      <Actions code={subject.code} topic={t.id} label={t.title} />
                      {t.madde.length > 0 && (
                        <ul className="pnl-madde" aria-label="Maddeler">
                          {t.madde.map((m) => (
                            <li key={m.key}>
                              <details>
                                <summary>
                                  <span className="pnl-row">
                                    <span className="pnl-row__main">
                                      <span className="pnl-row__t pnl-row__t--m" lang="de">{m.term}</span>
                                      <span className="pnl-row__s">
                                        {m.refs.map((r) => <span key={r} className="pnl-chipref mono">{r}</span>)}
                                        {m.lSess + m.pSess > 0 ? <span title="Birden çok maddeye dokunan oturumun süresi maddelere bölünür">{m.lSess + m.pSess} oturumda · ≈{m.minutes} dk</span> : <span className="pnl-dim">henüz çalışılmadı</span>}
                                      </span>
                                    </span>
                                    <span className="pnl-row__r">
                                      <UnitBar u={m.units} />
                                      <GradeBadge run={m.run} prev={m.prevGrade} compact nichtBearbeitet={m.beruehrtOhneNote} />
                                    </span>
                                  </span>
                                </summary>
                                <div className="pnl-body">
                                  {m.run ? <RunDetail run={m.run} /> : <p className="pnl-small">Henüz ölçülmedi.</p>}
                                  <p className="pnl-small">Lernen {m.lSess}× · Prüfung {m.pSess}×{m.last && <> · son {tarih(m.last.at)} · <a href={`/reports/${m.last.sessionId}`}>rapor →</a></>}</p>
                                  <Actions code={subject.code} topic={t.id} term={m.term} label={m.term} />
                                </div>
                              </details>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {groups.every(([, l]) => !l.some(match)) && <p className="pnl-empty">Bu filtreyle eşleşen konu yok.</p>}

      <style>{`
        .pnl { min-width: 0; max-width: 100%; --ok: #2F6B3A; --mid: #8A5A00; --bad: var(--sever); --ok-bg: #E3EEDF; --mid-bg: #F3E8CF; --bad-bg: #F2DDD6; }
        .exs__back { color: var(--ink-muted); text-decoration: none; }
        .pnl a { color: var(--max); }
        .pnl a:focus-visible, .pnl button:focus-visible, .pnl summary:focus-visible, .pnl input:focus-visible { outline: 2px solid var(--you); outline-offset: 2px; border-radius: 4px; }
        .pnl-head { margin-bottom: var(--s-6); }
        .pnl-h1 { margin: 0 0 var(--s-4); font-size: var(--t-title); line-height: var(--lh-tight); font-weight: 500; letter-spacing: var(--track-tight); }
        .pnl-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1px; background: var(--hairline); border: 1px solid var(--hairline); border-radius: 8px; overflow: hidden; }
        .pnl-kpi { display: grid; gap: 4px; align-content: start; padding: var(--s-4); background: var(--surface-raised); }
        .pnl-kpi__l { font-size: var(--t-micro); letter-spacing: var(--track-label); text-transform: uppercase; color: var(--ink-muted); }
        .pnl-kpi__v { font-size: 2rem; line-height: 1; font-weight: 500; color: var(--ink); }
        .pnl-kpi__v small { font-size: 1rem; color: var(--ink-muted); }
        .pnl-kpi__s { font-size: var(--t-micro); color: var(--ink-muted); line-height: var(--lh-snug); }
        .pnl-t--ok { color: var(--ok) !important; } .pnl-t--mid { color: var(--mid) !important; } .pnl-t--bad { color: var(--bad) !important; }
        .pnl-cta { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: var(--s-3); margin-top: var(--s-4); padding: var(--s-3) var(--s-4); border-radius: 8px; background: var(--max); color: var(--surface-raised) !important; text-decoration: none; min-height: 52px; }
        .pnl-cta__l { font-size: var(--t-micro); letter-spacing: var(--track-label); text-transform: uppercase; opacity: .8; }
        .pnl-cta__t { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .pnl-cta__a { white-space: nowrap; }
        .pnl-gesamt { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-3); margin: var(--s-3) 0 0; font-size: var(--t-micro); color: var(--ink-muted); }
        .pnl-gesamt span { flex: 1 1 220px; line-height: var(--lh-snug); }
        .pnl-note, .pnl-honest { margin: var(--s-3) 0 0; color: var(--ink-muted); font-size: var(--t-micro); line-height: var(--lh-normal); }
        .pnl-tools { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: var(--s-3); align-items: center; justify-content: space-between; padding: var(--s-3) 0; margin-bottom: var(--s-4); background: var(--ground); border-bottom: 1px solid var(--hairline); }
        .pnl-chips { display: flex; flex-wrap: wrap; gap: var(--s-2); }
        .pnl-chip { min-height: 36px; padding: 0 var(--s-3); border: 1px solid var(--hairline); border-radius: 999px; background: var(--surface); color: var(--ink-muted); font: inherit; font-size: var(--t-micro); cursor: pointer; }
        .pnl-chip .mono { color: var(--ink-muted); margin-left: 4px; }
        .pnl-chip.is-on { background: var(--ink); border-color: var(--ink); color: var(--surface-raised); }
        .pnl-chip.is-on .mono { color: var(--surface-raised); }
        .pnl-search input { min-height: 36px; width: min(260px, 100%); padding: 0 var(--s-3); border: 1px solid var(--hairline); border-radius: 6px; background: var(--surface-raised); color: var(--ink); font: inherit; font-size: var(--t-micro); }
        .pnl-search { flex: 1 1 200px; display: flex; justify-content: flex-end; }
        .pnl-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
        .pnl-sec { margin-bottom: var(--s-6); border: 1px solid var(--hairline); border-radius: 8px; background: var(--surface); overflow: hidden; }
        .pnl-sec__h { display: flex; flex-wrap: wrap; gap: var(--s-2) var(--s-4); align-items: center; justify-content: space-between; padding: var(--s-3) var(--s-4); border-bottom: 1px solid var(--hairline); background: var(--surface-raised); }
        .pnl-sec__h h2 { margin: 0; font-size: 1.1rem; font-weight: 500; }
        .pnl-sec__sum { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-2); font-size: var(--t-micro); color: var(--ink-muted); }
        .pnl-list, .pnl-madde { list-style: none; margin: 0; padding: 0; }
        .pnl-topic + .pnl-topic { border-top: 1px solid var(--hairline); }
        .pnl summary { list-style: none; cursor: pointer; }
        .pnl summary::-webkit-details-marker { display: none; }
        .pnl-row { display: flex; align-items: center; justify-content: space-between; gap: var(--s-3); padding: var(--s-3) var(--s-4); min-height: 56px; }
        .pnl-row::before { content: "›"; flex: none; color: var(--ink-muted); transition: transform var(--d-fast) var(--ease); }
        details[open] > summary .pnl-row::before { transform: rotate(90deg); }
        .pnl-row__main { flex: 1; display: grid; gap: 4px; min-width: 0; }
        .pnl-row__t { color: var(--ink); line-height: 1.3; }
        .pnl-row__t--m { font-size: 0.95em; }
        .pnl-row__s { display: flex; flex-wrap: wrap; gap: 4px var(--s-3); font-size: var(--t-micro); color: var(--ink-muted); }
        .pnl-row__r { display: flex; align-items: center; gap: var(--s-3); flex: none; }
        @media (hover: hover) and (pointer: fine) { .pnl summary:hover .pnl-row { background: var(--surface-raised); } }
        .pnl-st { padding: 0 6px; border-radius: 4px; border: 1px solid var(--hairline); }
        .pnl-st--oturdu { color: var(--ok); border-color: var(--ok); } .pnl-st--devam { color: var(--mid); border-color: var(--mid); }
        .pnl-warn { color: var(--bad); } .pnl-dim { color: var(--ink-muted); font-style: italic; }
        .pnl-grade { display: inline-flex; align-items: baseline; gap: 4px; padding: 4px 8px; border-radius: 6px; white-space: nowrap; font-size: var(--t-micro); }
        .pnl-grade b { font-size: 1.15rem; font-weight: 600; }
        .pnl-grade small { color: inherit; opacity: .85; }
        .pnl-grade--ok { background: var(--ok-bg); color: var(--ok); } .pnl-grade--mid { background: var(--mid-bg); color: var(--mid); } .pnl-grade--bad { background: var(--bad-bg); color: var(--bad); }
        .pnl-grade--none { color: var(--ink-muted); }
        .pnl-trend { font-weight: 600; }
        .pnl-units { display: inline-flex; align-items: center; gap: 6px; }
        .pnl-bar { display: inline-flex; width: 64px; height: 6px; border-radius: 3px; overflow: hidden; background: var(--hairline); }
        .pnl-bar__ok { background: var(--ok); } .pnl-bar__mid { background: var(--mid); }
        .pnl-units__n { font-size: var(--t-micro); color: var(--ink-muted); }
        .pnl-body { padding: 0 var(--s-4) var(--s-4) calc(var(--s-4) + 1.2em); display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-3); }
        .pnl-run { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-3); min-width: 0; }
        .pnl-dims { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; max-width: 420px; }
        .pnl-dims li { display: grid; grid-template-columns: 7.5em minmax(0, 1fr) 2.5em; align-items: center; gap: var(--s-2); font-size: var(--t-micro); color: var(--ink-muted); }
        .pnl-dim__bar { height: 6px; border-radius: 3px; background: var(--hairline); overflow: hidden; }
        .pnl-dim__bar span { display: block; height: 100%; }
        .pnl-dim--ok { background: var(--ok); } .pnl-dim--mid { background: var(--mid); } .pnl-dim--bad { background: var(--bad); }
        .pnl-fb { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr)); gap: var(--s-3); }
        .pnl-fb__h { margin: 0 0 4px; font-size: var(--t-micro); text-transform: uppercase; letter-spacing: var(--track-label); color: var(--ink-muted); }
        .pnl-fb ul { margin: 0; padding-left: 1.1em; font-size: var(--t-micro); line-height: var(--lh-snug); color: var(--ink); }
        .pnl-small { margin: 0; font-size: var(--t-micro); color: var(--ink-muted); line-height: var(--lh-snug); }
        .pnl-acts { display: flex; flex-wrap: wrap; gap: var(--s-2); }
        .pnl-btn { display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--s-4); border: 1px solid var(--hairline); border-radius: 6px; color: var(--ink) !important; text-decoration: none; font-size: var(--t-micro); background: var(--surface-raised); }
        .pnl-btn--primary { background: var(--max); border-color: var(--max); color: var(--surface-raised) !important; }
        .pnl-madde { border: 1px solid var(--hairline); border-radius: 6px; background: var(--surface-raised); }
        .pnl-madde > li + li { border-top: 1px solid var(--hairline); }
        .pnl-madde .pnl-row { padding: var(--s-2) var(--s-3); min-height: 48px; }
        .pnl-chipref { padding: 0 6px; border-radius: 4px; background: var(--ground); color: var(--ink-muted); }
        .pnl-empty { color: var(--ink-muted); text-align: center; padding: var(--s-8) 0; }
        @media (max-width: 560px) {
          .pnl-row { flex-wrap: wrap; } .pnl-row__r { width: 100%; justify-content: flex-end; }
          .pnl-cta { grid-template-columns: 1fr; } .pnl-cta__t { white-space: normal; }
          .pnl-search { justify-content: stretch; } .pnl-search input { width: 100%; }
          /* Telefonda filtre tek satır, kendi içinde yatay kayar (sayfa kaymaz) — yapışkan alan içeriği örtmesin */
          .pnl-tools { flex-direction: column; align-items: stretch; gap: var(--s-2); padding: var(--s-2) 0; }
          .pnl-chips { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; min-width: 0; max-width: 100%; padding-bottom: 2px; }
          .pnl-search { flex: none; }
          .pnl-chips::-webkit-scrollbar { display: none; }
          .pnl-chip { flex: none; }
          .pnl-body { padding-left: var(--s-4); }
        }
      `}</style>
    </div>
  );
}
