"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { processImage, rasterDimensions, type PixelImage } from "../utils/imageProcessing";
import styles from "./imageImport.module.css";

type Props = {
  disabled?: boolean;
  onImport: (image: HTMLCanvasElement, colors: string[]) => Promise<void>;
  maxColors: number;
};

export default function ImageImport({ disabled = false, onImport, maxColors }: Props) {
  const id = useId();
  const previewRef = useRef<HTMLCanvasElement>(null);
  const request = useRef(0);
  const [source, setSource] = useState<PixelImage | null>(null);
  const [colors, setColors] = useState(4);
  const [strengthen, setStrengthen] = useState(0);
  const [removeWhite, setRemoveWhite] = useState(false);
  const [whiteThreshold, setWhiteThreshold] = useState(245);
  const [loading, setLoading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const limit = Number.isFinite(maxColors) ? Math.min(16, Math.floor(maxColors)) : 0;
  const selectedColors = Math.min(Math.max(1, colors), Math.max(1, limit));
  const result = useMemo(() => source && limit >= 1 ? processImage(source, {
    maxColors: selectedColors, strengthen, removeWhite, whiteThreshold,
  }) : null, [source, limit, selectedColors, strengthen, removeWhite, whiteThreshold]);

  useEffect(() => () => { request.current++; }, []);
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas || !result) return;
    canvas.width = result.width;
    canvas.height = result.height;
    canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
  }, [result]);

  async function selectFile(file: File | undefined) {
    const current = ++request.current;
    setError("");
    setSource(null);
    if (!file) { setLoading(false); return; }
    if (file.size === 0 || file.size > 10 * 1024 * 1024) {
      setLoading(false);
      setError("Choose an image no larger than 10 MB.");
      return;
    }
    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      if (current !== request.current) return;
      const dimensions = rasterDimensions(new Uint8Array(buffer));
      if (!dimensions.width || !dimensions.height || dimensions.width > 8192 || dimensions.height > 8192 ||
          dimensions.width * dimensions.height > 24_000_000) {
        throw new Error("Source image must be at most 8192 pixels per side and 24 megapixels.");
      }
      const bitmap = await createImageBitmap(file);
      try {
        if (current !== request.current) return;
        if (!bitmap.width || !bitmap.height || bitmap.width > 8192 || bitmap.height > 8192 ||
            bitmap.width * bitmap.height > 24_000_000) throw new Error("Decoded image is too large.");
        const scale = Math.min(1, 600 / bitmap.width, 600 / bitmap.height);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Could not read the image.");
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        setSource({ width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data });
      } finally {
        bitmap.close();
      }
    } catch (cause) {
      if (current === request.current) setError(cause instanceof Error ? cause.message : "Could not decode this image.");
    } finally {
      if (current === request.current) setLoading(false);
    }
  }

  async function place() {
    if (!result || !result.colors.length || disabled || placing) return;
    const current = request.current;
    setError("");
    setPlacing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = result.width;
      canvas.height = result.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not prepare the image.");
      context.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0);
      await onImport(canvas, result.colors);
    } catch (cause) {
      if (current === request.current) setError(cause instanceof Error ? cause.message : "Could not place the image.");
    } finally {
      if (current === request.current) setPlacing(false);
    }
  }

  return (
    <section className={styles.root} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`}>Import image</h3>
      <p>PNG, JPEG or WebP, up to 10 MB. Images are processed locally and resized to fit 600 × 600 pixels. Sources are limited to 8192 pixels per side and 24 megapixels.</p>
      <p>The color reduction applies to this image only, not the entire design or base filament. Check the total design colors separately.</p>
      <p>Imported images support up to 16 solid colors. 256-color mixing is not available: the 3MF export creates separate solid filament parts and does not configure Bambu Studio mixing.</p>
      <fieldset disabled={disabled || placing}>
        <label htmlFor={`${id}-file`}>Choose image</label>
        <input id={`${id}-file`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
          void selectFile(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }} />
        <label htmlFor={`${id}-colors`}>Filament colors: {selectedColors}</label>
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
        <p>Pixels below 50% opacity become transparent; all others become solid colors.</p>
        {limit < 1 && <p>At least one color is required to import.</p>}
        {result && <>
          <canvas ref={previewRef} className={styles.preview} aria-label="Processed image preview" />
          <div className={styles.palette} aria-label="Filament colors">
            {result.colors.map((color) => <span key={color}><span className={styles.swatch} style={{ backgroundColor: color }} aria-hidden="true" />{color}</span>)}
          </div>
          {!result.colors.length && <p>No visible pixels remain. Adjust the background option or choose another image.</p>}
          <button type="button" disabled={loading || !result.colors.length} onClick={() => void place()}>Place image</button>
        </>}
      </fieldset>
      {loading && <p role="status">Reading image…</p>}
      {placing && <p role="status">Placing image…</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </section>
  );
}
