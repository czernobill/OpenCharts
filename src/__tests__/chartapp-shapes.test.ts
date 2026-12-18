import { describe, expect, it } from "vitest";
import {
  historyAction,
  placeThirdPoint,
  shapeGeometry,
  shapeLabels,
} from "../lib/chart-plugins/drawing-tools/shapes";
import { hitTest } from "../lib/chart-plugins/drawing-tools/hit-test";
import type { ResolvedEntry } from "../lib/chart-plugins/drawing-tools/types";
import type { DrawingLine } from "../pages/trading/constants";

const T = 1_700_000_000;
const D = 86_400;
const base = { id: "s", color: "#2196f3", time: T, price: 100, time2: T + 10 * D, price2: 110 };
const fmt = (p: number) => p.toFixed(2);

describe("flat top/bottom", () => {
  it("draws the trendline and a flat line at the third point's price", () => {
    const g = shapeGeometry({ ...base, type: "flattop", price3: 120 } as DrawingLine)!;
    expect(g.segments.map((s) => [s.a.price, s.b.price])).toEqual([
      [100, 110],
      [120, 120],
    ]);
    expect(g.fill).toHaveLength(4);
    expect(g.handles.map((h) => h.priceKey)).toEqual(["price", "price2", "price3"]);
    expect(g.handles[2]!.timeKey).toBeNull(); // the flat side only moves up and down
  });
});

describe("disjoint channel", () => {
  it("starts the second line at the third point with the mirrored slope", () => {
    const d = { ...base, type: "disjoint", time3: T + 2 * D, price3: 90 } as DrawingLine;
    const [, second] = shapeGeometry(d)!.segments;
    expect(second!.a).toEqual({ time: T + 2 * D, price: 90 });
    expect(second!.b).toEqual({ time: T + 12 * D, price: 80 }); // first rises 10, second falls 10
  });
});

describe("mirror channel", () => {
  const d = { ...base, type: "mirror", price3: 112 } as DrawingLine; // 12 above the drawn line

  it("mirrors the upper line below the drawn one", () => {
    const g = shapeGeometry(d)!;
    expect(g.segments.map((s) => [s.a.price, s.b.price])).toEqual([
      [112, 122],
      [100, 110],
      [88, 98],
    ]);
    expect(g.segments[1]!.dashed).toBe(true);
    const bottom = g.handles.find((h) => h.mirror)!;
    expect(bottom.at.price).toBe(88);
  });

  it("labels price and percent at the right end, up and down", () => {
    const labels = shapeLabels(d, fmt, () => 0).map((l) => l.text);
    expect(labels).toEqual(["122.00 (+10.91%)", "110.00", "98.00 (−10.91%)"]);
  });
});

describe("price and date range", () => {
  it("measures the price difference in money and percent", () => {
    const d = { ...base, type: "pricerange" } as DrawingLine;
    expect(shapeLabels(d, fmt, () => 0).map((l) => l.text)).toEqual(["+10.00 (+10.00%)"]);
    const down = { ...d, price2: 95 };
    expect(shapeLabels(down, fmt, () => 0).map((l) => l.text)).toEqual(["−5.00 (−5.00%)"]);
    expect(shapeGeometry(d)!.segments.some((s) => s.arrow)).toBe(true);
  });

  it("counts bars and calendar days", () => {
    const d = { ...base, type: "daterange" } as DrawingLine;
    expect(shapeLabels(d, fmt, () => 8).map((l) => l.text)).toEqual(["8 bars, 10 days"]);
  });
});

describe("third click", () => {
  it("sets the flat level, the disjoint start or the mirror distance", () => {
    const p1 = { time: T, price: 100 };
    const p2 = { time: T + 10 * D, price: 110 };
    expect(placeThirdPoint("flattop", p1, p2, { time: T + 3 * D, price: 95 })).toEqual({
      price3: 95,
    });
    expect(placeThirdPoint("disjoint", p1, p2, { time: T + 3 * D, price: 95 })).toEqual({
      time3: T + 3 * D,
      price3: 95,
    });
    // At day 5 the drawn line is at 105; a click at 111 means 6 above → top line at t1 = 106.
    expect(placeThirdPoint("mirror", p1, p2, { time: T + 5 * D, price: 111 })).toEqual({
      price3: 106,
    });
    // A click below the line gives the same channel.
    expect(placeThirdPoint("mirror", p1, p2, { time: T + 5 * D, price: 99 })).toEqual({
      price3: 106,
    });
  });
});

describe("hit test on shapes", () => {
  const entry: ResolvedEntry = {
    d: { ...base, type: "mirror", price3: 112 } as DrawingLine,
    x1: 100,
    y1: 200,
    x2: 300,
    y2: 150,
    state: "selected",
    shape: {
      segments: [
        { a: { x: 100, y: 170 }, b: { x: 300, y: 120 } },
        { a: { x: 100, y: 200 }, b: { x: 300, y: 150 }, dashed: true },
        { a: { x: 100, y: 230 }, b: { x: 300, y: 180 } },
      ],
      fill: [
        { x: 100, y: 170 },
        { x: 300, y: 120 },
        { x: 300, y: 180 },
        { x: 100, y: 230 },
      ],
      handles: [
        { x: 100, y: 200, timeKey: "time", priceKey: "price" },
        { x: 300, y: 150, timeKey: "time2", priceKey: "price2" },
        { x: 100, y: 170, timeKey: null, priceKey: "price3" },
        { x: 100, y: 230, timeKey: null, priceKey: "price3", mirror: true },
      ],
      labels: [],
    },
  };

  it("grabs handles, including the mirrored one, and the body inside", () => {
    expect(hitTest([entry], { x: 100, y: 230 })?.region).toEqual({
      kind: "point",
      timeKey: null,
      priceKey: "price3",
      mirror: true,
    });
    expect(hitTest([entry], { x: 200, y: 175 })?.region.kind).toBe("body");
    expect(hitTest([entry], { x: 200, y: 20 })).toBeNull();
  });
});

describe("undo / redo keys", () => {
  const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", init);
  it("follows the printed letter, so German keyboards work", () => {
    // QWERTZ: the key labelled Z sits where US keyboards have Y.
    expect(historyAction(key({ key: "z", code: "KeyY", ctrlKey: true }))).toBe("undo");
    expect(historyAction(key({ key: "y", code: "KeyZ", ctrlKey: true }))).toBe("redo");
    expect(historyAction(key({ key: "Z", code: "KeyY", ctrlKey: true, shiftKey: true }))).toBe(
      "redo",
    );
    expect(historyAction(key({ key: "z", code: "KeyZ", metaKey: true }))).toBe("undo");
    expect(historyAction(key({ key: "z", code: "KeyZ" }))).toBeNull();
  });
});
