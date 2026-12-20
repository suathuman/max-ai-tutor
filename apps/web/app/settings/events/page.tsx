// MAX-GELISTIRME.md §7.4 "Gerçek olay provası ve sonrası". Ana ekranda
// olay 24-36 saat içindeyse "Üben →" satırı çıkar (bkz. (main)/page.tsx),
// geçtiyse bir sonraki normal seansta Max sonucu sorar (bkz. session-start).
import { and, asc, eq, gt } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";
import { Button } from "../../../components/Button/Button";
import { fmtDateShort, fmtTime } from "@max/core/util";
import { EventForm } from "./event-form";
import { EventRow } from "./event-row";

// Bkz. app/(main)/page.tsx üstündeki aynı not.
export const dynamic = "force-dynamic";

export default async function EventsPage() {
  const userId = process.env.MAX_USER_ID;
  const db = getDb();
  const rows = userId
    ? await db
        .select({ id: schema.upcomingEvents.id, title: schema.upcomingEvents.title, occursAt: schema.upcomingEvents.occursAt })
        .from(schema.upcomingEvents)
        .where(and(eq(schema.upcomingEvents.userId, userId), gt(schema.upcomingEvents.occursAt, new Date())))
        .orderBy(asc(schema.upcomingEvents.occursAt))
    : [];

  return (
    <Shell
      stage="flow"
      chrome={
        <>
          <span className="label">Anstehende Termine (Yaklaşan Randevular)</span>
          <Button variant="quiet" href="/settings">
            ZURÜCK (GERİ)
          </Button>
        </>
      }
    >
      <section className="settings__section">
        <EventForm />
      </section>
      <section className="settings__section">
        {rows.length === 0 && <p className="settings__empty">Keine anstehenden Termine. (Yaklaşan randevu yok.)</p>}
        {rows.map((r) => (
          <EventRow key={r.id} id={r.id} title={r.title} occursAt={`${fmtDateShort(new Date(r.occursAt))} ${fmtTime(new Date(r.occursAt))}`} />
        ))}
      </section>
    </Shell>
  );
}
