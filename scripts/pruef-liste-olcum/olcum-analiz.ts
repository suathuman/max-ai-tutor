// Independent analysis (does NOT import lern-auswahl): token co-occurrence figure check, term-prefix concept fit, label scan.
const S = Deno.args[0];
const qs = JSON.parse(Deno.readTextFileSync(`${S}/qs.json`)) as any[];
const norm = (t: string) => String(t ?? "").replace(/\s+/g, " ").trim();
const byText = new Map<string, any>(); for (const q of qs) byText.set(norm(q.question_de), q);
const NOUN = new Set("abbildung abbildungen abb bild bilder bildern grafik grafiken graphik graphiken foto fotos karte karten tabelle tabellen diagramm diagramme skizze schema zeichnung karikatur kurve kurven präparat wirbel figure fig graph chart picture pictures photo photos photograph photographs image images map diagram cartoon illustration graphique tableau dessin carte document".split(" "));
const VERB = new Set("gegeben geben gezeigt vorgelegt sehen sieht erkennen betrachten zeigt zeigen dargestellt dargestellten abgebildet abgebildeten unten oben rechts links stehende stehenden untenstehende untenstehenden obige obigen folgende folgenden folgen nachfolgende anhand below above shown look given showing regardez observez ci-dessous ci-dessus décrivez im".split(" "));
function bildUnabh(t: string): string | null {
  const w = t.toLowerCase().replace(/[^\p{L}\d-]+/gu, " ").split(" ").filter(Boolean);
  for (let i = 0; i < w.length; i++) if (NOUN.has(w[i])) {
    if (/^\d$/.test(w[i + 1] ?? "")) return `${w[i]} ${w[i + 1]}`;
    for (let j = Math.max(0, i - 6); j <= Math.min(w.length - 1, i + 6); j++) if (VERB.has(w[j])) return w.slice(Math.min(i, j), Math.max(i, j) + 1).join(" ");
  }
  return null;
}
const ART = /^(der|die|das|den|dem|des)$/i;
const fit = (term: string, text: string) => { const t = text.toLowerCase(); return term.replace(/[—–(),:]/g, " ").split(/\s+/).filter((x) => x.length >= 5 && !ART.test(x)).some((x) => t.includes(x.toLowerCase().replace(/[^\p{L}]/gu, "").slice(0, 5))); };
const out: Record<string, any> = {}; const samples: Record<string, any[]> = {};
for (const tree of ["main", "base", "neu", "neu2"]) {
  const rows = [0, 1, 2].flatMap((k) => { try { return JSON.parse(Deno.readTextFileSync(`${S}/m/${tree}-${k}.json`)); } catch { return []; } });
  let bloecke = 0, ohneFrage = 0, echtBlock = 0, bild = 0, fremd = 0, fremdOhneFit = 0, kiAlsEcht = 0, ocZeilen = 0, leerEcht = 0, pruefMitListe = 0, fehler = 0, unbekannt = 0;
  const bildListe: string[] = [], fremdListe: string[] = []; const alleB: any[] = [];
  for (const r of rows) {
    if (r.lernenFehler || r.pruefungFehler) fehler++;
    for (const b of r.bloecke ?? []) {
      bloecke++;
      const term = /Prüfungsblock: ([^\n]*)/.exec(b.text)?.[1] ?? "";
      const m = /\nPRÜFUNGSFRAGE \(([^\n]*?)\): ([^\n]*)/.exec(b.text);
      if (!m) { ohneFrage++; alleB.push({ sub: r.sub, term, quelle: null, frage: null }); continue; }
      const [, quelle, frage] = m; if (/echte Prüfungsaufgabe/.test(quelle)) echtBlock++;
      const q = byText.get(norm(frage)); if (!q) unbekannt++;
      const bt = bildUnabh(frage); if (bt) { bild++; bildListe.push(`${r.sub} | ${term.slice(0, 40)} | «${bt}» | ${quelle.slice(0, 50)} | ${frage.slice(0, 160)}`); }
      if (q && q.source !== "generiert" && q.source !== "realitaetsnah" && q.subtopic_id !== r.sub) { fremd++; if (!fit(term, frage)) { fremdOhneFit++; fremdListe.push(`${r.sub} ← ${q.subtopic_id} | ${term.slice(0, 40)} | ${q.source} | ${frage.slice(0, 140)}`); } }
      if (/Prüfungskarte|Jury-Frage/.test(quelle) && !/KI-generiert/.test(quelle)) kiAlsEcht++;
      alleB.push({ sub: r.sub, term, quelle, frage: frage.slice(0, 400), src: q?.source ?? "?", qsub: q?.subtopic_id ?? "?" });
    }
    for (const txt of [r.lernenText ?? "", r.pruefungText ?? ""]) for (const l of txt.split("\n")) {
      if (/^- \[(Prüfungskarte|Jury-Frage)/.test(l)) { ocZeilen++; if (!/KI-generiert/.test(l.slice(0, 80))) kiAlsEcht++; }
    }
    const p = r.pruefungText ?? ""; const i = p.indexOf("ECHTE PRÜFUNGSFRAGEN ZU DIESEM THEMA");
    if (i >= 0) { pruefMitListe++; const seg = p.slice(i, i + 60000).split("\nSo fragen echte Prüfer")[0].split("\n## ")[0]; if (!/\n- \[/.test(seg)) leerEcht++; }
  }
  out[tree] = { subtopics: rows.length, fehler, bloecke, ohneFrage, echtBlock, unbekannt, bildUnabh: bild, fremdAltKonu: fremd, fremdKavramDisi: fremdOhneFit, uretilmisEchteGibi: kiAlsEcht, ocZeilen, pruefEchteBaslik: pruefMitListe, pruefBosEchteBaslik: leerEcht };
  out[tree + "_bild"] = bildListe; out[tree + "_fremd"] = fremdListe;
  samples[tree] = alleB;
}
// 20 random NEU blocks (seeded)
let seed = 11; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const n = samples.neu2?.length ? samples.neu2 : samples.neu, pick: any[] = []; const used = new Set<number>(); while (pick.length < Math.min(20, n.length)) { const k = Math.floor(rnd() * n.length); if (!used.has(k)) { used.add(k); pick.push(n[k]); } }
out.ornek20 = pick;
await Deno.writeTextFile(`${S}/m/analiz.json`, JSON.stringify(out, null, 1));
console.log(JSON.stringify({ main: out.main, base: out.base, neu: out.neu, neu2: out.neu2 }, null, 1));
