// UZH-PROGNOSE (2026-10-08). Suat: «her ders için geçme oranımı, ne kadar anladığımı, anlatabildiğimi,
// ne kadar yeterli olduğunu tamamen bir UZH değerlendiricisi gözünden … cömert değil, gerçekçi.»
// Hesap lib/prognose.ts; ölçüm exam-assess.ts (Prüferblick). Bu sayfa yalnız gösterir.
import { getDb } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";
import { ladePrognose } from "../../../lib/prognose";

export const dynamic = "force-dynamic";

const DIM_LABEL: Record<string, string> = { verstaendnis: "Anlama", anwendung: "Uygulama", darstellung: "Anlatma", fachsprache: "Terim/dil" };
const BASIS: Record<string, string> = { keine: "ölçüm yok", gering: "az ölçüm", mittel: "orta", gut: "sağlam" };
const pc = (x: number) => `%${Math.round(x * 100)}`;
const n1 = (x: number | null | undefined) => (x == null ? "—" : x.toFixed(1));

export default async function PrognosePage() {
  const userId = process.env.MAX_USER_ID;
  if (!userId) return null;
  const p = await ladePrognose(getDb(), userId);
  const riskClass = (x: number) => (x >= 0.6 ? "ok" : x >= 0.3 ? "mid" : "bad");
  return (
    <Shell stage="flow" chrome={<a className="label pg__back" href="/exam">← Dersler</a>}>
      <header className="pg__head">
        <h1 className="pg__h1">UZH-Prognose</h1>
        <p className="pg__meta mono">Sınav bugün olsaydı · {p.stand} · {p.n.toLocaleString("tr")} benzetim</p>
      </header>

      <section className="pg__kpis">
        <div className="pg__kpi"><span className="label">Bugün geçme</span><b className={`mono pg__${riskClass(p.bestehen)}`}>{pc(p.bestehen)}</b><span>dört koşul birden (§19)</span></div>
        <div className="pg__kpi"><span className="label">Seviye (hepsi okunmuş olsaydı)</span><b className={`mono pg__${riskClass(p.niveau.bestehen)}`}>{pc(p.niveau.bestehen)}</b><span>bilgi kalitesi, kapsamdan bağımsız</span></div>
        <div className="pg__kpi"><span className="label">Seni düşüren</span><b className="pg__small">
          {[["ortalama < 4", p.bedingungen.schnitt], ["bir not < 2", p.bedingungen.unter2], ["birden fazla < 3", p.bedingungen.mehrAlsEinUnter3], ["üçten fazla < 4", p.bedingungen.mehrAlsDreiUnter4]]
            .sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 2).map(([k, v]) => `${k} ${pc(v as number)}`).join(" · ")}
        </b></div>
      </section>

      <div className="pg__tw"><table className="pg__t">
        <thead><tr><th>Ders</th><th>Tahmini not</th><th>≥4</th><th>&lt;2</th><th>Sözlü</th><th>Yazılı</th>{Object.values(DIM_LABEL).map((l) => <th key={l}>{l}</th>)}<th>Yardımsız</th><th>Konular (ölçülen · okunan · okunmamış)</th><th>Resmî madde gösterilen</th><th>Veri</th><th>Seviye notu</th><th>Öğrenme birimi oturan</th><th>Soru varyasyonu çözülen</th></tr></thead>
        <tbody>
          {p.subjects.map((s) => {
            const nv = p.niveau.subjects.find((x) => x.code === s.code);
            return (
              <tr key={s.code}>
                <td lang="de"><a href={`/exam/${s.code}`}>{s.nameDe}</a></td>
                <td className="mono"><b>{n1(s.erwartet)}</b> <span className="pg__thin">({s.p10}–{s.p90})</span></td>
                <td className={`mono pg__${riskClass(s.pAb4)}`}>{pc(s.pAb4)}</td>
                <td className={`mono ${s.pUnter2 > 0.2 ? "pg__bad" : ""}`}>{pc(s.pUnter2)}</td>
                <td className="mono" title={s.muendlich.quelle}>{n1(s.muendlich.erwartet)}</td>
                <td className="mono" title={s.schriftlich?.quelle}>{s.schriftlich ? `${n1(s.schriftlich.erwartet)}${s.schriftlich.gemessen ? "" : " ?"}` : "—"}</td>
                {Object.keys(DIM_LABEL).map((d) => <td key={d} className="mono">{n1(s.dims[d])}</td>)}
                <td className="mono">{s.selbststaendigkeit == null ? "—" : `%${s.selbststaendigkeit}`}</td>
                <td className="mono">{s.themen.gemessen} · {s.themen.gelesen} · {s.themen.ungelesen} <span className="pg__thin">/ {s.themen.total}</span></td>
                <td className="mono">{s.items.gezeigt}{s.items.fehlerhaft ? ` (+${s.items.fehlerhaft} hatalı)` : ""} <span className="pg__thin">/ {s.items.total}</span></td>
                <td className={s.datenbasis === "keine" ? "pg__bad" : ""}>{BASIS[s.datenbasis]} <span className="pg__thin">({s.pruefungen} P · {s.lernmessungen} L)</span></td>
                <td className="mono">{nv ? n1(nv.erwartet) : "—"}</td>
                <td className="mono">{s.einheiten ? `${s.einheiten.sitzt}/${s.einheiten.lernen}${s.einheiten.gefestigt ? ` (${s.einheiten.gefestigt} pekişti)` : ""}` : "—"}</td>
                <td className="mono">{s.einheiten ? `${s.einheiten.fragenSitzt}/${s.einheiten.fragen}` : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table></div>

      <section className="pg__sec">
        <h2 className="pg__h2">Yarım not nereye yatırılmalı</h2>
        <p className="pg__thin">Seviye görünümünde, bir derse +0,5 eklemenin geçme ihtimaline etkisi.</p>
        <ol className="pg__list">{p.hebel.slice(0, 5).map((h) => <li key={h.code} lang="de">{h.nameDe} <span className="mono">+{(h.plus * 100).toFixed(1)} puan</span></li>)}</ol>
      </section>

      <section className="pg__sec">
        <h2 className="pg__h2">En büyük açıklar (okunmamış, resmî programda olan)</h2>
        <ul className="pg__list">{p.subjects.filter((s) => s.luecken.length).map((s) => <li key={s.code}><b lang="de">{s.nameDe}:</b> <span lang="de">{s.luecken.join(" · ")}</span></li>)}</ul>
      </section>

      <section className="pg__sec">
        <h2 className="pg__h2">Neye dayanıyor</h2>
        <ul className="pg__list pg__thin">{p.annahmen.map((a) => <li key={a} lang="de">{a}</li>)}</ul>
        <p className="pg__thin">Ölçüm: her MAX oturumu dört eksende (Anlama · Uygulama · Anlatma · Terim/dil) İsviçre notuyla, soru soru bilançoyla ve resmî maddelere göre notlanır; kurallar kodda ve gerçekçi (kararsızlıkta alttaki not). Kalibrasyon: güçlü 6 · orta 4 · zayıf 2 · akıcı-ama-yanlış 2.</p>
      </section>

      <style>{`
        .pg__back { color: var(--ink-muted); text-decoration: none; }
        .pg__head { margin-bottom: var(--s-6); }
        .pg__h1 { margin: 0; font-size: var(--t-title); font-weight: 500; letter-spacing: -0.02em; }
        .pg__meta { margin: var(--s-2) 0 0; font-size: var(--t-label); color: var(--ink-faint); }
        .pg__kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: var(--s-3); margin-bottom: var(--s-6); }
        .pg__kpi { border: 1px solid var(--hairline); border-radius: 8px; padding: var(--s-3); display: grid; gap: 4px; color: var(--ink-muted); font-size: var(--t-label); }
        .pg__kpi b { font-size: 28px; color: var(--ink); font-weight: 500; }
        .pg__kpi b.pg__small { font-size: var(--t-label); }
        .pg__tw { overflow-x: auto; border: 1px solid var(--hairline); border-radius: 8px; }
        .pg__t { border-collapse: collapse; width: 100%; font-size: var(--t-label); }
        .pg__t th, .pg__t td { padding: 8px 10px; border-bottom: 1px solid var(--hairline); text-align: left; white-space: nowrap; }
        .pg__t th { color: var(--ink-faint); font-weight: 500; }
        .pg__t a { color: var(--ink); }
        .pg__thin { color: var(--ink-faint); }
        .pg__ok { color: var(--ok, #2e7d4f); } .pg__mid { color: var(--warn, #b07a14); } .pg__bad { color: var(--sever); }
        .pg__sec { margin-top: var(--s-8); }
        .pg__h2 { font-size: var(--t-body); font-weight: 500; margin: 0 0 var(--s-2); }
        .pg__list { margin: 0; padding-left: 20px; display: grid; gap: 4px; }
      `}</style>
    </Shell>
  );
}
