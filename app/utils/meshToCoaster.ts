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
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Could not decode the design PNG."));
    image.src = snapshot.image;
  });
  if (image.naturalWidth !== EXPORT_RASTER_SIZE || image.naturalHeight !== EXPORT_RASTER_SIZE) {
    throw new Error(`The design PNG must be ${EXPORT_RASTER_SIZE} × ${EXPORT_RASTER_SIZE} pixels.`);
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = EXPORT_RASTER_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable.");
  context.drawImage(image, 0, 0, EXPORT_RASTER_SIZE, EXPORT_RASTER_SIZE);
  const pixels = context.getImageData(0, 0, EXPORT_RASTER_SIZE, EXPORT_RASTER_SIZE).data;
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
      worker.postMessage({ pixels, width: EXPORT_RASTER_SIZE, height: EXPORT_RASTER_SIZE, colors: snapshot.colors, params }, [pixels.buffer]);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
