import { describe, expect, it, vi } from "vitest";
import {
  buildBarsUrl,
  createChartappAdapter,
  createChartappMarketData,
  instrumentToSymbol,
  resolveBaseUrl,
  toCandle,
  CHARTAPP_TIMEFRAMES,
  type ChartappInstrument,
} from "../../examples/chartapp-adapter/chartapp-adapter";
import type { MarketEvent } from "../adapter/types";

const BASE = "http://127.0.0.1:8000";

const AAPL: ChartappInstrument = {
  symbol: "AAPL",
  name: "Apple Inc.",
  asset_class: "stock",
  currency: "USD",
  exchange: "NMS",
  source: "yahoo",
};
const BTC: ChartappInstrument = {
  symbol: "BTCUSDT",
  name: "BTC/USDT",
  asset_class: "crypto",
  currency: "USD",
  exchange: "BINANCE",
  source: "binance",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Minimal fetch fake: routes by path, records every call. */
function fakeFetch(routes: Record<string, (url: URL, init?: RequestInit) => Response>) {
  const calls: Array<{ url: URL; init?: RequestInit }> = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const key = `${init?.method ?? "GET"} ${url.pathname}`;
    const handler = routes[key];
    if (!handler) return jsonResponse({ detail: `no route ${key}` }, 404);
    return handler(url, init);
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

describe("pure helpers", () => {
  it("maps backend instruments to OpenCharts symbols", () => {
    const s = instrumentToSymbol(AAPL);
    expect(s).toMatchObject({ id: "AAPL", name: "AAPL", displayName: "Apple Inc.", category: "Stocks" });
    expect(instrumentToSymbol(BTC).category).toBe("Crypto");
    expect(instrumentToSymbol({ ...AAPL, asset_class: "index" }).category).toBe("Indices");
  });

  it("turns missing volume into zero, as the chart needs a number", () => {
    expect(toCandle({ time: 1, open: 1, high: 2, low: 0.5, close: 1.5, volume: null })).toEqual({
      time: 1,
      open: 1,
      high: 2,
      low: 0.5,
      close: 1.5,
      volume: 0,
    });
  });

  it("builds bar URLs with seconds, an exclusive end and the chosen options", () => {
    const url = buildBarsUrl(BASE, {
      symbol: "SAP.DE",
      timeframe: "1M",
      limit: 300,
      fromMs: 1_700_000_000_500,
      toMs: 1_700_086_400_000,
    }, { adjust: "split_div", currency: "EUR" });
    const u = new URL(url!);
    expect(u.pathname).toBe("/api/bars");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      symbol: "SAP.DE",
      interval: "1mo",
      limit: "300",
      from: "1700000001",
      to: "1700086400",
      adjust: "split_div",
      currency: "EUR",
    });
  });

  it("refuses timeframes the backend cannot serve", () => {
    expect(buildBarsUrl(BASE, { symbol: "AAPL", timeframe: "1m" })).toBeNull();
    expect(buildBarsUrl(BASE, { symbol: "AAPL", timeframe: "4h" })).toBeNull();
    expect(CHARTAPP_TIMEFRAMES).toEqual(["5m", "15m", "1h", "1d", "1w", "1M", "1y"]);
  });

  it("picks the backend address", () => {
    expect(resolveBaseUrl("http://x:9", "5173")).toBe("http://x:9");
    expect(resolveBaseUrl(undefined, "5173")).toBe("http://127.0.0.1:8000");
    expect(resolveBaseUrl(undefined, "8000")).toBe("");
    expect(resolveBaseUrl("http://x:9/", "")).toBe("http://x:9");
  });
});

