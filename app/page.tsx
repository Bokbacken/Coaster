"use client";

import dynamic from "next/dynamic";
import { useCallback, useRef, useState } from "react";
import ColorPicker from "./components/ColorPicker";
import MenuBar from "./components/MenuBar";
import ToolBar from "./components/ToolBar";
import { defaults, type CanvasHandle, type DesignSnapshot, type FontChoice, type Stamp, type Tool, type WordArtStyle } from "./utils/types";
import { usedColors } from "./utils/colors";
import { bambuColors } from "./utils/colors";
import { minimumStampSize, stampGraphics, stampIds } from "./utils/stamps";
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
  const [wordArtStyle, setWordArtStyle] = useState<WordArtStyle>("classic");
  const [curvedText, setCurvedText] = useState(false);
  const [textInsetMm, setTextInsetMm] = useState(4);
  const [snapshot, setSnapshot] = useState<DesignSnapshot | null>(null);
  const [history, setHistory] = useState([false, false]);
  const [busy, setBusy] = useState(false);
  const [canvasBusy, setCanvasBusy] = useState(false);
  const [amsCount, setAmsCount] = useState(3);
  const colorLimit = Math.max(1, 4 * amsCount);
  const [filamentPalette, setFilamentPalette] = useState<readonly { name: string; hex: string; loaded?: boolean }[]>(bambuColors);
  const canvas = useRef<CanvasHandle>(null);
  const designColors = usedColors(params.supportColor, snapshot?.colors ?? [],
    params.doubleSided ? [params.coreColor] : []);
  const maxDimension = params.shape === "roundedRect" ? Math.max(params.diameter, params.height) : params.diameter;
  const outerMarginMm = Number.isFinite(maxDimension)
    ? (WORKSPACE_MARGIN * maxDimension / DESIGN_SIZE).toFixed(1) : "—";
  const updateFilamentPalette = useCallback((palette: { name: string; hex: string; loaded?: boolean }[]) => setFilamentPalette(palette), []);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand"><span className="brand-icon" aria-hidden="true">◉</span><div><h1>Coaster Studio</h1><p>A little canvas. A real creation.</p></div></div>
        <div className="header-badges"><span className="badge"><span className="status-dot" /> Local network</span><span className="version">V1.0</span></div>
      </header>

      <MenuBar
        canvas={canvas}
        params={params}
        colorLimit={colorLimit}
        amsCount={amsCount}
        disabled={busy || canvasBusy || !snapshot}
        canvasBusy={canvasBusy}
        snapshot={snapshot}
        designColorCount={designColors.length}
        palette={filamentPalette}
        onParamsChange={setParams}
        onBusyChange={setBusy}
        onAmsCountChange={setAmsCount}
        onOpen={(loadedParams) => {
          setParams(loadedParams);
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
      <fieldset className="text-controls toolbar-text-controls" disabled={busy || canvasBusy} aria-label="Text settings">
        <button type="button" onClick={() => setTool("text")} aria-pressed={tool === "text"}>Add text</button>
        <label htmlFor="design-text">Text</label>
        <textarea id="design-text" rows={1} maxLength={80} value={textValue} onChange={(event) => setTextValue(event.target.value)} placeholder="Write something…" />
        <label htmlFor="text-font">Typeface</label>
        <select id="text-font" value={textFont} onChange={(event) => setTextFont(event.target.value as FontChoice)}><option>Arial</option><option>Georgia</option><option>monospace</option></select>
        <label htmlFor="wordart-style">Text style</label>
        <select id="wordart-style" value={wordArtStyle} onChange={(event) => setWordArtStyle(event.target.value as WordArtStyle)} aria-label="WordArt style">
          <option value="classic">Classic</option><option value="bold">Bold</option><option value="outline">Outline</option><option value="boldOutline">Bold outline</option>
        </select>
        <label htmlFor="text-size">Size</label>
        <input id="text-size" type="number" min={2} max={20} step={0.5} value={textSizeMm} onChange={(event) => setTextSizeMm(Number(event.target.value))} /><span>mm</span>
        <label className="text-toggle"><input type="checkbox" checked={curvedText} onChange={(event) => setCurvedText(event.target.checked)} /><span>Follow coaster top edge</span></label>
        {curvedText && <><label htmlFor="text-inset">Gap from edge</label><input id="text-inset" type="number" min={0} max={20} step={0.5} value={textInsetMm} onChange={(event) => setTextInsetMm(Number(event.target.value))} /><span>mm</span></>}
        <span className="text-help">{curvedText ? "Gap is measured from the outside of the letters." : "Click the canvas to place text."}</span>
      </fieldset>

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
                        {graphic.layers.map((layer, index) => <path key={index} d={layer.path} fill="currentColor" />)}
                      </svg>
                      <span>{graphic.label}</span>
                    </button>
                  );
                })}
              </div>
              <label className="range-label" htmlFor="stamp-size">Stamp size <output>{Math.max(minimumStampSize(stamp, params.diameter), stampSize)} px</output></label>
              <input id="stamp-size" type="range" min={minimumStampSize(stamp, params.diameter)} max="300" value={Math.max(minimumStampSize(stamp, params.diameter), stampSize)} onChange={(event) => setStampSize(Number(event.target.value))} />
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
            <CoasterCanvas ref={canvas} disabled={busy} params={params} tool={tool} color={color} brushSize={brushSize} stamp={stamp} stampSize={stampSize} textValue={textValue} textSizeMm={textSizeMm} textFont={textFont} wordArtStyle={wordArtStyle} curvedText={curvedText} textInsetMm={textInsetMm} onChange={setSnapshot} onBusyChange={setCanvasBusy} onHistoryChange={(undo, redo) => setHistory([undo, redo])} />
          </div>
          <div className="canvas-footer"><span><span className="status-dot" /> {WORKSPACE_SIZE} × {WORKSPACE_SIZE} workspace · {DESIGN_SIZE} × {DESIGN_SIZE} design + {WORKSPACE_MARGIN} margin / side</span><span>Outer margin ±{outerMarginMm} mm</span></div>
          <div className="tip-card"><span aria-hidden="true">✦</span><p><strong>Made for your imagination.</strong> Draw, layer colors, or drop in a stamp. Select any object to move, resize, or rotate it.</p></div>
        </section>

      </main>
      <footer className="status-bar" aria-live="polite"><span>Zoom 100% <span className="status-divider">|</span> {snapshot?.objectCount ?? 0} objects <span className="status-divider">|</span> Last: {snapshot?.lastAction ?? "Fresh canvas"}</span><span>DESIGNED TO BE HELD.</span></footer>
    </div>
  );
}
