// FUNDAMENT.md §7.5 (2026-08-03) — hata izleme. Resmi `@sentry/nextjs` SDK'sı
// YERİNE düz `fetch` ile Sentry'nin klasik "Store API"sine POST atıyoruz —
// bilinçli bir seçim, aynı gerekçeyle PostHog'da olduğu gibi (bkz. capture.ts):
// `@sentry/nextjs` kurulumu next.config.ts'i bir webpack/turbopack eklentisiyle
// SARAR ve kaynak haritası yüklemesi GERÇEK bir SENTRY_AUTH_TOKEN + org/proje
// slug'ı gerektirir (henüz yok) — mevcut, çalışan build pipeline'ı riske
// atmadan, gerçek bir DSN geldiğinde ANINDA çalışacak minimal bir istemci
// yeterli. Kaynak haritası sembolikasyonu (minified stack) bu yüzden BİLİNÇLİ
// bir sınır — gerçek Sentry projesi + build-time source map upload adımı
// kurulana kadar stack trace'ler minified kalır. Bkz. DESIGN-NOTES.md.
//
// §7.2 aynı disiplin burada da geçerli: extra context'e ASLA transkript/
// hafıza/kullanıcı cümlesi konmaz — sadece hata mesajı/stack (kod, kullanıcı
// verisi değil) ve sabit kategori etiketleri.
function parseDsn(dsn: string): { host: string; projectId: string; publicKey: string } | null {
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\//, "");
    if (!projectId || !url.username) return null;
    return { host: url.host, projectId, publicKey: url.username };
  } catch {
    return null;
  }
}

function getDsn(): { host: string; projectId: string; publicKey: string } | null {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return null;
  return parseDsn(dsn);
}

function randomEventId(): string {
  // Sentry event_id: 32 hex karakter, tire yok.
  return crypto.randomUUID().replace(/-/g, "");
}

export function captureException(
  error: unknown,
  context: { tags?: Record<string, string>; extra?: Record<string, string | number | boolean> } = {},
): void {
  const dsn = getDsn();
  if (!dsn) return; // gerçek DSN henüz yok — sessiz no-op

  const message = error instanceof Error ? error.message : String(error);
  const stack = error instanceof Error ? error.stack : undefined;

  const body = {
    event_id: randomEventId(),
    timestamp: new Date().toISOString(),
    platform: "javascript",
    level: "error",
    logger: "max-web",
    tags: context.tags ?? {},
    extra: context.extra ?? {},
    exception: {
      values: [
        {
          type: error instanceof Error ? error.name : "Error",
          value: message,
          stacktrace: stack ? { frames: parseStackFrames(stack) } : undefined,
        },
      ],
    },
  };

  try {
    void fetch(`https://${dsn.host}/api/${dsn.projectId}/store/`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=max-web/1.0, sentry_key=${dsn.publicKey}`,
      },
      keepalive: true,
      body: JSON.stringify(body),
    }).catch(() => {
      // sessiz — hata izleme kendisi bir hataya yol açıp seansı bozmasın
    });
  } catch {
    // no-op
  }
}

function parseStackFrames(stack: string): { filename: string; function: string }[] {
  return stack
    .split("\n")
    .slice(1, 30)
    .map((line) => {
      const m = line.match(/at\s+(.*?)\s+\((.*?)\)/) ?? line.match(/at\s+(.*)/);
      return { function: m?.[1] ?? "?", filename: m?.[2] ?? "" };
    })
    .reverse(); // Sentry en eski çağrıyı ilk satırda bekliyor
}

/** Global hook — yakalanmamış istisnalar/promise reddleri (§7.5 "Client hataları"). */
export function installGlobalErrorReporting(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("error", (ev) => {
    captureException(ev.error ?? new Error(ev.message), { tags: { source: "window.onerror" } });
  });
  window.addEventListener("unhandledrejection", (ev) => {
    captureException(ev.reason instanceof Error ? ev.reason : new Error(String(ev.reason)), {
      tags: { source: "unhandledrejection" },
    });
  });
}
