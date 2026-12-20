// FUNDAMENT.md §7.5 (2026-08-03) — Deno tarafı hata izleme, aynı tasarım
// kararı `apps/web/lib/monitoring/sentry.ts` ile (bkz. o dosyanın üstündeki
// gerekçe): resmi SDK yerine Sentry'nin klasik Store API'sine düz `fetch`.
/** Deno.serve(withErrorReporting(async (req) => {...})) — yakalanmamış bir
 *  istisnayı Sentry'ye raporlayıp yeniden fırlatır (Supabase runtime'ının
 *  kendi 500 davranışı değişmez, sadece görünürlük eklenir). */
export function withErrorReporting(
  handler: (req: Request) => Promise<Response>,
  functionName: string,
): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    try {
      return await handler(req);
    } catch (err) {
      captureServerException(err, { tags: { source: `edge-function:${functionName}` } });
      throw err;
    }
  };
}

export function captureServerException(
  error: unknown,
  context: { tags?: Record<string, string>; extra?: Record<string, string | number | boolean> } = {},
): void {
  const dsn = Deno.env.get("SENTRY_DSN");
  if (!dsn) return; // gerçek DSN henüz yok — sessiz no-op

  let parsed: { host: string; projectId: string; publicKey: string } | null = null;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\//, "");
    if (projectId && url.username) parsed = { host: url.host, projectId, publicKey: url.username };
  } catch {
    parsed = null;
  }
  if (!parsed) return;

  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;

  try {
    fetch(`https://${parsed.host}/api/${parsed.projectId}/store/`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=max-edge/1.0, sentry_key=${parsed.publicKey}`,
      },
      body: JSON.stringify({
        event_id: crypto.randomUUID().replace(/-/g, ""),
        timestamp: new Date().toISOString(),
        platform: "other",
        level: "error",
        logger: "max-edge",
        tags: context.tags ?? {},
        extra: context.extra ?? {},
        exception: {
          values: [{ type: error instanceof Error ? error.name : "Error", value: message, stacktrace: stack ? { frames: [] } : undefined }],
        },
      }),
    }).catch((err) => console.error("sentry capture failed (non-fatal):", err));
  } catch (err) {
    console.error("sentry capture threw (non-fatal):", err);
  }
}
