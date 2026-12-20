// KONU İLERLEME PANELİ (2026-10-11). Suat: «yanında o konunun MAX penceresinde kaç kere öğrendiğimi, tüm Begriffe'leri
// anlatıp anlatamadığıma dair seviyemin ne olduğunu, tekrara ihtiyacım var mı — içeren açılır kapanır küçük bir sayfa
// olsun her konu için.» Kaynak: sessions (bu alt konunun biten sınav oturumları) + exam_units / exam_unit_progress.
// 2026-11-21: moved here from app/api/exam/fortschritt/route.ts (a route file may only export route fields) so the twin
// rule (ÇK) can be tested on the real query: fortschrittAntwort(req, REGELN_ALT) = the old response.
import { sql } from "drizzle-orm";
import { getDb } from "@max/db";
import { ikizAnwenden, ladeIkizSicht } from "./ikiz-ilerleme.ts";
import { REGELN, type Regeln } from "./lern-ablauf.ts";

type Row = Record<string, unknown>;
const rowsOf = (r: unknown) => ((r as { rows?: Row[] }).rows ?? (r as Row[])) as Row[];

/** regeln: ÇK switch (REGELN.ciftKavram) — the route passes REGELN; tests pass REGELN_ALT for the old counts. */
export async function fortschrittAntwort(req: Request, regeln: Pick<Regeln, "ciftKavram"> = REGELN) {
  const topic = new URL(req.url).searchParams.get("topic") ?? "";
  const userId = process.env.MAX_USER_ID ?? process.env.NEXT_PUBLIC_MAX_USER_ID ?? "";
  if (!/^[a-z0-9-]{3,60}$/i.test(topic) || !userId) return Response.json({ ok: false }, { status: 400 });
  const db = getDb();
  const oturum = rowsOf(await db.execute(sql`
    select count(*)::int as n, coalesce(sum(duration_sec),0)::int as sn,
           count(*) filter (where metrics->>'exam_kind' = 'lernen')::int as lernen,
           count(*) filter (where metrics->>'exam_kind' <> 'lernen')::int as pruefung,
           max(started_at) as son
    from sessions where user_id = ${userId} and status = 'ended' and duration_sec >= 120 and metrics->>'exam_subtopic' = ${topic}`))[0] ?? {};
  const birim0 = rowsOf(await db.execute(sql`
    select u.id as uid, u.art, u.titel, u.phase, u.idx, c.term_de, coalesce(p.status, 'offen') as status
    from exam_units u join exam_concepts c on c.id = u.concept_id
    left join exam_unit_progress p on p.unit_id = u.id and p.user_id = ${userId}
    where u.subtopic_id = ${topic} and u.id not like '%-vertiefung'
    order by c.idx, u.idx`));
  /* ÇK (2026-11-21): the older twin's Lernen units leave the count, the newer twin's read with the edge's zwillingsStatus
     (lib/ikiz-ilerleme.ts). Off or no twin in this subtopic → birim = birim0 (old count). Prüfung rows unchanged. */
  const birim = ikizAnwenden(birim0 as (Row & { phase: string; status: string })[], (b) => String(b.uid), await ladeIkizSicht(db, userId, [topic], regeln));
  const lern = birim.filter((b) => b.phase === "lernen");
  const say = (s: string) => lern.filter((b) => b.status === s).length;
  const sitzt = say("sitzt") + say("gefestigt"), unsicher = say("unsicher"), offen = lern.length - sitzt - unsicher;
  const begriffe = lern.filter((b) => b.art === "begriff").map((b) => ({ titel: String(b.titel), status: String(b.status) }));
  const kern = lern.filter((b) => b.art === "kern").map((b) => ({ titel: String(b.term_de), status: String(b.status) }));
  const fragen = birim.filter((b) => b.phase === "pruefung");
  const fragenSitzt = fragen.filter((b) => b.status === "sitzt" || b.status === "gefestigt").length;
  const anteil = lern.length ? sitzt / lern.length : 0;
  const stufe = !lern.length ? "—" : anteil >= 0.9 && !unsicher ? "prüfungsreif" : anteil >= 0.6 ? "fortgeschritten" : anteil >= 0.25 ? "im Aufbau" : "Anfang";
  return Response.json({
    ok: true, topic,
    oturum: { gesamt: Number(oturum.n ?? 0), lernen: Number(oturum.lernen ?? 0), pruefung: Number(oturum.pruefung ?? 0), minuten: Math.round(Number(oturum.sn ?? 0) / 60), letzte: oturum.son ?? null },
    einheiten: { gesamt: lern.length, sitzt, unsicher, offen },
    begriffe, kern, fragen: { gesamt: fragen.length, sitzt: fragenSitzt },
    stufe, wiederholung: unsicher > 0 || offen > 0,
    hinweis: unsicher ? `${unsicher} Punkte unsicher — kommen in der nächsten Sitzung zuerst.` : offen ? `${offen} Punkte noch nicht gelernt.` : "Alles gelernt — jetzt Prüfungsfragen festigen.",
  });
}
