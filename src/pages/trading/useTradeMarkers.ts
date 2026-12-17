import { useEffect, useState } from "react";
import type { SeriesMarker, Time } from "lightweight-charts";
import { getAdapter, hasAdapter } from "../../adapter/registry.ts";
import type { TradeMark } from "../../adapter/types.ts";

const DAY = 86_400;

/**
 * Arrows for the user's own trades: buys point up from below the candle of their day,
 * sells point down from above. On intraday charts the first bar of the day carries the
 * arrow, on weekly or monthly charts the bar that contains the day.
 */
export function buildTradeMarkers(
  trades: readonly TradeMark[],
  barTimes: readonly number[],
): SeriesMarker<Time>[] {
  const out: SeriesMarker<Time>[] = [];
  for (const t of trades) {
    const sameDay = barTimes.find((b) => b >= t.time && b < t.time + DAY);
    let at = sameDay;
    if (at === undefined) {
      for (const b of barTimes) {
        if (b <= t.time) at = b;
        else break;
      }
    }
    if (at === undefined) continue;
    const buy = t.side === "buy";
    out.push({
      time: at as Time,
      position: buy ? "belowBar" : "aboveBar",
      color: buy ? "#2196f3" : "#ff9800",
      shape: buy ? "arrowUp" : "arrowDown",
      text: `${t.quantity} × ${t.price.toFixed(2)} ${t.currency}`.trim(),
    });
  }
  return out.sort((a, b) => (a.time as number) - (b.time as number));
}

/** The user's trades for a symbol, from the source if it keeps them (chartapp). */
export function useTrades(symbol: string): TradeMark[] {
  const [state, setState] = useState<{ symbol: string; trades: TradeMark[] }>({
    symbol: "",
    trades: [],
  });
  useEffect(() => {
    const source = hasAdapter() ? getAdapter().marketData : null;
    if (!source?.getTrades) return;
    let cancelled = false;
    source
      .getTrades(symbol)
      .then((trades) => {
        if (!cancelled) setState({ symbol, trades });
      })
      .catch(() => {
        if (!cancelled) setState({ symbol, trades: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [symbol]);
  return state.symbol === symbol ? state.trades : [];
}
