"use client";

import dynamic from "next/dynamic";
import { useCallback, useRef, useState } from "react";
import ColorPicker from "./components/ColorPicker";
import ExportButton from "./components/ExportButton";
import MenuBar from "./components/MenuBar";
import ParameterPanel from "./components/ParameterPanel";
import Preview3D from "./components/Preview3D";
import ToolBar from "./components/ToolBar";
import { defaults, type CanvasHandle, type DesignSnapshot, type FontChoice, type Stamp, type Tool } from "./utils/types";
import { usedColors } from "./utils/colors";
import { bambuColors } from "./utils/colors";
import { clipartIds, minimumStampSize, stampGraphics, stampIds } from "./utils/stamps";
import { DESIGN_SIZE, WORKSPACE_MARGIN, WORKSPACE_SIZE } from "./utils/canvasSize";

const CoasterCanvas = dynamic(() => import("./components/CoasterCanvas"), {
  ssr: false,
  loading: () => <div className="canvas-loading">Preparing your workspace…</div>,
});

export default function Home() {
  const [params, setParams] = useState(defaults);
  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#DC2626");
  const [brushSize, setBrushSize] = useState(12);
  const [stamp, setStamp] = useState<Stamp>("heart");
  const [stampSize, setStampSize] = useState(100);
  const [textValue, setTextValue] = useState("Coaster Studio");
  const [textSizeMm, setTextSizeMm] = useState(5);
  const [textFont, setTextFont] = useState<FontChoice>("Arial");
  const [curvedText, setCurvedText] = useState(false);
  const [textInsetMm, setTextInsetMm] = useState(4);
  const [snapshot, setSnapshot] = useState<DesignSnapshot | null>(null);
  const [history, setHistory] = useState([false, false]);
  const [busy, setBusy] = useState(false);
  const [canvasBusy, setCanvasBusy] = useState(false);
  const [colorLimit, setColorLimit] = useState(12);
  const [filamentPalette, setFilamentPalette] = useState(bambuColors);
  const canvas = useRef<CanvasHandle>(null);
  const designColors = usedColors(params.supportColor, snapshot?.colors ?? [],
    params.doubleSided ? [params.coreColor] : []);
  const maxDimension = params.shape === "roundedRect" ? Math.max(params.diameter, params.height) : params.diameter;
  const outerMarginMm = Number.isFinite(maxDimension)
    ? (WORKSPACE_MARGIN * maxDimension / DESIGN_SIZE).toFixed(1) : "—";
  const updateFilamentPalette = useCallback((palette: { name: string; hex: string }[]) => setFilamentPalette(palette), []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand"><span className="brand-icon" aria-hidden="true">◉</span><div><h1>Coaster Studio</h1><p>A little canvas. A real creation.</p></div></div>
        <div className="header-badges"><span className="badge"><span className="status-dot" /> Local & private</span><span className="version">V1.0</span></div>
      </header>

      <MenuBar
        canvas={canvas}
        params={params}
        colorLimit={colorLimit}
        disabled={busy || canvasBusy || !snapshot}
        onOpen={(loadedParams, limit) => {
          setParams(loadedParams);
          setColorLimit(limit);
          setTool("select");
        }}
        onImport={async (image, colors, throughColor) => {
          if (!canvas.current) throw new Error("The editor is not ready yet.");
          await canvas.current.addImportedImage(image, colors, throughColor);
          setTool("select");
        }}
        onPaletteChange={updateFilamentPalette}
      />
      <div className="toolstrip">
        <span className="toolstrip-label">Tools</span>
        <ToolBar tool={tool} onToolChange={setTool} />
        <div className="toolstrip-history" aria-label="History">
          <button type="button" disabled={!history[0] || busy || canvasBusy} onClick={() => canvas.current?.undo()} title="Undo (Z)" aria-label="Undo">↶</button>
          <button type="button" disabled={!history[1] || busy || canvasBusy} onClick={() => canvas.current?.redo()} title="Redo (Y)" aria-label="Redo">↷</button>
        </div>
      </div>

      <main className="workspace">
        <aside className="tools-panel panel" aria-label="Drawing tools">
          <div className="section-heading"><span>01</span><h2>Tool settings</h2></div>
          <fieldset disabled={busy || canvasBusy}>
            <ColorPicker color={color} palette={filamentPalette} onChange={setColor} />
            <div className="control-section">
              <label className="range-label" htmlFor="brush-size">Brush width <output>{brushSize} px</output></label>
              <input id="brush-size" type="range" min="2" max="60" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} />
            </div>
            <div className="control-section">
              <h3>Stamps</h3>
              <div className="stamp-grid">
                {stampIds.map((id) => {
                  const graphic = stampGraphics[id];
                  return (
                    <button type="button" className={`stamp-button ${stamp === id && tool === "stamp" ? "active" : ""}`} key={id} title={`${graphic.label} stamp`} aria-label={`${graphic.label} stamp`} aria-pressed={stamp === id && tool === "stamp"} onClick={() => { setStamp(id); setTool("stamp"); }}>
                      <svg viewBox="0 0 100 100" aria-hidden="true">
                        {graphic.layers.map((layer, index) => <path key={index} d={layer.path} fill={layer.color ?? "currentColor"} />)}
                      </svg>
                      <span>{graphic.label}</span>
                    </button>
                  );
                })}
              </div>
              <h3 className="clipart-heading">Fish and bird clipart</h3>
              <div className="stamp-grid clipart-grid">
                {clipartIds.map((id) => {
                  const graphic = stampGraphics[id];
                  return (
                    <button type="button" className={`stamp-button ${stamp === id && tool === "stamp" ? "active" : ""}`} key={id} title={`Add ${graphic.label} clipart`} aria-label={`Add ${graphic.label} clipart`} aria-pressed={stamp === id && tool === "stamp"} onClick={() => { setStamp(id); setStampSize((size) => Math.max(minimumStampSize(id, params.diameter), size)); setTool("stamp"); }}>
                      <svg viewBox="0 0 100 100" aria-hidden="true">
                        {graphic.layers.map((layer, index) => <path key={index} d={layer.path} fill={layer.color ?? "currentColor"} />)}
                      </svg>
                      <span>{graphic.label}</span>
                    </button>
                  );
                })}
              </div>
              <label className="range-label" htmlFor="stamp-size">Stamp size <output>{Math.max(minimumStampSize(stamp, params.diameter), stampSize)} px</output></label>
              <input id="stamp-size" type="range" min={minimumStampSize(stamp, params.diameter)} max="300" value={Math.max(minimumStampSize(stamp, params.diameter), stampSize)} onChange={(event) => setStampSize(Number(event.target.value))} />
              {stampGraphics[stamp].category === "clipart" && <p className="stamp-print-note">Animal size adapts to coaster diameter to keep details at least 0.4 mm wide.</p>}
            </div>
            <div className="control-section text-controls">
              <div className="text-heading"><h3>Text</h3><button type="button" onClick={() => setTool("text")} aria-pressed={tool === "text"}>Add text</button></div>
              <label className="sr-only" htmlFor="design-text">Text to place</label>
              <textarea id="design-text" rows={2} maxLength={80} value={textValue} onChange={(event) => setTextValue(event.target.value)} placeholder="Write something…" />
              <label className="number-control" htmlFor="text-font">Typeface<select id="text-font" value={textFont} onChange={(event) => setTextFont(event.target.value as FontChoice)}><option>Arial</option><option>Georgia</option><option>monospace</option></select></label>
              <label className="number-control" htmlFor="text-size">Size<input id="text-size" type="number" min={2} max={20} step={0.5} value={textSizeMm} onChange={(event) => setTextSizeMm(Number(event.target.value))} /><span>mm</span></label>
              <label className="text-toggle"><input type="checkbox" checked={curvedText} onChange={(event) => setCurvedText(event.target.checked)} /><span>Follow coaster top edge</span></label>
              {curvedText && <label className="number-control" htmlFor="text-inset">Gap from edge<input id="text-inset" type="number" min={0} max={20} step={0.5} value={textInsetMm} onChange={(event) => setTextInsetMm(Number(event.target.value))} /><span>mm</span></label>}
              <p className="text-help">{curvedText ? "Text follows the top edge; the gap is measured from the outside of the letters." : "Click the canvas to place. Select the text to move, rotate or resize it."}</p>
            </div>
            <button type="button" className="text-button delete-button" onClick={() => canvas.current?.deleteSelection()}>Delete selection</button>
            <button type="button" className="text-button" onClick={() => { if (window.confirm("Clear this design? You can undo this.")) canvas.current?.clear(); }}>Clear canvas <kbd>⇧ C</kbd></button>
          </fieldset>
        </aside>

        <section className="drawing-panel" aria-label="Design workspace">
          <div className="canvas-heading">
            <div className="canvas-actions" role="group" aria-label="Canvas actions">
              <button type="button" disabled={!history[0] || busy || canvasBusy} onClick={() => canvas.current?.undo()} title="Undo (Z)" aria-label="Undo">↶ <span>Undo</span> <kbd>Z</kbd></button>
              <button type="button" disabled={!history[1] || busy || canvasBusy} onClick={() => canvas.current?.redo()} title="Redo (Y)" aria-label="Redo">↷ <span>Redo</span> <kbd>Y</kbd></button>
              <button type="button" disabled={busy || canvasBusy} onClick={() => canvas.current?.deleteSelection()} title="Delete selection (Del)" aria-label="Delete selection">⌫ <span>Delete</span> <kbd>Del</kbd></button>
              <button type="button" disabled={busy || canvasBusy} onClick={() => { if (window.confirm("Clear this design? You can undo this.")) canvas.current?.clear(); }} title="Clear canvas (Shift+C)" aria-label="Clear canvas">⌧ <span>Clear</span> <kbd>⇧ C</kbd></button>
            </div>
          </div>
          <div className="canvas-stage" style={{ pointerEvents: busy || canvasBusy ? "none" : undefined }} aria-busy={busy || canvasBusy}>
            <CoasterCanvas ref={canvas} disabled={busy} params={params} tool={tool} color={color} brushSize={brushSize} stamp={stamp} stampSize={stampSize} textValue={textValue} textSizeMm={textSizeMm} textFont={textFont} curvedText={curvedText} textInsetMm={textInsetMm} onChange={setSnapshot} onBusyChange={setCanvasBusy} onHistoryChange={(undo, redo) => setHistory([undo, redo])} />
          </div>
          <div className="canvas-footer"><span><span className="status-dot" /> {WORKSPACE_SIZE} × {WORKSPACE_SIZE} workspace · {DESIGN_SIZE} × {DESIGN_SIZE} design + {WORKSPACE_MARGIN} margin / side</span><span>Outer margin ±{outerMarginMm} mm</span></div>
          <div className="tip-card"><span aria-hidden="true">✦</span><p><strong>Made for your imagination.</strong> Draw, layer colors, or drop in a stamp. Select any object to move, resize, or rotate it.</p></div>
        </section>

        <aside className="settings-panel panel" aria-label="Coaster settings">
          <div className="section-heading"><span>02</span><h2>Make it yours</h2></div>
          <fieldset disabled={busy || canvasBusy}><ParameterPanel params={params} palette={filamentPalette} onChange={setParams} /></fieldset>
          <div className="control-section filament-limit">
            <label htmlFor="color-limit">Available filament colors <input id="color-limit" type="number" min={1} max={32} step={1} disabled={busy || canvasBusy} value={colorLimit} onChange={(event) => {
              const value = event.target.valueAsNumber;
              if (Number.isFinite(value)) setColorLimit(Math.max(1, Math.min(32, Math.round(value))));
            }} /></label>
            <p aria-live="polite" className={designColors.length > colorLimit ? "color-warning" : ""}>
              {designColors.length} possible colors, including base{params.doubleSided ? " and core" : ""} / {colorLimit} available.
              {designColors.length > colorLimit && " Your design may exceed the limit. Hidden or covered colors may not appear in the export."}
            </p>
            <p>Final printable colors are checked before download.</p>
          </div>
          <Preview3D snapshot={snapshot} params={params} />
          <ExportButton snapshot={snapshot} params={params} colorLimit={colorLimit} disabled={canvasBusy} onBusyChange={setBusy} />
          <p className="export-note">Multi-color 3MF · Bambu Studio<br />Generated on your device. No uploads.</p>
        </aside>
      </main>
      <footer className="status-bar" aria-live="polite"><span>Zoom 100% <span className="status-divider">|</span> {snapshot?.objectCount ?? 0} objects <span className="status-divider">|</span> Last: {snapshot?.lastAction ?? "Fresh canvas"}</span><span>DESIGNED TO BE HELD.</span></footer>
    </div>
  );
}
