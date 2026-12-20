// SITZT-PRÜFER — sunucu tarafı (2026-10-14). Anahtar yalnız sunucuda (ANTHROPIC_API_KEY, NEXT_PUBLIC değil).
// İstemci (call/page.tsx punkt_abschliessen) «sitzt» kabul etmeden önce çağırır. Her hüküm loglanır.
import { NextResponse } from "next/server";
import { richte } from "../../../../lib/sitzt-richter";

export async function POST(req: Request) {
  const b = (await req.json()) as { sessionId?: string; unitId?: string; art?: string; titel?: string; inhalt?: string; erwartet?: string; antworten?: string[]; fragen?: string[]; sprache?: string; lehrerVorher?: string; punktFehler?: string[] };
  const antworten = (b.antworten ?? []).filter((x) => typeof x === "string" && x.trim()).slice(-2).map((x) => x.slice(0, 3000));
  if (!b.titel || !antworten.length) return NextResponse.json({ ok: false, fehler: "eingabe" }, { status: 400 });
  try {
    const r = await richte({ art: typeof b.art === "string" ? b.art : undefined, titel: b.titel.slice(0, 300), inhalt: String(b.inhalt ?? "").slice(0, 8000), erwartet: String(b.erwartet ?? "").slice(0, 3000), antworten,
      fragen: (b.fragen ?? []).slice(-2).map((x) => String(x).slice(0, 600)), sprachFach: b.sprache === "englisch" || b.sprache === "franzoesisch", sessionId: b.sessionId,
      lehrerVorher: typeof b.lehrerVorher === "string" ? b.lehrerVorher.slice(-1500) : undefined,
      punktFehler: (b.punktFehler ?? []).filter((x) => typeof x === "string" && x.trim()).slice(0, 5).map((x) => x.slice(0, 250)) });
    console.log("[sitzt-pruefer]", JSON.stringify({ session: b.sessionId, unit: b.unitId, urteil: r.urteil, grund: r.grund }));
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("[sitzt-pruefer] fehler", b.sessionId, b.unitId, String(e).slice(0, 200));
    return NextResponse.json({ ok: false, fehler: "pruefer" }, { status: 502 });
  }
}
