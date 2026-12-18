import { Eye, EyeOff } from "lucide-react";
import { cn } from "../../lib/utils.ts";
import { updateChartView, useChartView } from "../../terminal/chartView.ts";

/**
 * Hides or shows all active indicators at once. While hidden the chart takes the room the
 * indicator panes used; the selection stays and comes back with one click.
 */
export function IndicatorsEyeButton({ activeCount }: { activeCount: number }) {
  const { indicatorsHidden } = useChartView();
  const label = indicatorsHidden ? "Show all indicators" : "Hide all indicators";
  const Icon = indicatorsHidden ? EyeOff : Eye;
  return (
    <button
      onClick={() => updateChartView({ indicatorsHidden: !indicatorsHidden })}
      disabled={activeCount === 0}
      title={label}
      aria-label={label}
      aria-pressed={indicatorsHidden}
      className={cn(
        "flex items-center px-1.5 py-1 rounded text-xs disabled:opacity-30",
        indicatorsHidden
          ? "bg-primary/20 text-primary"
          : "hover:bg-secondary text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}
