// NATIVE.md §4 — İz'in Skia implementasyonu. Matematik `@max/core/trace`'ten
// (web'in Trace.tsx'iyle aynı sabit/formüller, bağımsız kopya — bkz.
// packages/core/src/trace/index.ts başındaki tasarım kararı notu).
//
// ⚠ Cihazda/simulator'de TEST EDİLMEDİ — yalnız gerçek yüklü
// @shopify/react-native-skia'nın tip tanımlarına karşı yazıldı, `npx expo
// export` ile bundle edildiği doğrulandı (bkz. DESIGN-NOTES.md).
import { useEffect, useMemo, useRef } from "react";
import { View, type LayoutChangeEvent } from "react-native";
import { Canvas, Group, Line, Path as SkiaPath, Rect, Skia, vec } from "@shopify/react-native-skia";
import { useSharedValue, useDerivedValue, withRepeat, withTiming, Easing } from "react-native-reanimated";
import {
  type TraceMode,
  type TraceSeries,
  MODE_HEIGHT,
  FRAME_INTERVAL_MS,
  COLUMNS_PER_SEC,
  RING_CAPACITY,
  columnStepFor,
  layoutStaticSeries,
  layoutLiveColumns,
} from "@max/core/trace";
import { color as tokenColor } from "@max/core/design";

/** audio-capture.ts/audio-playback.ts'in onAmplitude'ıyla aynı imza. */
export type AmplitudeSource = { onAmplitude: (cb: (rms: number, timestampMs?: number) => void) => () => void };

export interface TraceProps {
  mode: TraceMode;
  height?: number;
  ghostSamples?: TraceSeries;
  youAmplitude?: AmplitudeSource | null;
  maxAmplitude?: AmplitudeSource | null;
  recordSamples?: TraceSeries;
  stackSamples?: TraceSeries;
  accent?: "max" | "you";
}

export function Trace({ mode, height, ghostSamples, youAmplitude, maxAmplitude, recordSamples, stackSamples, accent }: TraceProps) {
  const h = height ?? MODE_HEIGHT[mode];
  const widthShared = useSharedValue(0);
  const breathe = useSharedValue(0);

  const hasNoData =
    (mode === "ghost" && !ghostSamples) || (mode === "stack" && !stackSamples) || (mode === "record" && !recordSamples);

  // ---------- idle: nefes alan çizgi (§11.3) ----------
  useEffect(() => {
    if (mode !== "idle") return;
    const periodMs = accent ? 3000 : 5000; // §9.2/§10.2 — bekleyen mesaj varsa hızlanır
    breathe.value = withRepeat(withTiming(1, { duration: periodMs / 2, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [mode, accent, breathe]);
  const breatheY = useDerivedValue(() => h / 2 + (breathe.value - 0.5) * 4);
  const idleP1 = useDerivedValue(() => vec(0, breatheY.value));
  const idleP2 = useDerivedValue(() => vec(widthShared.value, breatheY.value));

  // ---------- live: ring buffer + 30fps JS-sürümlü path güncellemesi ----------
  // NATIVE.md §4.1 uyarısı: genlik React state'e YAZILMAZ. Burada da
  // yazılmıyor — youCols/maxCols düz JS dizileri (ring buffer), yalnız
  // türetilmiş Skia Path'i (livePath) bir shared value.
  const youCols = useRef<number[]>([]);
  const maxCols = useRef<number[]>([]);
  const livePath = useSharedValue(Skia.Path.Make());
  const liveMidP1 = useDerivedValue(() => vec(0, h / 2));
  const liveMidP2 = useDerivedValue(() => vec(widthShared.value, h / 2));

  useEffect(() => {
    if (mode !== "live") return;
    let raf = 0;
    let lastFrame = 0;
    let colAcc = 0;
    let lastYou = 0;
    let lastMax = 0;
    const unsubYou = youAmplitude?.onAmplitude((rms) => {
      lastYou = rms;
    });
    const unsubMax = maxAmplitude?.onAmplitude((rms) => {
      lastMax = rms;
    });

    function rebuildPath(width: number) {
      if (width <= 0) return;
      const colStep = columnStepFor(width);
      const path = Skia.Path.Make();
      const mid = h / 2;
      for (const bar of layoutLiveColumns(maxCols.current, width, h, colStep, 1)) {
        path.addRect(Skia.XYWHRect(bar.x, mid - bar.heightPx, bar.widthPx, bar.heightPx));
      }
      for (const bar of layoutLiveColumns(youCols.current, width, h, colStep, -1)) {
        path.addRect(Skia.XYWHRect(bar.x, mid, bar.widthPx, bar.heightPx));
      }
      livePath.value = path;
    }

    function loop(tMs: number) {
      raf = requestAnimationFrame(loop);
      if (tMs - lastFrame < FRAME_INTERVAL_MS) return;
      lastFrame = tMs;
      colAcc += (COLUMNS_PER_SEC * FRAME_INTERVAL_MS) / 1000;
      const whole = Math.floor(colAcc);
      for (let i = 0; i < whole; i++) {
        youCols.current.push(lastYou);
        maxCols.current.push(lastMax);
        if (youCols.current.length > RING_CAPACITY) youCols.current.shift();
        if (maxCols.current.length > RING_CAPACITY) maxCols.current.shift();
      }
      if (whole >= 1) colAcc -= whole;
      rebuildPath(widthShared.value);
    }
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      unsubYou?.();
      unsubMax?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, youAmplitude, maxAmplitude, h]);

  // ---------- ghost/record/stack: statik seri ----------
  const staticSeries = mode === "ghost" ? ghostSamples : mode === "record" ? recordSamples : stackSamples;
  const staticWidth = widthShared.value;
  const staticBars = useMemo(() => {
    if (!staticSeries) return [];
    return layoutStaticSeries(staticSeries, staticWidth || 300, h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staticSeries, staticWidth, h]);

  function onLayout(e: LayoutChangeEvent) {
    widthShared.value = e.nativeEvent.layout.width;
  }

  if (hasNoData) return null; // §8.8 — placeholder yok

  const maxColor = mode === "ghost" ? tokenColor.maxDim : tokenColor.max;
  const youColor = mode === "ghost" ? tokenColor.youDim : tokenColor.you;
  const mid = h / 2;

  return (
    <View style={{ height: h, width: "100%" }} onLayout={onLayout} accessibilityRole="image" accessibilityLabel={ariaLabelFor(mode)}>
      <Canvas style={{ flex: 1 }}>
        <Group>
          {mode === "idle" && (
            <Line p1={idleP1} p2={idleP2} color={accent ? tokenColor[accent] : tokenColor.hairline} strokeWidth={1} />
          )}
          {mode === "live" && (
            <>
              <Line p1={liveMidP1} p2={liveMidP2} color={tokenColor.inkFaint} strokeWidth={1} />
              <SkiaPath path={livePath} color={tokenColor.max} />
            </>
          )}
          {(mode === "ghost" || mode === "record" || mode === "stack") &&
            staticBars.map((bar, i) => (
              <Rect
                key={i}
                x={bar.x}
                y={bar.side === 1 ? mid - bar.heightPx : mid}
                width={bar.widthPx}
                height={bar.heightPx}
                color={bar.side === 1 ? maxColor : youColor}
              />
            ))}
        </Group>
      </Canvas>
    </View>
  );
}

function ariaLabelFor(mode: TraceMode): string {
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
