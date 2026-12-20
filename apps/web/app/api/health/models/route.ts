// MAX'ın çağırdığı her model × anahtar için GERÇEK deneme (lib/model-health.ts). Layout'taki ModelHealthBanner bunu
// her sayfa açılışında çağırır; sonuç 30 dk bellekte tutulur (her açılışta Google/Anthropic'e gitmesin).
// ?fresh=1 önbelleği atlar (deploy öncesi elle kontrol: curl localhost:3000/api/health/models?fresh=1).
import { NextResponse } from "next/server";
import { runModelChecks, type ModelCheck } from "@/lib/model-health";

const TTL_MS = 30 * 60 * 1000;
let cache: { at: number; checks: ModelCheck[] } | null = null;

export async function GET(req: Request) {
  const fresh = new URL(req.url).searchParams.get("fresh") === "1";
  if (fresh || !cache || Date.now() - cache.at > TTL_MS) {
    cache = { at: Date.now(), checks: await runModelChecks() };
    const bad = cache.checks.filter((c) => !c.ok);
    if (bad.length) console.error("[health/models] FAILED:", bad.map((c) => `${c.name}: ${c.detail}`).join(" | "));
  }
  const failed = cache.checks.filter((c) => !c.ok);
  return NextResponse.json({ ok: failed.length === 0, checkedAt: new Date(cache.at).toISOString(), failed, checks: cache.checks });
}
