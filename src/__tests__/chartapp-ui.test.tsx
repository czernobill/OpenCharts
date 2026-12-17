import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { __clearAdapter, setAdapter } from "../adapter/registry";
import type { MarketDataSource } from "../adapter/types";
import { WatchlistPanel } from "../pages/trading/WatchlistPanel";
import { visibleTimeframes } from "../pages/trading/constants";

function install(extra: Partial<MarketDataSource>) {
  const marketData: MarketDataSource = {
    getSymbols: async () => [],
    getCandles: async () => [],
    subscribe: () => () => {},
    ...extra,
  };
  setAdapter({ name: "test", marketData });
  return marketData;
}

function renderPanel(onSelect = vi.fn()) {
  const qc = new QueryClient();
  render(
    <QueryClientProvider client={qc}>
      <WatchlistPanel
        symbols={[{ id: "BTCUSDT", name: "BTCUSDT", displayName: "BTC/USDT", category: "Crypto" }]}
        ticks={{}}
        selectedSymbol="BTCUSDT"
        onSelect={onSelect}
      />
    </QueryClientProvider>,
  );
  return { onSelect };
}

afterEach(() => {
  __clearAdapter();
  vi.useRealTimers();
});

describe("watchlist with a searchable source", () => {
  it("offers backend hits that are not listed yet and adds the chosen one", async () => {
    const addSymbol = vi.fn(async () => {});
    const searchSymbols = vi.fn(async () => [
      { symbol: "AAPL", name: "Apple Inc.", category: "Stocks", exchange: "NMS" },
      { symbol: "BTCUSDT", name: "BTC/USDT", category: "Crypto" },
    ]);
    install({ searchSymbols, addSymbol });
    const { onSelect } = renderPanel();
    fireEvent.change(screen.getByPlaceholderText("Search..."), { target: { value: "apple" } });
    const hits = await screen.findByTestId("symbol-search-hits", {}, { timeout: 2000 });
    expect(searchSymbols).toHaveBeenCalledWith("apple");
    expect(hits.textContent).toContain("AAPL");
    expect(hits.textContent).not.toContain("BTCUSDT");
    await act(async () => {
      fireEvent.click(screen.getByText("AAPL"));
    });
    expect(addSymbol).toHaveBeenCalledWith("AAPL");
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith("AAPL"));
  });

  it("refreshes and removes through the source", async () => {
    const refreshSymbol = vi.fn(async () => {});
    const removeSymbol = vi.fn(async () => {});
    install({ refreshSymbol, removeSymbol, searchSymbols: async () => [] });
    renderPanel();
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Refresh BTCUSDT"));
    });
    expect(refreshSymbol).toHaveBeenCalledWith("BTCUSDT");
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Remove BTCUSDT"));
    });
    expect(removeSymbol).toHaveBeenCalledWith("BTCUSDT");
    expect(screen.getByText("BTC/USDT")).toBeTruthy();
  });

  it("shows no extra controls for sources without these abilities", () => {
    install({});
    renderPanel();
    expect(screen.queryByLabelText("Refresh BTCUSDT")).toBeNull();
    expect(screen.queryByLabelText("Remove BTCUSDT")).toBeNull();
  });
});

describe("timeframe buttons", () => {
  it("shows what the source declares, else the classic set without calendar frames", () => {
    expect(visibleTimeframes(["5m", "15m", "1h", "1d", "1w", "1M", "1y"])).toEqual([
      "5m", "15m", "1h", "1d", "1w", "1M", "1y",
    ]);
    expect(visibleTimeframes()).toEqual(["1m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"]);
  });
});
