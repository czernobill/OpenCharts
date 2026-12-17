/** Visible time ranges: preset buttons (1D … MAX) and a custom from/to by calendar dates. */

export const RANGE_PRESETS = ["1D", "1W", "1M", "6M", "1Y", "YTD", "3Y", "5Y", "10Y", "MAX"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

/** `at` makes every click distinct, so pressing the same button again re-applies it. */
export type RangeSelection =
  | { preset: RangePreset; at: number }
  | { from: string; to: string; at: number };

const DAY = 86_400;
let stamp = 0;

/** A new value for `at` on every click. */
export function nextRangeStamp(): number {
  stamp += 1;
  return stamp;
}
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isoToSec(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`) / 1000;
}

function monthsBack(sec: number, months: number): number {
  const d = new Date(sec * 1000);
  d.setUTCMonth(d.getUTCMonth() - months);
  return Math.floor(d.getTime() / 1000);
}

export function parseRange(value: unknown): RangeSelection | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const at = typeof v.at === "number" ? v.at : 0;
  if (typeof v.preset === "string" && (RANGE_PRESETS as readonly string[]).includes(v.preset)) {
    return { preset: v.preset as RangePreset, at };
  }
  if (typeof v.from === "string" && typeof v.to === "string" && ISO_DAY.test(v.from) && ISO_DAY.test(v.to)) {
    return { from: v.from, to: v.to, at };
  }
  return null;
}

/**
 * Seconds to show, counted back from the last bar (so a weekend or a closed market still
 * shows a full range). "fit" means the whole history; null means nothing to apply.
 */
export function computeRange(
  sel: RangeSelection | null,
  firstTime: number,
  lastTime: number,
): { from: number; to: number } | "fit" | null {
  if (!sel) return null;
  if ("from" in sel) {
    const from = isoToSec(sel.from);
    const to = isoToSec(sel.to) + DAY - 1;
    return Number.isFinite(from) && Number.isFinite(to) && from < to ? { from, to } : null;
  }
  const to = lastTime;
  let from: number;
  switch (sel.preset) {
    case "MAX":
      return "fit";
    case "1D":
      from = to - DAY;
      break;
    case "1W":
      from = to - 7 * DAY;
      break;
    case "1M":
      from = monthsBack(to, 1);
      break;
    case "6M":
      from = monthsBack(to, 6);
      break;
    case "1Y":
      from = monthsBack(to, 12);
      break;
    case "YTD":
      from = Date.UTC(new Date(to * 1000).getUTCFullYear(), 0, 1) / 1000;
      break;
    case "3Y":
      from = monthsBack(to, 36);
      break;
    case "5Y":
      from = monthsBack(to, 60);
      break;
    case "10Y":
      from = monthsBack(to, 120);
      break;
  }
  return { from: Math.max(from, firstTime), to };
}

const INTRADAY = new Set(["5m", "15m", "1h"]);

/**
 * A timeframe that has bars for the range. 5 and 15 minutes exist only for the current
 * trading day and 1 hour for about two years, so longer ranges move to daily bars; a single
 * day or week needs intraday bars to show anything.
 */
export function timeframeForPreset(preset: RangePreset, current: string): string {
  switch (preset) {
    case "1D":
      return INTRADAY.has(current) ? current : "5m";
    case "1W":
      return "1h";
    case "1M":
      return current === "1h" || current === "1d" ? current : "1d";
    case "6M":
    case "1Y":
    case "YTD":
      return current === "1d" || current === "1w" ? current : "1d";
    default:
      return INTRADAY.has(current) ? "1d" : current;
  }
}
