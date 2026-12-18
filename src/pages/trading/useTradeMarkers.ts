import { useEffect, useState } from "react";
import { getAdapter, hasAdapter } from "../../adapter/registry.ts";
import type { TradeMark } from "../../adapter/types.ts";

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
