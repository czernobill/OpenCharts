import { describe, expect, it } from "vitest";
import {
  awesomeOscillator,
  INDICATOR_REGISTRY,
  slowStochastic,
  type CandleData,
} from "@/lib/indicators";

/**
 * Golden values computed by the chartapp Python backend (chartapp.indicators) for the
 * same synthetic series. Both sides must agree, so the chart shows the backend's numbers.
 */
function series(): CandleData[] {
  const round = (x: number) => Math.round(x * 10_000) / 10_000;
  return Array.from({ length: 60 }, (_, i) => {
    const close = round(100 + 10 * Math.sin(i / 5) + 0.3 * i);
    return {
      time: 1_700_000_000 + i * 86_400,
      open: close,
      high: round(close + 1 + 0.5 * Math.abs(Math.cos(i))),
      low: round(close - 1 - 0.5 * Math.abs(Math.sin(i))),
      close,
      volume: 1,
    };
  });
}

const valueAt = (points: { time: number; value: number }[], candles: CandleData[], i: number) =>
  points.find((p) => p.time === candles[i]!.time)?.value;

describe("awesome oscillator", () => {
  it("matches the backend: SMA5 minus SMA34 of the median price", () => {
    const c = series();
    const ao = awesomeOscillator(c);
    expect(ao[0]!.time).toBe(c[33]!.time);
    expect(valueAt(ao, c, 33)).toBeCloseTo(3.38591088, 6);
    expect(valueAt(ao, c, 40)).toBeCloseTo(12.85801735, 6);
    expect(valueAt(ao, c, 59)).toBeCloseTo(-3.91759382, 6);
  });

  it("returns nothing for too short series or invalid periods", () => {
    expect(awesomeOscillator(series().slice(0, 20))).toEqual([]);
    expect(awesomeOscillator(series(), 0, 34)).toEqual([]);
    expect(awesomeOscillator(series(), 34, 5)).toEqual([]);
  });
});

describe("slow stochastic", () => {
  it("matches the backend for 14, 3, 3", () => {
    const c = series();
    const { k, d } = slowStochastic(c);
    expect(k[0]!.time).toBe(c[15]!.time);
    expect(d[0]!.time).toBe(c[17]!.time);
    expect(valueAt(k, c, 15)).toBeCloseTo(48.4230204, 6);
    expect(valueAt(k, c, 30)).toBeCloseTo(76.79475213, 6);
    expect(valueAt(k, c, 59)).toBeCloseTo(31.93859748, 6);
    expect(valueAt(d, c, 17)).toBeCloseTo(31.35186716, 6);
    expect(valueAt(d, c, 30)).toBeCloseTo(58.04908397, 6);
    expect(valueAt(d, c, 59)).toBeCloseTo(21.80022403, 6);
  });

  it("stays between 0 and 100 and handles flat markets", () => {
    const flat = series().map((c) => ({ ...c, high: 5, low: 5, close: 5 }));
    const { k } = slowStochastic(flat);
    expect(k.every((p) => p.value === 50)).toBe(true);
    const { k: k2, d: d2 } = slowStochastic(series());
    for (const p of [...k2, ...d2]) {
      expect(p.value).toBeGreaterThanOrEqual(0);
      expect(p.value).toBeLessThanOrEqual(100);
    }
  });

  it("returns nothing for invalid periods", () => {
    expect(slowStochastic(series(), 0)).toEqual({ k: [], d: [] });
  });
});

describe("registry", () => {
  it("offers both new indicators below the chart", () => {
    const ao = INDICATOR_REGISTRY.find((r) => r.type === "AO");
    const ss = INDICATOR_REGISTRY.find((r) => r.type === "SSTOCH");
    expect(ao?.pane).toBe("below");
    expect(ao?.defaultParams).toEqual({ fast: 5, slow: 34 });
    expect(ss?.defaultParams).toEqual({ kPeriod: 14, smooth: 3, dPeriod: 3 });
  });
});

describe("indicator panes below the chart", () => {
  it("keeps the default layout without such indicators", async () => {
    const { belowPaneLayout } = await import("../pages/trading/useIndicators");
    expect(belowPaneLayout(["SMA", "EMA"])).toEqual({
      price: { top: 0.06, bottom: 0.18 },
      volume: { top: 0.85, bottom: 0 },
      below: {},
    });
  });

  it("stacks each below-indicator in its own band, none overlapping the price", async () => {
    const { belowPaneLayout } = await import("../pages/trading/useIndicators");
    const layout = belowPaneLayout(["SMA", "MACD", "AO", "SSTOCH"]);
    const ids = Object.keys(layout.below);
    expect(ids).toEqual(["macd", "ao", "sstoch"]);
    const bands = ids.map((id) => {
      const m = layout.below[id]!;
      return { from: m.bottom, to: 1 - m.top };
    });
    for (const b of bands) expect(b.to).toBeGreaterThan(b.from);
    for (let i = 0; i + 1 < bands.length; i++) {
      expect(bands[i]!.from).toBeGreaterThanOrEqual(bands[i + 1]!.to - 1e-9);
    }
    const top = Math.max(...bands.map((b) => b.to));
    expect(layout.price.bottom).toBeGreaterThan(top);
    expect(layout.volume.bottom).toBeGreaterThanOrEqual(top - 0.03);
  });
});
