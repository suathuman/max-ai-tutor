"use client";

/**
 * MAX — Trace (İz) — MAX-DESIGN.md §8 tam spesifikasyon.
 *
 * Uygulamanın TEK grafik öğesi. Gerçek ses genliğinden çizilen yatay çizgi;
 * eksen üstü Max (--max), eksen altı kullanıcı (--you). Sahte sinüs döngüsü
 * YOK (idle'daki nefes hariç — §11.3'te açıkça izin verilen TEK ambient
 * animasyon, bu da matematik, ses verisi değil).
 *
 * Beş mod, TEK bileşen (§8, beş kopya yazmak yasak):
 *   idle    — ana ekran, düz, nefes alır. Ses verisi GEREKMEZ (§8.8).
 *   ghost   — ana ekranın arkası, dünkü seansın tam izi, opacity .18,
 *             animasyon yok. Veri yoksa HİÇBİR ŞEY çizilmez (§8.8) —
 *             placeholder/skeleton yok.
 *   live    — canlı seans, sağdan sola akar. YALNIZ bu mod AnalyserNode ister.
 *   record  — tamamlanmış seans, hata çentikleri tıklanabilir.
 *   stack   — ilerleme ekranındaki tek satır, çok küçük yükseklik.
 *
 * Performans (§8.5, pazarlığa kapalı): 30 FPS, ring buffer sabit boyut,
 * devicePixelRatio ≤2x, visibilitychange'de dur.
 * Genlik eşlemesi LOGARİTMİK (§8.2) — lineer yazmak reddedilir.
 */
import { useEffect, useRef } from "react";
import "./Trace.css";

export type TraceMode = "idle" | "ghost" | "live" | "record" | "stack";

export interface TraceSeries {
  you: number[];
  max: number[];
}

export interface TraceProps {
  mode: TraceMode;
  /** Mod başına varsayılan var (§8.3); yalnız override gerekiyorsa ver. */
  height?: number;
  /** ghost: dünkü seansın tam izi. Yoksa hiçbir şey çizilmez (§8.8). */
  ghostSamples?: TraceSeries;
  /** live: gerçek genlik kaynakları — webrtc-client.ts RealtimeConnection.analysers */
  youAnalyser?: AnalyserNode | null;
  maxAnalyser?: AnalyserNode | null;
  /** record: tamamlanmış seansın örnekleri + hata çentik konumları (0..1) */
  recordSamples?: TraceSeries;
  errorNotches?: number[];
  onNotchClick?: (index: number) => void;
  /** stack: ilerleme ekranındaki TEK satır (sayfa 30 tanesini dizer) */
  stackSamples?: TraceSeries;
  label?: string; // §8.9 aria-label override
  /** idle: nefes çizgisinin rengi + hızı. Bekleyen ses mesajı varsa 'max'
   * ve nefes hızlanır (~20/dk) — §9.2, §10.2 "Bekleyen ses mesajı" durumu. */
  accent?: "max" | "you";
}

// §8.3 — beş modun sabit yükseklikleri (yarım yükseklik = height/2)
// Kullanıcı kararı (2026-07-30, ikinci tur — "3x daha büyüt"): büyütüldü.
const MODE_HEIGHT: Record<TraceMode, number> = {
  idle: 84,
  ghost: 84,
  live: 260,
  record: 150,
  stack: 28,
};

