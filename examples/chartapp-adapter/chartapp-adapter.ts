import type {
  CandleRequest,
  ConnectionState,
  MarketDataSource,
  MarketEvent,
  OpenChartsAdapter,
  PriceOptions,
  Quote,
  StorageDriver,
  TradeMark,
  SymbolSearchHit,
  Unsubscribe,
} from "../../src/adapter/types.ts";
import type { Candle, Symbol } from "../../src/services/schemas.ts";
import { trackLoading } from "../../src/services/loading.ts";

/**
 * Adapter for the local chartapp backend (Python, FastAPI).
 *
 * The backend serves stocks, ETFs and indices from Yahoo Finance and crypto from Binance,
 * with history since the IPO. The watchlist lives in the backend; the terminal's search box
 * asks the backend for symbols that are not on it yet. Without a trading gateway the terminal
 * runs as a read-only chart.
 *
 * Start the backend with `chartapp serve`, then the app with `VITE_ADAPTER=chartapp`.
 */

/** Timeframes the backend serves; OpenCharts name -> backend interval. */
const INTERVALS: Record<string, string> = {
  "5m": "5m",
  "15m": "15m",
  "1h": "1h",
  "1d": "1d",
  "1w": "1w",
  "1M": "1mo",
  "1y": "1y",
};

export const CHARTAPP_TIMEFRAMES = Object.keys(INTERVALS);

const CATEGORIES: Record<string, string> = {
  stock: "Stocks",
  etf: "ETF",
  index: "Indices",
  crypto: "Crypto",
  fx: "FX",
};

/** Live candles come from the backend's WebSocket in this timeframe (crypto only). */
const LIVE_TIMEFRAME = "5m";

export interface ChartappInstrument {
  symbol: string;
  name: string;
  asset_class: string;
  currency: string;
  exchange: string;
  source: string;
}

export interface ChartappBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
}

export interface BarOptions {
  /** "split" (default) or "split_div" for dividend-adjusted prices. */
  adjust?: "split" | "split_div";
  /** "native" (default) or "EUR". */
  currency?: "native" | "EUR";
}

export interface ChartappOptions extends BarOptions {
  /** Backend address; "" means the same origin as the page. */
  baseUrl?: string;
  /** Injected in tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  /** Injected in tests; defaults to the global WebSocket. */
  webSocketImpl?: typeof WebSocket;
}

// ── Pure helpers (exported for tests) ─────────────────────

/**
 * VITE_CHARTAPP_URL wins. Under the Vite dev server (port 5173) the backend runs on
 * 127.0.0.1:8000; a build served by the backend itself uses the same origin.
 */
export function resolveBaseUrl(envUrl: string | undefined, pagePort: string): string {
  if (envUrl && envUrl.trim()) return envUrl.trim().replace(/\/$/, "");
  return pagePort === "5173" ? "http://127.0.0.1:8000" : "";
}

export function instrumentToSymbol(inst: ChartappInstrument): Symbol {
  const fine = inst.asset_class === "crypto" || inst.asset_class === "fx";
  const tick = fine ? 0.0001 : 0.01;
  return {
    id: inst.symbol,
    name: inst.symbol,
    displayName: inst.name || inst.symbol,
    category: CATEGORIES[inst.asset_class] ?? "Other",
    contractSize: 1,
    tickSize: tick,
    tickValue: tick,
    marginPercent: 100,
    maxLeverage: 1,
    commission: 0,
    swapLong: 0,
    swapShort: 0,
    tradingHoursStart: null,
    tradingHoursEnd: null,
    isActive: true,
  };
}

export function toCandle(bar: ChartappBar): Candle {
  return {
    time: bar.time,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume ?? 0,
  };
}

export function buildBarsUrl(
  base: string,
  request: CandleRequest,
  options: BarOptions = {},
): string | null {
  const interval = INTERVALS[request.timeframe];
  if (!interval) return null;
  const params = new URLSearchParams({ symbol: request.symbol, interval });
  if (request.limit != null) params.set("limit", String(Math.max(1, Math.floor(request.limit))));
  // The backend counts in whole seconds; `fromMs` is inclusive, `toMs` exclusive.
  if (request.fromMs != null) params.set("from", String(Math.ceil(request.fromMs / 1000)));
  if (request.toMs != null) params.set("to", String(Math.ceil(request.toMs / 1000)));
  if (options.adjust) params.set("adjust", options.adjust);
  if (options.currency) params.set("currency", options.currency);
  return `${base || location.origin}/api/bars?${params.toString()}`;
}

