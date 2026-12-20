// DU-FORM (DALGA 7, 2026-12-15 — session e014a94d): the Lernen Punkte carried their PRÜFFRAGE / FRAGENLEITER lines in the Sie form, so MAX
// said «… im Prüfungston: Beurteilen Sie …, was sagst du dazu?» in the middle of a du lesson (2×). The rule «Sie only in the block» was
// already in the text and did not hold; now the question itself arrives in the du form. Pure, import-free.
const IMP: Record<string, string> = {
  erklären: "erklär", nennen: "nenn", beschreiben: "beschreib", vergleichen: "vergleiche", begründen: "begründe", beurteilen: "beurteile", erläutern: "erläutere",
  ordnen: "ordne", leiten: "leite", zeigen: "zeig", geben: "gib", nehmen: "nimm", bestimmen: "bestimme", berechnen: "berechne", zeichnen: "zeichne", entscheiden: "entscheide",
  stellen: "stell", wenden: "wende", unterscheiden: "unterscheide", erzählen: "erzähl", fassen: "fass", bewerten: "bewerte", deuten: "deute", übertragen: "übertrage",
  verknüpfen: "verknüpfe", prüfen: "prüf", widerlegen: "widerlege", ziehen: "zieh", führen: "führ", belegen: "beleg", schildern: "schildere", grenzen: "grenze", betrachten: "betrachte",
  lösen: "löse", schreiben: "schreib", verwenden: "verwende", setzen: "setz", untersuchen: "untersuche", schätzen: "schätze", stützen: "stütz", gehen: "geh", bilden: "bilde",
};
const FIN: Record<string, string> = {
  können: "kannst", könnten: "könntest", würden: "würdest", verstehen: "verstehst", wissen: "weisst", halten: "hältst", meinen: "meinst", haben: "hast", hätten: "hättest", sind: "bist",
  sollten: "solltest", müssen: "musst", sehen: "siehst", erkennen: "erkennst", denken: "denkst", sagen: "sagst", erwarten: "erwartest",
};
const gross = (vorbild: string, w: string) => (/^\p{Lu}/u.test(vorbild) ? w.charAt(0).toUpperCase() + w.slice(1) : w);
/** du form inside a question («Wie erklären Sie …?» → «Wie erklärst du …?»); only verbs of the list, the stem is regular unless named. */
const FIN_STARK: Record<string, string> = { geben: "gibst", nehmen: "nimmst", fassen: "fasst", lösen: "löst", setzen: "setzt", schätzen: "schätzt", stützen: "stützt", bilden: "bildest", deuten: "deutest",
  bewerten: "bewertest", leiten: "leitest", wenden: "wendest", entscheiden: "entscheidest", unterscheiden: "unterscheidest", betrachten: "betrachtest", zeichnen: "zeichnest", ordnen: "ordnest", berechnen: "berechnest",
  erläutern: "erläuterst", schildern: "schilderst", übertragen: "überträgst", ziehen: "ziehst", gehen: "gehst" };
const finit = (k: string) => FIN[k] ?? FIN_STARK[k] ?? (IMP[k] || /ieren$/.test(k) ? `${k.slice(0, -2)}${/[dt]en$/.test(k) ? "e" : ""}st` : null);
/** One question in the du form; unchanged when a «Sie / Ihnen / Ihr» is left that cannot be converted safely (never half du, half Sie). */
export function duForm(text: string): string {
  const roh = String(text ?? "");
  if (!/\b(?:Sie|Ihnen|Ihre?[mnrs]?)\b/.test(roh)) return roh;
  let unsicher = false;
  const t = roh.split(/(?<=[.!?:])(\s+)/).map((satz) => {
    const frage = /\?["»”)]?$/.test(satz.trim());
    return satz.replace(/(?<![\p{L}])(\p{L}+) Sie(?![\p{L}])/gu, (alles, v: string, pos: number) => {
      const k = v.toLowerCase(), davor = satz.slice(0, pos);
      const anfang = /^[\s«"„(\d.)–-]*$/.test(davor) || /[«„"(]\s*$/.test(davor);
      const gereiht = !frage && /(?:,|\bund|\boder|\bdann|;)\s*$/i.test(davor);
      if ((anfang && !FIN[k]) || gereiht) { const imp = IMP[k] ?? (/ieren$/.test(k) ? k.slice(0, -1) : null); if (imp) return gross(v, imp); }
      if (frage || FIN[k]) { const f = finit(k); if (f) return `${gross(v, f)} du`; }
      unsicher = true; return alles;
    }).replace(/(?<=\p{L},? )Ihr(e[mnrs]?)?\b/gu, (_a, e?: string) => `dein${e ?? ""}`).replace(/^Ihr(e[mnrs]?)?\b/u, (_a, e?: string) => `Dein${e ?? ""}`).replace(/(?<=\p{L} )Ihnen\b/gu, "dir").replace(/(st du|^\s*\p{L}+) sich(?![\p{L}])/u, (a, v: string) => (/ du$/.test(v) ? `${v} dir` : a));
  }).join("");
  return unsicher || /(?<=[\p{L},;:«(] ?)(?:Sie|Ihnen|Ihr\w*)\b/u.test(t) ? roh : t;
}
/** The question lines of a Lernen Punkt text (PRÜFFRAGE, FRAGENLEITER rungs) in the du form; every other line byte for byte. */
export function punktFragenDu(text: string): string {
  return String(text).split("\n").map((z) => {
    const m = /^(PRÜFFRAGE[^:]*: |ERSTE FRAGE[^:]*: |- \[[^\]]+\] [^:\n]*: )(.+)$/.exec(z);
    return m ? m[1] + duForm(m[2]) : z;
  }).join("\n");
}
