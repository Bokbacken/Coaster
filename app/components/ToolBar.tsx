import type { Tool } from "../utils/types";

const tools: { id: Tool; icon: string; label: string; hint: string }[] = [
  { id: "select", icon: "↖", label: "Select", hint: "Move, resize and rotate objects" },
  { id: "pencil", icon: "✎", label: "Pencil", hint: "Draw freehand" },
  { id: "line", icon: "╱", label: "Line", hint: "Click two endpoints" },
  { id: "polygon", icon: "⬡", label: "Polygon / star", hint: "Drag to draw a polygon or star" },
  { id: "circle", icon: "○", label: "Circle", hint: "Drag to draw a circle" },
  { id: "spline", icon: "〰", label: "Spline", hint: "Click at least 5 points, right-click to finish" },
  { id: "fill", icon: "◕", label: "Fill", hint: "Fill a connected color region" },
  { id: "eraser", icon: "⌫", label: "Eraser", hint: "Erase an area to reveal the base" },
  { id: "stamp", icon: "✦", label: "Stamp", hint: "Click to place the selected stamp" },
  { id: "text", icon: "T", label: "Text", hint: "Place text; select it afterward to rotate or resize" },
  { id: "soundTrack", icon: "♫", label: "Sound track", hint: "Place a raised, single-color sound track" },
];

export default function ToolBar({ tool, onToolChange }: { tool: Tool; onToolChange: (tool: Tool) => void }) {
  return <div className="tool-grid" role="group" aria-label="Tools">{tools.map(({ id, icon, label, hint }) => (
    <button type="button" key={id} className={`tool-button ${tool === id ? "active" : ""}`} aria-pressed={tool === id} title={hint} onClick={() => onToolChange(id)}><span aria-hidden="true">{icon}</span>{label}</button>
  ))}</div>;
}
