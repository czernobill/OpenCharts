import { useSyncExternalStore } from "react";
import { INDICATOR_REGISTRY, type IndicatorType } from "../lib/indicators.ts";
import { safeStorage } from "../lib/safe-storage.ts";
import { parseRange, type RangeSelection } from "./range.ts";

/**
 * How the chart is drawn: candles or a line, linear or logarithmic price scale, which
 * symbols are compared, the chartapp price options and the indicator parameters.
 * Kept in the browser so the chart looks the same after a reload.
 */

export type ChartStyle = "candles" | "line";
export type IndicatorParams = Partial<Record<IndicatorType, Record<string, number>>>;

export interface ChartView {
  style: ChartStyle;
  logScale: boolean;
  /** chartapp: also adjust prices for dividends. */
  dividends: boolean;
  /** chartapp: convert prices to euro. */
  euro: boolean;
  /** Symbols drawn on top of the main chart, in percent from the first visible bar. */
  compare: string[];
  indicatorParams: IndicatorParams;
  /** Visible time range: a preset button or a custom from/to; null = free scrolling. */
  range: RangeSelection | null;
  /** All indicators switched off at once (the eye); the selection itself stays. */
  indicatorsHidden: boolean;
}

export const DEFAULT_VIEW: ChartView = {
  style: "candles",
  logScale: false,
  dividends: false,
  euro: false,
  compare: [],
  indicatorParams: {},
  range: null,
  indicatorsHidden: false,
};

export const MAX_COMPARE = 8;
const KEY = "oc_chart_view";
const COMPARE_COLORS = ["#ff9800", "#2196f3", "#e91e63", "#4caf50", "#9c27b0", "#00bcd4", "#cddc39", "#795548"];

export function compareColor(index: number): string {
  return COMPARE_COLORS[index % COMPARE_COLORS.length]!;
}

export function parseView(raw: string | null): ChartView {
  if (!raw) return { ...DEFAULT_VIEW };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ...DEFAULT_VIEW };
  }
  if (!data || typeof data !== "object") return { ...DEFAULT_VIEW };
  const d = data as Record<string, unknown>;
  const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const params =
    d.indicatorParams && typeof d.indicatorParams === "object"
      ? (d.indicatorParams as IndicatorParams)
      : {};
  return {
    style: d.style === "line" ? "line" : "candles",
    logScale: bool(d.logScale, false),
    dividends: bool(d.dividends, false),
    euro: bool(d.euro, false),
    compare: Array.isArray(d.compare)
      ? d.compare.filter((s): s is string => typeof s === "string").slice(0, MAX_COMPARE)
      : [],
    indicatorParams: params,
    range: parseRange(d.range),
    indicatorsHidden: bool(d.indicatorsHidden, false),
  };
}

export function readChartView(): ChartView {
  return parseView(safeStorage.getItem(KEY));
}

let current: ChartView = readChartView();
const listeners = new Set<() => void>();

export function getChartView(): ChartView {
  return current;
}

export function updateChartView(patch: Partial<ChartView>): void {
  current = { ...current, ...patch };
  safeStorage.setItem(KEY, JSON.stringify(current));
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useChartView(): ChartView {
  return useSyncExternalStore(subscribe, getChartView, getChartView);
}

/** The indicators to draw: none while the eye is closed. */
export function visibleIndicators<T>(active: readonly T[], hidden: boolean): T[] {
  return hidden ? [] : [...active];
}

// ── Comparisons ───────────────────────────────────────────

export function addCompare(list: readonly string[], symbol: string): string[] {
  const s = symbol.trim().toUpperCase();
  if (!s || list.includes(s) || list.length >= MAX_COMPARE) return [...list];
  return [...list, s];
}

export function removeCompare(list: readonly string[], symbol: string): string[] {
  return list.filter((s) => s !== symbol);
}

// ── Indicator parameters ──────────────────────────────────

export function withIndicatorParam(
  params: IndicatorParams,
  type: IndicatorType,
  key: string,
  value: number,
): IndicatorParams {
  return { ...params, [type]: { ...(params[type] ?? {}), [key]: value } };
}

/** Defaults overlaid with the user's values; only whole numbers of at least 0 count. */
export function resolveParams(type: IndicatorType, params: IndicatorParams): Record<string, number> {
  const config = INDICATOR_REGISTRY.find((r) => r.type === type);
  const out: Record<string, number> = { ...(config?.defaultParams ?? {}) };
  for (const [key, value] of Object.entries(params[type] ?? {})) {
    if (!(key in out) || typeof value !== "number" || !Number.isFinite(value) || value < 0) continue;
    out[key] = Math.round(value);
  }
  return out;
}
