// KADEME 3 item 7 — «stumme Abbildung» from a MAX schema SVG, DETERMINISTIC (no model, no picture generation; image quota is 0).
//   1. figure region only: everything ABOVE the first full-width horizontal separator <line> (|x2−x1| ≥ 88 % of the viewBox width — an x axis is usually shorter;
//      y1 = y2). No such line → not made (counted, never guessed).
//   2. the title (a text in the top band, y ≤ 24) is removed — it names the answer
//   3. labels of ≤ 4 words become ①②③ … (bold, dark); longer texts (explanation sentences) are REMOVED, not numbered
//   4. the key (number → original label, removed sentences, title) goes to a separate JSON = the Lösung; never on the picture
//   5. viewBox cropped to the figure region; a picture with < 2 numbered labels or < 4 shapes is not made (nothing to ask)
//   <g> only as a style group (no transform anywhere, no <image>/<use>/<foreignObject>) — anything else is skipped and counted.
//   Attributes in single or double quotes; <defs> (arrow markers) is kept as it is and never counted as a shape.
export const NUM = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
export const nummer = (i: number) => NUM[i - 1] ?? `(${i})`;
const SHAPE = /<(path|rect|circle|ellipse|line|polygon|polyline)\b[^>]*\/?>(?:<\/\1>)?/g;
const num = (a: string, k: string) => { const m = new RegExp(`(?:^|\\s)${k}=["'](-?[\\d.]+)["']`).exec(a); return m ? +m[1] : null; };
const attr = (a: string, k: string) => new RegExp(`(?:^|\\s)${k}=(?:"([^"]*)"|'([^']*)')`).exec(a)?.slice(1).find((x) => x !== undefined) ?? null;

/** Top y of a shape element (for the region test). Paths/polygons: smallest y among the coordinates (absolute commands only —
 *  a relative path counts from its start point, which is its M y; the region test uses the START so a shape whose start is above
 *  the separator stays). */
