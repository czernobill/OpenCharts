import { useCallback, useEffect, useRef, useState } from "react";
import type { CandlestickData, IChartApi, ISeriesApi, Time } from "lightweight-charts";
import { PriceScaleMode } from "lightweight-charts";
import { getAdapter, hasAdapter } from "../../adapter/registry.ts";
import type { Candle } from "../../services/schemas.ts";
import { compareColor, type ChartView } from "../../terminal/chartView.ts";

/** Price-scale mode: comparisons need percent, otherwise log or linear as chosen. */
export function priceScaleMode(view: Pick<ChartView, "logScale" | "compare">): PriceScaleMode {
  if (view.compare.length > 0) return PriceScaleMode.Percentage;
  return view.logScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal;
}

/** Closing prices of candles as line points, oldest first, one per time. */
export function toLinePoints(candles: readonly { time: number; close: number }[]) {
  const seen = new Set<number>();
  return [...candles]
    .filter((c) => Number.isFinite(c.time) && Number.isFinite(c.close))
    .sort((a, b) => a.time - b.time)
    .filter((c) => (seen.has(c.time) ? false : (seen.add(c.time), true)))
    .map((c) => ({ time: c.time as Time, value: c.close }));
}

/**
 * Line instead of candles, logarithmic scale and comparison symbols. Comparisons share the
 * right price scale in percent mode, so every line starts at 0 % on the first visible bar.
 */
export function useChartStyle(
  chartRef: React.RefObject<IChartApi | null>,
  candleSeriesRef: React.RefObject<ISeriesApi<"Candlestick"> | null>,
  chartData: CandlestickData<Time>[],
  symbol: string,
  timeframe: string,
  view: ChartView,
): void {
  const lineRef = useRef<ISeriesApi<"Line"> | null>(null);
  const compareRef = useRef(new Map<string, ISeriesApi<"Line">>());
  const [compareData, setCompareData] = useState<Record<string, Candle[]>>({});
  const priceKey = `${view.dividends}:${view.euro}`;
  const ownerRef = useRef<IChartApi | null>(null);

  // A new chart instance (e.g. after a remount) owns none of our old series.
  const own = useCallback((chart: IChartApi) => {
    if (ownerRef.current !== chart) {
      ownerRef.current = chart;
      lineRef.current = null;
      compareRef.current.clear();
    }
  }, []);

  // Main series: candles or a line of closing prices.
  useEffect(() => {
    const chart = chartRef.current;
    const candles = candleSeriesRef.current;
    if (!chart || !candles) return;
    own(chart);
    const line = view.style === "line";
    candles.applyOptions({ visible: !line });
    if (line) {
      if (!lineRef.current) {
        lineRef.current = chart.addLineSeries({
          color: "#2962ff",
          lineWidth: 2,
          priceScaleId: "right",
          title: symbol,
        });
      }
      lineRef.current.applyOptions({ title: view.compare.length ? symbol : "" });
      lineRef.current.setData(toLinePoints(chartData as { time: number; close: number }[]));
    } else if (lineRef.current) {
      try {
        chart.removeSeries(lineRef.current);
      } catch {
        /* chart already gone */
      }
      lineRef.current = null;
    }
  }, [chartRef, candleSeriesRef, chartData, view.style, view.compare.length, symbol, own]);

  // Linear, logarithmic or percent.
  useEffect(() => {
    chartRef.current?.priceScale("right").applyOptions({ mode: priceScaleMode(view) });
  }, [chartRef, view, chartData]);

  // Load the comparison symbols in the same timeframe.
  useEffect(() => {
    if (!hasAdapter() || view.compare.length === 0) return;
    const source = getAdapter().marketData;
    let cancelled = false;
    const limit = Math.max(chartData.length, 300);
    Promise.all(
      view.compare.map((s) =>
        source
          .getCandles({ symbol: s, timeframe, limit })
          .then((c): [string, Candle[]] => [s, c])
          .catch((): [string, Candle[]] => [s, []]),
      ),
    ).then((pairs) => {
      if (!cancelled) setCompareData(Object.fromEntries(pairs));
    });
    return () => {
      cancelled = true;
    };
    // chartData.length only sizes the request; refetch on symbol, timeframe and options.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.compare, timeframe, priceKey, symbol]);

  // Draw them, one colour each; remove the ones taken off the list.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    own(chart);
    const series = compareRef.current;
    const wanted = view.compare.filter((s) => s !== symbol);
    for (const [s, line] of [...series]) {
      if (!wanted.includes(s)) {
        try {
          chart.removeSeries(line);
        } catch {
          /* chart already gone */
        }
        series.delete(s);
      }
    }
    wanted.forEach((s, i) => {
      let line = series.get(s);
      if (!line) {
        line = chart.addLineSeries({
          color: compareColor(i),
          lineWidth: 2,
          priceScaleId: "right",
          title: s,
          priceLineVisible: false,
        });
        series.set(s, line);
      }
      line.applyOptions({ color: compareColor(i) });
      line.setData(toLinePoints(compareData[s] ?? []));
    });
  }, [chartRef, view.compare, compareData, symbol, own]);
}