describe("market data source", () => {
  it("lists the watchlist as symbols", async () => {
    const f = fakeFetch({ "GET /api/watchlist": () => jsonResponse([AAPL, BTC]) });
    const md = createChartappMarketData({ baseUrl: BASE, fetchImpl: f.impl });
    const symbols = await md.getSymbols();
    expect(symbols.map((s) => s.name)).toEqual(["AAPL", "BTCUSDT"]);
  });

  it("loads candles oldest first", async () => {
    const f = fakeFetch({
      "GET /api/bars": () =>
        jsonResponse({
          symbol: "AAPL",
          interval: "1d",
          currency: "USD",
          name: "Apple",
          bars: [
            { time: 10, open: 1, high: 2, low: 1, close: 2, volume: 5 },
            { time: 20, open: 2, high: 3, low: 2, close: 3, volume: null },
          ],
        }),
    });
    const md = createChartappMarketData({ baseUrl: BASE, fetchImpl: f.impl });
    const candles = await md.getCandles({ symbol: "AAPL", timeframe: "1d" });
    expect(candles.map((c) => c.time)).toEqual([10, 20]);
    expect(candles[1]!.volume).toBe(0);
    expect(await md.getCandles({ symbol: "AAPL", timeframe: "30m" })).toEqual([]);
    expect(f.calls).toHaveLength(1);
  });

  it("reports backend errors with the backend's message", async () => {
    const f = fakeFetch({
      "GET /api/bars": () => jsonResponse({ detail: "Symbol nicht gefunden: NOPE" }, 404),
    });
    const md = createChartappMarketData({ baseUrl: BASE, fetchImpl: f.impl });
    await expect(md.getCandles({ symbol: "NOPE", timeframe: "1d" })).rejects.toThrow(
      "Symbol nicht gefunden: NOPE",
    );
  });

  it("searches, adds, removes and refreshes symbols through the backend", async () => {
    const f = fakeFetch({
      "GET /api/instruments/search": (url) => {
        expect(url.searchParams.get("q")).toBe("apple");
        return jsonResponse([AAPL]);
      },
      "POST /api/watchlist": () => jsonResponse(AAPL),
      "DELETE /api/watchlist/AAPL": () => jsonResponse([]),
      "POST /api/refresh": () => jsonResponse({ fetched: { AAPL: 1 }, errors: {} }),
    });
    const md = createChartappMarketData({ baseUrl: BASE, fetchImpl: f.impl });
    const hits = await md.searchSymbols!("apple");
    expect(hits).toEqual([{ symbol: "AAPL", name: "Apple Inc.", category: "Stocks", exchange: "NMS" }]);
    await md.addSymbol!("AAPL");
    expect(JSON.parse(String(f.calls[1]!.init!.body))).toEqual({ symbol: "AAPL" });
    await md.removeSymbol!("AAPL");
    await md.refreshSymbol!("AAPL");
    expect(f.calls[3]!.url.searchParams.get("symbol")).toBe("AAPL");
    expect(md.timeframes).toEqual(CHARTAPP_TIMEFRAMES);
  });

  it("switches dividend adjustment and euro for later requests", async () => {
    const f = fakeFetch({ "GET /api/bars": () => jsonResponse({ bars: [] }) });
    const md = createChartappMarketData({ baseUrl: BASE, fetchImpl: f.impl });
    await md.getCandles({ symbol: "AAPL", timeframe: "1d" });
    md.setPriceOptions({ dividends: true, euro: true });
    await md.getCandles({ symbol: "AAPL", timeframe: "1d" });
    md.setPriceOptions({ euro: false });
    await md.getCandles({ symbol: "AAPL", timeframe: "1d" });
    const opts = f.calls.map((c) => [c.url.searchParams.get("adjust"), c.url.searchParams.get("currency")]);
    expect(opts).toEqual([
      [null, null],
      ["split_div", "EUR"],
      ["split_div", "native"],
    ]);
  });

  it("loads the user's trades of a symbol", async () => {
    const f = fakeFetch({
      "GET /api/trades": (url) => {
        expect(url.searchParams.get("symbol")).toBe("NOW");
        return jsonResponse([
          { id: 1, symbol: "NOW", day: "2026-02-09", side: "buy", quantity: 6, price: 85.1,
            currency: "EUR", fees: 0, time: 1770595200 },
        ]);
      },
    });
    const md = createChartappMarketData({ baseUrl: BASE, fetchImpl: f.impl });
    expect(await md.getTrades("NOW")).toEqual([
      { id: 1, time: 1770595200, side: "buy", quantity: 6, price: 85.1, currency: "EUR" },
    ]);
  });

  it("gives a quote from the last bar", async () => {
    const f = fakeFetch({
      "GET /api/bars": () =>
        jsonResponse({ bars: [{ time: 10, open: 1, high: 2, low: 1, close: 1.5, volume: 1 }] }),
    });
    const md = createChartappMarketData({ baseUrl: BASE, fetchImpl: f.impl });
    expect(await md.getQuote!("AAPL")).toMatchObject({ symbol: "AAPL", bid: 1.5, ask: 1.5 });
  });

  it("tracks the connection with the health endpoint", async () => {
    const ok = fakeFetch({ "GET /api/health": () => jsonResponse({ status: "ok" }) });
    const md = createChartappMarketData({ baseUrl: BASE, fetchImpl: ok.impl });
    const states: string[] = [];
    md.onConnectionChange!((s) => states.push(s));
    await md.connect!();
    expect(md.getConnectionState!()).toBe("connected");
    const down = createChartappMarketData({
      baseUrl: BASE,
      fetchImpl: (async () => {
        throw new TypeError("Failed to fetch");
      }) as unknown as typeof fetch,
    });
    await down.connect!();
    expect(down.getConnectionState!()).toBe("disconnected");
    expect(states).toEqual(["disconnected", "connecting", "connected"]);
  });
});

