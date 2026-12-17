import { describe, expect, it } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { buildTradeMarkers } from "../pages/trading/useTradeMarkers";
import { LoadingIndicator } from "../components/LoadingIndicator";
import { pendingRequests, trackLoading } from "../services/loading";

const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 1000;

describe("trade markers", () => {
  const buy = (iso: string, quantity = 6, price = 85.1) => ({
    time: day(iso),
    side: "buy" as const,
    quantity,
    price,
    currency: "EUR",
  });

  it("puts a buy arrow below the daily candle of its day", () => {
    const bars = [day("2026-02-06"), day("2026-02-09"), day("2026-02-10")];
    expect(buildTradeMarkers([buy("2026-02-09")], bars)).toEqual([
      {
        time: day("2026-02-09"),
        position: "belowBar",
        color: "#2196f3",
        shape: "arrowUp",
        text: "6 × 85.10 EUR",
      },
    ]);
  });

  it("uses the first intraday bar of the day and the containing bar on weekly charts", () => {
    const intraday = [day("2026-02-09") + 14.5 * 3600, day("2026-02-09") + 15 * 3600];
    expect(buildTradeMarkers([buy("2026-02-09")], intraday)[0]!.time).toBe(intraday[0]);
    const weekly = [day("2026-02-02"), day("2026-02-09"), day("2026-02-16")];
    expect(buildTradeMarkers([buy("2026-02-11")], weekly)[0]!.time).toBe(day("2026-02-09"));
  });

  it("skips trades before the loaded bars and sorts by time", () => {
    const bars = [day("2026-03-02"), day("2026-03-06")];
    const out = buildTradeMarkers([buy("2026-03-06", 4, 104.32), buy("2026-02-09")], bars);
    expect(out.map((m) => m.text)).toEqual(["4 × 104.32 EUR"]);
  });

  it("marks sells with a down arrow above the bar", () => {
    const sell = { ...buy("2026-02-09"), side: "sell" as const };
    expect(buildTradeMarkers([sell], [day("2026-02-09")])[0]).toMatchObject({
      position: "aboveBar",
      shape: "arrowDown",
    });
  });
});

describe("loading indicator", () => {
  it("counts running requests", async () => {
    let done!: () => void;
    const p = trackLoading(new Promise<void>((r) => (done = r)));
    expect(pendingRequests()).toBe(1);
    done();
    await p;
    expect(pendingRequests()).toBe(0);
  });

  it("spins while a request runs", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <LoadingIndicator delayMs={0} />
      </QueryClientProvider>,
    );
    expect(screen.queryByRole("status")).toBeNull();
    let done!: () => void;
    let p!: Promise<void>;
    act(() => {
      p = trackLoading(new Promise<void>((r) => (done = r)));
    });
    expect(await screen.findByRole("status")).toBeTruthy();
    await act(async () => {
      done();
      await p;
    });
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });
});
