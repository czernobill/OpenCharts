import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CrosshairHighlightPaneRenderer } from "../lib/chart-plugins/highlight-bar-crosshair/highlight-bar-crosshair";
import { IndicatorsEyeButton } from "../pages/trading/IndicatorsEyeButton";
import { DEFAULT_VIEW, getChartView, parseView, updateChartView, visibleIndicators } from "../terminal/chartView";

function draw(data: { x: number; y: number; visible: boolean; yVisible: boolean; barSpacing: number }) {
  const rects: number[][] = [];
  const target = {
    useBitmapCoordinateSpace: (fn: (scope: unknown) => void) =>
      fn({
        context: { fillStyle: "", fillRect: (...r: number[]) => rects.push(r) },
        horizontalPixelRatio: 1,
        verticalPixelRatio: 1,
        bitmapSize: { width: 800, height: 600 },
      }),
  };
  new CrosshairHighlightPaneRenderer({ color: "rgba(0,0,0,0.1)", ...data }).draw(target as never);
  return rects;
}

describe("crosshair highlight", () => {
  it("draws a vertical band and a horizontal band through the cursor", () => {
    const rects = draw({ x: 100, y: 250, visible: true, yVisible: true, barSpacing: 7 });
    expect(rects).toHaveLength(2);
    const [v, h] = rects;
    expect(v![1]).toBe(0);
    expect(v![3]).toBe(600); // full height
    expect(h![0]).toBe(0);
    expect(h![2]).toBe(800); // full width
    expect(h![1]! <= 250 && h![1]! + h![3]! >= 250).toBe(true);
    expect(h![3]).toBe(v![2]); // as thick as the vertical band
  });

  it("draws nothing outside the chart and no horizontal band without a price", () => {
    expect(draw({ x: 0, y: 0, visible: false, yVisible: false, barSpacing: 7 })).toHaveLength(0);
    expect(draw({ x: 100, y: 0, visible: true, yVisible: false, barSpacing: 7 })).toHaveLength(1);
  });
});

afterEach(() => updateChartView(DEFAULT_VIEW));

describe("hide all indicators", () => {
  it("keeps the selection but draws none while hidden", () => {
    expect(visibleIndicators(["SMA", "MACD"], false)).toEqual(["SMA", "MACD"]);
    expect(visibleIndicators(["SMA", "MACD"], true)).toEqual([]);
    expect(parseView(JSON.stringify({ indicatorsHidden: true })).indicatorsHidden).toBe(true);
    expect(DEFAULT_VIEW.indicatorsHidden).toBe(false);
  });

  it("switches between an open and a crossed-out eye", () => {
    render(<IndicatorsEyeButton activeCount={2} />);
    const button = screen.getByRole("button", { name: "Hide all indicators" });
    expect(button.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(button);
    expect(getChartView().indicatorsHidden).toBe(true);
    const again = screen.getByRole("button", { name: "Show all indicators" });
    expect(again.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(again);
    expect(getChartView().indicatorsHidden).toBe(false);
  });

  it("is disabled without active indicators", () => {
    render(<IndicatorsEyeButton activeCount={0} />);
    expect((screen.getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });
});
