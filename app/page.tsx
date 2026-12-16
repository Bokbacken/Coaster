"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import ColorPicker from "./components/ColorPicker";
import MenuBar from "./components/MenuBar";
import ToolBar from "./components/ToolBar";
import { defaults, type CanvasHandle, type DesignSnapshot, type DrawingShapeSettings, type FontChoice, type ImageSelection, type ObjectClipboard, type SelectionCapabilities, type Stamp, type TextSelectionSettings, type Tool, type WordArtStyle } from "./utils/types";
import { usedColors } from "./utils/colors";
import { bambuColors } from "./utils/colors";
import { minimumStampSize, stampGraphics, stampIds } from "./utils/stamps";
import { DESIGN_SIZE, WORKSPACE_MARGIN, WORKSPACE_SIZE } from "./utils/canvasSize";
import { physicalScale } from "./utils/geometry";
import { clearRecoverySession, readRecoverySession, writeRecoverySession } from "./utils/sessionRecovery";
import { parseProject } from "./utils/project";
import { DEFAULT_SOUND_TRACK_NOTES, parseSoundTrackNotes, type SoundTrackSettings } from "./utils/soundTrack";

const CoasterCanvas = dynamic(() => import("./components/CoasterCanvas"), {
  ssr: false,
  loading: () => <div className="canvas-loading">Preparing your workspace…</div>,
});

const noSelection: SelectionCapabilities = { count: 0, canGroup: false, canUngroup: false, positionLocked: false };

