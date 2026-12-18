import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  DEFAULT_SHORTCUTS,
  comboFromEvent,
  formatCombo,
  getDrawingShortcuts,
  resetDrawingShortcuts,
  setDrawingShortcut,
  toolForCombo,
  useDrawingShortcutKeys,
} from "../terminal/drawingShortcuts";
import { ShortcutsDialog } from "../pages/trading/ShortcutsDialog";
import type { DrawingTool } from "../pages/trading/constants";

afterEach(() => resetDrawingShortcuts());

const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);

describe("drawing shortcuts", () => {
  it("has the requested defaults", () => {
    expect(DEFAULT_SHORTCUTS).toEqual({
      horizontal: "h",
      vertical: "v",
      arrow: "a",
      trendline: "t",
      channel: "p",
    });
    expect(toolForCombo(getDrawingShortcuts(), "p")).toBe("channel");
  });

  it("turns key presses into combos", () => {
    expect(comboFromEvent(key({ key: "H", code: "KeyH", shiftKey: true }))).toBe("shift+h");
    expect(comboFromEvent(key({ key: "v", code: "KeyV" }))).toBe("v");
    expect(comboFromEvent(key({ key: "˙", code: "KeyH", altKey: true }))).toBe("alt+h");
    expect(comboFromEvent(key({ key: "Shift", code: "ShiftLeft", shiftKey: true }))).toBeNull();
    expect(formatCombo("ctrl+shift+h")).toBe("Ctrl+Shift+H");
  });

  it("moves a key that is already taken and refuses reserved keys", () => {
    expect(setDrawingShortcut("rectangle", "h")).toEqual({
      ok: true,
      movedFrom: "horizontal",
    });
    expect(getDrawingShortcuts().rectangle).toBe("h");
    expect(getDrawingShortcuts().horizontal).toBeUndefined();
    expect(setDrawingShortcut("ellipse", "escape").ok).toBe(false);
    expect(setDrawingShortcut("ellipse", "ctrl+z").ok).toBe(false);
    setDrawingShortcut("arrow", null);
    expect(getDrawingShortcuts().arrow).toBeUndefined();
  });
});

function Harness({ current, select }: { current: DrawingTool; select: (t: DrawingTool) => void }) {
  useDrawingShortcutKeys(current, select);
  return <input aria-label="field" />;
}

describe("pressing a shortcut", () => {
  it("arms the tool, toggles it off again and ignores typing in fields", () => {
    const select = vi.fn();
    const { rerender } = render(<Harness current="none" select={select} />);
    fireEvent.keyDown(window, { key: "h", code: "KeyH" });
    expect(select).toHaveBeenLastCalledWith("horizontal");
    rerender(<Harness current="horizontal" select={select} />);
    fireEvent.keyDown(window, { key: "h", code: "KeyH" });
    expect(select).toHaveBeenLastCalledWith("none");
    select.mockClear();
    fireEvent.keyDown(screen.getByLabelText("field"), {
      key: "t",
      code: "KeyT",
    });
    fireEvent.keyDown(window, { key: "x", code: "KeyX" });
    expect(select).not.toHaveBeenCalled();
  });
});

describe("shortcuts dialog", () => {
  it("records a new key for a tool", () => {
    render(<ShortcutsDialog onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Shortcut for Rectangle" }));
    expect(screen.getByRole("button", { name: "Shortcut for Rectangle" }).textContent).toMatch(
      /press/i,
    );
    fireEvent.keyDown(window, { key: "r", code: "KeyR" });
    expect(getDrawingShortcuts().rectangle).toBe("r");
    expect(screen.getByRole("button", { name: "Shortcut for Rectangle" }).textContent).toBe("R");
    fireEvent.click(screen.getByRole("button", { name: "Shortcut for Horizontal Line" }));
    fireEvent.keyDown(window, { key: "Backspace", code: "Backspace" });
    expect(getDrawingShortcuts().horizontal).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    expect(getDrawingShortcuts()).toEqual(DEFAULT_SHORTCUTS);
  });
});
