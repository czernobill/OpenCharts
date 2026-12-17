import { useEffect, useRef, useState } from "react";
import type {
  IChartApi,
  ISeriesApi,
  CandlestickData,
  MouseEventParams,
  Time,
} from "lightweight-charts";
import { LineStyle } from "lightweight-charts";
import {
  sma,
  ema,
  rsi,
  macd,
  bollingerBands,
  atr,
  stochastic,
  slowStochastic,
  awesomeOscillator,
  awesomeOscillatorPct,
  maPeriods,
  vwap,
  INDICATOR_REGISTRY,
  type IndicatorType,
} from "../../lib/indicators.ts";
import { toIndicatorCandles } from "./utils.ts";
import { CHART_COLORS } from "./constants.ts";
import { resolveParams, type IndicatorParams } from "../../terminal/chartView.ts";

/** Colors of the 2nd and 3rd moving average (the 1st uses the indicator's own color). */
const MA_EXTRA_COLORS = ["#26c6da", "#ef5350"];

/** Price-scale id of each indicator drawn below the price chart. */
const BELOW_SCALES: Partial<Record<IndicatorType, string>> = {
  RSI: "rsi",
  MACD: "macd",
  ATR: "atr",
  STOCH: "stoch",
  SSTOCH: "sstoch",
  AO: "ao",
  AOP: "aop",
};

export interface PaneLayout {
  price: { top: number; bottom: number };
  volume: { top: number; bottom: number };
  below: Record<string, { top: number; bottom: number }>;
}

/**
 * Stack indicators that live below the chart in their own bands at the bottom, so they no
 * longer draw over the candles. Price and volume move up to make room.
 */
export function belowPaneLayout(types: readonly IndicatorType[]): PaneLayout {
  const scales = [...new Set(types.map((t) => BELOW_SCALES[t]).filter((s): s is string => !!s))];
  const n = scales.length;
  if (n === 0) {
    return { price: { top: 0.06, bottom: 0.18 }, volume: { top: 0.85, bottom: 0 }, below: {} };
  }
  const band = Math.min(0.2, 0.55 / n);
  const used = n * band;
  const below: PaneLayout["below"] = {};
  scales.forEach((id, k) => {
    const fromBottom = n - 1 - k;
    below[id] = { top: 1 - (fromBottom + 1) * band + 0.02, bottom: fromBottom * band };
  });
  return {
    price: { top: 0.06, bottom: used + 0.12 },
    volume: { top: 1 - used - 0.1, bottom: used },
    below,
  };
}

const KEY_LABELS: Record<string, string | null> = {
  RSI: "RSI",
  "RSI-70": null,
  "RSI-30": null,
  "MACD-line": "MACD",
  "MACD-signal": "Signal",
  "MACD-hist": "Hist",
  "BOLL-upper": "BB upper",
  "BOLL-mid": "BB mid",
  "BOLL-lower": "BB lower",
  ATR: "ATR",
  "STOCH-K": "%K",
  "STOCH-D": "%D",
  "SSTOCH-K": "Slow %K",
  "SSTOCH-D": "Slow %D",
  AO: "AO",
  AOP: "AO %",
  VWAP: "VWAP",
};

/** Legend name of an indicator line; null for helper lines such as RSI 70/30. */
export function indicatorLabel(key: string, title?: string): string | null {
  if (title) return title;
  return key in KEY_LABELS ? KEY_LABELS[key]! : key;
}

export function formatIndicatorValue(value: number, label: string): string {
  if (!Number.isFinite(value)) return "–";
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 2 : abs >= 1 ? 2 : 4;
  const text =
    abs > 0 && abs < 1
      ? value.toPrecision(digits)
      : value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return label.endsWith("%") ? `${text} %` : text;
}

export interface IndicatorReading {
  key: string;
  label: string;
  color: string;
  value: string;
}

