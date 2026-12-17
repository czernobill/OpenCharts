import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { computeRange, RANGE_PRESETS, timeframeForPreset } from "../terminal/range";
import { DEFAULT_VIEW, getChartView, parseView, updateChartView } from "../terminal/chartView";
import { RangeBar } from "../pages/trading/RangeBar";

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;
const FIRST = day("1927-12-30");
const LAST = day("2026-12-17");

afterEach(() => updateChartView(DEFAULT_VIEW));

describe("range presets", () => {
  it("are the ten buttons asked for", () => {
    expect(RANGE_PRESETS).toEqual(["1D", "1W", "1M", "6M", "1Y", "YTD", "3Y", "5Y", "10Y", "MAX"]);
  });

  it("count back from the last bar, by the calendar", () => {
    const span = (p: (typeof RANGE_PRESETS)[number]) => {
      const r = computeRange({ preset: p, at: 1 }, FIRST, LAST);
      if (r === "fit" || r === null) throw new Error("expected a range");
      return [new Date(r.from * 1000).toISOString().slice(0, 10), r.to >= LAST];
    };
    expect(span("1D")).toEqual(["2026-12-16", true]);
    expect(span("1W")).toEqual(["2026-12-10", true]);
    expect(span("1M")).toEqual(["2026-11-17", true]);
    expect(span("6M")).toEqual(["2026-06-17", true]);
    expect(span("1Y")).toEqual(["2025-12-17", true]);
    expect(span("YTD")).toEqual(["2026-01-01", true]);
    expect(span("3Y")).toEqual(["2023-12-17", true]);
    expect(span("5Y")).toEqual(["2021-12-17", true]);
    expect(span("10Y")).toEqual(["2016-12-17", true]);
    expect(computeRange({ preset: "MAX", at: 1 }, FIRST, LAST)).toBe("fit");
  });

  it("uses a custom from/to by whole days and rejects reversed dates", () => {
    expect(computeRange({ from: "1987-10-01", to: "1987-10-31", at: 1 }, FIRST, LAST)).toEqual({
      from: day("1987-10-01"),
      to: day("1987-10-31") + 86_399,
    });
    expect(computeRange({ from: "2020-02-01", to: "2020-01-01", at: 1 }, FIRST, LAST)).toBeNull();
    expect(computeRange(null, FIRST, LAST)).toBeNull();
  });

  it("switches to a timeframe that has bars for the range", () => {
    expect(timeframeForPreset("1D", "1d")).toBe("5m");
    expect(timeframeForPreset("1D", "15m")).toBe("15m");
    expect(timeframeForPreset("1W", "1d")).toBe("1h");
    expect(timeframeForPreset("1W", "5m")).toBe("1h");
    expect(timeframeForPreset("1M", "1y")).toBe("1d");
    expect(timeframeForPreset("1Y", "5m")).toBe("1d");
    expect(timeframeForPreset("5Y", "1h")).toBe("1d");
    expect(timeframeForPreset("MAX", "1w")).toBe("1w");
    expect(timeframeForPreset("1Y", "1d")).toBe("1d");
  });

  it("is kept in the chart view", () => {
    updateChartView({ range: { preset: "5Y", at: 3 } });
    expect(parseView(JSON.stringify(getChartView())).range).toEqual({ preset: "5Y", at: 3 });
    expect(parseView(JSON.stringify({ range: { preset: "7Y" } })).range).toBeNull();
  });
});

describe("range bar", () => {
  it("selects a preset and adjusts the timeframe when needed", () => {
    const onTf = vi.fn();
    render(<RangeBar timeframe="1d" onTimeframeChange={onTf} />);
    fireEvent.click(screen.getByRole("button", { name: "1D" }));
    expect(getChartView().range).toMatchObject({ preset: "1D" });
    expect(onTf).toHaveBeenCalledWith("5m");
    fireEvent.click(screen.getByRole("button", { name: "5Y" }));
    expect(getChartView().range).toMatchObject({ preset: "5Y" });
    expect(onTf).toHaveBeenCalledTimes(1);
  });

  it("applies a custom range once both dates are set", () => {
    render(<RangeBar timeframe="1d" onTimeframeChange={() => {}} />);
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2008-01-01" } });
    expect(getChartView().range).toBeNull();
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2009-12-31" } });
    expect(getChartView().range).toMatchObject({ from: "2008-01-01", to: "2009-12-31" });
  });
});
