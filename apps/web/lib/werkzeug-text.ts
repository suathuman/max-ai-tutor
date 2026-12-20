/**
 * dalga2.1 (2026-12-03): the live model sometimes WRITES a frage_bewerten call into its output transcription instead of calling the tool
 * («frage_bewerten{nr:1,status:unsicher}», «call:frage_bewerten{…}», «frage_bewerten nr=1,status=unsicher,grund=…», «Dokument: frage_bewerten(nr=6, …)»).
 * MAX-SIM: 17 of 199 sessions (8.5 %) fell into this mode from their first verdict on (MAX turn 2–3) and then made ZERO real calls, so every
 * verdict of the exam was lost for exam-assess. This parser recovers the verdicts from the text (data only; the Regie hold is not applied,
 * there is no tool response to carry it). A tool RESPONSE echo («response:frage_bewerten{hinweis:…}») is not a call.
 */
export type TextBewertung = { nr: number; status: "sitzt" | "unsicher"; grund?: string; interventionen?: number; eigenes_beispiel?: boolean; urteil_mit_schluss?: boolean };

const KEYS = "nr|status|grund|interventionen|eigenes_beispiel|urteil_mit_schluss";
const wert = (seg: string, k: string): string | undefined => {
  const m = new RegExp(`(?:^|[\\s,{(])${k}\\s*[:=]\\s*["']?([^,}\\)\\n]*?)["']?\\s*(?=,\\s*(?:${KEYS})\\s*[:=]|,?\\s*[})]|\\s+(?:${KEYS})\\s*[:=]|\\n|$)`, "i").exec(seg);
  return m ? m[1].trim() : undefined;
};
const bool = (v?: string): boolean | undefined => (v === undefined ? undefined : /^(true|ja|1)$/i.test(v));

export function textBewertungen(text: string): TextBewertung[] {
  const out: TextBewertung[] = [];
  const re = /(response\s*:\s*)?frage_bewerten/gi; let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1]) continue; // echo of a tool response, not a call
    const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 400);
    // the segment ends at the bracket that closes the one opened right after the name («{…}» or «(…)»), else at the line end
    const open = /^\s*([{(])/.exec(rest)?.[1]; const close = open === "{" ? "}" : open === "(" ? ")" : null;
    const end = close ? rest.lastIndexOf(close, (rest.indexOf("\n") + 1 || rest.length + 1) - 1) : rest.indexOf("\n");
    const seg = end >= 0 ? rest.slice(0, end + 1) : rest;
    // nr and status are read directly (a verdict can run into the next spoken word: «status:unsicherMhm. Sie sagten …»)
    const nr = Number(/(?:^|[\s,{(])nr\s*[:=]\s*["']?(\d+)/i.exec(seg)?.[1]); const st = (/status\s*[:=]\s*["']?(sitzt|unsicher)/i.exec(seg)?.[1] ?? "").toLowerCase();
    if (!(Number.isInteger(nr) && nr >= 1) || !/^(sitzt|unsicher)/.test(st)) continue;
    const iv = wert(seg, "interventionen"); const g = wert(seg, "grund");
    out.push({ nr, status: st.startsWith("sitzt") ? "sitzt" : "unsicher", ...(g ? { grund: g.slice(0, 160) } : {}), ...(iv !== undefined && iv !== "" && !Number.isNaN(Number(iv)) ? { interventionen: Number(iv) } : {}),
      ...(bool(wert(seg, "eigenes_beispiel")) !== undefined ? { eigenes_beispiel: bool(wert(seg, "eigenes_beispiel")) } : {}),
      ...(bool(wert(seg, "urteil_mit_schluss")) !== undefined ? { urteil_mit_schluss: bool(wert(seg, "urteil_mit_schluss")) } : {}) });
  }
  return out;
}