class FakeSocket {
  static instances: FakeSocket[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onclose: (() => void) | null = null;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }
  close() {
    this.closed = true;
  }
  push(data: unknown) {
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent);
  }
}

describe("live crypto prices", () => {
  it("opens one socket per crypto symbol of interest and emits ticks and candles", async () => {
    FakeSocket.instances = [];
    const f = fakeFetch({ "GET /api/watchlist": () => jsonResponse([AAPL, BTC]) });
    const md = createChartappMarketData({
      baseUrl: BASE,
      fetchImpl: f.impl,
      webSocketImpl: FakeSocket as unknown as typeof WebSocket,
    });
    await md.getSymbols();
    const events: MarketEvent[] = [];
    md.subscribe((e) => events.push(e));
    md.setSymbolInterest!(["AAPL", "BTCUSDT"]);
    expect(FakeSocket.instances.map((s) => s.url)).toEqual([
      "ws://127.0.0.1:8000/api/live/BTCUSDT?interval=5m",
    ]);
    FakeSocket.instances[0]!.push({ time: 300, open: 1, high: 3, low: 1, close: 2, volume: 4 });
    expect(events).toEqual([
      { type: "tick", symbol: "BTCUSDT", bid: 2, ask: 2, timestamp: 300_000 },
      {
        type: "candle",
        symbol: "BTCUSDT",
        timeframe: "5m",
        open: 1,
        high: 3,
        low: 1,
        close: 2,
        volume: 4,
        timestamp: 300_000,
      },
    ]);
    md.setSymbolInterest!([]);
    expect(FakeSocket.instances[0]!.closed).toBe(true);
    md.disconnect!();
  });
});

describe("adapter", () => {
  it("is read-only: market data without trading", () => {
    const adapter = createChartappAdapter({ baseUrl: BASE });
    expect(adapter.name).toBe("chartapp");
    expect(adapter.trading).toBeUndefined();
  });

  it("keeps drawings and templates in the backend", async () => {
    const store = new Map<string, string>();
    const key = (url: URL) => decodeURIComponent(url.pathname.replace("/api/storage/", ""));
    const f = fakeFetch({
      "GET /api/storage/oc_drawings_%5EGSPC": (url) =>
        jsonResponse({ value: store.get(key(url)) ?? null }),
      "PUT /api/storage/oc_drawings_%5EGSPC": (url, init) => {
        const body = JSON.parse(String(init!.body)) as { value: string };
        store.set(key(url), body.value);
        return jsonResponse(body);
      },
      "DELETE /api/storage/oc_drawings_%5EGSPC": (url) => {
        store.delete(key(url));
        return jsonResponse({ value: null });
      },
    });
    const { storage } = createChartappAdapter({ baseUrl: BASE, fetchImpl: f.impl });
    expect(storage).toBeDefined();
    expect(await storage!.get("oc_drawings_^GSPC")).toBeNull();
    await storage!.set("oc_drawings_^GSPC", '[{"id":"line"}]');
    expect(store.get("oc_drawings_^GSPC")).toBe('[{"id":"line"}]');
    expect(await storage!.get("oc_drawings_^GSPC")).toBe('[{"id":"line"}]');
    await storage!.remove("oc_drawings_^GSPC");
    expect(await storage!.get("oc_drawings_^GSPC")).toBeNull();
  });
});