const FRAME_INTERVAL_MS = 1000 / 30; // §8.5 — 30 FPS, 60 değil
const MAX_DPR = 2;
const COLUMNS_PER_SEC = 20; // §8.2 — 20 sütun/s
const RING_SECONDS = 40; // §8.5 — 40s × 20 col/s = 800 sütun, sabit bellek
const RING_CAPACITY = RING_SECONDS * COLUMNS_PER_SEC;
// MAX-GELISTIRME.md §4.3 — kök neden: sabit 3px adım genişlikte iz genişliğe
// göre 6-40+ saniye arasında değişen, öngörülemez bir pencere gösteriyordu
// (masaüstünde tam ekran genişliği artık sabit değil, §DESIGN-NOTES.md).
// Sütun genişliği ekrana göre HESAPLANIR, ~20sn efektif pencere hedeflenir —
// dar ekranda 1px'e iner (boşluksuz, akan bir doku), geniş ekranda 2-3px'te
// kesikli çubuk+boşluk dokusu korunur.
function columnStepFor(widthPx: number): number {
  return Math.max(1, Math.floor(widthPx / RING_CAPACITY));
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function readColors(el: HTMLElement) {
  const cs = getComputedStyle(el);
  return {
    // Fallback hex'ler tasarim/PAPIER.md'deki :root (Papier) değerleri —
    // CSS değişkeni bir sebeple çözülemezse kullanılır, normalde devreye girmez.
    max: cs.getPropertyValue("--max").trim() || "#694517",
    you: cs.getPropertyValue("--you").trim() || "#3C8C95",
    maxDim: cs.getPropertyValue("--max-dim").trim() || "#A08A63",
    youDim: cs.getPropertyValue("--you-dim").trim() || "#8FB2B6",
    hairline: cs.getPropertyValue("--hairline").trim() || "#D2CCBE",
    inkFaint: cs.getPropertyValue("--ink-faint").trim() || "#A39C8E",
  };
}

/** RMS (root mean square) — zaman alanından tek genlik değeri (§8.1). */
export function readRMS(analyser: AnalyserNode, buf: Uint8Array): number {
  analyser.getByteTimeDomainData(buf as Uint8Array<ArrayBuffer>);
  let sumSquares = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128;
    sumSquares += v * v;
  }
  return Math.sqrt(sumSquares / buf.length);
}

/**
 * Perceptual amplitude -> piksel yüksekliği. LOGARİTMİK (§8.2).
 * 0.75 üssünü değiştirme; 1.0 fazla düz, 0.5 fazla dramatik.
 */
function ampToPx(rms: number, halfHeight: number): number {
  const FLOOR_DB = -50;
  const db = 20 * Math.log10(Math.max(rms, 1e-5));
  const norm = Math.max(0, Math.min(1, (db - FLOOR_DB) / -FLOOR_DB));
  const eased = Math.pow(norm, 0.75);
  return Math.max(1, eased * halfHeight);
}

