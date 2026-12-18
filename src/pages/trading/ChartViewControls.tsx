import { useEffect, useRef, useState } from "react";
import { useDismiss } from "../../hooks/useDismiss.ts";
import { useQueryClient } from "@tanstack/react-query";
import { getAdapter, hasAdapter } from "../../adapter/registry.ts";
import type { SymbolSearchHit } from "../../adapter/types.ts";
import { cn } from "../../lib/utils.ts";
import {
  addCompare,
  compareColor,
  removeCompare,
  updateChartView,
  useChartView,
  type ChartView,
} from "../../terminal/chartView.ts";

function Toggle({
  active,
  label,
  title,
  onClick,
}: {
  active: boolean;
  label: string;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={cn(
        "px-2 py-1 rounded-md text-xs font-medium transition-all",
        active
          ? "bg-primary/20 text-primary"
          : "hover:bg-secondary text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

/** Line or candles, log scale, chartapp price options and the comparison menu. */
export function ChartViewControls({ symbol }: { symbol: string }) {
  const view = useChartView();
  const qc = useQueryClient();
  const source = hasAdapter() ? getAdapter().marketData : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useDismiss(rootRef, menuOpen, () => setMenuOpen(false));

  const setPrice = (patch: Pick<Partial<ChartView>, "dividends" | "euro">) => {
    updateChartView(patch);
    source?.setPriceOptions?.(patch);
    void qc.invalidateQueries({ queryKey: ["candles"] });
  };

  const others = view.compare.filter((s) => s !== symbol);

  return (
    <div ref={rootRef} className="hidden md:flex items-center gap-0.5 relative">
      <Toggle
        active={view.style === "line"}
        label={view.style === "line" ? "Line" : "Candles"}
        title="Switch between candles and line"
        onClick={() => updateChartView({ style: view.style === "line" ? "candles" : "line" })}
      />
      <Toggle
        active={view.logScale}
        label="Log"
        title="Logarithmic price scale"
        onClick={() => updateChartView({ logScale: !view.logScale })}
      />
      {source?.setPriceOptions && (
        <>
          <Toggle
            active={view.dividends}
            label="Div"
            title="Adjust prices for dividends"
            onClick={() => setPrice({ dividends: !view.dividends })}
          />
          <Toggle
            active={view.euro}
            label="EUR"
            title="Show prices in euro"
            onClick={() => setPrice({ euro: !view.euro })}
          />
        </>
      )}
      <Toggle
        active={others.length > 0 || menuOpen}
        label={others.length ? `Compare ${others.length}` : "Compare"}
        title="Compare with other symbols"
        onClick={() => setMenuOpen((o) => !o)}
      />
      {others.length > 0 && (
        <div className="flex items-center gap-1 ml-1" data-testid="compare-legend">
          <span className="text-[10px] text-muted-foreground">%</span>
          {others.map((s, i) => (
            <span key={s} className="flex items-center gap-0.5 text-[10px]">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: compareColor(i) }} />
              {s}
            </span>
          ))}
        </div>
      )}
      {menuOpen && <CompareMenu symbol={symbol} onClose={() => setMenuOpen(false)} />}
    </div>
  );
}

function CompareMenu({ symbol, onClose }: { symbol: string; onClose: () => void }) {
  const view = useChartView();
  const source = hasAdapter() ? getAdapter().marketData : null;
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ query: string; hits: SymbolSearchHit[] }>({
    query: "",
    hits: [],
  });
  const query = text.trim();
  const hits = result.query === query && query ? result.hits : [];

  useEffect(() => {
    if (!source || !query) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const search = source.searchSymbols
        ? source.searchSymbols(query)
        : source.getSymbols().then((list) =>
            list
              .filter((s) => s.name.toLowerCase().includes(query.toLowerCase()))
              .map((s) => ({ symbol: s.name, name: s.displayName ?? s.name, category: s.category })),
          );
      search
        .then((found) => {
          if (!cancelled) setResult({ query, hits: found.slice(0, 8) });
        })
        .catch(() => {
          if (!cancelled) setResult({ query, hits: [] });
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, source]);

  const add = (s: string) => {
    if (s.toUpperCase() === symbol.toUpperCase()) return;
    updateChartView({ compare: addCompare(view.compare, s) });
    setText("");
  };

  return (
    <div
      className="absolute top-full left-0 z-50 mt-1 w-72 bg-card border border-border rounded-lg shadow-xl p-2 space-y-1"
      data-testid="compare-menu"
    >
      <div className="flex items-center gap-1">
        <input
          autoFocus
          placeholder="Symbol to compare..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && query) add(query);
            if (e.key === "Escape") onClose();
          }}
          className="flex-1 text-xs"
        />
        <button onClick={onClose} className="text-xs text-muted-foreground hover:text-foreground">
          Close
        </button>
      </div>
      {hits.map((h) => (
        <button
          key={h.symbol}
          onClick={() => add(h.symbol)}
          className="w-full text-left px-2 py-1 rounded text-xs hover:bg-secondary"
        >
          <span className="font-semibold">{h.symbol}</span>{" "}
          <span className="text-muted-foreground">{h.name}</span>
        </button>
      ))}
      {view.compare.length > 0 && (
        <div className="border-t border-border pt-1 space-y-0.5">
          {view.compare.map((s, i) => (
            <div key={s} className="flex items-center gap-2 px-2 text-xs">
              <span className="w-2 h-2 rounded-full" style={{ backgroundColor: compareColor(i) }} />
              <span className="flex-1">{s}</span>
              <button
                aria-label={`Remove ${s} from comparison`}
                onClick={() => updateChartView({ compare: removeCompare(view.compare, s) })}
                className="text-muted-foreground hover:text-sell"
              >
                ×
              </button>
            </div>
          ))}
          <button
            onClick={() => updateChartView({ compare: [] })}
            className="w-full text-left px-2 py-1 text-[10px] text-muted-foreground hover:text-foreground"
          >
            Remove all
          </button>
        </div>
      )}
    </div>
  );
}
