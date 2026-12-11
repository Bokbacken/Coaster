import type { ColorMesh, CoasterParams, DesignSnapshot } from "./types";
import { assertValidParams } from "./geometry";
import { validateParams } from "./validators.ts";

/** Rasterization is capped at 200 × 200 pixels to bound export complexity. */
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
  if (image.naturalWidth !== 600 || image.naturalHeight !== 600) {
    throw new Error("The design PNG must be 600 × 600 pixels.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 200;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas is unavailable.");
  context.drawImage(image, 0, 0, 200, 200);
  const pixels = context.getImageData(0, 0, 200, 200).data;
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
      worker.postMessage({ pixels, colors: snapshot.colors, params }, [pixels.buffer]);
    } catch (error) {
      finish();
      reject(error);
    }
  });
}
