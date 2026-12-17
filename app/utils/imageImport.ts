import { rasterDimensions, type PixelImage } from "./imageProcessing.ts";

const rasterTypes = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Only consume raster file clipboard data, never HTML, URLs, or text. */
export function pasteRasterImage(
  event: Pick<ClipboardEvent, "clipboardData" | "preventDefault" | "target" | "defaultPrevented">,
  active: boolean,
  disabled: boolean,
  onImage: (file: File) => void,
): boolean {
  if (!active || disabled || event.defaultPrevented || !event.clipboardData) return false;
  const target = event.target as HTMLElement | null;
  if (target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
  const clipboard = event.clipboardData;
  let file: File | null = null;
  for (const item of Array.from(clipboard.items)) {
    if (item.kind === "file" && rasterTypes.has(item.type)) {
      file = item.getAsFile();
      if (file) break;
    }
  }
  file ??= Array.from(clipboard.files).find((candidate) => rasterTypes.has(candidate.type)) ?? null;
  if (!file) return false;
  event.preventDefault();
  onImage(file);
  return true;
}

/** Shared file/paste pipeline: inspect dimensions before decoding, then validate again. */
export async function readRasterImage(file: Blob): Promise<PixelImage> {
  if (file.size === 0 || file.size > 10 * 1024 * 1024) {
    throw new Error("Choose an image no larger than 10 MB.");
  }
  const dimensions = rasterDimensions(new Uint8Array(await file.arrayBuffer()));
  if (!dimensions.width || !dimensions.height || dimensions.width > 8192 || dimensions.height > 8192 ||
      dimensions.width * dimensions.height > 24_000_000) {
    throw new Error("Source image must be at most 8192 pixels per side and 24 megapixels.");
  }
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width > 8192 || bitmap.height > 8192 ||
        bitmap.width * bitmap.height > 24_000_000) throw new Error("Decoded image is too large.");
    const scale = Math.min(1, 600 / bitmap.width, 600 / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Could not read the image.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { width: canvas.width, height: canvas.height, data: context.getImageData(0, 0, canvas.width, canvas.height).data };
  } finally {
    bitmap.close();
  }
}
