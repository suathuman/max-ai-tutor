// TOOL ANSWER DEADLINE (2026-12-02). Pure. With a BLOCKING function call the 3.1 Live model "will not start responding until you've sent the
// tool response" (Google docs). A handler that rejects or hangs (punkt_abschliessen / sitzung_abschliessen await a server check) left NO
// toolResponse → toolPending stayed > 0 → the reply nudge and the stall relay (both wait for toolPending === 0) never fired.
// mitFrist() always settles: the handler's value, or `fallback` on rejection / after `ms`.
export const TOOL_FRIST_MS = 8_000;
export const TOOL_FRIST_ASYNC_MS = 20_000; // material_abrufen / recherche are legitimately slow (measured up to ~10 s)

export function mitFrist<T>(werk: Promise<T> | T | (() => Promise<T> | T), ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let fertig = false;
    const ende = (v: T) => { if (fertig) return; fertig = true; clearTimeout(timer); resolve(v); };
    const timer = setTimeout(() => ende(fallback), ms);
    try {
      const v = typeof werk === "function" ? (werk as () => Promise<T> | T)() : werk;
      Promise.resolve(v).then(ende, () => ende(fallback));
    } catch { ende(fallback); }
  });
}