export default function Home() {
  const [params, setParams] = useState(defaults);
  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#DC2626");
  const [brushSize, setBrushSize] = useState(2);
  const [nozzleSize, setNozzleSize] = useState(0.4);
  const brushWidthMm = brushSize * nozzleSize;
  const [drawingShape, setDrawingShape] = useState<DrawingShapeSettings>({ shape: "polygon", polygonSides: 6, polygonEqualSides: true, compensateRounding: false, starPoints: 5, starDepth: 0, innerCornerRadius: 0, outerCornerRadius: 0, filled: true });
  const [drawingShapeSelected, setDrawingShapeSelected] = useState(false);
  const [stamp, setStamp] = useState<Stamp>("heart");
  const [stampSize, setStampSize] = useState(100);
  const [textValue, setTextValue] = useState("Coaster Studio");
  const [textSizeMm, setTextSizeMm] = useState(5);
  const [textFont, setTextFont] = useState<FontChoice>("Arial");
  const [wordArtStyle, setWordArtStyle] = useState<WordArtStyle>("classic");
  const [curvedText, setCurvedText] = useState(false);
  const [textInsetMm, setTextInsetMm] = useState(4);
  const [textPathMode, setTextPathMode] = useState(false);
  const [textCircleMode, setTextCircleMode] = useState(false);
  const [textCircleRadiusMm, setTextCircleRadiusMm] = useState(25);
  const [textCircleAngle, setTextCircleAngle] = useState(0);
  const [textCircleClockwise, setTextCircleClockwise] = useState(true);
  const [textPathPointCount, setTextPathPointCount] = useState<3 | 4 | 5>(3);
  const [textSpacingMm, setTextSpacingMm] = useState(0);
  const [textShadowEnabled, setTextShadowEnabled] = useState(false);
  const [textShadowColor, setTextShadowColor] = useState("#202020");
  const [textShadowOffsetMm, setTextShadowOffsetMm] = useState(1);
  const [soundTrackWidthMm, setSoundTrackWidthMm] = useState(7.5);
  const [soundTrackHeightMm, setSoundTrackHeightMm] = useState(0.6);
  const [soundTrackSpacingMm, setSoundTrackSpacingMm] = useState(0.6);
  const [soundTrackColor, setSoundTrackColor] = useState("#DC2626");
  const [soundTrackNotesText, setSoundTrackNotesText] = useState(DEFAULT_SOUND_TRACK_NOTES.map(({ name, lengthMm }) =>
    `${name}, ${lengthMm}, 0.6`).join("\n"));
  const [soundTrackSelected, setSoundTrackSelected] = useState(false);
  const [splineSelection, setSplineSelection] = useState<{ points: [number, number][]; mmPerPixel: number } | null>(null);
  const [objectStyleSelection, setObjectStyleSelection] = useState<{ color: string; widthPx: number; opacity: number; type: string } | null>(null);
  const [textSelected, setTextSelected] = useState(false);
  const [snapshots, setSnapshots] = useState<[DesignSnapshot | null, DesignSnapshot | null]>([null, null]);
  const [histories, setHistories] = useState<[[boolean, boolean], [boolean, boolean]]>([[false, false], [false, false]]);
  const [singleSelections, setSingleSelections] = useState<[boolean, boolean]>([false, false]);
  const [selections, setSelections] = useState<[SelectionCapabilities, SelectionCapabilities]>([noSelection, noSelection]);
  const [alignmentTarget, setAlignmentTarget] = useState<"selection" | "plate">("selection");
  const [rotationStep, setRotationStep] = useState(15);
  const [skewStep, setSkewStep] = useState(5);
  const [hasClipboard, setHasClipboard] = useState(false);
  const clipboard = useRef<ObjectClipboard | null>(null);
  const [imageSelections, setImageSelections] = useState<[ImageSelection | null, ImageSelection | null]>([null, null]);
  const [side, setSide] = useState<0 | 1>(0);
  const [hasBack, setHasBack] = useState(false);
  const [projectName, setProjectName] = useState("Untitled coaster");
  const [sharedProjectId, setSharedProjectId] = useState<string | null>(null);
  const [sharedProjectName, setSharedProjectName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [canvasBusy, setCanvasBusy] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const dirtySession = useRef(false);
  const restoringSession = useRef(false);
  const [amsCount, setAmsCount] = useState(3);
  const colorLimit = Math.max(1, 4 * amsCount);
  const [filamentPalette, setFilamentPalette] = useState<readonly { name: string; hex: string; loaded?: boolean }[]>(bambuColors);
  const frontCanvas = useRef<CanvasHandle>(null);
  const backCanvas = useRef<CanvasHandle>(null);
  const canvas = side === 0 ? frontCanvas : backCanvas;
  const snapshot = snapshots[0] ? { ...snapshots[0], ...(params.doubleSided && params.sameDesignBothSides
    ? { back: snapshots[0] } : hasBack && snapshots[1] ? { back: snapshots[1] } : {}) } : null;
  const history = histories[side];
  const designColors = usedColors(params.supportColor, [...(snapshot?.colors ?? []), ...(params.doubleSided && snapshot?.back ? snapshot.back.colors : [])],
    params.doubleSided ? [params.coreColor] : []);
  const maxDimension = physicalScale(params);
  const outerMarginMm = Number.isFinite(maxDimension)
    ? (WORKSPACE_MARGIN * maxDimension / DESIGN_SIZE).toFixed(1) : "—";
  const updateFilamentPalette = useCallback((palette: { name: string; hex: string; loaded?: boolean }[]) => setFilamentPalette(palette), []);
  const handleTextSelectionChange = useCallback((settings: TextSelectionSettings | null) => {
    setTextSelected(settings !== null);
    if (!settings) {
      setWordArtStyle((style) => style === "outline" || style === "boldOutline" ? "classic" : style);
      return;
    }
    setTextValue(settings.textValue);
    setTextSizeMm(settings.textSizeMm);
    setTextFont(settings.textFont);
    setWordArtStyle(settings.wordArtStyle);
    setTextSpacingMm(settings.textSpacingMm);
    setTextPathMode(settings.textPathMode);
    setTextCircleMode(settings.textCircleMode ?? false);
    setTextCircleRadiusMm(settings.textCircleRadiusMm ?? 25);
    setTextCircleAngle(settings.textCircleAngle ?? 0);
    setTextCircleClockwise(settings.textCircleClockwise ?? true);
    setTextPathPointCount(settings.textPathPointCount);
    setTextShadowEnabled(settings.textShadowEnabled);
    setTextShadowColor(settings.textShadowColor);
    setTextShadowOffsetMm(settings.textShadowOffsetMm);
    setColor(settings.color);
    setCurvedText(false);
  }, []);
  const handleDrawingShapeSelectionChange = useCallback((selection: { settings: DrawingShapeSettings; color: string } | null) => {
    setDrawingShapeSelected(selection !== null);
    if (selection) {
      setDrawingShape(selection.settings);
      setColor(selection.color);
    }
  }, []);
  const handleSoundTrackSelectionChange = useCallback((settings: SoundTrackSettings | null) => {
    setSoundTrackSelected(settings !== null);
    if (!settings) return;
    setSoundTrackWidthMm(settings.widthMm);
    setSoundTrackHeightMm(settings.ridgeHeightMm);
    setSoundTrackSpacingMm(settings.notes.reduce((sum, note) => sum + note.spacingMm, 0) / settings.notes.length || 0.6);
    setSoundTrackColor(settings.color);
    setColor(settings.color);
    setSoundTrackNotesText(settings.notes.map(({ name, lengthMm, spacingMm }) => `${name}, ${lengthMm}, ${spacingMm}`).join("\n"));
  }, []);
  const handleObjectStyleSelectionChange = useCallback((selection: { color: string; widthPx: number; opacity: number; type: string } | null) => {
    setObjectStyleSelection(selection);
    if (selection) setColor(selection.color);
  }, []);
  const applySoundTrackSettings = useCallback((next: Partial<{ widthMm: number; ridgeHeightMm: number; color: string; notesText: string }>) => {
    const widthMm = next.widthMm ?? soundTrackWidthMm;
    const ridgeHeightMm = next.ridgeHeightMm ?? soundTrackHeightMm;
    const trackColor = next.color ?? soundTrackColor;
    const notesText = next.notesText ?? soundTrackNotesText;
    if (!soundTrackSelected || !Number.isFinite(widthMm) || widthMm < 1 || widthMm > 30 ||
        !Number.isFinite(ridgeHeightMm) || ridgeHeightMm < 0.2 || ridgeHeightMm > 1) return;
    try {
      canvas.current?.updateSelectedSoundTrack({
        version: 1, widthMm, ridgeHeightMm, color: trackColor, notes: parseSoundTrackNotes(notesText),
      });
    } catch { /* Leave invalid text in the editor without changing the object. */ }
  }, [canvas, soundTrackColor, soundTrackHeightMm, soundTrackNotesText, soundTrackSelected, soundTrackWidthMm]);
  const updateObjectStyle = useCallback((settings: { color?: string; widthPx?: number; opacity?: number }) => {
    try { canvas.current?.updateSelectedStyle(settings); } catch { /* Keep the last valid object style. */ }
  }, [canvas]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const recovery = await readRecoverySession();
        if (!active) return;
        if (recovery) {
          let valid = false;
          try { parseProject(recovery.project); valid = true; } catch { await clearRecoverySession(); }
          if (valid && window.confirm(`Restore the autosaved session from ${new Date(recovery.savedAt).toLocaleString()}?`)) {
            restoringSession.current = true;
            const project = parseProject(recovery.project);
            for (let attempt = 0; attempt < 100 && (!frontCanvas.current || !backCanvas.current); attempt++) {
              await new Promise((resolve) => window.setTimeout(resolve, 50));
            }
            if (!frontCanvas.current || !backCanvas.current) throw new Error("The editor did not become ready in time.");
            await backCanvas.current.loadProjectCanvas(project.backCanvas ?? { objects: [] });
            await frontCanvas.current.loadProjectCanvas(project.canvas);
            setParams(project.params);
            setHasBack(project.backCanvas !== undefined);
            setProjectName(recovery.projectName);
            setSharedProjectId(recovery.sharedProjectId);
            setSharedProjectName(recovery.sharedProjectName);
            setSide(0);
            dirtySession.current = true;
            setRecoveryMessage(`Restored session from ${new Date(recovery.savedAt).toLocaleString()}.`);
          } else if (valid) {
            await clearRecoverySession();
          }
        }
      } catch {
        setRecoveryMessage("Autosaved session could not be restored.");
      } finally {
        restoringSession.current = false;
        if (active) setRecoveryReady(true);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!recoveryReady || !dirtySession.current || restoringSession.current || !snapshots[0]) return;
    const timer = window.setTimeout(() => {
      try {
        if (!frontCanvas.current || !backCanvas.current || canvasBusy) return;
        const project = JSON.stringify({ version: 1, params, colorLimit,
          canvas: frontCanvas.current.getProjectCanvas(),
          ...(hasBack ? { backCanvas: backCanvas.current.getProjectCanvas() } : {}) });
        parseProject(project);
        void writeRecoverySession(project, projectName, sharedProjectId, sharedProjectName)
          .then(() => setRecoveryMessage("Autosaved"))
          .catch(() => setRecoveryMessage("Autosave is unavailable in this browser."));
      } catch {
        setRecoveryMessage("This design could not be autosaved.");
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [recoveryReady, params, colorLimit, hasBack, snapshots, canvasBusy, projectName, sharedProjectId, sharedProjectName]);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand"><span className="brand-icon" aria-hidden="true">◉</span><div><h1>Coaster Studio</h1><p>A little canvas. A real creation.</p></div></div>
        <div className="header-badges"><span className="badge"><span className="status-dot" /> Local network</span><span className="version">V1.0</span></div>
      </header>

      <MenuBar
        canvas={frontCanvas}
        selectionCanvas={canvas}
        backCanvas={backCanvas}
        hasBack={hasBack}
        projectName={projectName}
        sharedProjectName={sharedProjectName}
        sharedProjectId={sharedProjectId}
        params={params}
        nozzleSize={nozzleSize}
        colorLimit={colorLimit}
        amsCount={amsCount}
        disabled={busy || canvasBusy || !snapshot || !snapshots[1]}
        canvasBusy={canvasBusy}
        arrangeDisabled={busy || canvasBusy}
        snapshot={snapshot}
        designColorCount={designColors.length}
        palette={filamentPalette}
        imageSelection={imageSelections[side]}
        onRecolorImage={(token, source, target) => {
          if (!canvas.current) throw new Error("The editor is not ready yet.");
          canvas.current.recolorImportedImage(token, source, target);
        }}
        onParamsChange={(next) => { dirtySession.current = true; setParams(next); if (!next.doubleSided) setSide(0); }}
        onBusyChange={setBusy}
        onAmsCountChange={setAmsCount}
        onNozzleSizeChange={setNozzleSize}
        selectionCount={selections[side].count}
        positionLocked={selections[side].positionLocked}
        rotationStep={rotationStep}
        skewStep={skewStep}
        alignmentTarget={alignmentTarget}
        onRotationStepChange={setRotationStep}
        onSkewStepChange={setSkewStep}
        onAlignmentTargetChange={setAlignmentTarget}
        onOpen={(loadedParams, _colorLimit, loadedHasBack, loadedName, sharedId) => {
          setParams(loadedParams);
          setHasBack(loadedHasBack);
          setProjectName(loadedName);
          setSharedProjectId(sharedId);
          setSharedProjectName(sharedId ? loadedName : null);
          setSide(0);
          setTool("select");
          dirtySession.current = true;
        }}
        onProjectIdentityChange={(name, sharedId) => { setProjectName(name); setSharedProjectId(sharedId); setSharedProjectName(sharedId ? name : null); }}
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
        <div className="toolstrip-history" role="group" aria-label="Quick actions">
          <button type="button" disabled={!selections[side].count || busy || canvasBusy} onClick={() => canvas.current?.togglePositionLock()} title={selections[side].positionLocked ? "Unlock selected objects" : "Lock selected objects"} aria-label={selections[side].positionLocked ? "Unlock selected objects" : "Lock selected objects"} aria-pressed={selections[side].positionLocked}>{selections[side].positionLocked ? "🔓" : "🔒"}</button>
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
          <option value="classic">Classic</option><option value="bold">Bold</option><option value="italic">Italic</option><option value="boldItalic">Bold italic</option>
          {wordArtStyle === "outline" && <option value="outline">Outline (legacy)</option>}
          {wordArtStyle === "boldOutline" && <option value="boldOutline">Bold outline (legacy)</option>}
        </select>
        <label htmlFor="text-size">Size</label>
        <input id="text-size" type="number" min={2} max={20} step={0.5} value={textSizeMm} onChange={(event) => setTextSizeMm(Number(event.target.value))} /><span>mm</span>
        <label htmlFor="text-spacing">Letter spacing</label>
        <input id="text-spacing" type="number" min={-2} max={10} step={0.1} value={textSpacingMm} onChange={(event) => setTextSpacingMm(Number(event.target.value))} /><span>mm</span>
        <label className="text-toggle"><input type="checkbox" checked={textShadowEnabled} onChange={(event) => setTextShadowEnabled(event.target.checked)} /><span>Offset shadow</span></label>
        {textShadowEnabled && <>
          <label htmlFor="text-shadow-color">Shadow color</label>
          <select id="text-shadow-color" value={filamentPalette.find((item) => item.hex.toUpperCase() === textShadowColor.toUpperCase())?.hex ?? ""} onChange={(event) => setTextShadowColor(event.target.value)}>
            <option value="" disabled>Custom color</option>
            {filamentPalette.map(({ name, hex, loaded }) => <option key={hex} value={hex}>{name}{loaded ? " (loaded in AMS)" : ""}</option>)}
          </select>
          <input type="color" aria-label="Custom shadow color" value={textShadowColor} onChange={(event) => setTextShadowColor(event.target.value)} />
          <label htmlFor="text-shadow-offset">Shadow offset</label>
          <input id="text-shadow-offset" type="number" min={0.1} max={5} step={0.1} value={textShadowOffsetMm} onChange={(event) => setTextShadowOffsetMm(Number(event.target.value))} /><span>mm</span>
        </>}
        <div className="curve-controls">
          <label className="text-toggle"><input type="checkbox" checked={textPathMode} onChange={(event) => { setTextPathMode(event.target.checked); if (event.target.checked) { setCurvedText(false); setTextCircleMode(false); } }} /><span>Curve with control points</span></label>
          {textPathMode && <><label htmlFor="text-path-points">Control points</label><select id="text-path-points" value={textPathPointCount} onChange={(event) => setTextPathPointCount(Number(event.target.value) as 3 | 4 | 5)}><option value={3}>3</option><option value={4}>4</option><option value={5}>5</option></select></>}
        </div>
        <label className="text-toggle"><input type="checkbox" checked={textCircleMode} onChange={(event) => { setTextCircleMode(event.target.checked); if (event.target.checked) { setCurvedText(false); setTextPathMode(false); } }} /><span>Follow circle</span></label>
        {textCircleMode && <>
          <label htmlFor="text-circle-radius">Radius</label><input id="text-circle-radius" type="number" min={2} max={200} step={0.5} value={textCircleRadiusMm} onChange={(event) => setTextCircleRadiusMm(event.target.valueAsNumber)} /><span>mm</span>
          <label htmlFor="text-circle-angle">Center angle</label><input id="text-circle-angle" type="number" min={-360} max={360} step={1} value={textCircleAngle} onChange={(event) => setTextCircleAngle(event.target.valueAsNumber)} /><span>°</span>
          <label htmlFor="text-circle-direction">Direction</label><select id="text-circle-direction" value={textCircleClockwise ? "clockwise" : "counterclockwise"} onChange={(event) => setTextCircleClockwise(event.target.value === "clockwise")}><option value="clockwise">Clockwise</option><option value="counterclockwise">Counterclockwise</option></select>
        </>}
        <label className="text-toggle"><input type="checkbox" checked={curvedText} onChange={(event) => { setCurvedText(event.target.checked); if (event.target.checked) { setTextPathMode(false); setTextCircleMode(false); } }} /><span>Follow coaster top edge</span></label>
        {curvedText && <><label htmlFor="text-inset">Gap from edge</label><input id="text-inset" type="number" min={0} max={20} step={0.5} value={textInsetMm} onChange={(event) => setTextInsetMm(Number(event.target.value))} /><span>mm</span></>}
        <span className="text-help">{textSelected ? "Editing selected text. Scaling also scales its size, spacing, circle radius and shadow offset; values shown are before scaling." : textPathMode ? `Click ${textPathPointCount} points on the canvas to shape the text.` : textCircleMode ? "Click the canvas to place the circle center. Angle 0° is at the top; long text can overlap." : curvedText ? "Gap is measured from the outside of the letters." : "Click the canvas to place text."}</span>
        <span className="text-warning">Fine or disconnected details may not print reliably. Slice and inspect the layer preview before printing.</span>
      </fieldset>

      <fieldset className="text-controls toolbar-text-controls" disabled={busy || canvasBusy} aria-label="Sound track settings">
        <button type="button" onClick={() => setTool("soundTrack")} aria-pressed={tool === "soundTrack"}>Add sound track</button>
        <label htmlFor="sound-track-width">Track width</label>
        <input id="sound-track-width" type="number" min={1} max={30} step={0.5} value={soundTrackWidthMm} onChange={(event) => { const value = event.target.valueAsNumber; setSoundTrackWidthMm(value); applySoundTrackSettings({ widthMm: value }); }} /><span>mm</span>
        <label htmlFor="sound-track-height">Ridge height</label>
        <input id="sound-track-height" type="number" min={0.2} max={1} step={0.1} value={soundTrackHeightMm} onChange={(event) => { const value = event.target.valueAsNumber; setSoundTrackHeightMm(value); applySoundTrackSettings({ ridgeHeightMm: value }); }} /><span>mm</span>
        <label htmlFor="sound-track-spacing">Ridge spacing</label>
        <input id="sound-track-spacing" type="number" min={0.3} max={5} step={0.1} value={soundTrackSpacingMm} onChange={(event) => {
          const value = event.target.valueAsNumber;
          setSoundTrackSpacingMm(value);
          if (!Number.isFinite(value) || value < 0.3 || value > 5) return;
          try {
            const notes = parseSoundTrackNotes(soundTrackNotesText).map((note) => ({ ...note, spacingMm: value }));
            const notesText = notes.map(({ name, lengthMm, spacingMm }) => `${name}, ${lengthMm}, ${spacingMm}`).join("\n");
            setSoundTrackNotesText(notesText);
            applySoundTrackSettings({ notesText });
          } catch { /* Leave invalid note rows unchanged. */ }
        }} /><span>mm</span>
        <label htmlFor="sound-track-color">Track color</label>
        <input id="sound-track-color" type="color" value={soundTrackSelected ? soundTrackColor : color} onChange={(event) => { setSoundTrackColor(event.target.value); setColor(event.target.value); applySoundTrackSettings({ color: event.target.value }); }} />
        <label htmlFor="sound-track-notes">Notes (name, length mm, spacing mm)</label>
        <textarea id="sound-track-notes" rows={4} value={soundTrackNotesText} onChange={(event) => {
          setSoundTrackNotesText(event.target.value);
          try {
            const notes = parseSoundTrackNotes(event.target.value);
            setSoundTrackSpacingMm(notes.reduce((sum, note) => sum + note.spacingMm, 0) / notes.length);
          } catch { /* Keep the last valid spacing while the rows are edited. */ }
          applySoundTrackSettings({ notesText: event.target.value });
        }} />
        <span className="text-help">{soundTrackSelected ? "Editing the selected sound track. Spacing shows the average; changing it applies one spacing to every note." : "Click to place; select to move, resize or rotate. Changing spacing applies it to every note."}</span>
      </fieldset>

      <main className="workspace">
        <aside className="tools-panel panel" aria-label="Drawing tools">
          <div className="section-heading"><span>01</span><h2>Tool settings</h2></div>
          <fieldset disabled={busy || canvasBusy}>
            <ColorPicker color={color} palette={filamentPalette} onChange={setColor} />
            {objectStyleSelection && <div className="control-section" aria-label="Selected object properties">
              <h3>Selected {objectStyleSelection.type} properties</h3>
              <label className="number-control">Color<input aria-label="Selected object color" type="color" value={objectStyleSelection.color} onChange={(event) => { setObjectStyleSelection({ ...objectStyleSelection, color: event.target.value }); updateObjectStyle({ color: event.target.value }); }} /></label>
              {objectStyleSelection.widthPx > 0 && <label className="number-control">Line width<span><input aria-label="Selected object line width" type="number" min="0" max="20" step="0.1" value={(objectStyleSelection.widthPx * physicalScale(params) / DESIGN_SIZE).toFixed(1)} onChange={(event) => { const widthMm = event.target.valueAsNumber; if (!Number.isFinite(widthMm) || widthMm < 0 || widthMm > 20) return; setObjectStyleSelection({ ...objectStyleSelection, widthPx: widthMm * DESIGN_SIZE / physicalScale(params) }); updateObjectStyle({ widthPx: widthMm * DESIGN_SIZE / physicalScale(params) }); }} /><span>mm</span></span></label>}
              <label className="range-label" htmlFor="selected-object-opacity">Opacity <output>{Math.round(objectStyleSelection.opacity * 100)}%</output></label>
              <input id="selected-object-opacity" type="range" min="0" max="100" value={Math.round(objectStyleSelection.opacity * 100)} onChange={(event) => { const opacity = Number(event.target.value) / 100; setObjectStyleSelection({ ...objectStyleSelection, opacity }); updateObjectStyle({ opacity }); }} />
            </div>}
            {splineSelection && <div className="control-section">
              <h3>Spline control points</h3>
              <p>Drag the canvas handles or edit the point coordinates in millimetres.</p>
              {splineSelection.points.map(([x, y], index) => <div className="number-control" key={index}>
                <span>Point {index + 1}</span>
                <span className="flex gap-1">
                  <input aria-label={`Spline point ${index + 1} X`} type="number" step="0.1" value={(x * splineSelection.mmPerPixel).toFixed(1)} onChange={(event) => {
                    const value = event.target.valueAsNumber;
                    if (!Number.isFinite(value)) return;
                    const points = splineSelection.points.map((point) => [...point] as [number, number]);
                    points[index][0] = value / splineSelection.mmPerPixel;
                    setSplineSelection({ ...splineSelection, points });
                    canvas.current?.updateSelectedSpline(points);
                  }} />
                  <input aria-label={`Spline point ${index + 1} Y`} type="number" step="0.1" value={(y * splineSelection.mmPerPixel).toFixed(1)} onChange={(event) => {
                    const value = event.target.valueAsNumber;
                    if (!Number.isFinite(value)) return;
                    const points = splineSelection.points.map((point) => [...point] as [number, number]);
                    points[index][1] = value / splineSelection.mmPerPixel;
                    setSplineSelection({ ...splineSelection, points });
                    canvas.current?.updateSelectedSpline(points);
                  }} />
                </span>
              </div>)}
            </div>}
            <div className="control-section">
              <label className="range-label" htmlFor="brush-size">Brush width <output>{brushWidthMm.toFixed(1)} mm ({brushSize} nozzle{brushSize === 1 ? "" : "s"})</output></label>
              <input id="brush-size" type="range" min="1" max="8" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} />
            </div>
            <div className="control-section">
              <h3>{drawingShapeSelected ? "Editing selected polygon / star" : "Polygon / star drawing"}</h3>
              <label className="number-control">Shape<select aria-label="Drawing shape" value={drawingShape.shape} onChange={(event) => setDrawingShape({ ...drawingShape, shape: event.target.value as "polygon" | "star" })}><option value="polygon">Polygon</option><option value="star">Star</option></select></label>
              <label className="number-control">{drawingShape.shape === "polygon" ? "Sides" : "Points"}<select aria-label={drawingShape.shape === "polygon" ? "Drawing sides" : "Drawing points"} value={drawingShape.shape === "polygon" ? drawingShape.polygonSides : drawingShape.starPoints} onChange={(event) => setDrawingShape({ ...drawingShape, [drawingShape.shape === "polygon" ? "polygonSides" : "starPoints"]: Number(event.target.value) })}>{Array.from({ length: 10 }, (_, i) => <option key={i + 3} value={i + 3}>{i + 3}</option>)}</select></label>
              {drawingShape.shape === "polygon" && <label className="text-toggle"><input type="checkbox" checked={drawingShape.polygonEqualSides} onChange={(event) => setDrawingShape({ ...drawingShape, polygonEqualSides: event.target.checked })} /> Equal-length sides</label>}
              {drawingShape.shape === "star" && <label className="number-control">Point depth<span><input aria-label="Drawing point depth" type="number" step="0.1" value={Number.isFinite(drawingShape.starDepth) ? drawingShape.starDepth : ""} onChange={(event) => setDrawingShape({ ...drawingShape, starDepth: event.target.valueAsNumber })} /><span>mm</span></span></label>}
              <label className="number-control">{drawingShape.shape === "polygon" ? "Corner radius" : "Outer radius"}<span><input aria-label="Drawing outer radius" type="number" min="0" step="0.1" value={Number.isFinite(drawingShape.outerCornerRadius) ? drawingShape.outerCornerRadius : ""} onChange={(event) => setDrawingShape({ ...drawingShape, outerCornerRadius: event.target.valueAsNumber })} /><span>mm</span></span></label>
              {drawingShape.shape === "star" && <label className="number-control">Inner radius<span><input aria-label="Drawing inner radius" type="number" min="0" step="0.1" value={Number.isFinite(drawingShape.innerCornerRadius) ? drawingShape.innerCornerRadius : ""} onChange={(event) => setDrawingShape({ ...drawingShape, innerCornerRadius: event.target.valueAsNumber })} /><span>mm</span></span></label>}
              <label className="text-toggle"><input type="checkbox" checked={drawingShape.filled ?? true} onChange={(event) => setDrawingShape({ ...drawingShape, filled: event.target.checked })} /> Fill drawn figures (off: outline)</label>
              <label className="text-toggle"><input type="checkbox" checked={drawingShape.compensateRounding} onChange={(event) => setDrawingShape({ ...drawingShape, compensateRounding: event.target.checked })} /> Compensate rounding for width</label>
              <p>{drawingShapeSelected ? "Depth and radii are in mm before object and coaster scaling. Scaling stretches the outline and its rounding." : "Drag to size. Depth and radii are in mm; negative depth points outward. Large radii may be limited."}</p>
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
              <label className="range-label" htmlFor="stamp-size">Stamp size <output>{Math.max(minimumStampSize(stamp, maxDimension), stampSize)} px</output></label>
              <input id="stamp-size" type="range" min={minimumStampSize(stamp, maxDimension)} max="300" value={Math.max(minimumStampSize(stamp, maxDimension), stampSize)} onChange={(event) => setStampSize(Number(event.target.value))} />
            </div>
            <button type="button" className="text-button delete-button" onClick={() => canvas.current?.deleteSelection()}>Delete selection</button>
            <button type="button" className="text-button" onClick={() => { if (window.confirm("Clear this design? You can undo this.")) canvas.current?.clear(); }}>Clear canvas <kbd>⇧ C</kbd></button>
          </fieldset>
        </aside>

        <section className="drawing-panel" aria-label="Design workspace">
          <label className="design-name-field">Design name<input type="text" maxLength={120} value={projectName} onChange={(event) => setProjectName(event.target.value)} aria-label="Design name" /></label>
          <div className="canvas-heading">
            <div className="canvas-actions" role="group" aria-label="Drawing side">
              <button type="button" disabled={busy || canvasBusy} aria-pressed={side === 0} onClick={() => setSide(0)}>Front</button>
              <button type="button" disabled={busy || canvasBusy || !params.doubleSided || params.sameDesignBothSides} aria-pressed={side === 1} title={params.sameDesignBothSides ? "The front design is used on both sides." : undefined} onClick={() => { setHasBack(true); setSide(1); }}>Back</button>
            </div>
            <div className="canvas-actions" role="group" aria-label="Canvas actions">
              <button type="button" disabled={!history[0] || busy || canvasBusy} onClick={() => canvas.current?.undo()} title="Undo (Z)" aria-label="Undo">↶ <span>Undo</span> <kbd>Z</kbd></button>
              <button type="button" disabled={!history[1] || busy || canvasBusy} onClick={() => canvas.current?.redo()} title="Redo (Y)" aria-label="Redo">↷ <span>Redo</span> <kbd>Y</kbd></button>
              <button type="button" disabled={!selections[side].count || busy || canvasBusy} onClick={() => canvas.current?.copySelection()} title="Copy selection (Ctrl/⌘+C)">Copy</button>
              <button type="button" disabled={!hasClipboard || busy || canvasBusy} onClick={() => canvas.current?.pasteSelection()} title="Paste objects (Ctrl/⌘+V)">Paste</button>
              <button type="button" disabled={busy || canvasBusy} onClick={() => canvas.current?.deleteSelection()} title="Delete selection (Del)" aria-label="Delete selection">⌫ <span>Delete</span> <kbd>Del</kbd></button>
              <button type="button" disabled={busy || canvasBusy || !singleSelections[side]} onClick={() => canvas.current?.moveSelection(-1)} title="Move one selected object backward">↓ <span>Backward</span></button>
              <button type="button" disabled={busy || canvasBusy || !singleSelections[side]} onClick={() => canvas.current?.moveSelection(1)} title="Move one selected object forward">↑ <span>Forward</span></button>
              <button type="button" disabled={busy || canvasBusy || !selections[side].canGroup} onClick={() => canvas.current?.groupSelection()} title="Group selected objects, preserving their colors">Group</button>
              <button type="button" disabled={busy || canvasBusy || !selections[side].canUngroup} onClick={() => canvas.current?.ungroupSelection()} title="Ungroup the selected group">Ungroup</button>
              <button type="button" disabled={busy || canvasBusy} onClick={() => { if (window.confirm("Clear this design? You can undo this.")) canvas.current?.clear(); }} title="Clear canvas (Shift+C)" aria-label="Clear canvas">⌧ <span>Clear</span> <kbd>⇧ C</kbd></button>
            </div>
          </div>
          <div className="canvas-stage" style={{ pointerEvents: busy || canvasBusy ? "none" : undefined }} aria-busy={busy || canvasBusy}>
            {([0, 1] as const).map((index) => <div key={index} className="canvas-side" style={{ display: side === index ? undefined : "none" }}>
              <CoasterCanvas ref={index === 0 ? frontCanvas : backCanvas} face={index} active={side === index} disabled={busy} clipboard={clipboard} onClipboardChange={() => setHasClipboard(true)} onPaste={() => setTool("select")} params={params} tool={tool} color={color} brushSize={brushWidthMm * DESIGN_SIZE / physicalScale(params)} drawingShape={drawingShape} oppositeThroughImage={snapshots[index === 0 ? 1 : 0]?.throughColorImage} oppositeThroughColors={snapshots[index === 0 ? 1 : 0]?.throughColorColors} stamp={stamp} stampSize={stampSize} textValue={textValue} textSizeMm={textSizeMm} textFont={textFont} wordArtStyle={wordArtStyle} curvedText={curvedText} textInsetMm={textInsetMm} textPathMode={textPathMode} textCircleMode={textCircleMode} textCircleRadiusMm={textCircleRadiusMm} textCircleAngle={textCircleAngle} textCircleClockwise={textCircleClockwise} textPathPointCount={textPathPointCount} textSpacingMm={textSpacingMm} textShadowEnabled={textShadowEnabled} textShadowColor={textShadowColor} textShadowOffsetMm={textShadowOffsetMm} soundTrackSettings={{ widthMm: soundTrackWidthMm, ridgeHeightMm: soundTrackHeightMm, notesText: soundTrackNotesText }} onTextSelectionChange={side === index ? handleTextSelectionChange : undefined} onDrawingShapeSelectionChange={side === index ? handleDrawingShapeSelectionChange : undefined} onSoundTrackSelectionChange={side === index ? handleSoundTrackSelectionChange : undefined} onSplineSelectionChange={side === index ? setSplineSelection : undefined} onObjectStyleSelectionChange={side === index ? handleObjectStyleSelectionChange : undefined} onSelectionChange={(value) => setSelections((old) => old[index].count === value.count && old[index].canGroup === value.canGroup && old[index].canUngroup === value.canUngroup && old[index].positionLocked === value.positionLocked ? old : index === 0 ? [value, old[1]] : [old[0], value])} onSingleSelectionChange={(value) => setSingleSelections((old) => old[index] === value ? old : index === 0 ? [value, old[1]] : [old[0], value])} onImageSelectionChange={(value) => setImageSelections((old) => index === 0 ? [value, old[1]] : [old[0], value])} onChange={(value) => { if (value.lastAction !== "Empty design") dirtySession.current = true; setSnapshots((old) => index === 0 ? [value, old[1]] : [old[0], value]); }} onBusyChange={setCanvasBusy} onHistoryChange={(undo, redo) => setHistories((old) => index === 0 ? [[undo, redo], old[1]] : [old[0], [undo, redo]])} />
            </div>)}
          </div>
          <div className="canvas-footer"><span><span className="status-dot" /> {WORKSPACE_SIZE} × {WORKSPACE_SIZE} workspace · {DESIGN_SIZE} × {DESIGN_SIZE} design + {WORKSPACE_MARGIN} margin / side</span><span>Outer margin ±{outerMarginMm} mm</span></div>
          <div className="tip-card"><span aria-hidden="true">✦</span><p><strong>Made for your imagination.</strong> Draw, layer colors, or drop in a stamp. Select any object to move, resize, or rotate it.</p></div>
        </section>

      </main>
      <footer className="status-bar" aria-live="polite"><span>Zoom 100% <span className="status-divider">|</span> {snapshots[side]?.objectCount ?? 0} objects <span className="status-divider">|</span> Last: {snapshots[side]?.lastAction ?? "Fresh canvas"}{recoveryMessage && <> <span className="status-divider">|</span> {recoveryMessage}</>}</span><span>DESIGNED TO BE HELD.</span></footer>
    </div>
  );
}
