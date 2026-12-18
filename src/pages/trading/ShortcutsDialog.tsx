import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { cn } from "../../lib/utils.ts";
import type { BoxSelectModifier } from "../../lib/chart-plugins/drawing-tools/box-select.ts";
import {
  comboFromEvent,
  formatCombo,
  resetDrawingShortcuts,
  setBoxSelectModifier,
  setDrawingShortcut,
  useBoxSelectModifier,
  useDrawingShortcuts,
} from "../../terminal/drawingShortcuts.ts";
import type { DrawingTool } from "./constants.ts";
import { DRAWING_TOOLS } from "./drawingToolList.ts";

const labelOf = (tool: DrawingTool) => DRAWING_TOOLS.find((t) => t.tool === tool)?.label ?? tool;

/**
 * Lets the user pick the key for every drawing tool: click a field, press the key.
 * Backspace/Delete clears it, Escape cancels; a key already used moves to the new tool.
 */
export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const shortcuts = useDrawingShortcuts();
  const boxModifier = useBoxSelectModifier();
  const [recording, setRecording] = useState<DrawingTool | null>(null);
  const [note, setNote] = useState("");

  useEffect(() => {
    // Capture phase on window: runs before the chart's own key handling and stops it.
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!recording) {
        if (e.key === "Escape") onClose();
        return;
      }
      if (e.key === "Escape") {
        setRecording(null);
        return;
      }
      if (e.key === "Backspace" || e.key === "Delete") {
        setDrawingShortcut(recording, null);
        setNote(`${labelOf(recording)}: no shortcut`);
        setRecording(null);
        return;
      }
      const combo = comboFromEvent(e);
      if (!combo) return; // waiting for the key that goes with the modifier
      const result = setDrawingShortcut(recording, combo);
      if (!result.ok) {
        setNote(result.reason);
        return;
      }
      setNote(
        result.movedFrom
          ? `${formatCombo(combo)} moved from ${labelOf(result.movedFrom)} to ${labelOf(recording)}`
          : "",
      );
      setRecording(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [recording, onClose]);

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Drawing shortcuts"
        className="w-80 max-h-[80vh] flex flex-col bg-card border border-border rounded-lg shadow-2xl text-sm"
      >
        <div className="flex items-center justify-between px-3 py-2 border-b border-border">
          <span className="font-semibold">Drawing shortcuts</span>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-secondary">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <p className="px-3 pt-2 text-[11px] text-muted-foreground">
          Click a field and press a key (Shift, Alt, Ctrl allowed). Backspace removes it, Escape
          cancels.
        </p>
        <div className="overflow-y-auto px-3 py-2 space-y-1">
          {DRAWING_TOOLS.map(({ tool, icon: Icon, label }) => (
            <div key={tool} className="flex items-center gap-2">
              <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="flex-1">{label}</span>
              <button
                aria-label={`Shortcut for ${label}`}
                onClick={() => {
                  setNote("");
                  setRecording(recording === tool ? null : tool);
                }}
                className={cn(
                  "min-w-[84px] px-2 py-0.5 rounded border text-xs font-mono text-center",
                  recording === tool
                    ? "border-primary text-primary animate-pulse"
                    : "border-border hover:bg-secondary",
                )}
              >
                {recording === tool
                  ? "Press a key…"
                  : shortcuts[tool]
                    ? formatCombo(shortcuts[tool])
                    : "—"}
              </button>
            </div>
          ))}
        </div>
        <label className="flex items-center gap-2 px-3 py-1 border-t border-border">
          <span className="flex-1">Selection box: hold and drag</span>
          <select
            aria-label="Selection box key"
            value={boxModifier}
            onChange={(e) => setBoxSelectModifier(e.target.value as BoxSelectModifier)}
            className="min-w-[84px] px-1 py-0.5 rounded border border-border bg-card text-xs"
          >
            <option value="ctrl">Ctrl</option>
            <option value="shift">Shift</option>
            <option value="alt">Alt</option>
            <option value="off">Off</option>
          </select>
        </label>
        <div className="min-h-[20px] px-3 text-[11px] text-amber-500" role="status">
          {note}
        </div>
        <div className="flex justify-between px-3 py-2 border-t border-border">
          <button
            onClick={() => {
              resetDrawingShortcuts();
              setRecording(null);
              setNote("");
            }}
            className="px-2 py-1 rounded text-xs hover:bg-secondary text-muted-foreground"
          >
            Reset to defaults
          </button>
          <button
            onClick={onClose}
            className="px-3 py-1 rounded text-xs bg-primary text-primary-foreground"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
