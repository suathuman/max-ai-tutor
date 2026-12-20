// MAX-GELISTIRME.md §5.8 /settings/memory — I7 "Hafıza kullanıcı tarafından
// okunabilir ve silinebilir." Katman sekmeleri yerine (client-side tab state
// gerektirir) basit dört bölüm — aynı bilgiyi taşıyor, daha az JS.
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../../components/Shell/Shell";
import { Button } from "../../../components/Button/Button";
import { MemoryRow } from "./memory-row";
import { Blocklist } from "./blocklist";

// Bkz. app/(main)/page.tsx üstündeki aynı not.
export const dynamic = "force-dynamic";

const LAYER_LABELS: Record<string, string> = {
  profile: "PROFIL",
  episodic: "ERLEBNISSE (Anılar)",
  linguistic: "SPRACHE (Dil)",
  relational: "BEZIEHUNG (İlişki)",
};
const LAYER_ORDER = ["profile", "episodic", "linguistic", "relational"];

export default async function MemorySettingsPage() {
  const userId = process.env.MAX_USER_ID;
  const db = getDb();

  const [rows, profileRow] = await Promise.all([
    userId
      ? db
          .select({
            id: schema.memories.id,
            layer: schema.memories.layer,
            content: schema.memories.content,
            contentTr: schema.memories.contentTr,
            userPinned: schema.memories.userPinned,
            userHidden: schema.memories.userHidden,
          })
          .from(schema.memories)
          // Süresi dolmuş (analizin "artık doğru değil" diye kapattığı ya da
          // 30 günü geçmiş özet) satırlar gösterilmiyor — ekranda güncelmiş
          // gibi durup Max'in neyi bildiği konusunda yanıltıyorlardı.
          .where(
            and(
              eq(schema.memories.userId, userId),
              or(isNull(schema.memories.expiresAt), gt(schema.memories.expiresAt, new Date())),
            ),
          )
          .orderBy(desc(schema.memories.importance), desc(schema.memories.firstSeen))
          .limit(200)
      : Promise.resolve([]),
    userId
      ? db.select({ settings: schema.profiles.settings }).from(schema.profiles).where(eq(schema.profiles.id, userId)).limit(1)
      : Promise.resolve([]),
  ]);

  const blocklist = ((profileRow[0]?.settings as { topic_blocklist?: string[] } | undefined)?.topic_blocklist) ?? [];

  return (
    <Shell
      stage="flow"
      chrome={
        <>
          <span className="label">Gedächtnis (Hafıza)</span>
          <Button variant="quiet" href="/settings">
            ZURÜCK (GERİ)
          </Button>
        </>
      }
    >
      <section className="settings__section">
        <h2 className="label settings__section-title">THEMEN, DIE MAX NICHT ANSPRICHT (Max&apos;ın Açmayacağı Konular)</h2>
        <Blocklist initial={blocklist} />
      </section>

      {LAYER_ORDER.map((layer) => {
        const layerRows = rows.filter((r) => r.layer === layer);
        if (layerRows.length === 0) return null;
        return (
          <section key={layer} className="settings__section">
            <h2 className="label settings__section-title">{LAYER_LABELS[layer]}</h2>
            {layerRows.map((r) => (
              <MemoryRow
                key={r.id}
                id={r.id}
                text={r.content}
                textTr={r.contentTr}
                pinned={r.userPinned}
                hidden={r.userHidden}
              />
            ))}
          </section>
        );
      })}

      {rows.length === 0 && <p className="settings__empty">Noch keine Gedächtniseinträge. (Henüz hiçbir hafıza kaydı yok.)</p>}
    </Shell>
  );
}
