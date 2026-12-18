import { useEffect, useRef, useSyncExternalStore } from "react";
import { safeStorage } from "../lib/safe-storage.ts";
import type { BoxSelectModifier } from "../lib/chart-plugins/drawing-tools/box-select.ts";
import type { DrawingTool } from "../pages/trading/constants.ts";

/**
 * Keyboard shortcuts that arm a drawing tool. Each tool has at most one combo such as "h"
 * or "shift+h"; the user can change them, and they are kept in the browser.
 */

export type DrawingShortcuts = Partial<Record<DrawingTool, string>>;

export const DEFAULT_SHORTCUTS: DrawingShortcuts = {
  horizontal: "h",
  vertical: "v",
  arrow: "a",
  trendline: "t",
  channel: "p",
};

const KEY = "oc_drawing_shortcuts";

/** Keys the chart already uses for something else. */
const RESERVED = new Set([
  "escape",
  "delete",
  "backspace",
  "enter",
  "tab",
  "arrowup",
  "arrowdown",
  "arrowleft",
  "arrowright",
  "shift+arrowup",
  "shift+arrowdown",
  "shift+arrowleft",
  "shift+arrowright",
  "ctrl+z",
  "ctrl+shift+z",
  "ctrl+y",
  "ctrl+c",
  "ctrl+v",
  "ctrl+d",
]);

const MODIFIER_KEYS = new Set(["shift", "control", "alt", "meta", "altgraph", "capslock", "os"]);

/** "shift+h" style name of a key press, or null for a bare modifier. */
export function comboFromEvent(e: KeyboardEvent): string | null {
  const raw = e.key ?? "";
  if (!raw || MODIFIER_KEYS.has(raw.toLowerCase())) return null;
  const ctrl = e.ctrlKey || e.metaKey;
  let name: string;
  // With Alt/Ctrl the browser may report another character (Mac Option); use the key position.
  const letter = /^Key([A-Z])$/.exec(e.code ?? "");
  const digit = /^Digit([0-9])$/.exec(e.code ?? "");
  if ((e.altKey || ctrl) && (letter || digit))
    name = (letter?.[1] ?? digit?.[1] ?? "").toLowerCase();
  else if (raw === " ") name = "space";
  else name = raw.toLowerCase();
  const parts: string[] = [];
  if (ctrl) parts.push("ctrl");
  if (e.altKey) parts.push("alt");
  if (e.shiftKey) parts.push("shift");
  parts.push(name);
  return parts.join("+");
}

export function formatCombo(combo: string): string {
  return combo
    .split("+")
    .map((p) => (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
    .join("+");
}

export function parseShortcuts(raw: string | null): DrawingShortcuts {
  if (raw === null) return { ...DEFAULT_SHORTCUTS };
  try {
    const d = JSON.parse(raw) as unknown;
    if (!d || typeof d !== "object") return { ...DEFAULT_SHORTCUTS };
    const out: DrawingShortcuts = {};
    for (const [tool, combo] of Object.entries(d as Record<string, unknown>)) {
      if (typeof combo === "string" && combo) out[tool as DrawingTool] = combo;
    }
    return out;
  } catch {
    return { ...DEFAULT_SHORTCUTS };
  }
}

export function toolForCombo(map: DrawingShortcuts, combo: string): DrawingTool | null {
  for (const [tool, c] of Object.entries(map)) if (c === combo) return tool as DrawingTool;
  return null;
}

let current: DrawingShortcuts = parseShortcuts(safeStorage.getItem(KEY));
const listeners = new Set<() => void>();

function save(next: DrawingShortcuts): void {
  current = next;
  safeStorage.setItem(KEY, JSON.stringify(current));
  for (const l of [...listeners]) l();
}

export function getDrawingShortcuts(): DrawingShortcuts {
  return current;
}

export type SetResult = { ok: true; movedFrom?: DrawingTool } | { ok: false; reason: string };

/** Assigns `combo` to `tool` (null clears it). A combo in use elsewhere moves to this tool. */
export function setDrawingShortcut(tool: DrawingTool, combo: string | null): SetResult {
  const next: DrawingShortcuts = { ...current };
  if (combo === null) {
    delete next[tool];
    save(next);
    return { ok: true };
  }
  if (RESERVED.has(combo))
    return { ok: false, reason: `${formatCombo(combo)} is used by the chart` };
  const owner = toolForCombo(current, combo);
  if (owner && owner !== tool) delete next[owner];
  next[tool] = combo;
  save(next);
  return owner && owner !== tool ? { ok: true, movedFrom: owner } : { ok: true };
}

export function resetDrawingShortcuts(): void {
  setBoxSelectModifier(DEFAULT_BOX_MODIFIER);
  save({ ...DEFAULT_SHORTCUTS });
}

// ── Selection box: the key held while dragging over empty chart space ──

const BOX_KEY = "oc_box_select_modifier";
export const DEFAULT_BOX_MODIFIER: BoxSelectModifier = "ctrl";
const BOX_MODIFIERS: readonly BoxSelectModifier[] = ["ctrl", "shift", "alt", "off"];

function readBoxModifier(): BoxSelectModifier {
  const v = safeStorage.getItem(BOX_KEY);
  return BOX_MODIFIERS.includes(v as BoxSelectModifier)
    ? (v as BoxSelectModifier)
    : DEFAULT_BOX_MODIFIER;
}

let boxModifier: BoxSelectModifier = readBoxModifier();

export function getBoxSelectModifier(): BoxSelectModifier {
  return boxModifier;
}

export function setBoxSelectModifier(mod: BoxSelectModifier): void {
  boxModifier = mod;
  safeStorage.setItem(BOX_KEY, mod);
  for (const l of [...listeners]) l();
}

export function useBoxSelectModifier(): BoxSelectModifier {
  return useSyncExternalStore(subscribe, getBoxSelectModifier, getBoxSelectModifier);
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useDrawingShortcuts(): DrawingShortcuts {
  return useSyncExternalStore(subscribe, getDrawingShortcuts, getDrawingShortcuts);
}

function isTyping(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
}

/** Listens for the shortcuts; pressing the key of the armed tool again disarms it. */
export function useDrawingShortcutKeys(
  currentTool: DrawingTool,
  select: (tool: DrawingTool) => void,
): void {
  const state = useRef({ currentTool, select });
  useEffect(() => {
    state.current = { currentTool, select };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || isTyping(e.target)) return;
      const combo = comboFromEvent(e);
      const tool = combo ? toolForCombo(current, combo) : null;
      if (!tool) return;
      e.preventDefault();
      const { currentTool: armed, select: pick } = state.current;
      pick(armed === tool ? "none" : tool);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
