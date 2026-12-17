import { lazy, Suspense, useState, useCallback, useEffect, useMemo } from "react";
import { Plus, RefreshCw, Star, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { queryKeys, usePlaceOrder } from "../../services/queries.ts";
import { getAdapter, hasAdapter } from "../../adapter/registry.ts";
import type { SymbolSearchHit } from "../../adapter/types.ts";
import { formatNumber, cn } from "../../lib/utils.ts";
import { toast } from "../../services/toast.ts";
import { safeStorage } from "../../lib/safe-storage.ts";
import { isHyperliquidMode } from "../../hyperliquid/ui/mode.ts";

// The Hyperliquid watchlist (categories, search, windowing, risk badges) is
// loaded on demand so it never reaches the default demo bundle.
const HlWatchlist = lazy(() =>
  import("../../hyperliquid/ui/HlWatchlist.tsx").then((m) => ({ default: m.HlWatchlist })),
);

export interface WatchlistPanelProps {
  symbols: Array<{
    id?: string;
    name: string;
    displayName?: string | null;
    assetClass?: string;
    category?: string;
    isActive?: boolean;
  }>;
  ticks: Record<string, { bid: number; ask: number; timestamp: number }>;
  selectedSymbol: string;
  onSelect: (s: string) => void;
  oneClick?: boolean;
  accountId?: string | null;
  isFeedConnected?: boolean;
}

/** The instrument list: the Hyperliquid variant when that adapter is installed, else the generic one. */
export function WatchlistPanel(props: WatchlistPanelProps) {
  if (isHyperliquidMode()) {
    return (
      <Suspense fallback={null}>
        <HlWatchlist {...props} />
      </Suspense>
    );
  }
  return <GenericWatchlistPanel {...props} />;
}

function GenericWatchlistPanel({
  symbols,
  ticks,
  selectedSymbol,
  onSelect,
  oneClick,
  accountId,
  isFeedConnected = true,
}: WatchlistPanelProps) {
  const [filter, setFilter] = useState("");
  const placeOrder = usePlaceOrder();
  const qc = useQueryClient();
  const source = hasAdapter() ? getAdapter().marketData : null;
  const [search, setSearch] = useState<{ query: string; hits: SymbolSearchHit[] }>({
    query: "",
    hits: [],
  });
  const [busy, setBusy] = useState(false);
  const query = filter.trim();
  // Results only count for the text they were found for.
  const hits = search.query === query && query ? search.hits : [];

  // Sources that can search beyond their list (chartapp) are asked as the user types.
  useEffect(() => {
    if (!source?.searchSymbols || query.length === 0) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      source.searchSymbols!(query)
        .then((found) => {
          if (cancelled) return;
          const fresh = found.filter((h) => !symbols.some((s) => s.name === h.symbol));
          setSearch({ query, hits: fresh });
        })
        .catch(() => {
          if (!cancelled) setSearch({ query, hits: [] });
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, source, symbols]);

  const errorText = (err: unknown) => (err as { message?: string })?.message || "Failed";

  const addSymbol = async (symbol: string) => {
    if (!source?.addSymbol) return;
    try {
      await source.addSymbol(symbol);
      await qc.invalidateQueries({ queryKey: queryKeys.market.symbols });
      setFilter("");
      onSelect(symbol);
      toast.success("Watchlist", `${symbol} added`);
    } catch (err) {
      toast.error("Watchlist", errorText(err));
    }
  };

  const removeSymbol = async (symbol: string) => {
    if (!source?.removeSymbol) return;
    try {
      await source.removeSymbol(symbol);
      await qc.invalidateQueries({ queryKey: queryKeys.market.symbols });
    } catch (err) {
      toast.error("Watchlist", errorText(err));
    }
  };

  const refreshSelected = async () => {
    if (!source?.refreshSymbol || !selectedSymbol) return;
    setBusy(true);
    try {
      await source.refreshSymbol(selectedSymbol);
      await qc.invalidateQueries({ queryKey: ["candles", selectedSymbol] });
      toast.success("Refresh", `${selectedSymbol} updated`);
    } catch (err) {
      toast.error("Refresh", errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const [favorites, setFavorites] = useState<Set<string>>(() => {
    try {
      const saved = safeStorage.getItem("watchlist_favorites");
      return saved ? new Set(JSON.parse(saved)) : new Set<string>();
    } catch {
      return new Set<string>();
    }
  });

  const toggleFavorite = useCallback((name: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      safeStorage.setItem("watchlist_favorites", JSON.stringify([...next]));
      return next;
    });
  }, []);

  const categories = useMemo(() => {
    const cats = new Set(symbols.map((s) => s.category || "Other"));
    return Array.from(cats).sort();
  }, [symbols]);

  const [selectedCat, setSelectedCat] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return symbols
      .filter((s) => {
        if (filter && !s.name.toLowerCase().includes(filter.toLowerCase())) return false;
        if (selectedCat === "★") return favorites.has(s.name);
        if (selectedCat && selectedCat !== "★" && s.category !== selectedCat) return false;
        return s.isActive !== false;
      })
      .sort((a, b) => {
        const aFav = favorites.has(a.name) ? 0 : 1;
        const bFav = favorites.has(b.name) ? 0 : 1;
        if (aFav !== bFav) return aFav - bFav;
        return a.name.localeCompare(b.name);
      });
  }, [symbols, filter, selectedCat, favorites]);

  return (
    <div className="flex flex-col h-full">
      <div className="px-3 py-2 border-b border-border bg-secondary">
        <div className="flex items-center justify-between mb-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Watchlist
          </h3>
          {source?.refreshSymbol && (
            <button
              onClick={refreshSelected}
              disabled={busy}
              title={`Refresh ${selectedSymbol}`}
              aria-label={`Refresh ${selectedSymbol}`}
              className="text-muted-foreground hover:text-foreground disabled:opacity-40"
            >
              <RefreshCw className={cn("h-3 w-3", busy && "animate-spin")} />
            </button>
          )}
        </div>
        <input
          placeholder="Search..."
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-full text-xs"
        />
      </div>
      <div className="flex gap-1 px-2 py-1 border-b border-border overflow-x-auto text-[10px]">
        <button
          onClick={() => setSelectedCat(null)}
          className={cn(
            "px-2 py-0.5 rounded whitespace-nowrap",
            !selectedCat ? "bg-primary text-primary-foreground" : "hover:bg-secondary",
          )}
        >
          All
        </button>
        <button
          onClick={() => setSelectedCat("★")}
          className={cn(
            "px-2 py-0.5 rounded whitespace-nowrap flex items-center gap-0.5",
            selectedCat === "★"
              ? "bg-primary text-primary-foreground"
              : "hover:bg-secondary text-yellow-400",
          )}
        >
          <Star className="h-2.5 w-2.5" fill="currentColor" />
          {favorites.size > 0 && <span className="text-[9px]">{favorites.size}</span>}
        </button>
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setSelectedCat(c)}
            className={cn(
              "px-2 py-0.5 rounded whitespace-nowrap",
              selectedCat === c ? "bg-primary text-primary-foreground" : "hover:bg-secondary",
            )}
          >
            {c}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        {filtered.map((s) => {
          const t = ticks[s.name];
          const isFav = favorites.has(s.name);
          const handleQuickTrade = (side: "BUY" | "SELL") => {
            if (!isFeedConnected) {
              toast.warning("No Data Feed", "Cannot trade while disconnected");
              return;
            }
            if (!accountId) {
              toast.warning("No Account", "Select an account first");
              return;
            }
            placeOrder.mutate(
              {
                accountId,
                symbol: s.name,
                side,
                type: "MARKET",
                quantity: 0.1,
              },
              {
                onSuccess: () => toast.success("Quick Trade", `${side} 0.1 ${s.name}`),
                onError: (err: unknown) =>
                  toast.error("Trade Failed", (err as { message?: string })?.message || "Failed"),
              },
            );
          };
          return (
            <div
              key={s.id || s.name}
              className={cn(
                "w-full flex items-center justify-between px-3 py-1.5 text-xs hover:bg-secondary border-b border-border/30 group",
                s.name === selectedSymbol && "bg-secondary",
              )}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFavorite(s.name);
                }}
                className={cn(
                  "shrink-0 mr-1",
                  isFav ? "text-yellow-400" : "text-muted-foreground/20 hover:text-yellow-400/60",
                )}
              >
                <Star className="h-3 w-3" fill={isFav ? "currentColor" : "none"} />
              </button>
              <button onClick={() => onSelect(s.name)} className="text-left flex-1 min-w-0">
                <div className="font-semibold">{s.name}</div>
                <div className="text-[10px] text-muted-foreground truncate">
                  {source?.searchSymbols && s.displayName ? s.displayName : s.category}
                </div>
              </button>
              {source?.removeSymbol && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void removeSymbol(s.name);
                  }}
                  title={`Remove ${s.name}`}
                  aria-label={`Remove ${s.name}`}
                  className="hidden group-hover:block shrink-0 mr-1 text-muted-foreground hover:text-sell"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
              {t ? (
                <div className="flex items-center gap-1">
                  <div className="text-right font-mono">
                    <div className="text-buy">{formatNumber(t.bid, 5)}</div>
                    <div className="text-sell">{formatNumber(t.ask, 5)}</div>
                  </div>
                  {oneClick && (
                    <div className="hidden group-hover:flex flex-col gap-0.5 ml-1">
                      <button
                        onClick={() => handleQuickTrade("BUY")}
                        className="px-1 py-0.5 text-[8px] rounded bg-buy/20 text-buy hover:bg-buy/30 font-semibold"
                      >
                        B
                      </button>
                      <button
                        onClick={() => handleQuickTrade("SELL")}
                        className="px-1 py-0.5 text-[8px] rounded bg-sell/20 text-sell hover:bg-sell/30 font-semibold"
                      >
                        S
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <span className="text-muted-foreground">--</span>
              )}
            </div>
          );
        })}
        {hits.length > 0 && (
          <div data-testid="symbol-search-hits">
            <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground">
              Add to watchlist
            </div>
            {hits.map((h) => (
              <button
                key={h.symbol}
                onClick={() => void addSymbol(h.symbol)}
                className="w-full flex items-center justify-between px-3 py-1.5 text-xs hover:bg-secondary border-b border-border/30 text-left"
              >
                <div className="min-w-0">
                  <div className="font-semibold">{h.symbol}</div>
                  <div className="text-[10px] text-muted-foreground truncate">
                    {[h.name, h.category, h.exchange].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <Plus className="h-3 w-3 shrink-0 text-muted-foreground" aria-label={`Add ${h.symbol}`} />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
