// Harness: runs the four web counters of one tree (old 2e248b3 or new fix/web-ikiz) read-only and dumps them.
// args: <root> <eski|alt|neu> <out.json>
import postgres from "~/max-wt-webikiz/packages/db/node_modules/postgres/src/index.js";
import { drizzle } from "~/max-wt-webikiz/apps/web/node_modules/drizzle-orm/postgres-js/index.js";
import { sql } from "~/max-wt-webikiz/apps/web/node_modules/drizzle-orm/index.js";
import { writeFileSync } from "node:fs";

async function main() {
  const [root, mode, outFile] = process.argv.slice(2);
  const W = `${root}/apps/web`;
  const client = postgres(process.env.SUPABASE_DB_URL!, { prepare: false, max: 2, connection: { default_transaction_read_only: "on" } as Record<string, string> });
  const { schema } = await import(`${root}/packages/db/src/index.ts`);
  const db = drizzle(client, { schema });
  (globalThis as Record<string, unknown>).__maxDbPool__ = db;
  const rows = <T,>(r: unknown) => ((r as { rows?: T[] }).rows ?? (r as T[])) as T[];
  if (rows<{ ro: string }>(await db.execute(sql`select current_setting('default_transaction_read_only') as ro`))[0].ro !== "on") throw new Error("not read-only");
  const USER = process.env.MAX_USER_ID!;
  const neu = mode !== "eski";
  const L = neu ? await import(`${W}/lib/lern-ablauf.ts`) : null;
  const R = mode === "neu" ? L.REGELN : L?.REGELN_ALT;

  const subs = rows<{ sub: string; n: number }>(await db.execute(sql`select u.subtopic_id as sub, (select count(*)::int from exam_concepts c where c.subtopic_id = u.subtopic_id) as n from exam_units u group by 1 order by 1`));
  const route = neu ? null : await import(`${W}/app/api/exam/fortschritt/route.ts`);
  const fsch = neu ? await import(`${W}/lib/fortschritt.ts`) : null;
  const plan = await import(neu ? `${W}/lib/exam-plan.ts` : `${W}/lib/exam-plan.eski-export.ts`);
  const fortschritt: Record<string, unknown> = {}, kalan: Record<string, number> = {}, lernStand: Record<string, unknown> = {};
  for (const { sub, n } of subs) {
    const req = new Request(`http://x/api/exam/fortschritt?topic=${sub}`);
    fortschritt[sub] = await (await (neu ? fsch.fortschrittAntwort(req, R) : route.GET(req))).json();
    kalan[sub] = neu ? await plan.kalanBirim(USER, sub, R) : await plan.kalanBirim(USER, sub);
    if (neu) lernStand[sub] = await plan.lernStand(USER, sub, n, R);
  }
  // /exam/[subject]: madde rows' units. Old: the page component itself (returned element → SubjectPanel data). New: ladeFachEinheiten(R);
  // with mode «neu» the real new page is called too and must agree.
  const faecher = rows<{ code: string }>(await db.execute(sql`select code from exam_subjects where active order by sort_order`)).map((x) => x.code);
  const page = await import(`${W}/app/exam/[subject]/page.tsx`);
  const datenAus = async (f: string) => { const el = await page.default({ params: Promise.resolve({ subject: f }) }); const d = el.props.children.props.data; return Object.fromEntries(d.topics.flatMap((t: any) => [[`topic:${t.id}`, t.units], ...t.madde.map((m: any) => [m.key, m.units])])); };
  const seite: Record<string, unknown> = {}, seiteEcht: Record<string, unknown> = {};
  for (const f of faecher) {
    if (!neu || mode === "neu") seiteEcht[f] = await datenAus(f);
    if (neu) {
      const { ladeFachEinheiten } = await import(`${W}/lib/fach-einheiten.ts`);
      const mit = Boolean(rows<{ x: boolean }>(await db.execute(sql`select exists(select 1 from exam_syllabus_topics t where t.subject_code = ${f} and t.in_scope and exists(select 1 from exam_concepts c where c.subtopic_id = t.subtopic_id)) as x`))[0]?.x);
      const e = await ladeFachEinheiten(db, USER, f, mit, R);
      const topics = rows<{ sub: string }>(await db.execute(sql`select subtopic_id as sub from exam_syllabus_topics where subject_code = ${f} and in_scope order by sort_order`));
      const m: Record<string, unknown> = {};
      for (const t of topics) {
        const keys = [...new Set(e.concepts.filter((c: any) => c.sub === t.sub).map((c: any) => `${c.sub}|${c.term}`))] as string[];
        const tu = { sitzt: 0, unsicher: 0, offen: 0 };
        for (const k of keys) { const u = e.unitsOf(k); m[k] = u; tu.sitzt += u.sitzt; tu.unsicher += u.unsicher; tu.offen += u.offen; }
        m[`topic:${t.sub}`] = tu;
      }
      seite[f] = m;
    } else seite[f] = seiteEcht[f];
  }
  const { ladePrognose } = await import(`${W}/lib/prognose.ts`);
  const prognose = neu ? await ladePrognose(db, USER, R) : await ladePrognose(db, USER);
  const tage: Record<string, unknown> = {};
  for (let i = 0; i < 10; i++) { const d = new Date(Date.UTC(2026, 10, 22 + i, 10)); tage[d.toISOString().slice(0, 10)] = neu ? await plan.planDay(USER, d, undefined, R) : await plan.planDay(USER, d); }
  writeFileSync(outFile, JSON.stringify({ mode, root, fortschritt, kalan, lernStand, seite, seiteEcht, prognose, planDay: tage }, null, 1));
  await client.end();
  console.log("ok", mode, subs.length);
}
main().catch((e) => { console.error(e); process.exit(1); });
