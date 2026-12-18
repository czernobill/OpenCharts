import type { DrawingLine, DrawingTool } from "../../../pages/trading/constants";
import type { DataPoint, PriceKey, TimeKey } from "./types";

/**
 * Channel and range tools described as plain geometry in price/time space: the lines to
 * draw, the area to fill, the handles to grab and the labels to print. Rendering,
 * hit-testing and dragging work from this one description.
 *
 * - flattop:    trendline A→B plus a flat line at price3 (TradingView "Flat top/bottom")
 * - disjoint:   trendline A→B plus a line from (time3, price3) with the mirrored slope
 * - mirror:     the drawn line A→B in the middle, a parallel line price3−price above and
 *               the same distance below, labelled with price and percent
 * - pricerange: price difference between A and B in money and percent
 * - daterange:  bars and calendar days between A and B
 */

export const SHAPE_TYPES: ReadonlySet<string> = new Set([
  "flattop",
  "disjoint",
  "mirror",
  "pricerange",
  "daterange",
]);

/** Tools placed with three clicks: two for the line, the third for the other side. */
export const THREE_POINT_TOOLS: ReadonlySet<string> = new Set(["flattop", "disjoint", "mirror"]);

export interface ShapeSegment {
  a: DataPoint;
  b: DataPoint;
  dashed?: boolean;
  /** Arrowhead at b. */
  arrow?: boolean;
}

export interface ShapeHandle {
  at: DataPoint;
  timeKey: TimeKey | null;
  priceKey: PriceKey | null;
  /** Mirror-channel bottom handle: dragging it to q sets price3 = 2·price − q. */
  mirror?: boolean;
}

export interface ShapeGeometry {
  segments: ShapeSegment[];
  fill: DataPoint[] | null;
  handles: ShapeHandle[];
}

export interface ShapeLabel {
  at: DataPoint;
  text: string;
  /** right: just right of the point; above/below: centred over/under it. */
  place: "right" | "above" | "below";
}

export function isShape(type: string): boolean {
  return SHAPE_TYPES.has(type);
}

const pt = (time: number, price: number): DataPoint => ({ time, price });

export function shapeGeometry(d: DrawingLine): ShapeGeometry | null {
  if (d.time == null || d.time2 == null || d.price2 == null) return null;
  const t1 = d.time;
  const t2 = d.time2;
  const p1 = d.price;
  const p2 = d.price2;
  const A = pt(t1, p1);
  const B = pt(t2, p2);
  const hA: ShapeHandle = { at: A, timeKey: "time", priceKey: "price" };
  const hB: ShapeHandle = { at: B, timeKey: "time2", priceKey: "price2" };
  switch (d.type) {
    case "flattop": {
      const level = d.price3 ?? p1;
      const C = pt(t1, level);
      const D = pt(t2, level);
      return {
        segments: [
          { a: A, b: B },
          { a: C, b: D },
        ],
        fill: [A, B, D, C],
        handles: [hA, hB, { at: pt((t1 + t2) / 2, level), timeKey: null, priceKey: "price3" }],
      };
    }
    case "disjoint": {
      const t3 = d.time3 ?? t1;
      const p3 = d.price3 ?? p1 - (p2 - p1);
      const C = pt(t3, p3);
      const D = pt(t3 + (t2 - t1), p3 - (p2 - p1));
      return {
        segments: [
          { a: A, b: B },
          { a: C, b: D },
        ],
        fill: [A, B, D, C],
        handles: [hA, hB, { at: C, timeKey: "time3", priceKey: "price3" }],
      };
    }
    case "mirror": {
      const off = (d.price3 ?? p1) - p1;
      const T1 = pt(t1, p1 + off);
      const T2 = pt(t2, p2 + off);
      const U1 = pt(t1, p1 - off);
      const U2 = pt(t2, p2 - off);
      return {
        segments: [
          { a: T1, b: T2 },
          { a: A, b: B, dashed: true },
          { a: U1, b: U2 },
        ],
        fill: [T1, T2, U2, U1],
        handles: [
          hA,
          hB,
          { at: T1, timeKey: null, priceKey: "price3" },
          { at: U1, timeKey: null, priceKey: "price3", mirror: true },
        ],
      };
    }
    case "pricerange": {
      const tm = (t1 + t2) / 2;
      return {
        segments: [
          { a: pt(t1, p1), b: pt(t2, p1) },
          { a: pt(t1, p2), b: pt(t2, p2) },
          { a: pt(tm, p1), b: pt(tm, p2), arrow: true },
        ],
        fill: [A, pt(t2, p1), B, pt(t1, p2)],
        handles: [hA, hB],
      };
    }
    case "daterange": {
      const pm = (p1 + p2) / 2;
      return {
        segments: [
          { a: pt(t1, p1), b: pt(t1, p2) },
          { a: pt(t2, p1), b: pt(t2, p2) },
          { a: pt(t1, pm), b: pt(t2, pm), arrow: true },
        ],
        fill: [A, pt(t2, p1), B, pt(t1, p2)],
        handles: [hA, hB],
      };
    }
    default:
      return null;
  }
}

