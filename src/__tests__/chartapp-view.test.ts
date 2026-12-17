import { afterEach, describe, expect, it } from "vitest";
import {
  addCompare,
  compareColor,
  DEFAULT_VIEW,
  getChartView,
  MAX_COMPARE,
  parseView,
  removeCompare,
  resolveParams,
  updateChartView,
  withIndicatorParam,
} from "../terminal/chartView";
import { awesomeOscillatorPct, maPeriods, INDICATOR_REGISTRY, type CandleData } from "../lib/indicators";

afterEach(() => {
  updateChartView(DEFAULT_VIEW);
  localStorage.clear();
});

describe("chart view state", () => {
  it("starts with candles, linear scale, no options and no comparisons", () => {
    expect(parseView(null)).toEqual(DEFAULT_VIEW);
    expect(DEFAULT_VIEW).toMatchObject({
      style: "candles",
      logScale: false,
      dividends: false,
      euro: false,
      compare: [],
    });
  });

  it("survives broken or partial stored values", () => {
    expect(parseView("{oops")).toEqual(DEFAULT_VIEW);
    expect(parseView(JSON.stringify({ style: "line", compare: "AAPL", logScale: "yes" }))).toEqual({
      ...DEFAULT_VIEW,
      style: "line",
    });
  });

  it("is persisted and read back", () => {
    updateChartView({ style: "line", logScale: true, compare: ["AAPL"] });
    expect(getChartView()).toMatchObject({ style: "line", logScale: true, compare: ["AAPL"] });
    expect(parseView(localStorage.getItem("oc_chart_view"))).toMatchObject({
      style: "line",
      compare: ["AAPL"],
    });
  });

  it("manages the comparison list", () => {
    expect(addCompare(["AAPL"], " msft ")).toEqual(["AAPL", "MSFT"]);
    expect(addCompare(["AAPL"], "aapl")).toEqual(["AAPL"]);
    expect(addCompare(["AAPL"], "")).toEqual(["AAPL"]);
    const full = Array.from({ length: MAX_COMPARE }, (_, i) => `S${i}`);
    expect(addCompare(full, "X")).toEqual(full);
    expect(removeCompare(["AAPL", "MSFT"], "AAPL")).toEqual(["MSFT"]);
    expect(compareColor(0)).not.toBe(compareColor(1));
  });
});

describe("indicator parameters", () => {
  it("fall back to the defaults and keep what the user set", () => {
    expect(resolveParams("RSI", {})).toEqual({ period: 14 });
    const params = withIndicatorParam({}, "RSI", "period", 21);
    expect(resolveParams("RSI", params)).toEqual({ period: 21 });
  });

  it("reject nonsense values", () => {
    const params = withIndicatorParam({}, "RSI", "period", -3);
    expect(resolveParams("RSI", params)).toEqual({ period: 14 });
    const p2 = withIndicatorParam({}, "MACD", "fast", 7.6);
    expect(resolveParams("MACD", p2).fast).toBe(8);
  });

  it("draws moving averages for 20, 50 and 200 periods by default; 0 switches one off", () => {
    const sma = INDICATOR_REGISTRY.find((r) => r.type === "SMA")!;
    expect(maPeriods(sma.defaultParams)).toEqual([20, 50, 200]);
    expect(maPeriods({ period1: 10, period2: 0, period3: 30 })).toEqual([10, 30]);
    expect(maPeriods({ period: 9 })).toEqual([9]);
  });
});

describe("awesome oscillator in percent", () => {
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

  it("matches the backend (chartapp.indicators.awesome_oscillator_pct)", () => {
    const c = series();
    const ao = awesomeOscillatorPct(c);
    const at = (i: number) => ao.find((p) => p.time === c[i]!.time)?.value;
    expect(ao[0]!.time).toBe(c[33]!.time);
    expect(at(33)).toBeCloseTo(3.22256183, 6);
    expect(at(40)).toBeCloseTo(11.92816416, 6);
    expect(at(59)).toBeCloseTo(-3.4934292, 6);
  });

  it("is offered below the chart", () => {
    const aop = INDICATOR_REGISTRY.find((r) => r.type === "AOP");
    expect(aop).toMatchObject({ label: "Awesome Oscillator %", pane: "below" });
    expect(aop?.defaultParams).toEqual({ fast: 5, slow: 34 });
  });
});
