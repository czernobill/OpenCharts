import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { boxModifierHeld, drawingsInBox } from "../lib/chart-plugins/drawing-tools/box-select";
import type { ResolvedEntry } from "../lib/chart-plugins/drawing-tools/types";
import type { DrawingLine } from "../pages/trading/constants";
import {
  getBoxSelectModifier,
  resetDrawingShortcuts,
  setBoxSelectModifier,
} from "../terminal/drawingShortcuts";
import { ShortcutsDialog } from "../pages/trading/ShortcutsDialog";

afterEach(() => resetDrawingShortcuts());

function entry(id: string, type: string, pts: Partial<ResolvedEntry>): ResolvedEntry {
  return {
    d: { id, type, price: 1, color: "#fff" } as DrawingLine,
    x1: null,
    y1: null,
    x2: null,
    y2: null,
    state: "normal",
    ...pts,
  };
}

describe("selection box", () => {
  const box = { x1: 100, y1: 100, x2: 300, y2: 250 };
  const entries = [
    entry("inside", "trendline", { x1: 150, y1: 150, x2: 200, y2: 200 }),
    entry("crossing", "trendline", { x1: 250, y1: 200, x2: 500, y2: 400 }),
    entry("outside", "trendline", { x1: 400, y1: 300, x2: 500, y2: 400 }),
    entry("hline-in", "horizontal", { y1: 180 }),
    entry("hline-out", "horizontal", { y1: 400 }),
    entry("vline-in", "vertical", { x1: 120, y1: 0 }),
    entry("hidden", "trendline", { x1: 150, y1: 150, x2: 200, y2: 200 }),
  ];
  entries[6]!.d.hidden = true;

  it("selects every visible drawing that reaches into the box", () => {
    expect(drawingsInBox(entries, box)).toEqual(["inside", "crossing", "hline-in", "vline-in"]);
  });

  it("works whichever corner the drag started from", () => {
    expect(drawingsInBox(entries, { x1: 300, y1: 250, x2: 100, y2: 100 })).toHaveLength(4);
  });
});

describe("box modifier", () => {
  const ev = (init: {
    ctrlKey?: boolean;
    metaKey?: boolean;
    shiftKey?: boolean;
    altKey?: boolean;
  }) => ({ ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...init }) as MouseEvent;

  it("is Ctrl by default (Cmd on a Mac) and can be changed or switched off", () => {
    expect(getBoxSelectModifier()).toBe("ctrl");
    expect(boxModifierHeld(ev({ ctrlKey: true }), "ctrl")).toBe(true);
    expect(boxModifierHeld(ev({ metaKey: true }), "ctrl")).toBe(true);
    expect(boxModifierHeld(ev({ shiftKey: true }), "ctrl")).toBe(false);
    expect(boxModifierHeld(ev({ altKey: true }), "alt")).toBe(true);
    expect(boxModifierHeld(ev({ ctrlKey: true }), "off")).toBe(false);
    setBoxSelectModifier("shift");
    expect(getBoxSelectModifier()).toBe("shift");
  });

  it("is set in the shortcuts dialog", () => {
    render(<ShortcutsDialog onClose={() => {}} />);
    const select = screen.getByRole("combobox", { name: "Selection box key" });
    expect((select as HTMLSelectElement).value).toBe("ctrl");
    fireEvent.change(select, { target: { value: "alt" } });
    expect(getBoxSelectModifier()).toBe("alt");
  });
});
