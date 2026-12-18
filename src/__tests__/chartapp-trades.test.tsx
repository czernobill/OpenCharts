import { describe, expect, it } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LoadingIndicator } from "../components/LoadingIndicator";
import { pendingRequests, trackLoading } from "../services/loading";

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
