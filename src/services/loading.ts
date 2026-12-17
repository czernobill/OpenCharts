import { useSyncExternalStore } from "react";

/** Counts requests that are still running, for the loading indicator. */
let pending = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const l of [...listeners]) l();
}

export function pendingRequests(): number {
  return pending;
}

export function trackLoading<T>(promise: Promise<T>): Promise<T> {
  pending += 1;
  notify();
  return promise.finally(() => {
    pending -= 1;
    notify();
  });
}

export function usePendingRequests(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    pendingRequests,
    pendingRequests,
  );
}
