import { useEffect } from "react";
import type { CandlestickData, IChartApi, Time } from "lightweight-charts";
import { computeRange, type RangeSelection } from "../../terminal/range.ts";

/**
 * Applies the chosen time range when it is picked, when the symbol or timeframe changes,
 * and when older history arrives; panning and zooming afterwards stay free.
 */
export function useVisibleRange(
  chartRef: React.RefObject<IChartApi | null>,
  chartData: CandlestickData<Time>[],
  symbol: string,
  timeframe: string,
  range: RangeSelection | null,
): void {
  const first = chartData.length ? (chartData[0]!.time as number) : null;
  const last = chartData.length ? (chartData[chartData.length - 1]!.time as number) : null;
  // Only the newest bar's day matters; live ticks inside the day must not re-apply.
  const lastDay = last === null ? null : Math.floor(last / 86_400);

  useEffect(() => {
    if (first === null || last === null) return;
    const frame = requestAnimationFrame(() => {
      const chart = chartRef.current;
      if (!chart) return;
      const r = computeRange(range, first, last);
      try {
        if (r === "fit") chart.timeScale().fitContent();
        else if (r) chart.timeScale().setVisibleRange({ from: r.from as Time, to: r.to as Time });
      } catch {
        /* range outside the loaded data: keep the current view */
      }
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, symbol, timeframe, first, lastDay]);
}
