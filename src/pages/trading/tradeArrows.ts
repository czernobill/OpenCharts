import { useEffect } from "react";
import type { TradeMark } from "../../adapter/types.ts";
import { safeStorage } from "../../lib/safe-storage.ts";
import type { DrawingLine } from "./constants.ts";

/**
 * The user's trades become ordinary arrow drawings: a buy points up at the low of the
 * day's candle, a sell down at its high, labelled "6 × 85.10 EUR". Each trade is placed
 * once; afterwards the arrow is a drawing like any other (move, restyle, delete), and a
 * deleted arrow does not come back.
 */

const DAY = 86_400;
const KEY = "oc_trade_arrows";
const BUY_COLOR = "#2196f3";
const SELL_COLOR = "#ff9800";
/** Arrow length in multiples of the average candle range around the trade. */
const LENGTH = 1.5;

export interface ArrowBar {
  time: number;
  low: number;
  high: number;
}

/** A raw candle (time in seconds or ms) as the high/low the arrows need, time in seconds. */
export function toArrowBar(c: { time: number; low: number; high: number }): ArrowBar {
  const t = Math.abs(c.time) < 1_000_000_000_000 ? c.time : Math.floor(c.time / 1000);
  return { time: t, low: Number(c.low), high: Number(c.high) };
}

export function tradeArrowId(t: TradeMark): string {
  return t.id != null ? `trade-${t.id}` : `trade-${t.time}-${t.side}-${t.quantity}-${t.price}`;
}

/** Arrows for trades not placed before; `bars` are daily bars sorted by time (seconds). */
export function buildTradeArrows(
  trades: readonly TradeMark[],
  bars: readonly ArrowBar[],
  placed: ReadonlySet<string>,
): DrawingLine[] {
  const out: DrawingLine[] = [];
  for (const t of trades) {
    const id = tradeArrowId(t);
    if (placed.has(id)) continue;
    const i = bars.findIndex((b) => b.time >= t.time && b.time < t.time + DAY);
    if (i < 0) continue;
    const b = bars[i]!;
    const around = bars.slice(Math.max(0, i - 5), i + 5);
    const range = around.reduce((s, x) => s + (x.high - x.low), 0) / around.length || b.low * 0.02;
    const buy = t.side === "buy";
    const tip = buy ? b.low : b.high;
    const tail = buy ? Math.max(tip - LENGTH * range, tip * 0.5) : tip + LENGTH * range;
    out.push({
      id,
      type: "arrow",
      time: b.time,
      time2: b.time,
      price: tail,
      price2: tip,
      color: buy ? BUY_COLOR : SELL_COLOR,
      width: 2,
      text: `${t.quantity} × ${t.price.toFixed(2)} ${t.currency}`.trim(),
      fontSize: 11,
    });
  }
  return out;
}

function readSeeded(): Record<string, string[]> {
  try {
    const d = JSON.parse(safeStorage.getItem(KEY) ?? "{}") as unknown;
    return d && typeof d === "object" ? (d as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}

export function seededTradeArrows(symbol: string): Set<string> {
  const list = readSeeded()[symbol];
  return new Set(Array.isArray(list) ? list : []);
}

export function markTradeArrowsSeeded(symbol: string, ids: readonly string[]): void {
  const all = readSeeded();
  all[symbol] = [...new Set([...(all[symbol] ?? []), ...ids])];
  safeStorage.setItem(KEY, JSON.stringify(all));
}

/** Tests only: forget which arrows were placed. */
export function forgetSeededTradeArrows(): void {
  safeStorage.removeItem(KEY);
}

/**
 * Places arrows for new trades once the symbol's drawings and daily bars are loaded.
 * `bars` must belong to `symbol` (not a placeholder from the previous chart).
 */
export function useTradeArrows(opts: {
  symbol: string;
  timeframe: string;
  trades: readonly TradeMark[];
  bars: readonly ArrowBar[] | null;
  drawings: readonly DrawingLine[];
  drawingsReady: boolean;
  seed: (list: DrawingLine[]) => void;
}): void {
  const { symbol, timeframe, trades, bars, drawings, drawingsReady, seed } = opts;
  useEffect(() => {
    if (!drawingsReady || timeframe !== "1d" || !bars?.length || trades.length === 0) return;
    const placed = seededTradeArrows(symbol);
    for (const d of drawings) placed.add(d.id);
    const fresh = buildTradeArrows(trades, bars, placed);
    if (fresh.length === 0) return;
    markTradeArrowsSeeded(
      symbol,
      fresh.map((d) => d.id),
    );
    seed(fresh);
  }, [symbol, timeframe, trades, bars, drawings, drawingsReady, seed]);
}
