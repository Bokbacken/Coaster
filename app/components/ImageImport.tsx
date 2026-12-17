"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { blendSmallImageComponents, cropPixelImage, findSmallImageComponents, gaussianBlurImage, imagePixelPalette, processImage, remapImageColors, removeSmallImageComponents, smoothImageContours, unavailableColorMappings, type PixelImage } from "../utils/imageProcessing";
import { pasteRasterImage, readRasterImage } from "../utils/imageImport";
import styles from "./imageImport.module.css";

type Props = {
  disabled?: boolean;
  onImport: (image: HTMLCanvasElement, colors: string[], throughColor?: boolean) => Promise<void>;
  maxColors: number;
  palette: readonly { name: string; hex: string; loaded?: boolean }[];
  nozzleSize: number;
  coasterScaleMm: number;
};

const noMappings: Record<string, string> = {};

export default function ImageImport({ disabled = false, onImport, maxColors, palette, nozzleSize, coasterScaleMm }: Props) {
  const id = useId();
  const rootRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const request = useRef(0);
  const [source, setSource] = useState<PixelImage | null>(null);
  const [colors, setColors] = useState(4);
  const [blurStrength, setBlurStrength] = useState(0);
  const [smoothness, setSmoothness] = useState(0);
  const [strengthen, setStrengthen] = useState(0);
  const [removeWhite, setRemoveWhite] = useState(false);
  const [whiteThreshold, setWhiteThreshold] = useState(245);
  const [removeColor, setRemoveColor] = useState(false);
  const [transparentColor, setTransparentColor] = useState("#ffffff");
  const [transparentAlpha, setTransparentAlpha] = useState(255);
  const [colorTolerance, setColorTolerance] = useState(0);
  const [alphaThreshold, setAlphaThreshold] = useState(128);
  const [throughColor, setThroughColor] = useState(false);
  const [cropMargins, setCropMargins] = useState({ left: 0, top: 0, right: 0, bottom: 0 });
  const [smallComponentAction, setSmallComponentAction] = useState<{ image: PixelImage; threshold: number; mode: "remove" | "blend" } | null>(null);
  const [loading, setLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const [mappingState, setMappingState] = useState<{ source: PixelImage; mapping: Record<string, string>; selected: string | null } | null>(null);
  const limit = Number.isFinite(maxColors) && maxColors >= 1 ? 16 : 0;
  const selectedColors = Math.min(Math.max(1, colors), Math.max(1, limit));
  const result = useMemo(() => source && limit >= 1 ? processImage(source, {
    maxColors: selectedColors, strengthen, removeWhite, whiteThreshold, alphaThreshold,
    transparentColor: removeColor ? [
      parseInt(transparentColor.slice(1, 3), 16), parseInt(transparentColor.slice(3, 5), 16),
      parseInt(transparentColor.slice(5, 7), 16), transparentAlpha,
    ] : undefined,
    colorTolerance,
  }) : null, [source, limit, selectedColors, strengthen, removeWhite, whiteThreshold,
    alphaThreshold, removeColor, transparentColor, transparentAlpha, colorTolerance]);
  // Mappings belong to one processed result, not to unrelated colors after an adjustment.
  const blurredResult = useMemo(() => result ? gaussianBlurImage(result, blurStrength) : null, [result, blurStrength]);
  const smoothedResult = useMemo(() => blurredResult ? smoothImageContours(blurredResult, smoothness) : null, [blurredResult, smoothness]);
  const selected = mappingState?.source === smoothedResult ? mappingState.selected : null;
  const currentMapping = mappingState?.source === smoothedResult ? mappingState.mapping : noMappings;
  const mappedResult = useMemo(() => smoothedResult ? remapImageColors(smoothedResult, currentMapping) : null, [smoothedResult, currentMapping]);
  const croppedResult = useMemo(() => {
    if (!mappedResult) return null;
    const cropped = cropPixelImage(mappedResult, cropMargins);
    return { ...cropped, colors: imagePixelPalette(cropped) };
  }, [mappedResult, cropMargins]);
  const minFeaturePixels = croppedResult
    ? 2 * nozzleSize * 600 * Math.max(croppedResult.width, croppedResult.height) / (500 * coasterScaleMm)
    : 1;
  const smallComponents = useMemo(() => croppedResult ? findSmallImageComponents(croppedResult, minFeaturePixels) : [], [croppedResult, minFeaturePixels]);
  const smallAction = croppedResult && smallComponentAction?.image === croppedResult && smallComponentAction.threshold === minFeaturePixels
    ? smallComponentAction.mode : null;
  const cleanedResult = useMemo(() => {
    if (!croppedResult || !smallAction) return croppedResult;
    return smallAction === "remove"
      ? removeSmallImageComponents(croppedResult, minFeaturePixels)
      : blendSmallImageComponents(croppedResult, minFeaturePixels);
  }, [croppedResult, minFeaturePixels, smallAction]);
  const previewResult = cleanedResult;
  const paletteChoices = useMemo(() => {
    const seen = new Set<string>();
    return palette.filter(({ hex }) => {
      const key = hex.toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [palette]);
  const unavailable = unavailableColorMappings(currentMapping, paletteChoices.map(({ hex }) => hex));

  useEffect(() => () => { request.current++; }, []);
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !previewResult) return;
    canvas.width = previewResult.width;
    canvas.height = previewResult.height;
    canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(previewResult.data), previewResult.width, previewResult.height), 0, 0);
  }, [previewResult]);

  const selectFile = useCallback(async (file: File | undefined) => {
    const current = ++request.current;
    setError("");
    setSource(null);
    setCropMargins({ left: 0, top: 0, right: 0, bottom: 0 });
    setSmallComponentAction(null);
    if (!file) { setLoading(false); return; }
    setLoading(true);
    try {
      const image = await readRasterImage(file);
      if (current === request.current) setSource(image);
    } catch (cause) {
      if (current === request.current) setError(cause instanceof Error ? cause.message : "Could not decode this image.");
    } finally {
      if (current === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const root = rootRef.current;
      const menu = root?.closest("details");
      const active = !!root && (!!menu?.open || root.contains(document.activeElement) ||
        (!!menu && document.activeElement === menu.querySelector("summary")));
      pasteRasterImage(event, active, disabled || placing, (file) => { void selectFile(file); });
    };
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  }, [disabled, placing, selectFile]);

  async function place() {
    if (!previewResult || !previewResult.colors.length || unavailable.length || disabled || placing) return;
    const current = request.current;
    setError("");
    setPlacing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = previewResult.width;
      canvas.height = previewResult.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the image.");
      context.putImageData(new ImageData(new Uint8ClampedArray(previewResult.data), previewResult.width, previewResult.height), 0, 0);
      await onImport(canvas, previewResult.colors, throughColor);
    } catch (cause) {
      if (current === request.current) setError(cause instanceof Error ? cause.message : "Could not place the image.");
    } finally {
      if (current === request.current) setPlacing(false);
    }
  }

  return (
    <section ref={rootRef} className={styles.root} aria-labelledby={`${id}-heading`} tabIndex={0}>
      <h3 id={`${id}-heading`}>Import image</h3>
      <p>PNG, JPEG or WebP, up to 10 MB. Images are processed locally and resized to fit 600 × 600 pixels. Sources are limited to 8192 pixels per side and 24 megapixels.</p>
      <p>Paste a raster image with Ctrl+V (⌘V on Mac) while the Image menu is open or focused. Only image clipboard data is supported; text, HTML and image URLs are not fetched. No external network image fetches.</p>
      <p>The color reduction applies to this image only, not the entire design or base filament. Check the total design colors separately.</p>
      <p>Imported images support up to 16 solid colors. 256-color mixing is not available: the 3MF export creates separate solid filament parts and does not configure Bambu Studio mixing.</p>
      <fieldset disabled={disabled || placing}>
        <label htmlFor={`${id}-file`}>Choose image</label>
        <input id={`${id}-file`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
          void selectFile(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }} />
        <label htmlFor={`${id}-colors`}>Detected colors (maximum): {selectedColors}</label>
        <input id={`${id}-colors`} type="range" min="1" max={Math.max(1, limit)} value={selectedColors} disabled={limit < 1} onChange={(event) => setColors(Number(event.target.value))} />
        <label htmlFor={`${id}-strength`}>Strengthen dark contours: {strengthen} px</label>
        <input id={`${id}-strength`} type="range" min="0" max="3" value={strengthen} onChange={(event) => setStrengthen(Number(event.target.value))} />
        <p>Expands darker colors into neighboring lighter or transparent pixels; details may merge.</p>
        <label htmlFor={`${id}-blur`}>Gaussian blur: {blurStrength.toFixed(1)} px</label>
        <input id={`${id}-blur`} type="range" min="0" max="3" step="0.5" value={blurStrength} onChange={(event) => setBlurStrength(Number(event.target.value))} />
        <p>Softens pixel noise before colors are mapped back to the detected palette. More blur can erase narrow details.</p>
        <label htmlFor={`${id}-smoothness`}>Smooth jagged color boundaries: {smoothness} passes</label>
        <input id={`${id}-smoothness`} type="range" min="0" max="3" value={smoothness} onChange={(event) => setSmoothness(Number(event.target.value))} />
        <p>Applies a local pixel majority filter. It smooths raster edges and fills small color gaps, but does not create editable vector paths or guarantee uniform stroke thickness.</p>
        <label className={styles.check}><input type="checkbox" checked={removeWhite} onChange={(event) => setRemoveWhite(event.target.checked)} /> Remove near-white pixels</label>
        {removeWhite && <>
          <label htmlFor={`${id}-white`}>White threshold: {whiteThreshold}</label>
          <input id={`${id}-white`} type="range" min="200" max="255" value={whiteThreshold} onChange={(event) => setWhiteThreshold(Number(event.target.value))} />
          <p>Removes pixels whose red, green and blue values all meet this threshold, including white details inside the image.</p>
        </>}
        <label className={styles.check}><input type="checkbox" checked={removeColor} onChange={(event) => setRemoveColor(event.target.checked)} /> Classify a color as transparent</label>
        {removeColor && <>
          <label htmlFor={`${id}-transparent-color`}>Transparent color (RGB)</label>
          <input id={`${id}-transparent-color`} type="color" value={transparentColor} onChange={(event) => setTransparentColor(event.target.value)} />
          <label htmlFor={`${id}-transparent-alpha`}>Transparent color alpha: {transparentAlpha}</label>
          <input id={`${id}-transparent-alpha`} type="range" min="0" max="255" value={transparentAlpha} onChange={(event) => setTransparentAlpha(Number(event.target.value))} />
          <label htmlFor={`${id}-tolerance`}>RGBA tolerance: {colorTolerance}</label>
          <input id={`${id}-tolerance`} type="range" min="0" max="255" value={colorTolerance} onChange={(event) => setColorTolerance(Number(event.target.value))} />
          <p>Removes every pixel within this tolerance in each red, green, blue and alpha channel before color reduction. Zero matches exactly. Strengthening may expand neighboring colors into removed pixels.</p>
        </>}
        <label htmlFor={`${id}-alpha-threshold`}>Opacity threshold: {alphaThreshold}</label>
        <input id={`${id}-alpha-threshold`} type="range" min="1" max="255" value={alphaThreshold} onChange={(event) => setAlphaThreshold(Number(event.target.value))} />
        <p>Pixels with alpha below this threshold become transparent; all others become solid colors. Default 128 is 50% opacity.</p>
        <label className={styles.check}><input type="checkbox" checked={throughColor} onChange={(event) => setThroughColor(event.target.checked)} /> Image colors through entire coaster</label>
        <p>Image colors run through the full thickness, aligning the front and back. Viewed from underneath, the image appears reversed. Text, stamps and other artwork remain surface-only.</p>
        {limit < 1 && <p>At least one color is required to import.</p>}
        {result && mappedResult && croppedResult && previewResult && <>
          <fieldset className={styles.crop} aria-label="Crop image">
            <legend>Crop image</legend>
            {(["left", "top", "right", "bottom"] as const).map((edge) => <label key={edge}>
              {edge[0].toUpperCase() + edge.slice(1)} crop: {cropMargins[edge]}%
              <input aria-label={`${edge} crop`} type="range" min="0" max="45" value={cropMargins[edge]} onChange={(event) => {
                setCropMargins({ ...cropMargins, [edge]: Number(event.target.value) });
              }} />
            </label>)}
            <button type="button" disabled={!Object.values(cropMargins).some(Boolean)} onClick={() => {
              setCropMargins({ left: 0, top: 0, right: 0, bottom: 0 });
              setSmallComponentAction(null);
            }}>Reset crop</button>
          </fieldset>
          <canvas ref={previewRef} className={styles.preview} aria-label="Processed image preview" />
          <p>Image dimensions: {croppedResult.width} × {croppedResult.height} px. Details smaller than 2 × {nozzleSize.toFixed(1)} mm nozzle width are flagged ({smallComponents.length}).</p>
          {smallComponents.length > 0 && <div>
            <ul aria-label="Small image details">
              {smallComponents.slice(0, 12).map((component, index) => <li key={`${component.color}-${index}`}>{component.color}: {component.width} × {component.height} px, {component.pixels} px area</li>)}
            </ul>
            {smallComponents.length > 12 && <p>{smallComponents.length - 12} more flagged details.</p>}
            <button type="button" onClick={() => setSmallComponentAction(smallAction === "remove" ? null : { image: croppedResult, threshold: minFeaturePixels, mode: "remove" })}>{smallAction === "remove" ? "Restore flagged details" : `Remove all ${smallComponents.length} flagged details`}</button>
            <button type="button" onClick={() => setSmallComponentAction(smallAction === "blend" ? null : { image: croppedResult, threshold: minFeaturePixels, mode: "blend" })}>{smallAction === "blend" ? "Restore flagged details" : `Blend flagged details into surroundings`}</button>
          </div>}
          <p>Click a detected color, then choose a filament. Multiple colors can share one filament. Changing image processing resets these mappings.</p>
          <div className={styles.palette} role="group" aria-label="Detected image colors">
            {smoothedResult?.colors.map((color) => <button type="button" className={styles.detected} key={color} aria-label={`Detected color ${color}, mapped to ${currentMapping[color] ?? color}${unavailable.includes(color) ? ", filament unavailable" : ""}`} aria-pressed={selected === color} onClick={() => setMappingState({ source: smoothedResult, mapping: currentMapping, selected: color })}><span className={styles.swatch} style={{ backgroundColor: color }} aria-hidden="true" />{color} → {currentMapping[color] ?? color}{unavailable.includes(color) ? " (unavailable)" : ""}</button>)}
          </div>
          {selected && <>
            <label htmlFor={`${id}-filament`}>Filament for {selected}</label>
            <select id={`${id}-filament`} value="" onChange={(event) => {
              if (event.target.value && smoothedResult) setMappingState({ source: smoothedResult, selected, mapping: { ...currentMapping, [selected]: event.target.value.toLowerCase() } });
            }}>
              <option value="" disabled>Choose filament</option>
              {paletteChoices.map(({ name, hex, loaded }) => <option key={hex.toLowerCase()} value={hex}>{name} ({hex.toUpperCase()}){loaded ? " (loaded in AMS)" : ""}</option>)}
            </select>
            <button type="button" onClick={() => {
              const next = { ...currentMapping };
              delete next[selected];
              if (smoothedResult) setMappingState({ source: smoothedResult, selected, mapping: next });
            }}>Use detected color</button>
          </>}
          <p aria-live="polite">Result: {previewResult.colors.length} distinct {previewResult.colors.length === 1 ? "color" : "colors"}. {maxColors} available filament {maxColors === 1 ? "color" : "colors"} for the whole design, including the base.</p>
          {unavailable.length > 0 && <p className={styles.error} role="alert">A mapped filament is no longer in the palette. Choose another filament or use the detected color before placing. Your mappings are retained.</p>}
          {!previewResult.colors.length && <p>No visible pixels remain. Adjust the background option or choose another image.</p>}
          <button type="button" disabled={loading || !previewResult.colors.length || unavailable.length > 0} onClick={() => void place()}>Place image</button>
        </>}
      </fieldset>
      {loading && <p role="status">Reading image…</p>}
      {placing && <p role="status">Placing image…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
