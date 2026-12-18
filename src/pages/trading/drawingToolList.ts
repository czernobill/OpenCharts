import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpDown,
  FlipVertical2,
  Split,
  SquareDashedMousePointer,
  TriangleRight,
  ArrowRight,
  ArrowUpRight,
  Circle,
  Equal,
  Layers,
  Layers3,
  Minus,
  MoveUpRight,
  MoveVertical,
  Ruler,
  Spline,
  Square,
  TrendingUp,
  Triangle,
  Type,
  type LucideIcon,
} from "lucide-react";
import type { DrawingTool } from "./constants.ts";

/** The drawing tools in the toolbar menu; `shortcut` is the built-in Alt key, if any. */
export const DRAWING_TOOLS = [
  { tool: "select" as const, icon: SquareDashedMousePointer, label: "Selection Box", shortcut: "" },
  {
    tool: "horizontal" as const,
    icon: Minus,
    label: "Horizontal Line",
    shortcut: "Alt+H",
  },
  {
    tool: "trendline" as const,
    icon: TrendingUp,
    label: "Trendline",
    shortcut: "Alt+T",
  },
  {
    tool: "fibonacci" as const,
    icon: Layers,
    label: "Fibonacci",
    shortcut: "Alt+F",
  },
  {
    tool: "rectangle" as const,
    icon: Square,
    label: "Rectangle",
    shortcut: "Alt+R",
  },
  { tool: "ray" as const, icon: MoveUpRight, label: "Ray", shortcut: "" },
  {
    tool: "extended" as const,
    icon: Spline,
    label: "Extended Line",
    shortcut: "",
  },
  {
    tool: "vertical" as const,
    icon: MoveVertical,
    label: "Vertical Line",
    shortcut: "",
  },
  {
    tool: "channel" as const,
    icon: Equal,
    label: "Parallel Channel",
    shortcut: "",
  },
  { tool: "flattop" as const, icon: TriangleRight, label: "Flat Top/Bottom", shortcut: "" },
  { tool: "disjoint" as const, icon: Split, label: "Disjoint Channel", shortcut: "" },
  { tool: "mirror" as const, icon: FlipVertical2, label: "Mirror Channel", shortcut: "" },
  {
    tool: "fibextension" as const,
    icon: Layers3,
    label: "Fib Extension",
    shortcut: "",
  },
  { tool: "ellipse" as const, icon: Circle, label: "Ellipse", shortcut: "" },
  { tool: "arrow" as const, icon: ArrowRight, label: "Arrow", shortcut: "" },
  {
    tool: "triangle" as const,
    icon: Triangle,
    label: "Triangle",
    shortcut: "",
  },
  { tool: "text" as const, icon: Type, label: "Text", shortcut: "" },
  {
    tool: "long-position" as const,
    icon: ArrowUpRight,
    label: "Long Position",
    shortcut: "",
  },
  {
    tool: "short-position" as const,
    icon: ArrowDownRight,
    label: "Short Position",
    shortcut: "",
  },
  {
    tool: "measure" as const,
    icon: Ruler,
    label: "Measure",
    shortcut: "Alt+M",
  },
  { tool: "pricerange" as const, icon: ArrowUpDown, label: "Price Range", shortcut: "" },
  { tool: "daterange" as const, icon: ArrowLeftRight, label: "Date Range", shortcut: "" },
] satisfies Array<{
  tool: DrawingTool;
  icon: LucideIcon;
  label: string;
  shortcut: string;
}>;
