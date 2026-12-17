import type { ColorMesh, CoasterParams, DesignSnapshot } from "./types";
import { assertValidParams } from "./geometry";
import { validateParams } from "./validators.ts";
import { WORKSPACE_SIZE } from "./canvasSize.ts";

export const EXPORT_RASTER_SIZE = WORKSPACE_SIZE * 2;

/** Vector artwork is rasterized at 1600 × 1600, including the bounded drawing margin. */
export async function meshFromCanvas(snapshot: DesignSnapshot, params: CoasterParams): Promise<ColorMesh[]> {
  assertValidParams(params, validateParams);
  if (!snapshot || typeof snapshot.image !== "string" ||
      !/^data:image\/png;base64,/i.test(snapshot.image) || !Array.isArray(snapshot.colors)) {
    throw new Error("Expected a transparent PNG design and its color palette.");
  }
  const decode = async (src: string) => {
    if (typeof src !== "string" || !/^data:image\/png;base64,/i.test(src)) throw new Error("Expected a transparent PNG design.");
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not decode the design PNG."));
      image.src = src;
    });
    if (image.naturalWidth !== EXPORT_RASTER_SIZE || image.naturalHeight !== EXPORT_RASTER_SIZE) {
      throw new Error(`The design PNG must be ${EXPORT_RASTER_SIZE} × ${EXPORT_RASTER_SIZE} pixels.`);
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = EXPORT_RASTER_SIZE;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas is unavailable.");
    context.drawImage(image, 0, 0);
    return context.getImageData(0, 0, EXPORT_RASTER_SIZE, EXPORT_RASTER_SIZE).data;
  };
  if ((snapshot.throughColorImage !== undefined || snapshot.throughColorColors !== undefined || snapshot.surfaceImage !== undefined) &&
      (!snapshot.throughColorImage || !Array.isArray(snapshot.throughColorColors) || !snapshot.surfaceImage)) {
    throw new Error("Incomplete through-color design.");
  }
  const pixels = await decode(snapshot.surfaceImage ?? snapshot.image);
  const throughPixels = snapshot.throughColorImage ? await decode(snapshot.throughColorImage) : undefined;
  const backSnapshot = params.doubleSided && !params.sameDesignBothSides ? snapshot.back : undefined;
  if (backSnapshot && (backSnapshot.throughColorImage !== undefined || backSnapshot.throughColorColors !== undefined || backSnapshot.surfaceImage !== undefined) &&
      (!backSnapshot.throughColorImage || !Array.isArray(backSnapshot.throughColorColors) || !backSnapshot.surfaceImage)) {
    throw new Error("Incomplete through-color design.");
  }
  // An implicit back repeats surface-only artwork, not a second reflected copy of through images.
  const backPixels = backSnapshot ? await decode(backSnapshot.surfaceImage ?? backSnapshot.image)
    : params.doubleSided && (params.sameDesignBothSides || snapshot.surfaceOnlyImage)
      ? await decode(snapshot.surfaceOnlyImage ?? snapshot.image) : undefined;
  const backThroughPixels = backSnapshot?.throughColorImage ? await decode(backSnapshot.throughColorImage) : undefined;
  const worker = new Worker(new URL("../workers/geometry.worker.ts", import.meta.url), { type: "module" });
  return new Promise<ColorMesh[]>((resolve, reject) => {
    const timer = setTimeout(() => {
      worker.terminate();
      reject(new Error("Geometry generation timed out. Try a simpler design."));
    }, 120_000);
    const finish = () => { clearTimeout(timer); worker.terminate(); };
    worker.onmessage = (event: MessageEvent<{ meshes?: ColorMesh[]; error?: string }>) => {
      finish();
      if (event.data.error || !event.data.meshes) reject(new Error(event.data.error || "Geometry generation failed."));
      else resolve(event.data.meshes);
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || "Geometry worker failed."));
    };
    worker.onmessageerror = () => {
      finish();
      reject(new Error("Geometry worker returned an invalid response."));
    };
    try {
      const throughColor = throughPixels ? { pixels: throughPixels, colors: snapshot.throughColorColors! } : undefined;
      const back = backPixels ? { pixels: backPixels, colors: backSnapshot?.colors ?? snapshot.colors,
        throughColor: backThroughPixels ? { pixels: backThroughPixels, colors: backSnapshot!.throughColorColors! } : undefined } : undefined;
      const transfer = [pixels.buffer, ...(throughPixels ? [throughPixels.buffer] : []),
        ...(backPixels ? [backPixels.buffer] : []), ...(backThroughPixels ? [backThroughPixels.buffer] : [])];
      worker.postMessage({ pixels, width: EXPORT_RASTER_SIZE, height: EXPORT_RASTER_SIZE, colors: snapshot.colors, params, throughColor, back, soundTracks: snapshot.soundTracks ?? [] }, transfer);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
