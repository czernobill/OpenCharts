import { cn } from "../../lib/utils.ts";
import { updateChartView, useChartView } from "../../terminal/chartView.ts";
import {
  nextRangeStamp,
  RANGE_PRESETS,
  timeframeForPreset,
  type RangePreset,
} from "../../terminal/range.ts";
import { useState } from "react";
import type { Timeframe } from "./constants.ts";

/** Range buttons (1D … MAX) and a from/to date picker under the chart. */
export function RangeBar({
  timeframe,
  onTimeframeChange,
}: {
  timeframe: string;
  onTimeframeChange: (tf: Timeframe) => void;
}) {
  const view = useChartView();
  const active = view.range && "preset" in view.range ? view.range.preset : null;
  const custom = view.range && "from" in view.range ? view.range : null;
  const [from, setFrom] = useState(custom?.from ?? "");
  const [to, setTo] = useState(custom?.to ?? "");

  const choose = (preset: RangePreset) => {
    const tf = timeframeForPreset(preset, timeframe);
    if (tf !== timeframe) onTimeframeChange(tf as Timeframe);
    updateChartView({ range: { preset, at: nextRangeStamp() } });
  };

  const setDates = (nextFrom: string, nextTo: string) => {
    setFrom(nextFrom);
    setTo(nextTo);
    if (nextFrom && nextTo && nextFrom < nextTo) {
      updateChartView({ range: { from: nextFrom, to: nextTo, at: nextRangeStamp() } });
    }
  };

  return (
    <div
      className="flex flex-wrap items-center gap-1 px-2 py-1 border-t border-border bg-card text-xs"
      data-testid="range-bar"
    >
      {RANGE_PRESETS.map((p) => (
        <button
          key={p}
          onClick={() => choose(p)}
          aria-pressed={active === p}
          className={cn(
            "px-2 py-0.5 rounded font-medium",
            active === p
              ? "bg-primary/20 text-primary"
              : "text-muted-foreground hover:bg-secondary hover:text-foreground",
          )}
        >
          {p}
        </button>
      ))}
      <div className="h-4 border-l border-border mx-1" />
      <label className="flex items-center gap-1 text-muted-foreground">
        From
        <input
          type="date"
          aria-label="From"
          value={from}
          max={to || undefined}
          onChange={(e) => setDates(e.target.value, to)}
          className={cn("text-xs px-1 py-0.5 rounded border border-border bg-background text-foreground [color-scheme:dark]", custom && "border-primary/60")}
        />
      </label>
      <label className="flex items-center gap-1 text-muted-foreground">
        To
        <input
          type="date"
          aria-label="To"
          value={to}
          min={from || undefined}
          onChange={(e) => setDates(from, e.target.value)}
          className={cn("text-xs px-1 py-0.5 rounded border border-border bg-background text-foreground [color-scheme:dark]", custom && "border-primary/60")}
        />
      </label>
      {view.range && (
        <button
          onClick={() => {
            setFrom("");
            setTo("");
            updateChartView({ range: null });
          }}
          className="px-2 py-0.5 rounded text-muted-foreground hover:bg-secondary hover:text-foreground"
        >
          Clear
        </button>
      )}
    </div>
  );
}