const MINUS = "−";

function signed(v: number, text: string): string {
  return `${v >= 0 ? "+" : MINUS}${text}`;
}

function pct(part: number, whole: number): string {
  const v = whole !== 0 ? (part / whole) * 100 : 0;
  return signed(v, `${Math.abs(v).toFixed(2)}%`);
}

/**
 * Text printed next to a shape. `fmt` formats a price, `barsBetween` counts the chart's
 * bars between two times (date range).
 */
export function shapeLabels(
  d: DrawingLine,
  fmt: (price: number) => string,
  barsBetween: (t1: number, t2: number) => number,
): ShapeLabel[] {
  if (d.time == null || d.time2 == null || d.price2 == null) return [];
  const p1 = d.price;
  const p2 = d.price2;
  switch (d.type) {
    case "mirror": {
      const off = (d.price3 ?? p1) - p1;
      const top = p2 + off;
      const bottom = p2 - off;
      return [
        { at: pt(d.time2, top), text: `${fmt(top)} (${pct(top - p2, p2)})`, place: "right" },
        { at: pt(d.time2, p2), text: fmt(p2), place: "right" },
        {
          at: pt(d.time2, bottom),
          text: `${fmt(bottom)} (${pct(bottom - p2, p2)})`,
          place: "right",
        },
      ];
    }
    case "pricerange": {
      const diff = p2 - p1;
      return [
        {
          at: pt((d.time + d.time2) / 2, p2),
          text: `${signed(diff, fmt(Math.abs(diff)))} (${pct(diff, p1)})`,
          place: diff >= 0 ? "above" : "below",
        },
      ];
    }
    case "daterange": {
      const bars = barsBetween(Math.min(d.time, d.time2), Math.max(d.time, d.time2));
      const days = Math.round(Math.abs(d.time2 - d.time) / 86_400);
      return [
        {
          at: pt((d.time + d.time2) / 2, Math.min(p1, p2)),
          text: `${bars} bars, ${days} days`,
          place: "below",
        },
      ];
    }
    default:
      return [];
  }
}

/** Fields set by the third click of a three-point tool. */
export function placeThirdPoint(
  tool: DrawingTool,
  p1: DataPoint,
  p2: DataPoint,
  p3: DataPoint,
): Partial<DrawingLine> {
  if (tool === "flattop") return { price3: p3.price };
  if (tool === "disjoint") return { time3: p3.time, price3: p3.price };
  // mirror: distance of the click from the drawn line, measured at the click's time.
  const span = p2.time - p1.time;
  const onLine =
    span !== 0 ? p1.price + ((p2.price - p1.price) * (p3.time - p1.time)) / span : p1.price;
  return { price3: p1.price + Math.abs(p3.price - onLine) };
}

/** Third point before the third click: something visible to grab. */
export function defaultThirdPoint(
  tool: DrawingTool,
  p1: DataPoint,
  p2: DataPoint,
): Partial<DrawingLine> {
  const rise = p2.price - p1.price;
  const gap = Math.abs(rise) || Math.abs(p1.price) * 0.03;
  if (tool === "flattop") return { price3: p1.price };
  if (tool === "disjoint") return { time3: p1.time, price3: p1.price - gap };
  return { price3: p1.price + gap / 2 };
}

/** Undo/redo from a key press, by the printed letter (QWERTZ swaps the Z and Y keys). */
export function historyAction(e: KeyboardEvent): "undo" | "redo" | null {
  if (!e.ctrlKey && !e.metaKey) return null;
  const letter =
    e.key && e.key.length === 1
      ? e.key.toLowerCase()
      : /^Key([A-Z])$/.exec(e.code)?.[1]?.toLowerCase();
  if (letter === "z") return e.shiftKey ? "redo" : "undo";
  if (letter === "y") return "redo";
  return null;
}
