import { afterEach, describe, expect, it } from "vitest";
import {
  buildTradeArrows,
  forgetSeededTradeArrows,
  markTradeArrowsSeeded,
  seededTradeArrows,
  tradeArrowId,
} from "../pages/trading/tradeArrows";

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;
const bar = (iso: string, low: number, high: number) => ({ time: day(iso), low, high });
const buy = (iso: string, id?: number, quantity = 6, price = 85.1) => ({
  id,
  time: day(iso),
  side: "buy" as const,
  quantity,
  price,
  currency: "EUR",
});

const bars = [
  bar("2026-02-05", 88, 90),
  bar("2026-02-06", 86, 88),
  bar("2026-02-09", 84, 86),
  bar("2026-02-10", 85, 87),
];

afterEach(() => forgetSeededTradeArrows());

describe("trade arrows as drawings", () => {
  it("draws a buy as an arrow from below pointing at the candle's low", () => {
    const [arrow] = buildTradeArrows([buy("2026-02-09", 7)], bars, new Set());
    expect(arrow).toMatchObject({
      id: "trade-7",
      type: "arrow",
      time: day("2026-02-09"),
      time2: day("2026-02-09"),
      price2: 84,
      text: "6 × 85.10 EUR",
    });
    expect(arrow!.price).toBeLessThan(84); // tail below the candle
    expect(84 - arrow!.price).toBeCloseTo(1.5 * 2); // 1.5 × average range
  });

  it("points a sell down at the candle's high", () => {
    const sell = { ...buy("2026-02-09", 8), side: "sell" as const };
    const [arrow] = buildTradeArrows([sell], bars, new Set());
    expect(arrow!.price2).toBe(86);
    expect(arrow!.price).toBeGreaterThan(86);
  });

  it("skips trades already drawn or once drawn and deleted, and days without a bar", () => {
    const trades = [buy("2026-02-09", 1), buy("2026-02-10", 2), buy("2025-01-02", 3)];
    const out = buildTradeArrows(trades, bars, new Set([tradeArrowId(trades[0]!)]));
    expect(out.map((d) => d.id)).toEqual(["trade-2"]);
  });

  it("builds an id from the trade itself when the source has none", () => {
    expect(tradeArrowId(buy("2026-02-09"))).toBe(`trade-${day("2026-02-09")}-buy-6-85.1`);
  });

  it("remembers per symbol which arrows were placed", () => {
    markTradeArrowsSeeded("NOW", ["trade-1", "trade-2"]);
    markTradeArrowsSeeded("NOW", ["trade-3"]);
    expect([...seededTradeArrows("NOW")].sort()).toEqual(["trade-1", "trade-2", "trade-3"]);
    expect(seededTradeArrows("MSFT").size).toBe(0);
  });
});

describe("saving drawings", () => {
  it("keeps every drawing when several are saved at the same time", async () => {
    const { setAdapter, __clearAdapter } = await import("../adapter/registry");
    const { api } = await import("../services/api");
    const store = new Map<string, string>();
    const slow = () => new Promise((r) => setTimeout(r, Math.random() * 5));
    setAdapter({
      name: "test",
      marketData: {} as never,
      storage: {
        get: async (k: string) => {
          await slow();
          return store.get(k) ?? null;
        },
        set: async (k: string, v: string) => {
          await slow();
          store.set(k, v);
        },
        remove: async (k: string) => {
          store.delete(k);
        },
      } as never,
    });
    try {
      const arrows = buildTradeArrows(
        [buy("2026-02-09", 1), buy("2026-02-10", 2), buy("2026-02-06", 3)],
        bars,
        new Set(),
      );
      await Promise.all(arrows.map((d) => api.chartDrawings.save("NOW", "1d", d)));
      expect((await api.chartDrawings.list("NOW")).map((d) => d.id).sort()).toEqual([
        "trade-1",
        "trade-2",
        "trade-3",
      ]);
    } finally {
      __clearAdapter();
    }
  });
});