function setupCanvas(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  canvas.width = Math.max(1, Math.round(cssWidth * dpr));
  canvas.height = Math.max(1, Math.round(cssHeight * dpr));
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function ariaLabelFor(mode: TraceMode, override?: string): string {
  if (override) return override;
  switch (mode) {
    case "live":
      return "Gespräch läuft. (Konuşma sürüyor.)";
    case "record":
      return "Tonspur dieser Sitzung. (Bu seansın ses izi.)";
    case "stack":
      return "Tonspur einer Sitzung. (Bir seansın ses izi.)";
    case "ghost":
      return "Spur der gestrigen Sitzung. (Dünkü seansın izi.)";
    default:
      return "Wird zugehört. (Dinleniyor.)";
  }
}

export function Trace({
  mode,
  height,
  ghostSamples,
  youAnalyser,
  maxAnalyser,
  recordSamples,
  errorNotches,
  onNotchClick,
  stackSamples,
  label,
  accent,
}: TraceProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const h = height ?? MODE_HEIGHT[mode];

  // ghost/stack: veri yoksa hiçbir şey çizilmez, boşluk da bırakılmaz (§8.8).
  const hasNoData =
    (mode === "ghost" && !ghostSamples) ||
    (mode === "stack" && !stackSamples) ||
    (mode === "record" && !recordSamples);

  useEffect(() => {
    if (hasNoData) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const reduced = prefersReducedMotion();
    const colors = readColors(container);
    let width = container.clientWidth;
    let ctx = setupCanvas(canvas, width, h);
    let colStep = columnStepFor(width); // §4.3 — ekrana göre, ~20sn hedefi
    let raf = 0;
    let lastFrame = 0;
    let running = true;

    function onResize() {
      if (!canvas || !container) return;
      width = container.clientWidth;
      ctx = setupCanvas(canvas, width, h);
      colStep = columnStepFor(width);
      // record/stack tek seferlik statik çizim — resize canvas içeriğini
      // temizlediği için yeniden çizmek şart (idle/live zaten rAF döngüsünde).
      if (mode === "record") drawRecord();
      else if (mode === "stack") drawStackRow();
      else if (mode === "ghost") drawGhost();
    }
    window.addEventListener("resize", onResize);
    const settleTimer = window.setTimeout(() => {
      if (canvas && container && container.clientWidth !== width) onResize();
    }, 150);

    function onVisibility() {
      running = document.visibilityState === "visible";
      if (running) raf = requestAnimationFrame(loop);
      else cancelAnimationFrame(raf);
    }
    document.addEventListener("visibilitychange", onVisibility);

    // ---------- idle: nefes alan düz çizgi (§11.3) ----------
    // Bekleyen ses mesajı varsa (accent) nefes ~20/dk'ya çıkar, renk değişir.
    const breathPeriodMs = accent ? 3000 : 5000; // ~20/dk vs ~12/dk
    function drawIdle(tMs: number) {
      ctx.clearRect(0, 0, width, h);
      const mid = h / 2;
      const breathe = reduced ? 0 : Math.sin((tMs / 1000) * ((2 * Math.PI) / (breathPeriodMs / 1000))) * 2;
      ctx.beginPath();
      ctx.strokeStyle = accent ? colors[accent] : colors.hairline;
      ctx.lineWidth = 1;
      ctx.moveTo(0, mid + breathe);
      ctx.lineTo(width, mid + breathe);
      ctx.stroke();
    }

    // ---------- ghost: dünkü seansın tam izi, statik, opacity CSS'te ----------
    function drawGhost() {
      if (!ghostSamples) return;
      ctx.clearRect(0, 0, width, h);
      drawStaticSeries(ctx, ghostSamples, width, h, colors.maxDim, colors.youDim, colors.hairline);
    }

    // ---------- live: gerçek genlik, kesikli çubuklar, sağdan sola ----------
    const youBuf = new Uint8Array(youAnalyser?.fftSize ?? 2048);
    const maxBuf = new Uint8Array(maxAnalyser?.fftSize ?? 2048);
    let colAcc = 0;
    const youCols: number[] = [];
    const maxCols: number[] = [];

    function pushColumn() {
      const youAmp = youAnalyser ? readRMS(youAnalyser, youBuf) : 0;
      const maxAmp = maxAnalyser ? readRMS(maxAnalyser, maxBuf) : 0;
      youCols.push(youAmp);
      maxCols.push(maxAmp);
      if (youCols.length > RING_CAPACITY) youCols.shift();
      if (maxCols.length > RING_CAPACITY) maxCols.shift();
    }

    function drawLive(deltaMs: number) {
      colAcc += (COLUMNS_PER_SEC * deltaMs) / 1000;
      const whole = Math.floor(colAcc);
      for (let i = 0; i < whole; i++) pushColumn();
      if (whole >= 1) colAcc -= whole;

      ctx.clearRect(0, 0, width, h);
      const mid = h / 2;
      ctx.strokeStyle = colors.inkFaint; // yapısal — izinli (§6.1.1)
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(width, mid);
      ctx.stroke();

      const visibleCols = Math.ceil(width / colStep);
      const startIdx = Math.max(0, youCols.length - visibleCols);
      const halfHeight = h / 2;
      // colStep 1px'e inince boşluk bırakmadan doldur (akan doku); daha
      // geniş adımda 1px boşluk kalsın (kesikli çubuk dokusu, §8.2).
      const barW = Math.max(1, colStep - (colStep > 1 ? 1 : 0));

      ctx.fillStyle = colors.max;
      for (let i = startIdx; i < maxCols.length; i++) {
        const x = width - (maxCols.length - i) * colStep;
        const px = ampToPx(maxCols[i], halfHeight);
        ctx.fillRect(x, mid - px, barW, px);
      }
      ctx.fillStyle = colors.you;
      for (let i = startIdx; i < youCols.length; i++) {
        const x = width - (youCols.length - i) * colStep;
        const px = ampToPx(youCols[i], halfHeight);
        ctx.fillRect(x, mid, barW, px);
      }
    }

    // Reduced motion: sabit spektrum çubukları, 200ms'de bir güncelle.
    let lastSpectrumUpdate = 0;
    const BAR_COUNT = 24;
    function drawReducedSpectrum(tMs: number) {
      if (tMs - lastSpectrumUpdate < 200) return;
      lastSpectrumUpdate = tMs;
      ctx.clearRect(0, 0, width, h);
      const mid = h / 2;
      const barW = width / BAR_COUNT;
      const you = youAnalyser ? readRMS(youAnalyser, youBuf) : 0;
      const maxAmp = maxAnalyser ? readRMS(maxAnalyser, maxBuf) : 0;
      const halfHeight = h / 2;
      ctx.strokeStyle = colors.inkFaint;
      ctx.beginPath();
      ctx.moveTo(0, mid);
      ctx.lineTo(width, mid);
      ctx.stroke();
      for (let i = 0; i < BAR_COUNT; i++) {
        const x = i * barW + barW / 2;
        const jitter = 0.6 + (i % 3) * 0.15;
        const maxPx = ampToPx(maxAmp, halfHeight) * jitter;
        const youPx = ampToPx(you, halfHeight) * jitter;
        ctx.fillStyle = colors.max;
        ctx.fillRect(x - 1, mid - maxPx, 2, maxPx);
        ctx.fillStyle = colors.you;
        ctx.fillRect(x - 1, mid, 2, youPx);
      }
    }

    // ---------- record: statik tamamlanmış iz + hata çentikleri ----------
    function drawRecord() {
      if (!recordSamples) return;
      ctx.clearRect(0, 0, width, h);
      drawStaticSeries(ctx, recordSamples, width, h, colors.max, colors.you, colors.hairline);
      const mid = h / 2;
      (errorNotches ?? []).forEach((pos) => {
        const x = pos * width;
        ctx.fillStyle = colors.max;
        ctx.fillRect(x - 1.5, mid + h * 0.3, 3, 8);
      });
    }

    function onClick(ev: MouseEvent) {
      if (mode !== "record" || !errorNotches?.length || !onNotchClick) return;
      const rect = canvas!.getBoundingClientRect();
      const xFrac = (ev.clientX - rect.left) / rect.width;
      let closest = 0;
      let bestDist = Infinity;
      errorNotches.forEach((pos, i) => {
        const d = Math.abs(pos - xFrac);
        if (d < bestDist) {
          bestDist = d;
          closest = i;
        }
      });
      if (bestDist < 0.03) onNotchClick(closest);
    }
    canvas.addEventListener("click", onClick);

    // ---------- stack: ilerleme ekranındaki tek satır ----------
    function drawStackRow() {
      if (!stackSamples) return;
      ctx.clearRect(0, 0, width, h);
      drawStaticSeries(ctx, stackSamples, width, h, colors.max, colors.you, undefined);
    }

    function loop(tMs: number) {
      if (!running) return;
      if (tMs - lastFrame >= FRAME_INTERVAL_MS) {
        lastFrame = tMs;
        if (mode === "idle") drawIdle(tMs);
        else if (mode === "live") {
          if (reduced) drawReducedSpectrum(tMs);
          else drawLive(FRAME_INTERVAL_MS);
        }
      }
      if (mode === "idle" || mode === "live") raf = requestAnimationFrame(loop);
    }

    if (mode === "ghost") drawGhost();
    else if (mode === "record") drawRecord();
    else if (mode === "stack") drawStackRow();
    else raf = requestAnimationFrame(loop);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("click", onClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, youAnalyser, maxAnalyser, ghostSamples, recordSamples, errorNotches, stackSamples, h, hasNoData, accent]);

  if (hasNoData) return null; // §8.8 — placeholder/skeleton yok, öğe yoksa boşluk da yok

  return (
    <div ref={containerRef} className={`trace trace--${mode}`} style={{ height: h }} role="img" aria-label={ariaLabelFor(mode, label)}>
      <canvas ref={canvasRef} className="trace__canvas" aria-hidden="true" />
    </div>
  );
}

/** record/ghost/stack ortak statik çizim — logaritmik ölçekle. */
function drawStaticSeries(
  ctx: CanvasRenderingContext2D,
  series: TraceSeries,
  width: number,
  height: number,
  maxColor: string,
  youColor: string,
  axisColor: string | undefined,
) {
  const mid = height / 2;
  const halfHeight = height / 2;
  const n = Math.max(series.you.length, series.max.length, 1);

  if (axisColor) {
    ctx.strokeStyle = axisColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(width, mid);
    ctx.stroke();
  }

  function drawSide(samples: number[], color: string, sign: 1 | -1) {
    ctx.fillStyle = color;
    samples.forEach((s, i) => {
      const x = (i / (n - 1)) * width;
      const px = ampToPx(s, halfHeight);
      ctx.fillRect(x, sign === 1 ? mid - px : mid, 2, px);
    });
  }
  drawSide(series.max, maxColor, 1);
  drawSide(series.you, youColor, -1);
}