export function shapeY(tag: string, attrs: string): number | null {
  if (tag === "rect") return num(attrs, "y");
  if (tag === "circle" || tag === "ellipse") { const cy = num(attrs, "cy"), r = num(attrs, "r") ?? num(attrs, "ry") ?? 0; return cy === null ? null : cy - r; }
  if (tag === "line") { const a = num(attrs, "y1"), b = num(attrs, "y2"); return a === null || b === null ? null : Math.min(a, b); }
  if (tag === "polygon" || tag === "polyline") { const p = attr(attrs, "points"); if (!p) return null; const n = p.trim().split(/[\s,]+/).map(Number); const ys = n.filter((_, i) => i % 2 === 1); return ys.length ? Math.min(...ys) : null; }
  if (tag === "path") { const d = attr(attrs, "d"); const m = d && /^\s*M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/i.exec(d); return m ? +m[2] : null; }
  return null;
}
const plain = (inner: string) => inner.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();
export const DATEN = /^(?:[−\-+]?\s?[\d.,'’ \/–-]+\s?(?:%|‰|°C|°|mm|cm|m|km|kJ\/mol|kJ|g|kg|mol\/L|s|h|Mio\.?|Mrd\.?|CHF|Fr\.|Jh\.|n\. ?Chr\.|v\. ?Chr\.)?|[\p{L}]{1,2}\.?)$/u;
const woerter = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export interface StummErgebnis {
  ok: boolean; grund?: string; svg?: string;
  schluessel?: { nr: number; zeichen: string; text: string }[]; entfernt?: { text: string; grund: "titel" | "satz" | "unter-trenner" }[];
  trennerY?: number; formen?: number; daten?: string[];
}
export function stumm(svg: string): StummErgebnis {
  if (/transform=|<image\b|<use\b|<foreignObject\b/i.test(svg)) return { ok: false, grund: "transform/image/use — Koordinaten nicht flach" };
  const vb = /viewBox=["']\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/.exec(svg);
  if (!vb) return { ok: false, grund: "kein viewBox" };
  const [x0, y0, W] = [+vb[1], +vb[2], +vb[3]];
  let trenner: number | null = null;
  for (const m of svg.matchAll(/<line\b([^>]*)\/?>/g)) {
    const a = m[1]; const x1 = num(a, "x1"), x2 = num(a, "x2"), y1 = num(a, "y1"), y2 = num(a, "y2");
    if (x1 === null || x2 === null || y1 === null || y2 === null || y1 !== y2) continue;
    if (Math.abs(x2 - x1) >= 0.88 * W) { trenner = y1; break; }
  }
  if (trenner === null) return { ok: false, grund: "kein Trenner (volle Breite) — Bildbereich nicht bestimmbar" };
  const schluessel: NonNullable<StummErgebnis["schluessel"]> = [], entfernt: NonNullable<StummErgebnis["entfernt"]> = [];
  let n = 0, formen = 0; const daten: string[] = [];
  // texts: title / sentence / label; everything at or below the separator goes
  let out = svg.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/g, (_m, attrs: string, inner: string) => {
    const y = num(attrs, "y") ?? 0, t = plain(inner);
    if (y >= trenner!) { if (t) entfernt.push({ text: t, grund: "unter-trenner" }); return ""; }
    if (y <= y0 + 24) { if (t) entfernt.push({ text: t, grund: "titel" }); return ""; }
    if (!t) return "";
    if (woerter(t) > 4) { entfernt.push({ text: t, grund: "satz" }); return ""; }
    // DATA stays: axis ticks / values with a unit / one- or two-letter axis marks (J F M …) are the material, not the answer —
    // numbering them made a climate chart unreadable (geo-erde-03, 2026-11-21)
    if (DATEN.test(t)) { daten.push(t); return _m; }
    n++; schluessel.push({ nr: n, zeichen: nummer(n), text: t });
    const a2 = attrs.replace(/\s(?:font-size|fill|font-weight|font-style)=(?:"[^"]*"|'[^']*')/g, "");
    return `<text${a2} font-size="14" font-weight="bold" fill="#0f172a">${nummer(n)}</text>`;
  });
  const defs: string[] = [];
  out = out.replace(/<defs\b[\s\S]*?<\/defs>/g, (m) => { defs.push(m); return `\u0000DEFS${defs.length - 1}\u0000`; });
  out = out.replace(SHAPE, (m: string, tag: string) => {
    const attrs = m.slice(tag.length + 1);
    if (tag === "line") { const y1 = num(attrs, "y1"), y2 = num(attrs, "y2"); if (y1 !== null && y1 === y2 && y1 === trenner) return ""; }
    const y = shapeY(tag, attrs);
    if (y === null || y >= trenner!) return "";
    formen++; return m;
  });
  out = out.replace(/\u0000DEFS(\d+)\u0000/g, (_m, i) => defs[+i]);
  out = out.replace(/<g\b[^>]*>\s*<\/g>/g, "");   // style groups left empty
  out = out.replace(/<title\b[\s\S]*?<\/title>|<desc\b[\s\S]*?<\/desc>/g, "").replace(/\s(?:aria-label|alt)=(?:"[^"]*"|'[^']*')/g, "");
  out = out.replace(vb[0], `viewBox="${x0} ${y0} ${W} ${Math.max(10, trenner - y0 + 4)}"`).replace(/\n\s*\n+/g, "\n");
  // leak check by construction: no text left except the numbers
  const rest = [...out.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map((m) => plain(m[1])).filter((t) => !/^(?:[①-⑳]|\(\d+\))$/.test(t) && !DATEN.test(t));
  if (rest.length) return { ok: false, grund: `Resttext: ${rest.slice(0, 3).join(" | ")}` };
  if (n < 2) return { ok: false, grund: `nur ${n} Beschriftung(en) im Bildbereich — nichts zu fragen` };
  if (formen < 4) return { ok: false, grund: `nur ${formen} Formen im Bildbereich` };
  return { ok: true, svg: out, schluessel, entfernt, trennerY: trenner, formen, daten };
}
