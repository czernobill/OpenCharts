import { describe, expect, it } from "vitest";
import { formatIndicatorValue, indicatorLabel } from "../pages/trading/useIndicators";

describe("indicator legend", () => {
  it("names every indicator line and skips helper lines", () => {
    expect(indicatorLabel("SMA-0", "SMA 20")).toBe("SMA 20");
    expect(indicatorLabel("EMA-1", "EMA 50")).toBe("EMA 50");
    expect(indicatorLabel("RSI")).toBe("RSI");
    expect(indicatorLabel("RSI-70")).toBeNull();
    expect(indicatorLabel("RSI-30")).toBeNull();
    expect(indicatorLabel("MACD-line")).toBe("MACD");
    expect(indicatorLabel("MACD-signal")).toBe("Signal");
    expect(indicatorLabel("MACD-hist")).toBe("Hist");
    expect(indicatorLabel("SSTOCH-K")).toBe("Slow %K");
    expect(indicatorLabel("AOP")).toBe("AO %");
    expect(indicatorLabel("BOLL-upper")).toBe("BB upper");
  });

  it("formats values by size", () => {
    expect(formatIndicatorValue(6912.345, "SMA 20")).toBe("6,912.35");
    expect(formatIndicatorValue(0.012345, "MACD")).toBe("0.01235");
    expect(formatIndicatorValue(-3.49343, "AO %")).toBe("-3.49 %");
    expect(formatIndicatorValue(NaN, "RSI")).toBe("–");
  });
});
