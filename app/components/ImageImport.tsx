"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { processImage, remapImageColors, unavailableColorMappings, type PixelImage } from "../utils/imageProcessing";
import { pasteRasterImage, readRasterImage } from "../utils/imageImport";
import styles from "./imageImport.module.css";

type Props = {
  disabled?: boolean;
  onImport: (image: HTMLCanvasElement, colors: string[], throughColor?: boolean) => Promise<void>;
  maxColors: number;
  palette: readonly { name: string; hex: string; loaded?: boolean }[];
};

const noMappings: Record<string, string> = {};

export default function ImageImport({ disabled = false, onImport, maxColors, palette }: Props) {
  const id = useId();
  const rootRef = useRef<HTMLElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);
  const request = useRef(0);
  const [source, setSource] = useState<PixelImage | null>(null);
  const [colors, setColors] = useState(4);
  const [strengthen, setStrengthen] = useState(0);
  const [removeWhite, setRemoveWhite] = useState(false);
  const [whiteThreshold, setWhiteThreshold] = useState(245);
  const [removeColor, setRemoveColor] = useState(false);
  const [transparentColor, setTransparentColor] = useState("#ffffff");
  const [transparentAlpha, setTransparentAlpha] = useState(255);
  const [colorTolerance, setColorTolerance] = useState(0);
  const [alphaThreshold, setAlphaThreshold] = useState(128);
  const [throughColor, setThroughColor] = useState(false);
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
  const mapping = mappingState?.source === result ? mappingState.mapping : noMappings;
  const selected = mappingState?.source === result ? mappingState.selected : null;
  const mappedResult = useMemo(() => result ? remapImageColors(result, mapping) : null, [result, mapping]);
  const paletteChoices = useMemo(() => {
    const seen = new Set<string>();
    return palette.filter(({ hex }) => {
      const key = hex.toLowerCase();
      if (!/^#[0-9a-f]{6}$/.test(key) || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [palette]);
  const unavailable = unavailableColorMappings(mapping, paletteChoices.map(({ hex }) => hex));

  useEffect(() => () => { request.current++; }, []);
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !mappedResult) return;
    canvas.width = mappedResult.width;
    canvas.height = mappedResult.height;
    canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(mappedResult.data), mappedResult.width, mappedResult.height), 0, 0);
  }, [mappedResult]);

  const selectFile = useCallback(async (file: File | undefined) => {
    const current = ++request.current;
    setError("");
    setSource(null);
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
    if (!mappedResult || !mappedResult.colors.length || unavailable.length || disabled || placing) return;
    const current = request.current;
    setError("");
    setPlacing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = mappedResult.width;
      canvas.height = mappedResult.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the image.");
      context.putImageData(new ImageData(new Uint8ClampedArray(mappedResult.data), mappedResult.width, mappedResult.height), 0, 0);
      await onImport(canvas, mappedResult.colors, throughColor);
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
        {result && mappedResult && <>
          <canvas ref={previewRef} className={styles.preview} aria-label="Processed image preview" />
          <p>Click a detected color, then choose a filament. Multiple colors can share one filament. Changing image processing resets these mappings.</p>
          <div className={styles.palette} role="group" aria-label="Detected image colors">
            {result.colors.map((color) => <button type="button" className={styles.detected} key={color} aria-label={`Detected color ${color}, mapped to ${mapping[color] ?? color}${unavailable.includes(color) ? ", filament unavailable" : ""}`} aria-pressed={selected === color} onClick={() => setMappingState({ source: result, mapping, selected: color })}><span className={styles.swatch} style={{ backgroundColor: color }} aria-hidden="true" />{color} → {mapping[color] ?? color}{unavailable.includes(color) ? " (unavailable)" : ""}</button>)}
          </div>
          {selected && <>
            <label htmlFor={`${id}-filament`}>Filament for {selected}</label>
            <select id={`${id}-filament`} value="" onChange={(event) => {
              if (event.target.value) setMappingState({ source: result, selected, mapping: { ...mapping, [selected]: event.target.value.toLowerCase() } });
            }}>
              <option value="" disabled>Choose filament</option>
              {paletteChoices.map(({ name, hex, loaded }) => <option key={hex.toLowerCase()} value={hex}>{name} ({hex.toUpperCase()}){loaded ? " (loaded in AMS)" : ""}</option>)}
            </select>
            <button type="button" onClick={() => {
              const next = { ...mapping };
              delete next[selected];
              setMappingState({ source: result, selected, mapping: next });
            }}>Use detected color</button>
          </>}
          <p aria-live="polite">Result: {mappedResult.colors.length} distinct {mappedResult.colors.length === 1 ? "color" : "colors"}. {maxColors} available filament {maxColors === 1 ? "color" : "colors"} for the whole design, including the base.</p>
          {unavailable.length > 0 && <p className={styles.error} role="alert">A mapped filament is no longer in the palette. Choose another filament or use the detected color before placing. Your mappings are retained.</p>}
          {!mappedResult.colors.length && <p>No visible pixels remain. Adjust the background option or choose another image.</p>}
          <button type="button" disabled={loading || !mappedResult.colors.length || unavailable.length > 0} onClick={() => void place()}>Place image</button>
        </>}
      </fieldset>
      {loading && <p role="status">Reading image…</p>}
      {placing && <p role="status">Placing image…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
