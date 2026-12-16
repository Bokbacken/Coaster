import type { CoasterParams, CoasterShape } from "../utils/types";
import { validateParams } from "../utils/validators";
import { polygonHeight, polygonWithHeight, roundingIsLimited, starDepthLimits, unlockedPolygon } from "../utils/geometry";
import ColorPicker from "./ColorPicker";

export default function ParameterPanel({ params, onChange, palette }: {
  params: CoasterParams;
  onChange: (params: CoasterParams) => void;
  palette?: readonly { name: string; hex: string; loaded?: boolean }[];
}) {
  const update = <K extends keyof CoasterParams>(key: K, value: CoasterParams[K]) => onChange({ ...params, [key]: value });
  const { errors, warnings } = validateParams(params);
  const limits = starDepthLimits(params);
  const derivedHeight = params.shape === "polygon" ? polygonHeight(params) : params.height;
  const numeric = (key: "diameter" | "height" | "cornerRadius" | "starDepth" | "innerCornerRadius" | "outerCornerRadius" | "totalThickness" | "colorDepth", label: string, min: number, max: number, step: number) => (
    <label className="number-control">{label}<span><input type="number" min={min} max={max} step={step} value={Number.isFinite(params[key]) ? params[key] : ""} onChange={(event) => {
      const value = event.target.valueAsNumber;
      if (key === "diameter" && params.shape === "polygon" && !params.polygonEqualSides && Number.isFinite(value) && value > 0 && Number.isFinite(derivedHeight)) {
        onChange(polygonWithHeight({ ...params, diameter: value }, derivedHeight));
      } else update(key, value);
    }} /><span>mm</span></span></label>
  );
  return (
    <div className="parameters">
      <h3>Coaster shape</h3>
      <div className="shape-grid" role="group" aria-label="Coaster shape">
        {([["circle", "○", "Circle"], ["cloud", "☁", "Cloud"], ["polygon", "⬡", "Polygon"], ["star", "☆", "Star"]] as [CoasterShape, string, string][]).map(([id, icon, label]) => (
          <button type="button" key={id} aria-pressed={params.shape === id} className={`shape-button ${params.shape === id ? "active" : ""}`} onClick={() => update("shape", id)}><span aria-hidden="true">{icon}</span>{label}</button>
        ))}
      </div>
      {numeric("diameter", params.shape === "circle" ? "Diameter" : params.shape === "star" ? "Nominal tip circle diameter" : "Width", 10, 200, 1)}
      {params.shape === "roundedRect" && numeric("height", "Height", 10, 200, 1)}
      {params.shape === "polygon" && (params.polygonEqualSides
        ? <label className="number-control">Derived height<span><input type="number" value={Number.isFinite(derivedHeight) ? Number(derivedHeight.toFixed(3)) : ""} readOnly /><span>mm</span></span></label>
        : <label className="number-control">Height<span><input type="number" min={10} max={250} step={0.1} value={Number.isFinite(derivedHeight) ? Number(derivedHeight.toFixed(3)) : ""} onChange={(event) => onChange(polygonWithHeight(params, event.target.valueAsNumber))} /><span>mm</span></span></label>)}
      {(params.shape === "triangle" || params.shape === "roundedRect") && numeric(
        "cornerRadius", "Corner radius", 0,
        params.shape === "triangle" ? params.diameter * Math.sqrt(3) / 6 : Math.min(params.diameter, params.height) / 2, 0.5,
      )}
      {params.shape === "polygon" && <>
        <label className="number-control" htmlFor="polygon-sides">Number of sides<select id="polygon-sides" value={params.polygonSides} onChange={(event) => update("polygonSides", Number(event.target.value))}>{Array.from({ length: 10 }, (_, i) => i + 3).map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
        <div className="options"><label><input type="checkbox" checked={params.polygonEqualSides} onChange={(event) => onChange(event.target.checked ? { ...params, polygonEqualSides: true } : unlockedPolygon(params))} /><span>Equal-length sides<small>Derive height for a regular polygon</small></span></label></div>
        {numeric("outerCornerRadius", "Corner radius", 0, Math.min(params.diameter, params.polygonEqualSides ? polygonHeight({ ...params, outerCornerRadius: 0, compensateRounding: false }) : params.height) / 4, 0.5)}
      </>}
      {(params.shape === "polygon" || params.shape === "star") && <div className="options"><label><input type="checkbox" checked={params.compensateRounding} onChange={(event) => update("compensateRounding", event.target.checked)} /><span>Compensate rounding for width<small>{params.shape === "polygon" ? "Keep the finished outline at the entered width." : "Keep the nominal sharp star's width. Compensated tips can extend beyond the nominal tip circle."} Radii and star depth remain in mm.</small></span></label></div>}
      {params.shape === "star" && <>
        <label className="number-control" htmlFor="star-points">Number of points<select id="star-points" value={params.starPoints} onChange={(event) => update("starPoints", Number(event.target.value))}>{Array.from({ length: 10 }, (_, i) => i + 3).map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
        {numeric("starDepth", "Point depth", Math.ceil(limits.min * 10) / 10, Math.floor(limits.max * 10) / 10, 0.1)}
        <small>Depth from the tip-to-tip chord: zero is a polygon; positive is inward, negative outward.</small>
        {numeric("outerCornerRadius", "Outer corner radius", 0, params.diameter / 4, 0.5)}
        {numeric("innerCornerRadius", "Inner corner radius", 0, params.diameter / 4, 0.5)}
      </>}
      {(params.shape === "polygon" || params.shape === "star") && <small>{roundingIsLimited(params) ? "Warning: requested corner radius is reduced where neighboring corners meet." : "Corner radii are limited where neighboring corners meet."}</small>}
      {numeric("totalThickness", "Thickness", 1, 5, 0.1)}
      {numeric("colorDepth", "Color depth", 0.2, 1, 0.1)}
      <label className="number-control" htmlFor="layer-height">Layer height<select id="layer-height" value={params.layerHeight} onChange={(event) => update("layerHeight", Number(event.target.value))}><option value={0.2}>0.2 mm</option><option value={0.1}>0.1 mm</option></select></label>
      <ColorPicker compact id="base" title="Base filament" palette={palette} color={params.supportColor} onChange={(value) => update("supportColor", value)} />
      {params.doubleSided && <ColorPicker compact id="core" title="Middle/core filament" palette={palette} color={params.coreColor} onChange={(value) => update("coreColor", value)} />}
      <div className="options">
        <label><input type="checkbox" checked={params.extendBase} onChange={(event) => update("extendBase", event.target.checked)} /><span>Extend base to artwork<small>Support overhangs inside the 800 × 800 workspace</small></span></label>
        <label><input type="checkbox" checked={params.doubleSided} onChange={(event) => onChange({ ...params, doubleSided: event.target.checked, sameDesignBothSides: event.target.checked ? params.sameDesignBothSides : false })} /><span>Double-sided<small>Enable artwork on the back</small></span></label>
        {params.doubleSided && <><label><input type="checkbox" checked={params.sameDesignBothSides} onChange={(event) => update("sameDesignBothSides", event.target.checked)} /><span>Same design on both sides<small>Design once; use the front artwork on both sides</small></span></label>
          {params.sameDesignBothSides && <>
            <label><input type="checkbox" checked={params.sameDesignFlipHorizontal} onChange={(event) => update("sameDesignFlipHorizontal", event.target.checked)} /><span>Flip back horizontally</span></label>
            <label><input type="checkbox" checked={params.sameDesignFlipVertical} onChange={(event) => update("sameDesignFlipVertical", event.target.checked)} /><span>Flip back vertically</span></label>
          </>}
        </>}
        <label><input type="checkbox" checked={params.mirrorImage} onChange={(event) => update("mirrorImage", event.target.checked)} /><span>Mirror design<small>Flip all artwork horizontally; does not make colors run through the coaster. For that, use Image → Image colors through entire coaster.</small></span></label>
      </div>
      {(errors.length > 0 || warnings.length > 0) && <div className="validation" aria-live="polite">{errors.map((error) => <p className="error" key={error}>{error}</p>)}{warnings.map((warning) => <p key={warning}>{warning}</p>)}</div>}
    </div>
  );
}
