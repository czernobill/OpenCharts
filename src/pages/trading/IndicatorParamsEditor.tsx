import type { IndicatorType } from "../../lib/indicators.ts";
import {
  resolveParams,
  updateChartView,
  useChartView,
  withIndicatorParam,
} from "../../terminal/chartView.ts";

const LABELS: Record<string, string> = {
  period: "Period",
  period1: "Period 1",
  period2: "Period 2",
  period3: "Period 3",
  fast: "Fast",
  slow: "Slow",
  signal: "Signal",
  kPeriod: "%K",
  smooth: "Smooth",
  dPeriod: "%D",
  stdDev: "Std dev",
};

/** Number fields for the parameters of one active indicator; stored with the chart view. */
export function IndicatorParamsEditor({ type }: { type: IndicatorType }) {
  const view = useChartView();
  const params = resolveParams(type, view.indicatorParams);
  const keys = Object.keys(params);
  if (keys.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-6 pb-1.5" data-testid={`params-${type}`}>
      {keys.map((key) => (
        <label key={key} className="flex items-center gap-1 text-[10px] text-muted-foreground">
          {LABELS[key] ?? key}
          <input
            type="number"
            min={0}
            step={1}
            aria-label={`${type} ${LABELS[key] ?? key}`}
            value={params[key]}
            onChange={(e) => {
              const value = Number(e.target.value);
              if (!Number.isFinite(value)) return;
              updateChartView({
                indicatorParams: withIndicatorParam(view.indicatorParams, type, key, value),
              });
            }}
            className="w-12 rounded border border-border bg-background px-1 py-0.5 text-[11px] text-foreground"
          />
        </label>
      ))}
    </div>
  );
}
