// "Girdi diyeti" — kullanıcının kendi uygulaması dışında dinlediği/izlediği
// gerçek zamanlı Almanca içeriği işaretlediği yer. Max bunu sohbette ödev
// çerçevesi olmadan, doğal bir "duydun mu?" sorusuyla gündeme getiriyor
// (bkz. session-start contentLogDirective — day_notes ile aynı ambient desen).
import { desc, eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";
import { Button } from "../../../components/Button/Button";
import { ContentForm } from "./content-form";
import { ContentRow } from "./content-row";

// Bkz. app/(main)/page.tsx üstündeki aynı not.
export const dynamic = "force-dynamic";

export default async function ContentLogPage() {
  const userId = process.env.MAX_USER_ID;
  const db = getDb();
  const rows = userId
    ? await db
        .select({ id: schema.contentLog.id, title: schema.contentLog.title, discussedIn: schema.contentLog.discussedIn })
        .from(schema.contentLog)
        .where(eq(schema.contentLog.userId, userId))
        .orderBy(desc(schema.contentLog.createdAt))
        .limit(20)
    : [];

  return (
    <Shell
      stage="flow"
      chrome={
        <>
          <span className="label">Input-Diät (Girdi Diyeti)</span>
          <Button variant="quiet" href="/settings">
            ZURÜCK (GERİ)
          </Button>
        </>
      }
    >
      <section className="settings__section">
        <ContentForm />
      </section>
      <section className="settings__section">
        {rows.length === 0 && <p className="settings__empty">Du hast noch nichts hinzugefügt. (Henüz bir şey eklemedin.)</p>}
        {rows.map((r) => (
          <ContentRow key={r.id} id={r.id} title={r.title} discussed={Boolean(r.discussedIn)} />
        ))}
      </section>
    </Shell>
  );
}