export function useIndicators(
  chartRef: React.RefObject<IChartApi | null>,
  candleSeriesRef: React.RefObject<ISeriesApi<"Candlestick"> | null>,
  chartData: CandlestickData<Time>[],
  activeIndicators: IndicatorType[],
  isDark: boolean,
  params: IndicatorParams = {},
): IndicatorReading[] {
  const indicatorSeriesRef = useRef<Map<string, ISeriesApi<"Line"> | ISeriesApi<"Histogram">>>(
    new Map(),
  );
  const colors = isDark ? CHART_COLORS.dark : CHART_COLORS.light;
  const [readings, setReadings] = useState<IndicatorReading[]>([]);
  const subRef = useRef<{
    chart: IChartApi;
    handler: (param: MouseEventParams<Time>) => void;
  } | null>(null);

  useEffect(() => {
    if (!chartRef.current || !candleSeriesRef.current || chartData.length === 0) return;

    const chart = chartRef.current;
    const indCandles = toIndicatorCandles(chartData);

    // Remove old indicator series
    for (const [_key, series] of indicatorSeriesRef.current) {
      try {
        chart.removeSeries(series);
      } catch {
        /* already removed */
      }
    }
    indicatorSeriesRef.current.clear();

    for (const type of activeIndicators) {
      const config = INDICATOR_REGISTRY.find((r) => r.type === type);
      if (!config) continue;
      const p = resolveParams(type, params);

      switch (type) {
        case "SMA":
        case "EMA": {
          // One line per period (20, 50, 200 by default); a period of 0 is switched off.
          maPeriods(p).forEach((period, i) => {
            const data = type === "SMA" ? sma(indCandles, period) : ema(indCandles, period);
            const s = chart.addLineSeries({
              color: i === 0 ? config.color : MA_EXTRA_COLORS[(i - 1) % MA_EXTRA_COLORS.length],
              lineWidth: 1,
              priceScaleId: "right",
              title: `${type} ${period}`,
              lastValueVisible: false,
              priceLineVisible: false,
            });
            s.setData(data.map((pt) => ({ time: pt.time as Time, value: pt.value })));
            indicatorSeriesRef.current.set(`${type}-${i}`, s);
          });
          break;
        }
        case "RSI": {
          const data = rsi(indCandles, p.period);
          const s = chart.addLineSeries({ color: config.color, lineWidth: 1, priceScaleId: "rsi" });
          s.setData(data.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("RSI", s);
          const refHigh = chart.addLineSeries({
            color: "#555",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            priceScaleId: "rsi",
          });
          refHigh.setData(data.map((p) => ({ time: p.time as Time, value: 70 })));
          indicatorSeriesRef.current.set("RSI-70", refHigh);
          const refLow = chart.addLineSeries({
            color: "#555",
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            priceScaleId: "rsi",
          });
          refLow.setData(data.map((p) => ({ time: p.time as Time, value: 30 })));
          indicatorSeriesRef.current.set("RSI-30", refLow);
          break;
        }
        case "MACD": {
          const data = macd(
            indCandles,
            p.fast,
            p.slow,
            p.signal,
          );
          const mLine = chart.addLineSeries({
            color: "#2196f3",
            lineWidth: 1,
            priceScaleId: "macd",
          });
          mLine.setData(data.macd.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("MACD-line", mLine);
          const sLine = chart.addLineSeries({
            color: "#ff9800",
            lineWidth: 1,
            priceScaleId: "macd",
          });
          sLine.setData(data.signal.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("MACD-signal", sLine);
          const histo = chart.addHistogramSeries({ priceScaleId: "macd" });
          histo.setData(
            data.histogram.map((p) => ({
              time: p.time as Time,
              value: p.value,
              color: p.value >= 0 ? colors.up + "99" : colors.down + "99",
            })),
          );
          indicatorSeriesRef.current.set("MACD-hist", histo);
          break;
        }
        case "BOLL": {
          const data = bollingerBands(
            indCandles,
            p.period,
            p.stdDev,
          );
          const upper = chart.addLineSeries({
            color: config.color + "80",
            lineWidth: 1,
            priceScaleId: "right",
          });
          upper.setData(data.upper.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("BOLL-upper", upper);
          const mid = chart.addLineSeries({
            color: config.color,
            lineWidth: 1,
            priceScaleId: "right",
          });
          mid.setData(data.middle.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("BOLL-mid", mid);
          const lower = chart.addLineSeries({
            color: config.color + "80",
            lineWidth: 1,
            priceScaleId: "right",
          });
          lower.setData(data.lower.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("BOLL-lower", lower);
          break;
        }
        case "ATR": {
          const data = atr(indCandles, p.period);
          const s = chart.addLineSeries({ color: config.color, lineWidth: 1, priceScaleId: "atr" });
          s.setData(data.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("ATR", s);
          break;
        }
        case "STOCH": {
          const data = stochastic(
            indCandles,
            p.kPeriod,
            p.dPeriod,
          );
          const kLine = chart.addLineSeries({
            color: "#ab47bc",
            lineWidth: 1,
            priceScaleId: "stoch",
          });
          kLine.setData(data.k.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("STOCH-K", kLine);
          const dLine = chart.addLineSeries({
            color: "#ff7043",
            lineWidth: 1,
            priceScaleId: "stoch",
          });
          dLine.setData(data.d.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("STOCH-D", dLine);
          break;
        }
        case "SSTOCH": {
          const data = slowStochastic(
            indCandles,
            p.kPeriod,
            p.smooth,
            p.dPeriod,
          );
          const kLine = chart.addLineSeries({ color: "#7e57c2", lineWidth: 1, priceScaleId: "sstoch" });
          kLine.setData(data.k.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("SSTOCH-K", kLine);
          const dLine = chart.addLineSeries({ color: "#ff7043", lineWidth: 1, priceScaleId: "sstoch" });
          dLine.setData(data.d.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("SSTOCH-D", dLine);
          break;
        }
        case "AO": {
          const data = awesomeOscillator(
            indCandles,
            p.fast,
            p.slow,
          );
          const histo = chart.addHistogramSeries({ priceScaleId: "ao" });
          histo.setData(
            data.map((p, i) => ({
              time: p.time as Time,
              value: p.value,
              // Grün, wenn der Balken steigt, sonst rot (übliche AO-Darstellung).
              color: i > 0 && p.value < data[i - 1]!.value ? colors.down + "cc" : colors.up + "cc",
            })),
          );
          indicatorSeriesRef.current.set("AO", histo);
          break;
        }
        case "AOP": {
          const data = awesomeOscillatorPct(indCandles, p.fast, p.slow);
          const histo = chart.addHistogramSeries({
            priceScaleId: "aop",
            priceFormat: { type: "custom", formatter: (v: number) => `${v.toFixed(2)} %` },
          });
          histo.setData(
            data.map((pt, i) => ({
              time: pt.time as Time,
              value: pt.value,
              color: i > 0 && pt.value < data[i - 1]!.value ? colors.down + "cc" : colors.up + "cc",
            })),
          );
          indicatorSeriesRef.current.set("AOP", histo);
          break;
        }
        case "VWAP": {
          const data = vwap(indCandles);
          const s = chart.addLineSeries({
            color: config.color,
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            priceScaleId: "right",
          });
          s.setData(data.map((p) => ({ time: p.time as Time, value: p.value })));
          indicatorSeriesRef.current.set("VWAP", s);
          break;
        }
      }
    }
    const layout = belowPaneLayout(activeIndicators);
    chart.priceScale("right").applyOptions({ scaleMargins: layout.price });
    chart.priceScale("volume").applyOptions({ scaleMargins: layout.volume });
    for (const [id, margins] of Object.entries(layout.below)) {
      chart.priceScale(id).applyOptions({ scaleMargins: margins });
    }
    setReadings(readAt(indicatorSeriesRef.current, undefined));

    // Values under the crosshair; the latest values when the mouse leaves the chart.
    // One subscription per chart instance (the chart is rebuilt with its data).
    if (subRef.current?.chart !== chart) {
      const old = subRef.current;
      if (old) {
        try {
          old.chart.unsubscribeCrosshairMove(old.handler);
        } catch {
          /* chart already gone */
        }
      }
      const handler = (param: MouseEventParams<Time>) => {
        setReadings(readAt(indicatorSeriesRef.current, param.time ? param : undefined));
      };
      chart.subscribeCrosshairMove(handler);
      subRef.current = { chart, handler };
    }
    // chartRef/candleSeriesRef are stable refs; colors derived from isDark dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndicators, chartData, isDark, params]);

  useEffect(
    () => () => {
      const sub = subRef.current;
      if (!sub) return;
      try {
        sub.chart.unsubscribeCrosshairMove(sub.handler);
      } catch {
        /* chart already gone */
      }
    },
    [],
  );

  return readings;
}

type IndicatorSeries = ISeriesApi<"Line"> | ISeriesApi<"Histogram">;

function readAt(
  series: Map<string, IndicatorSeries>,
  param: MouseEventParams<Time> | undefined,
): IndicatorReading[] {
  const out: IndicatorReading[] = [];
  for (const [key, s] of series) {
    const options = s.options() as { title?: string; color?: string };
    const label = indicatorLabel(key, options.title);
    if (label === null) continue;
    const point = (param ? param.seriesData.get(s) : s.data().at(-1)) as
      | { value?: number; color?: string }
      | undefined;
    if (point?.value === undefined) continue;
    out.push({
      key,
      label,
      color: point.color ?? options.color ?? "#888",
      value: formatIndicatorValue(point.value, label),
    });
  }
  return out;
}