function wsUrl(base: string, symbol: string): string {
  const http = base || location.origin;
  const ws = http.replace(/^http/, "ws");
  return `${ws}/api/live/${encodeURIComponent(symbol)}?interval=${LIVE_TIMEFRAME}`;
}

// ── Market data source ────────────────────────────────────

export interface ChartappMarketData extends MarketDataSource {
  searchSymbols(query: string): Promise<SymbolSearchHit[]>;
  addSymbol(symbol: string): Promise<void>;
  removeSymbol(symbol: string): Promise<void>;
  refreshSymbol(symbol: string): Promise<void>;
  setPriceOptions(options: PriceOptions): void;
  getTrades(symbol: string): Promise<TradeMark[]>;
  timeframes: readonly string[];
}

export function createChartappMarketData(options: ChartappOptions = {}): ChartappMarketData {
  const base = options.baseUrl ?? "";
  const doFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const SocketImpl = options.webSocketImpl ?? globalThis.WebSocket;
  const barOptions: BarOptions = { adjust: options.adjust, currency: options.currency };

  const handlers = new Set<(event: MarketEvent) => void>();
  const stateListeners = new Set<(state: ConnectionState) => void>();
  const sockets = new Map<string, WebSocket>();
  const categories = new Map<string, string>();
  let state: ConnectionState = "disconnected";

  const setState = (next: ConnectionState) => {
    if (state === next) return;
    state = next;
    for (const listener of [...stateListeners]) listener(next);
  };

  const emit = (event: MarketEvent) => {
    for (const handler of [...handlers]) {
      try {
        handler(event);
      } catch (err) {
        console.error("[chartapp] subscriber threw", err);
      }
    }
  };

  const call = <T>(path: string, init?: RequestInit): Promise<T> =>
    trackLoading(callOnce<T>(path, init));

  const callOnce = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const response = await doFetch(`${base || location.origin}${path}`, init);
    if (!response.ok) {
      let detail = `${response.status} ${response.statusText}`;
      try {
        const body = (await response.json()) as { detail?: unknown };
        if (typeof body.detail === "string") detail = body.detail;
      } catch {
        // keep the status line
      }
      throw new Error(detail);
    }
    return (await response.json()) as T;
  };

  const json = (method: string, body?: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const openLive = (symbol: string) => {
    if (sockets.has(symbol)) return;
    const socket = new SocketImpl(wsUrl(base, symbol));
    sockets.set(symbol, socket);
    socket.onmessage = (message: MessageEvent) => {
      try {
        const bar = JSON.parse(String(message.data)) as ChartappBar;
        if (!Number.isFinite(bar.close)) return;
        const timestamp = bar.time * 1000;
        emit({ type: "tick", symbol, bid: bar.close, ask: bar.close, timestamp });
        emit({
          type: "candle",
          symbol,
          timeframe: LIVE_TIMEFRAME,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume ?? 0,
          timestamp,
        });
      } catch {
        // A malformed frame is not worth tearing the stream down for.
      }
    };
    socket.onclose = () => {
      if (sockets.get(symbol) === socket) sockets.delete(symbol);
    };
  };

  const closeLive = (symbol: string) => {
    const socket = sockets.get(symbol);
    sockets.delete(symbol);
    socket?.close();
  };

  return {
    timeframes: CHARTAPP_TIMEFRAMES,

    setPriceOptions: (o: PriceOptions) => {
      if (o.dividends !== undefined) barOptions.adjust = o.dividends ? "split_div" : "split";
      if (o.euro !== undefined) barOptions.currency = o.euro ? "EUR" : "native";
    },

    getSymbols: async () => {
      const items = await call<ChartappInstrument[]>("/api/watchlist");
      for (const i of items) categories.set(i.symbol, i.asset_class);
      return items.map(instrumentToSymbol);
    },

    getCandles: async (request: CandleRequest): Promise<Candle[]> => {
      const url = buildBarsUrl(base, request, barOptions);
      if (!url) return [];
      const path = url.slice(url.indexOf("/api/"));
      const body = await call<{ bars: ChartappBar[] }>(path);
      return body.bars.map(toCandle);
    },

    getQuote: async (symbol: string): Promise<Quote | null> => {
      const body = await call<{ bars: ChartappBar[] }>(
        `/api/bars?${new URLSearchParams({ symbol, interval: "1d", limit: "1" })}`,
      );
      const last = body.bars.at(-1);
      return last
        ? { symbol, bid: last.close, ask: last.close, timestamp: last.time * 1000 }
        : null;
    },

    getTrades: async (symbol: string) => {
      const rows = await call<
        Array<{
          id?: number;
          time: number;
          side: string;
          quantity: number;
          price: number;
          currency: string;
        }>
      >(`/api/trades?${new URLSearchParams({ symbol })}`);
      return rows.map((r) => ({
        ...(typeof r.id === "number" ? { id: r.id } : {}),
        time: r.time,
        side: r.side === "sell" ? "sell" : "buy",
        quantity: r.quantity,
        price: r.price,
        currency: r.currency,
      }));
    },

    searchSymbols: async (query: string) => {
      const items = await call<ChartappInstrument[]>(
        `/api/instruments/search?${new URLSearchParams({ q: query })}`,
      );
      return items.map((i) => ({
        symbol: i.symbol,
        name: i.name,
        category: CATEGORIES[i.asset_class] ?? "Other",
        exchange: i.exchange,
      }));
    },

    addSymbol: async (symbol: string) => {
      await call("/api/watchlist", json("POST", { symbol }));
    },

    removeSymbol: async (symbol: string) => {
      await call(`/api/watchlist/${encodeURIComponent(symbol)}`, json("DELETE"));
    },

    refreshSymbol: async (symbol: string) => {
      await call(`/api/refresh?${new URLSearchParams({ symbol })}`, json("POST"));
    },

    subscribe: (handler: (event: MarketEvent) => void): Unsubscribe => {
      handlers.add(handler);
      return () => {
        handlers.delete(handler);
      };
    },

    setSymbolInterest: (symbols: string[]) => {
      const wanted = new Set(symbols.filter((s) => categories.get(s) === "crypto"));
      for (const s of [...sockets.keys()]) if (!wanted.has(s)) closeLive(s);
      for (const s of wanted) openLive(s);
    },

    connect: async () => {
      setState("connecting");
      try {
        await call("/api/health");
        setState("connected");
      } catch {
        setState("disconnected");
      }
    },

    disconnect: () => {
      for (const s of [...sockets.keys()]) closeLive(s);
      setState("disconnected");
    },

    getConnectionState: () => state,

    onConnectionChange: (listener) => {
      stateListeners.add(listener);
      listener(state);
      return () => {
        stateListeners.delete(listener);
      };
    },
  };
}

/**
 * Drawings, chart templates and journal entries live in the backend's database, so they
 * survive a cleared browser cache and are the same in every browser on this computer.
 */
export function createChartappStorage(options: ChartappOptions = {}): StorageDriver {
  const base = options.baseUrl ?? "";
  const doFetch = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const url = (key: string) => `${base || location.origin}/api/storage/${encodeURIComponent(key)}`;
  const send = async (key: string, init?: RequestInit): Promise<string | null> => {
    const response = await doFetch(url(key), init);
    if (!response.ok) throw new Error(`storage ${response.status} ${response.statusText}`);
    const body = (await response.json()) as { value?: unknown };
    return typeof body.value === "string" ? body.value : null;
  };
  const json = (method: string, body?: unknown): RequestInit => ({
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return {
    get: (key) => send(key),
    set: async (key, value) => {
      await send(key, json("PUT", { value }));
    },
    remove: async (key) => {
      await send(key, json("DELETE"));
    },
  };
}

/** Read-only adapter: market data and storage from the chartapp backend, no trading. */
export function createChartappAdapter(options: ChartappOptions = {}): OpenChartsAdapter {
  return {
    name: "chartapp",
    marketData: createChartappMarketData(options),
    storage: createChartappStorage(options),
  };
}
