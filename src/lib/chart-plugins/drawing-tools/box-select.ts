import type { ResolvedEntry } from "./types";

/** Key held while dragging on empty chart space to draw a selection box. */
export type BoxSelectModifier = "ctrl" | "shift" | "alt" | "off";

export interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function boxModifierHeld(
  e: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey">,
  mod: BoxSelectModifier,
): boolean {
  if (mod === "ctrl") return e.ctrlKey || e.metaKey;
  if (mod === "shift") return e.shiftKey;
  if (mod === "alt") return e.altKey;
  return false;
}

/**
 * Ids of the visible drawings that reach into the box: any anchor or handle inside it, or
 * a bounding box that overlaps it. Horizontal and vertical lines count where they cross.
 */
export function drawingsInBox(entries: readonly ResolvedEntry[], box: Box): string[] {
  const left = Math.min(box.x1, box.x2);
  const right = Math.max(box.x1, box.x2);
  const top = Math.min(box.y1, box.y2);
  const bottom = Math.max(box.y1, box.y2);
  const out: string[] = [];
  for (const e of entries) {
    if (e.d.hidden) continue;
    if (e.d.type === "horizontal") {
      if (e.y1 !== null && e.y1 >= top && e.y1 <= bottom) out.push(e.d.id);
      continue;
    }
    if (e.d.type === "vertical") {
      if (e.x1 !== null && e.x1 >= left && e.x1 <= right) out.push(e.d.id);
      continue;
    }
    const pts: Array<{ x: number; y: number }> = [];
    const add = (x: number | null | undefined, y: number | null | undefined) => {
      if (x != null && y != null) pts.push({ x, y });
    };
    add(e.x1, e.y1);
    add(e.x2, e.y2);
    add(e.x3, e.y3);
    if (e.x1 != null && e.x2 != null) {
      add(e.x1, e.yStop);
      add(e.x1, e.yTarget);
    }
    for (const h of e.shape?.handles ?? []) add(h.x, h.y);
    for (const s of e.shape?.segments ?? []) {
      add(s.a.x, s.a.y);
      add(s.b.x, s.b.y);
    }
    if (pts.length === 0) continue;
    const minX = Math.min(...pts.map((p) => p.x));
    const maxX = Math.max(...pts.map((p) => p.x));
    const minY = Math.min(...pts.map((p) => p.y));
    const maxY = Math.max(...pts.map((p) => p.y));
    if (minX <= right && maxX >= left && minY <= bottom && maxY >= top) out.push(e.d.id);
  }
  return out;
}
