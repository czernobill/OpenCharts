import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PriceScaleMode } from "lightweight-charts";
import { __clearAdapter, setAdapter } from "../adapter/registry";
import type { MarketDataSource } from "../adapter/types";
import { ChartViewControls } from "../pages/trading/ChartViewControls";
import { IndicatorParamsEditor } from "../pages/trading/IndicatorParamsEditor";
import { priceScaleMode, toLinePoints } from "../pages/trading/useChartStyle";
import { DEFAULT_VIEW, getChartView, updateChartView } from "../terminal/chartView";

function install(extra: Partial<MarketDataSource> = {}) {
  setAdapter({
    name: "test",
    marketData: {
      getSymbols: async () => [],
      getCandles: async () => [],
      subscribe: () => () => {},
      ...extra,
    },
  });
}

function renderWith(node: React.ReactNode) {
  const qc = new QueryClient();
  const invalidate = vi.spyOn(qc, "invalidateQueries");
  render(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
  return { invalidate };
}

afterEach(() => {
  __clearAdapter();
  updateChartView(DEFAULT_VIEW);
});

describe("chart view controls", () => {
  it("toggles line and log scale", () => {
    install();
    renderWith(<ChartViewControls symbol="AAPL" />);
    fireEvent.click(screen.getByLabelText("Switch between candles and line"));
    fireEvent.click(screen.getByLabelText("Logarithmic price scale"));
    expect(getChartView()).toMatchObject({ style: "line", logScale: true });
    expect(screen.queryByLabelText("Show prices in euro")).toBeNull();
  });

  it("switches price options at the source and reloads candles", () => {
    const setPriceOptions = vi.fn();
    install({ setPriceOptions });
    const { invalidate } = renderWith(<ChartViewControls symbol="AAPL" />);
    fireEvent.click(screen.getByLabelText("Show prices in euro"));
    fireEvent.click(screen.getByLabelText("Adjust prices for dividends"));
    expect(setPriceOptions).toHaveBeenCalledWith({ euro: true });
    expect(setPriceOptions).toHaveBeenCalledWith({ dividends: true });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["candles"] });
    expect(getChartView()).toMatchObject({ euro: true, dividends: true });
  });

  it("adds comparison symbols from the search and shows them in the legend", async () => {
    install({
      searchSymbols: async () => [{ symbol: "^GSPC", name: "S&P 500", category: "Indices" }],
    });
    renderWith(<ChartViewControls symbol="AAPL" />);
    fireEvent.click(screen.getByLabelText("Compare with other symbols"));
    fireEvent.change(screen.getByPlaceholderText("Symbol to compare..."), {
      target: { value: "s&p" },
    });
    const hit = await screen.findByText("^GSPC", {}, { timeout: 2000 });
    await act(async () => {
      fireEvent.click(hit);
    });
    expect(getChartView().compare).toEqual(["^GSPC"]);
    expect(screen.getByTestId("compare-legend").textContent).toContain("^GSPC");
    fireEvent.click(screen.getByLabelText("Remove ^GSPC from comparison"));
    expect(getChartView().compare).toEqual([]);
  });
});

describe("indicator parameter editor", () => {
  it("stores changed periods", () => {
    renderWith(<IndicatorParamsEditor type="SMA" />);
    fireEvent.change(screen.getByLabelText("SMA Period 3"), { target: { value: "100" } });
    expect(getChartView().indicatorParams.SMA).toEqual({ period3: 100 });
    expect((screen.getByLabelText("SMA Period 1") as HTMLInputElement).value).toBe("20");
  });
});

describe("chart style helpers", () => {
  it("picks percent for comparisons, else log or linear", () => {
    expect(priceScaleMode({ logScale: false, compare: [] })).toBe(PriceScaleMode.Normal);
    expect(priceScaleMode({ logScale: true, compare: [] })).toBe(PriceScaleMode.Logarithmic);
    expect(priceScaleMode({ logScale: true, compare: ["X"] })).toBe(PriceScaleMode.Percentage);
  });

  it("turns candles into sorted, unique line points, also before 1970", () => {
    const pts = toLinePoints([
      { time: 20, close: 2 },
      { time: -100, close: 1 },
      { time: 20, close: 3 },
      { time: NaN, close: 4 },
    ]);
    expect(pts).toEqual([
      { time: -100, value: 1 },
      { time: 20, value: 2 },
    ]);
  });
});
