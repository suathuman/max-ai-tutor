// Independent analysis (does NOT import lern-auswahl): token co-occurrence figure check (olcum-analiz), own MC regex, term-prefix fit.
const S = Deno.args[0];
const qs = JSON.parse(Deno.readTextFileSync(`${S}/qs.json`)) as any[];
const norm = (t: string) => String(t ?? "").replace(/\s+/g, " ").trim();
const byText = new Map<string, any>(); for (const q of qs) byText.set(norm(q.question_de), q);
const NOUN = new Set("abbildung abbildungen abb bild bilder bildern grafik grafiken graphik graphiken foto fotos karte karten tabelle tabellen diagramm diagramme skizze schema zeichnung karikatur kurve kurven präparat wirbel kärtchen bildteile figure fig graph chart picture pictures photo photos image images map diagram cartoon illustration graphique tableau dessin carte document".split(" "));
const VERB = new Set("gegeben geben gezeigt vorgelegt sehen sieht erkennen betrachten zeigt zeigen dargestellt dargestellten abgebildet abgebildeten unten oben rechts links mitte stehende stehenden untenstehende untenstehenden obige obigen folgende folgenden folgen nachfolgende anhand gestrichelten skiziert skizziert below above shown look given showing regardez observez ci-dessous ci-dessus décrivez im".split(" "));
function bildUnabh(t: string): string | null {
  const w = t.toLowerCase().replace(/[^\p{L}\d-]+/gu, " ").split(" ").filter(Boolean);
  for (let i = 0; i < w.length; i++) if (NOUN.has(w[i])) {
    if (/^\d$/.test(w[i + 1] ?? "")) return `${w[i]} ${w[i + 1]}`;
    for (let j = Math.max(0, i - 6); j <= Math.min(w.length - 1, i + 6); j++) if (VERB.has(w[j])) return w.slice(Math.min(i, j), Math.max(i, j) + 1).join(" ");
  }
  return null;
}
const mc = (t: string) => /\bkreuzen sie|\bankreuz|kästchen|kaestchen|im quadrat|nur eine (?:einzige )?(?:der \w+ )?aussagen? (?:ist )?richtig|multiple.choice|tick the box|\bcochez/i.test(t);
const ART = /^(der|die|das|den|dem|des)$/i;
const fit = (term: string, text: string) => { const t = text.toLowerCase(); return term.replace(/[—–(),:]/g, " ").split(/\s+/).filter((x) => x.length >= 5 && !ART.test(x)).some((x) => t.includes(x.toLowerCase().replace(/[^\p{L}]/gu, "").slice(0, 5))); };
const ECHT = new Set(["sbfi_aufgabe", "sbfi", "eth_protocol", "eth_written"]);
const itemText = (l: string) => norm(l.split("\n")[0].replace(/^- \[[^\]]*\]\s*/, ""));
const res: any = {}; const blockListen: Record<string, Record<string, number>> = {};
for (const tree of ["base", "neu"]) {
  const rows = [0, 1, 2, 3, 4, 5].flatMap((k) => { try { return JSON.parse(Deno.readTextFileSync(`${S}/m/${tree}-${k}.json`)); } catch { return []; } });
  const o: any = { subtopics: rows.length, fehler: 0, bloecke: 0, ohneFrage: 0, hilfsItems: 0, hilfsBild: 0, hilfsMC: 0, hilfsFremdOhneFit: 0, bloeckeMitListe: 0, jsonSkel: 0, adimlar: 0,
    pruefItems: 0, pruefBild: 0, pruefMC: 0, gesamtItems: 0, gesamtBild: 0, gesamtMC: 0, vert: 0, vertMaterial: 0, vertKeinMaterial: 0, beispiele: [] as string[], vertListe: [] as string[] };
  blockListen[tree] = {};
  for (const r of rows) {
    for (const k of Object.keys(r)) if (k.endsWith("Fehler")) o.fehler++;
    for (const k of ["lernen", "pruefung", "gesamt", "vertiefung"]) { o.jsonSkel += r[k + "JsonSkel"] ?? 0; o.adimlar += r[k + "Adimlar"] ?? 0; }
    for (const b of r.bloecke ?? []) {
      o.bloecke++;
      const term = /Prüfungsblock: ([^\n]*)/.exec(b.text)?.[1] ?? "";
      if (!/\nPRÜFUNGSFRAGE \(/.test(b.text)) o.ohneFrage++;
      const i = b.text.search(/\n(?:ECHTE )?FRAGEN ZUM THEMA/);
      const key = `${r.sub}|${term}`;
      if (i < 0) { blockListen[tree][key] = 0; continue; }
      o.bloeckeMitListe++;
      const items: string[] = []; let cur: string | null = null;
      for (const l of b.text.slice(i + 1).split("\n").slice(1)) { if (/^- \[/.test(l)) { if (cur) items.push(cur); cur = l; } else if (cur && /^ {2,}/.test(l)) cur += "\n" + l; else { if (cur) items.push(cur); cur = null; if (!/^- \[/.test(l) && l.trim() && !/^ /.test(l)) break; } }
      if (cur) items.push(cur);
      blockListen[tree][key] = items.length;
      for (const it of items) {
        o.hilfsItems++; const t = itemText(it); const q = byText.get(t);
        const bb = bildUnabh(t), m = mc(t);
        if (bb) o.hilfsBild++; if (m) o.hilfsMC++;
        const fremd = q && ECHT.has(q.source) && q.subtopic_id !== r.sub && !fit(term, t);
        if (fremd) o.hilfsFremdOhneFit++;
        if ((bb || m || fremd) && o.beispiele.length < 60) o.beispiele.push(`${r.sub} | ${term.slice(0, 30)} | ${bb ? `bild «${bb}»` : m ? "MC" : `fremd ${q.source} ${q.subtopic_id}`} | ${t.slice(0, 110)}`);
      }
    }
    for (const [k, items] of [["pruef", r.pruefungListe ?? []], ["gesamt", r.gesamtListe ?? []]] as [string, string[]][]) for (const it of items) { const t = itemText(it); o[k + "Items"]++; if (bildUnabh(t)) o[k + "Bild"]++; if (mc(t)) o[k + "MC"]++; }
    if (r.sub.startsWith("vert-")) { o.vert++; if (r.vorbereitung) o.vertMaterial++; if (r.keinMaterial) o.vertKeinMaterial++; o.vertListe.push(`${r.sub}:${r.vorbereitung ? "M" : "-"}`); }
  }
  res[tree] = o;
}
// emptied lists per subject
const geleert: Record<string, number> = {}; const fachVon = (k: string) => k.split("|")[0].replace(/-.*/, "");
for (const [k, n] of Object.entries(blockListen.base)) if (n > 0 && (blockListen.neu[k] ?? 0) === 0) geleert[fachVon(k)] = (geleert[fachVon(k)] ?? 0) + 1;
res.geleertProFach = geleert;
await Deno.writeTextFile(`${S}/m/analiz.json`, JSON.stringify(res, null, 1));
const kurz = (o: any) => { const { beispiele, vertListe, ...x } = o; return x; };
console.log(JSON.stringify({ base: kurz(res.base), neu: kurz(res.neu), geleert }, null, 1));
