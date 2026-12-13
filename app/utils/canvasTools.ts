export type XY = { x: number; y: number };

/** Map a face's artwork into a top or underside view of the physical coaster. */
export function previewFaceFlip(mirror: boolean, bottom: boolean, source: "front" | "back"): boolean {
  return mirror !== (bottom ? source === "front" : source === "back");
}

export function normalizeHex(value: string): string | null {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(value)) {
    return `#${value.slice(1).split("").map((c) => c + c).join("")}`.toUpperCase();
  }
  return null;
}

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

/** Catmull–Rom interpolation expressed as cubic Béziers through every click. */
export function splinePath(points: XY[]): string {
  if (!points.length) return "";
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[i];
    const c = points[i + 1];
    const d = points[Math.min(points.length - 1, i + 2)];
    path += ` C ${b.x + (c.x - a.x) / 6} ${b.y + (c.y - a.y) / 6} ${c.x - (d.x - b.x) / 6} ${c.y - (d.y - b.y) / 6} ${c.x} ${c.y}`;
  }
  return path;
}

/**
 * Four-connected fill, constrained to the supplied mask. Classifying against
 * the design palette absorbs antialias fringes without merging distinct filaments.
 * Transparent pixels are sampled over the support color, but remain transparent
 * everywhere outside the filled region.
 * With an output mask, leave the sampled composite untouched and paint only
 * the connected region into that transparent surface layer.
 */
export function floodFill(
  image: ImageData,
  mask: Uint8ClampedArray,
  start: XY,
  color: string,
  support: string,
  palette: string[],
  output?: Uint8ClampedArray,
): boolean {
  const { width, height, data } = image;
  if (output && (output.length !== data.length || output === data)) {
    throw new Error("The fill output must be a separate matching RGBA buffer.");
  }
  const x = Math.floor(start.x);
  const y = Math.floor(start.y);
  if (x < 0 || y < 0 || x >= width || y >= height) return false;
  const seed = y * width + x;
  if (!mask[seed * 4 + 3]) return false;
  const base = rgb(support);
  const replacement = rgb(color);
  const candidates = [...new Set([support, ...palette])].map(rgb);
  const classify = (pixel: number) => {
    const offset = pixel * 4;
    const alpha = data[offset + 3] / 255;
    let best = 0;
    let distance = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      let sum = 0;
      for (let channel = 0; channel < 3; channel++) {
        const sample = data[offset + channel] * alpha + base[channel] * (1 - alpha);
        sum += (sample - candidates[i][channel]) ** 2;
      }
      if (sum < distance) {
        distance = sum;
        best = i;
      }
    }
    return best;
  };
  const target = classify(seed);
  const queue = new Uint32Array(width * height);
  const visited = new Uint8Array(width * height);
  const filled = output ? new Uint8Array(width * height) : null;
  let read = 0;
  let write = 1;
  let changed = false;
  let touchesCanvasEdge = false;
  queue[0] = seed;
  visited[seed] = 1;
  const enqueue = (pixel: number) => {
    if (!visited[pixel]) {
      visited[pixel] = 1;
      queue[write++] = pixel;
    }
  };
  while (read < write) {
    const pixel = queue[read++];
    const offset = pixel * 4;
    if (!mask[offset + 3] || classify(pixel) !== target) continue;
    const alpha = mask[offset + 3];
    if (data[offset] !== replacement[0] || data[offset + 1] !== replacement[1] ||
        data[offset + 2] !== replacement[2] || data[offset + 3] !== alpha) {
      changed = true;
    }
    if (pixel % width === 0 || pixel % width === width - 1 || pixel < width || pixel >= width * (height - 1)) {
      touchesCanvasEdge = true;
    }
    const destination = output ?? data;
    destination[offset] = replacement[0];
    destination[offset + 1] = replacement[1];
    destination[offset + 2] = replacement[2];
    destination[offset + 3] = alpha;
    if (filled) filled[pixel] = 1;
    const column = pixel % width;
    if (column > 0) enqueue(pixel - 1);
    if (column + 1 < width) enqueue(pixel + 1);
    if (pixel >= width) enqueue(pixel - width);
    if (pixel + width < width * height) enqueue(pixel + width);
  }
  if (output && filled && target === 0 && !touchesCanvasEdge) {
    // Let a new fill overlap one raster pixel of the surrounding contour to hide antialias seams.
    for (let pixel = 0; pixel < filled.length; pixel++) {
      if (!filled[pixel]) continue;
      const column = pixel % width;
      for (const neighbor of [column > 0 ? pixel - 1 : -1, column + 1 < width ? pixel + 1 : -1,
        pixel >= width ? pixel - width : -1, pixel + width < width * height ? pixel + width : -1]) {
        if (neighbor < 0 || filled[neighbor] || !mask[neighbor * 4 + 3] || classify(neighbor) === target) continue;
        const offset = neighbor * 4;
        output[offset] = replacement[0];
        output[offset + 1] = replacement[1];
        output[offset + 2] = replacement[2];
        output[offset + 3] = mask[offset + 3];
      }
    }
  }
  return changed;
}

/** Limits fill to the coaster plus opaque artwork already outside its outline. */
export function mergeFillMask(shape: Uint8ClampedArray, artwork: Uint8ClampedArray): Uint8ClampedArray {
  if (shape.length !== artwork.length || shape.length % 4 !== 0) {
    throw new Error("Fill masks must have matching RGBA dimensions.");
  }
  const mask = new Uint8ClampedArray(shape.length);
  for (let offset = 0; offset < shape.length; offset += 4) {
    mask[offset + 3] = Math.max(shape[offset + 3], artwork[offset + 3]);
  }
  return mask;
}

/** Crop a transparent RGBA raster to its opaque pixel bounds. */
export function cropAlphaBounds(data: Uint8ClampedArray, width: number, height: number) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      data.length !== width * height * 4) {
    throw new Error("The fill image dimensions must match its RGBA data.");
  }
  let left = width, top = height, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!data[(y * width + x) * 4 + 3]) continue;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (right < left || bottom < top) return null;
  const croppedWidth = right - left + 1;
  const croppedHeight = bottom - top + 1;
  const cropped = new Uint8ClampedArray(croppedWidth * croppedHeight * 4);
  for (let y = 0; y < croppedHeight; y++) {
    const start = ((top + y) * width + left) * 4;
    cropped.set(data.subarray(start, start + croppedWidth * 4), y * croppedWidth * 4);
  }
  return { left, top, width: croppedWidth, height: croppedHeight, data: cropped };
}

/** Recover original filament identities after destructive raster editing. */
export function rasterPalette(data: Uint8ClampedArray, palette: string[]): string[] {
  const colors = [...new Set(palette)];
  const candidates = colors.map(rgb);
  const found = new Set<number>();
  for (let offset = 0; offset < data.length; offset += 4) {
    if (data[offset + 3] < 8) continue;
    let best = -1;
    let distance = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const sum = candidates[i].reduce(
        (total, channel, c) => total + (channel - data[offset + c]) ** 2, 0,
      );
      if (sum < distance) {
        distance = sum;
        best = i;
      }
    }
    if (best >= 0) found.add(best);
    if (found.size === candidates.length) break;
  }
  return colors.filter((_, index) => found.has(index));
}
