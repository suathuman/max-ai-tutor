// React #418 (hydration text mismatch) on /call — static guard, no browser (2026-11-20, Kademe 2).
// The page is a client component but is still server-rendered: anything in the JSX that reads the browser (localStorage,
// window, the clock) renders differently on the server and on the first client render. The badge «CH/HD/FR/EN» was such a
// text (since 5a77ea7, 2026-08-03): server «CH», client the stored mode. Proof scope: this test only checks the JSX return
// block of app/call/page.tsx; it does not prove that #418 in the live build came from this line (that needs the console of a
// session with a stored mode ≠ de-CH).
import assert from "node:assert/strict";

const src = await Deno.readTextFile(new URL("../apps/web/app/call/page.tsx", import.meta.url));
const jsx = src.slice(src.indexOf("  return (\n    <>"));

Deno.test("#418: the /call JSX reads no browser state while rendering", () => {
  assert.ok(jsx.length > 1000, "JSX block found");
  assert.ok(!/getStoredLanguageMode\(|localStorage|window\.|navigator\./.test(jsx), "no localStorage/window in JSX");
  // clock reads in JSX: behind userLine (null on the server and on the first client render) or inside an event handler
  const uhr = [...jsx.matchAll(/Date\.now\(\)/g)].map((m) => jsx.slice(Math.max(0, (m.index ?? 0) - 80), m.index));
  for (const u of uhr) assert.match(u, /userLine &&|on[A-Z]\w*=\{\(\) =>/, `unguarded Date.now() in JSX: …${u}`);
});

Deno.test("#418: the language badge is state set on mount (server and first client render agree on «CH»)", () => {
  assert.match(src, /const \[variantBadge, setVariantBadge\] = useState<string>\(LANGUAGE_BADGE\["de-CH"\]\)/);
  assert.match(src, /setVariantBadge\(LANGUAGE_BADGE\[getStoredLanguageMode\(\)\]\)/);
  assert.ok(!/const variantBadge = LANGUAGE_BADGE\[getStoredLanguageMode\(\)\]/.test(src));
});
