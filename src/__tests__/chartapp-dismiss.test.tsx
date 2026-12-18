import { describe, expect, it } from "vitest";
import { useRef, useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { useDismiss } from "../hooks/useDismiss";

function Menu() {
  const [open, setOpen] = useState(true);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(ref, open, () => setOpen(false));
  return (
    <>
      <div ref={ref}>
        <button>inside</button>
        {open && <span>menu</span>}
      </div>
      <canvas data-testid="chart" />
    </>
  );
}

describe("popups close on a click elsewhere", () => {
  it("stays open on a click inside", () => {
    render(<Menu />);
    fireEvent.pointerDown(screen.getByText("inside"));
    expect(screen.queryByText("menu")).not.toBeNull();
  });
  it("closes on a click into the chart", () => {
    render(<Menu />);
    fireEvent.pointerDown(screen.getByTestId("chart"));
    expect(screen.queryByText("menu")).toBeNull();
  });
  it("closes on Escape", () => {
    render(<Menu />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("menu")).toBeNull();
  });
});
