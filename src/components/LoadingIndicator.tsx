import { useEffect, useState } from "react";
import { useIsFetching } from "@tanstack/react-query";
import { usePendingRequests } from "../services/loading.ts";

/**
 * Spinner while prices or other data load. Waits a moment before showing, so quick
 * requests do not make it flicker.
 */
export function LoadingIndicator({ delayMs = 200 }: { delayMs?: number }) {
  const busy = useIsFetching() + usePendingRequests() > 0;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(busy), busy ? delayMs : 0);
    return () => clearTimeout(timer);
  }, [busy, delayMs]);

  if (!visible) return null;
  return (
    <div
      role="status"
      aria-label="Loading"
      className="absolute top-2 right-24 z-20 flex items-center gap-1.5 rounded-md bg-card/90 px-2 py-1 text-[11px] text-muted-foreground shadow pointer-events-none"
    >
      <span className="h-3 w-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      Loading…
    </div>
  );
}
