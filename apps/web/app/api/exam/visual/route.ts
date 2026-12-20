// Şema (2026-10-09): MAX zeige_abbildung çağırınca arama ekranı buradan SVG'yi alır.
// Kaynak exam_visuals (uzh-prep kâğıtlarındaki SVG şemalar, exam-sync). Sayfa <img> ile gösterir —
// SVG içindeki olası betik çalışmaz.
import { sql } from "drizzle-orm";
import { getDb } from "@max/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}:[a-z0-9-]+$/i.test(id)) return new Response("bad id", { status: 400 });
  const r = await getDb().execute(sql`select svg from exam_visuals where id = ${id} limit 1`);
  const rows = ((r as { rows?: { svg: string }[] }).rows ?? (r as unknown as { svg: string }[])) as { svg: string }[];
  if (!rows[0]) return new Response("not found", { status: 404 });
  return new Response(rows[0].svg, { headers: { "content-type": "image/svg+xml; charset=utf-8", "cache-control": "private, max-age=3600" } });
}
