// MAX-GELISTIRME.md §5.6 — transkript. Gerçek per-turn zaman damgası yoktur
// (transcript düz metin olarak birikiyor, bkz. call/page.tsx handleEvent) —
// bu yüzden mockup'taki mm:ss sütunu burada YOK, uydurmak yerine atlandı.
// Konuşmacı işareti renk: Du → --you, Max → --max (sol kenar), etiket de var
// (erişilebilirlik — MAX-GELISTIRME.md §13, renk tek başına yeterli değil).
import { eq } from "drizzle-orm";
import { getDb, schema } from "@max/db";
import { Shell } from "../../../../components/Shell/Shell";
import { Button } from "../../../../components/Button/Button";
import { Trace, type TraceSeries } from "../../../../components/Trace/Trace";

export default async function ReportTextPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isUuid = /^[0-9a-f-]{36}$/i.test(id);
  const db = getDb();

  const row = isUuid
    ? (
        await db
          .select({ realtimeTranscript: schema.sessions.realtimeTranscript, metrics: schema.sessions.metrics })
          .from(schema.sessions)
          .where(eq(schema.sessions.id, id))
          .limit(1)
      )[0]
    : null;

  const transcript = (row?.realtimeTranscript as string | null) ?? "";
  const traceSamples = (row?.metrics as { traceSamples?: TraceSeries } | null)?.traceSamples ?? null;
  const rawLines = transcript
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const isYou = line.startsWith("Suat:");
      const isMax = line.startsWith("Max:");
      return {
        speaker: isYou ? "Du" : isMax ? "Max" : null,
        text: line.replace(/^(Suat|Max):\s*/, ""),
      };
    })
    .filter((l): l is { speaker: "Du" | "Max"; text: string } => Boolean(l.speaker));

  // Bug (2026-08-03, kullanıcı bildirdi — ekran görüntüsüyle): Gemini'nin
  // canlı transkript olayları (assistant_transcript_final/user_transcript_
  // final) tam cümle değil, küçük metin parçaları halinde geliyor
  // (call/page.tsx handleEvent her olayı KENDİ satırı olarak ekliyor) —
  // bu yüzden her turn onlarca ayrı "MAX"/"Du" satırı olarak görünüyordu.
  // Aynı konuşmacının ART ARDA gelen satırları burada TEK bir paragrafta
  // birleştiriliyor (bir sonraki farklı konuşmacıya kadar) — ham veri
  // değişmiyor, sadece bu sayfanın render'ı gerçek turn'lere göre gruplanıyor.
  const lines: { speaker: "Du" | "Max"; text: string }[] = [];
  for (const line of rawLines) {
    const last = lines[lines.length - 1];
    if (last && last.speaker === line.speaker) {
      last.text = `${last.text} ${line.text}`.replace(/\s+/g, " ").trim();
    } else {
      lines.push({ ...line });
    }
  }

  return (
    <Shell
      stage="flow"
      chrome={
        <>
          <span className="label">Transkript (Döküm)</span>
          <Button variant="quiet" href={`/reports/${id}`}>
            Zurück (Geri)
          </Button>
        </>
      }
    >
      {traceSamples && (
        <div className="report-text__trace">
          <Trace mode="record" recordSamples={traceSamples} />
        </div>
      )}

      {lines.length > 0 ? (
        <div className="report-text__lines">
          {lines.map((l, i) => (
            <p key={i} className="report-text__line" data-speaker={l.speaker === "Du" ? "you" : "max"} lang="de">
              <span className="report-text__speaker label">{l.speaker}</span>
              {l.text}
            </p>
          ))}
        </div>
      ) : (
        <p className="report-text__empty">
          Für diese Sitzung wurde kein Transkript gespeichert. (Bu seans için transkript kaydedilmedi.)
        </p>
      )}
    </Shell>
  );
}
