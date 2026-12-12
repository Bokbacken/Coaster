import type { CoasterParams, CoasterShape } from "../utils/types";
import { validateParams } from "../utils/validators";
import ColorPicker from "./ColorPicker";

export default function ParameterPanel({ params, onChange, palette }: {
  params: CoasterParams;
  onChange: (params: CoasterParams) => void;
  palette?: readonly { name: string; hex: string; loaded?: boolean }[];
}) {
  const update = <K extends keyof CoasterParams>(key: K, value: CoasterParams[K]) => onChange({ ...params, [key]: value });
  const { errors, warnings } = validateParams(params);
  const numeric = (key: "diameter" | "height" | "cornerRadius" | "starDepth" | "innerCornerRadius" | "outerCornerRadius" | "totalThickness" | "colorDepth", label: string, min: number, max: number, step: number) => (
    <label className="number-control">{label}<span><input type="number" min={min} max={max} step={step} value={Number.isFinite(params[key]) ? params[key] : ""} onChange={(event) => update(key, event.target.valueAsNumber)} /><span>mm</span></span></label>
  );
  return (
    <div className="parameters">
      <h3>Coaster shape</h3>
      <div className="shape-grid" role="group" aria-label="Coaster shape">
        {([["circle", "○", "Circle"], ["triangle", "△", "Triangle"], ["roundedRect", "▢", "Rounded"], ["cloud", "☁", "Cloud"], ["polygon", "⬡", "Polygon"], ["star", "☆", "Star"]] as [CoasterShape, string, string][]).map(([id, icon, label]) => (
          <button type="button" key={id} aria-pressed={params.shape === id} className={`shape-button ${params.shape === id ? "active" : ""}`} onClick={() => update("shape", id)}><span aria-hidden="true">{icon}</span>{label}</button>
        ))}
      </div>
      {numeric("diameter", params.shape === "circle" ? "Diameter" : "Width", 50, 200, 1)}
      {params.shape === "roundedRect" && numeric("height", "Height", 50, 200, 1)}
      {(params.shape === "triangle" || params.shape === "roundedRect") && numeric(
        "cornerRadius", "Corner radius", 0,
        params.shape === "triangle" ? params.diameter * Math.sqrt(3) / 6 : Math.min(params.diameter, params.height) / 2, 0.5,
      )}
      {params.shape === "polygon" && <>
        <label className="number-control" htmlFor="polygon-sides">Number of sides<select id="polygon-sides" value={params.polygonSides} onChange={(event) => update("polygonSides", Number(event.target.value))}>{Array.from({ length: 10 }, (_, i) => i + 3).map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
        {numeric("outerCornerRadius", "Corner radius", 0, Math.min(25, params.diameter / 4), 0.5)}
      </>}
      {params.shape === "star" && <>
        <label className="number-control" htmlFor="star-points">Number of points<select id="star-points" value={params.starPoints} onChange={(event) => update("starPoints", Number(event.target.value))}>{Array.from({ length: 10 }, (_, i) => i + 3).map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
        {numeric("starDepth", "Point depth", 1, Math.min(90, params.diameter * 0.45), 0.5)}
        {numeric("outerCornerRadius", "Outer corner radius", 0, Math.min(25, params.diameter / 4), 0.5)}
        {numeric("innerCornerRadius", "Inner corner radius", 0, Math.min(25, params.diameter / 4), 0.5)}
      </>}
      {numeric("totalThickness", "Thickness", 1, 5, 0.1)}
      {numeric("colorDepth", "Color depth", 0.2, 1, 0.1)}
      <label className="number-control" htmlFor="layer-height">Layer height<select id="layer-height" value={params.layerHeight} onChange={(event) => update("layerHeight", Number(event.target.value))}><option value={0.2}>0.2 mm</option><option value={0.1}>0.1 mm</option></select></label>
      <ColorPicker compact id="base" title="Base filament" palette={palette} color={params.supportColor} onChange={(value) => update("supportColor", value)} />
      {params.doubleSided && <ColorPicker compact id="core" title="Middle/core filament" palette={palette} color={params.coreColor} onChange={(value) => update("coreColor", value)} />}
      <div className="options">
        <label><input type="checkbox" checked={params.extendBase} onChange={(event) => update("extendBase", event.target.checked)} /><span>Extend base to artwork<small>Support overhangs inside the 800 × 800 workspace</small></span></label>
        <label><input type="checkbox" checked={params.doubleSided} onChange={(event) => update("doubleSided", event.target.checked)} /><span>Double-sided<small>Repeat the design underneath</small></span></label>
        <label><input type="checkbox" checked={params.mirrorImage} onChange={(event) => update("mirrorImage", event.target.checked)} /><span>Mirror design<small>Flip all artwork horizontally; does not make colors run through the coaster. For that, use Image → Image colors through entire coaster.</small></span></label>
      </div>
      {(errors.length > 0 || warnings.length > 0) && <div className="validation" aria-live="polite">{errors.map((error) => <p className="error" key={error}>{error}</p>)}{warnings.map((warning) => <p key={warning}>{warning}</p>)}</div>}
    </div>
  );
}
