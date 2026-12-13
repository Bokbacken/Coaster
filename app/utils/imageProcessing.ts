export type ImageProcessingOptions = {
  maxColors: number;
  alphaThreshold?: number;
  removeWhite?: boolean;
  whiteThreshold?: number;
  transparentColor?: readonly [number, number, number, number];
  colorTolerance?: number;
  strengthen?: number;
};

export type PixelImage = { width: number; height: number; data: Uint8ClampedArray };
export type SmallImageComponent = { width: number; height: number; pixels: number; color: string };

function validatePixelImage(image: PixelImage) {
  if (!Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 1 || image.height < 1 ||
      image.width > 600 || image.height > 600 || image.data.length !== image.width * image.height * 4) {
    throw new Error("Invalid image.");
  }
}

/** Return a pixel copy cropped by percentage margins; the source remains unchanged. */
export function cropPixelImage(image: PixelImage, margins: { left: number; top: number; right: number; bottom: number }): PixelImage {
  validatePixelImage(image);
  const left = Math.round(image.width * clamp(margins.left, 0, 45) / 100);
  const top = Math.round(image.height * clamp(margins.top, 0, 45) / 100);
  const right = Math.round(image.width * clamp(margins.right, 0, 45) / 100);
  const bottom = Math.round(image.height * clamp(margins.bottom, 0, 45) / 100);
  const width = Math.max(1, image.width - left - right);
  const height = Math.max(1, image.height - top - bottom);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sourceStart = ((y + top) * image.width + left) * 4;
    data.set(image.data.subarray(sourceStart, sourceStart + width * 4), y * width * 4);
  }
  return { width, height, data };
}

function analyzeSmallComponents(image: PixelImage, minDimension: number, remove: boolean) {
  validatePixelImage(image);
  const { width, height } = image;
  const threshold = Math.max(1, Number.isFinite(minDimension) ? minDimension : 1);
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const data = remove ? new Uint8ClampedArray(image.data) : undefined;
  const components: SmallImageComponent[] = [];
  for (let start = 0; start < width * height; start++) {
    const startPixel = start * 4;
    if (visited[start] || image.data[startPixel + 3] === 0) continue;
    const r = image.data[startPixel], g = image.data[startPixel + 1], b = image.data[startPixel + 2];
    let head = 0, tail = 0, minX = width, minY = height, maxX = -1, maxY = -1;
    queue[tail++] = start;
    visited[start] = 1;
    while (head < tail) {
      const index = queue[head++];
      const x = index % width, y = Math.floor(index / width);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (const neighbor of [x > 0 ? index - 1 : -1, x + 1 < width ? index + 1 : -1,
        y > 0 ? index - width : -1, y + 1 < height ? index + width : -1]) {
        if (neighbor < 0 || visited[neighbor]) continue;
        const p = neighbor * 4;
        if (image.data[p + 3] === 0 || image.data[p] !== r || image.data[p + 1] !== g || image.data[p + 2] !== b) continue;
        visited[neighbor] = 1;
        queue[tail++] = neighbor;
      }
    }
    const componentWidth = maxX - minX + 1, componentHeight = maxY - minY + 1;
    if (componentWidth < threshold || componentHeight < threshold) {
      components.push({ width: componentWidth, height: componentHeight, pixels: tail, color: hex(r, g, b) });
      if (data) for (let i = 0; i < tail; i++) data[queue[i] * 4 + 3] = 0;
    }
  }
  return { components, data };
}

/** Find same-color connected components with at least one dimension below the printability threshold. */
export function findSmallImageComponents(image: PixelImage, minDimension: number): SmallImageComponent[] {
  return analyzeSmallComponents(image, minDimension, false).components;
}

/** Transparently removes the flagged components and returns a new image. */
export function removeSmallImageComponents(image: PixelImage, minDimension: number): PixelImage & { colors: string[]; removed: number } {
  const { components, data } = analyzeSmallComponents(image, minDimension, true);
  const result = { width: image.width, height: image.height, data: data! };
  return { ...result, colors: imagePixelPalette(result), removed: components.length };
}

/** Replace each flagged component with its most common opaque boundary color. */
export function blendSmallImageComponents(image: PixelImage, minDimension: number): PixelImage & { colors: string[]; replaced: number } {
  validatePixelImage(image);
  const { width, height } = image;
  const { components } = analyzeSmallComponents(image, minDimension, false);
  const data = new Uint8ClampedArray(image.data);
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const flagged = new Set(components.map((component) => `${component.color}:${component.width}:${component.height}:${component.pixels}`));
  let replaced = 0;
  for (let start = 0; start < width * height; start++) {
    const startPixel = start * 4;
    if (visited[start] || image.data[startPixel + 3] === 0) continue;
    const r = image.data[startPixel], g = image.data[startPixel + 1], b = image.data[startPixel + 2];
    let head = 0, tail = 0, minX = width, minY = height, maxX = -1, maxY = -1;
    queue[tail++] = start;
    visited[start] = 1;
    while (head < tail) {
      const index = queue[head++];
      const x = index % width, y = Math.floor(index / width);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (const neighbor of [x > 0 ? index - 1 : -1, x + 1 < width ? index + 1 : -1,
        y > 0 ? index - width : -1, y + 1 < height ? index + width : -1]) {
        if (neighbor < 0 || visited[neighbor]) continue;
        const p = neighbor * 4;
        if (image.data[p + 3] === 0 || image.data[p] !== r || image.data[p + 1] !== g || image.data[p + 2] !== b) continue;
        visited[neighbor] = 1;
        queue[tail++] = neighbor;
      }
    }
    const componentWidth = maxX - minX + 1, componentHeight = maxY - minY + 1;
    const key = `${hex(r, g, b)}:${componentWidth}:${componentHeight}:${tail}`;
    if (!flagged.has(key)) continue;
    const boundary = new Map<number, { count: number; color: readonly [number, number, number, number] }>();
    for (let i = 0; i < tail; i++) {
      const index = queue[i], x = index % width, y = Math.floor(index / width);
      for (const neighbor of [x > 0 ? index - 1 : -1, x + 1 < width ? index + 1 : -1,
        y > 0 ? index - width : -1, y + 1 < height ? index + width : -1]) {
        if (neighbor < 0) continue;
        const p = neighbor * 4;
        if (image.data[p + 3] && image.data[p] === r && image.data[p + 1] === g && image.data[p + 2] === b) continue;
        const colorKey = ((image.data[p] << 24) | (image.data[p + 1] << 16) | (image.data[p + 2] << 8) | image.data[p + 3]) >>> 0;
        const entry = boundary.get(colorKey);
        if (entry) entry.count++;
        else boundary.set(colorKey, { count: 1, color: [image.data[p], image.data[p + 1], image.data[p + 2], image.data[p + 3]] });
      }
    }
    const replacement = [...boundary.values()].sort((a, b) => b.count - a.count)[0]?.color;
    if (!replacement) continue;
    for (let i = 0; i < tail; i++) data.set(replacement, queue[i] * 4);
    replaced++;
  }
  const result = { width, height, data };
  return { ...result, colors: imagePixelPalette(result), replaced };
}

/** Apply a discrete 3×3 majority filter to opaque/transparent color regions without inventing colors. */
export function smoothImageContours(image: PixelImage, iterations: number): PixelImage & { colors: string[] } {
  validatePixelImage(image);
  const passes = clamp(iterations, 0, 3);
  let data = new Uint8ClampedArray(image.data);
  for (let pass = 0; pass < passes; pass++) {
    const next = new Uint8ClampedArray(data);
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      const counts = new Map<number, number>();
      const colors = new Map<number, readonly [number, number, number, number]>();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= image.width || ny < 0 || ny >= image.height) continue;
        const p = (ny * image.width + nx) * 4;
        const key = ((data[p] << 24) | (data[p + 1] << 16) | (data[p + 2] << 8) | data[p + 3]) >>> 0;
        counts.set(key, (counts.get(key) ?? 0) + 1);
        colors.set(key, [data[p], data[p + 1], data[p + 2], data[p + 3]]);
      }
      const current = (y * image.width + x) * 4;
      const currentKey = ((data[current] << 24) | (data[current + 1] << 16) |
        (data[current + 2] << 8) | data[current + 3]) >>> 0;
      let winner = currentKey, winningCount = counts.get(currentKey) ?? 0;
      for (const [key, count] of counts) {
        if (count > winningCount || (count === winningCount && key === currentKey)) {
          winner = key;
          winningCount = count;
        }
      }
      if (winner !== currentKey && winningCount >= 5) next.set(colors.get(winner)!, current);
    }
    data = next;
  }
  const result = { width: image.width, height: image.height, data };
  return { ...result, colors: imagePixelPalette(result) };
}

/** Gaussian blur followed by palette quantization; keeps the original opaque/transparent mask and colors. */
export function gaussianBlurImage(image: PixelImage, strength: number): PixelImage & { colors: string[] } {
  validatePixelImage(image);
  const sigma = Math.min(3, Math.max(0, Number.isFinite(strength) ? strength : 0));
  if (sigma === 0) return { ...image, data: new Uint8ClampedArray(image.data), colors: imagePixelPalette(image) };
  const radius = Math.max(1, Math.ceil(sigma * 2));
  const kernel = Array.from({ length: radius * 2 + 1 }, (_, index) => {
    const distance = index - radius;
    return Math.exp(-(distance * distance) / (2 * sigma * sigma));
  });
  const total = kernel.reduce((sum, weight) => sum + weight, 0);
  const normalized = kernel.map((weight) => weight / total);
  const palette = imagePixelPalette(image);
  const candidates = palette.map((color) => [
    parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16),
  ]);
  const horizontal = new Float32Array(image.data.length);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    const offset = (y * image.width + x) * 4;
    for (let channel = 0; channel < 4; channel++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        const sx = Math.max(0, Math.min(image.width - 1, x + k));
        const source = (y * image.width + sx) * 4;
        const alpha = image.data[source + 3] / 255;
        sum += (channel === 3 ? image.data[source + 3] : image.data[source + channel] * alpha) * normalized[k + radius];
      }
      horizontal[offset + channel] = sum;
    }
  }
  const data = new Uint8ClampedArray(image.data.length);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    const offset = (y * image.width + x) * 4;
    let alpha = 0, channels = [0, 0, 0];
    for (let k = -radius; k <= radius; k++) {
      const sy = Math.max(0, Math.min(image.height - 1, y + k));
      const p = (sy * image.width + x) * 4;
      alpha += horizontal[p + 3] * normalized[k + radius];
      for (let channel = 0; channel < 3; channel++) channels[channel] += horizontal[p + channel] * normalized[k + radius];
    }
    if (alpha < 128) continue;
    const opacity = alpha / 255;
    channels = channels.map((channel) => channel / opacity);
    let best = 0, distance = Infinity;
    candidates.forEach((candidate, index) => {
      const d = candidate.reduce((sum, channel, c) => sum + (channel - channels[c]) ** 2, 0);
      if (d < distance) { best = index; distance = d; }
    });
    const color = candidates[best];
    data[offset] = color[0]; data[offset + 1] = color[1]; data[offset + 2] = color[2]; data[offset + 3] = 255;
  }
  const result = { width: image.width, height: image.height, data };
  return { ...result, colors: imagePixelPalette(result) };
}

/** Older imports have a throughColor flag; fill and erase rasters do not. */
export function isImportedImageMetadata(value: { importedImage?: unknown; throughColor?: unknown }): boolean {
  return value.importedImage === true || (value.importedImage === undefined && typeof value.throughColor === "boolean");
}

export function unavailableColorMappings(mapping: Readonly<Record<string, string>>, palette: readonly string[]): string[] {
  const available = new Set(palette.map((color) => color.toLowerCase()));
  return Object.entries(mapping).filter(([source, target]) =>
    source.toLowerCase() !== target.toLowerCase() && !available.has(target.toLowerCase())).map(([source]) => source.toLowerCase());
}

export function imagePixelPalette(image: PixelImage, limit = 16): string[] {
  if (!Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 1 || image.height < 1 ||
      image.data.length !== image.width * image.height * 4) throw new Error("Invalid image.");
  const colors = new Set<string>();
  for (let p = 0; p < image.data.length; p += 4) {
    if (!image.data[p + 3]) continue;
    if (image.data[p + 3] !== 255) throw new Error("This image has partially transparent pixels and cannot be recolored safely.");
    colors.add(hex(image.data[p], image.data[p + 1], image.data[p + 2]));
    if (colors.size > limit) throw new Error(`This image has more than ${limit} colors and cannot be recolored safely.`);
  }
  return [...colors].sort();
}

/** Replace exact visible colors simultaneously, keeping transparency and the input intact. */
export function remapImageColors(image: PixelImage, mapping: Readonly<Record<string, string>>): PixelImage & { colors: string[] } {
  if (!Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 1 || image.height < 1 ||
      image.data.length !== image.width * image.height * 4) throw new Error("Invalid image.");
  const replacements = new Map<string, string>();
  for (const [source, target] of Object.entries(mapping)) {
    if (!/^#[0-9a-f]{6}$/i.test(source) || !/^#[0-9a-f]{6}$/i.test(target)) throw new Error("Invalid image color.");
    replacements.set(source.toLowerCase(), target.toLowerCase());
  }
  const data = new Uint8ClampedArray(image.data);
  const colors = new Set<string>();
  for (let p = 0; p < data.length; p += 4) {
    if (!data[p + 3]) continue;
    const color = replacements.get(hex(data[p], data[p + 1], data[p + 2])) ?? hex(data[p], data[p + 1], data[p + 2]);
    data[p] = parseInt(color.slice(1, 3), 16);
    data[p + 1] = parseInt(color.slice(3, 5), 16);
    data[p + 2] = parseInt(color.slice(5, 7), 16);
    colors.add(color);
  }
  return { width: image.width, height: image.height, data, colors: [...colors].sort() };
}

type Bin = { key: number; r: number; g: number; b: number; count: number };
type Box = { bins: Bin[]; count: number };

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? Math.round(value) : min));
const hex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
const luminance = (r: number, g: number, b: number) => 299 * r + 587 * g + 114 * b;

/**
 * Reduce an image to opaque palette colors and transparent pixels. Input is not mutated.
 * White and RGBA color removal apply before quantization to every matching pixel.
 */
export function processImage(image: PixelImage, options: ImageProcessingOptions): PixelImage & { colors: string[] } {
  const { width, height } = image;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > 600 || height > 600 || image.data.length !== width * height * 4) {
    throw new Error("Image must have valid dimensions no larger than 600 × 600 pixels.");
  }
  const maxColors = clamp(options.maxColors, 1, 16);
  const alphaThreshold = clamp(options.alphaThreshold ?? 128, 1, 255);
  const whiteThreshold = clamp(options.whiteThreshold ?? 245, 0, 255);
  const transparentColor = options.transparentColor?.map((channel) => clamp(channel, 0, 255));
  const colorTolerance = clamp(options.colorTolerance ?? 0, 0, 255);
  const bins = new Map<number, Bin>();
  const keys = new Int32Array(width * height).fill(-1);
  for (let i = 0; i < keys.length; i++) {
    const p = i * 4;
    const r = image.data[p], g = image.data[p + 1], b = image.data[p + 2];
    if (image.data[p + 3] < alphaThreshold ||
        (options.removeWhite && r >= whiteThreshold && g >= whiteThreshold && b >= whiteThreshold) ||
        (transparentColor && transparentColor.every((channel, offset) =>
          Math.abs(image.data[p + offset] - channel) <= colorTolerance))) continue;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    keys[i] = key;
    const bin = bins.get(key);
    if (bin) { bin.r += r; bin.g += g; bin.b += b; bin.count++; }
    else bins.set(key, { key, r, g, b, count: 1 });
  }
  const entries = Array.from(bins.values(), (bin) => ({
    ...bin, r: bin.r / bin.count, g: bin.g / bin.count, b: bin.b / bin.count,
  }));
  const boxes: Box[] = entries.length ? [{ bins: entries, count: entries.reduce((sum, bin) => sum + bin.count, 0) }] : [];
  while (boxes.length < maxColors) {
    let bestIndex = -1, bestScore = -1, bestChannel: "r" | "g" | "b" = "r";
    for (let i = 0; i < boxes.length; i++) {
      const box = boxes[i];
      if (box.bins.length < 2) continue;
      for (const [channel, weight] of [["r", 0.299], ["g", 0.587], ["b", 0.114]] as const) {
        let min = 255, max = 0;
        for (const bin of box.bins) { min = Math.min(min, bin[channel]); max = Math.max(max, bin[channel]); }
        const score = (max - min) * Math.sqrt(weight) * Math.sqrt(box.count);
        if (score > bestScore) { bestScore = score; bestIndex = i; bestChannel = channel; }
      }
    }
    if (bestIndex < 0) break;
    const box = boxes[bestIndex];
    box.bins.sort((a, b) => a[bestChannel] - b[bestChannel] || a.key - b.key);
    let split = 0, count = 0;
    while (split < box.bins.length - 1 && count < box.count / 2) count += box.bins[split++].count;
    boxes.splice(bestIndex, 1,
      { bins: box.bins.slice(0, split), count },
      { bins: box.bins.slice(split), count: box.count - count });
  }
  const palette = boxes.map((box) => {
    let r = 0, g = 0, b = 0;
    for (const bin of box.bins) { r += bin.r * bin.count; g += bin.g * bin.count; b += bin.b * bin.count; }
    return [Math.round(r / box.count), Math.round(g / box.count), Math.round(b / box.count)] as const;
  });
  const mapping = new Map<number, number>();
  for (const bin of entries) {
    let best = 0, distance = Infinity;
    palette.forEach(([r, g, b], index) => {
      const d = 0.299 * (r - bin.r) ** 2 + 0.587 * (g - bin.g) ** 2 + 0.114 * (b - bin.b) ** 2;
      if (d < distance) { best = index; distance = d; }
    });
    mapping.set(bin.key, best);
  }
  let indices = new Int8Array(keys.length).fill(-1);
  for (let i = 0; i < keys.length; i++) if (keys[i] >= 0) indices[i] = mapping.get(keys[i])!;
  const strength = clamp(options.strengthen ?? 0, 0, 3);
  for (let step = 0; step < strength; step++) {
    const next = new Int8Array(indices);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const index = y * width + x;
      let chosen = indices[index];
      let darkest = chosen < 0 ? Infinity : luminance(...palette[chosen]);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const candidate = indices[ny * width + nx];
        if (candidate < 0) continue;
        const light = luminance(...palette[candidate]);
        if (light < darkest) { darkest = light; chosen = candidate; }
      }
      next[index] = chosen;
    }
    indices = next;
  }
  const data = new Uint8ClampedArray(width * height * 4);
  const used = new Set<number>();
  for (let i = 0; i < indices.length; i++) {
    if (indices[i] < 0) continue;
    const [r, g, b] = palette[indices[i]];
    const p = i * 4;
    data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
    used.add(indices[i]);
  }
  return { width, height, data, colors: [...new Set(Array.from(used, (index) => hex(...palette[index])))].sort() };
}

/** Read raster dimensions before asking the browser to decode potentially large images. */
export function rasterDimensions(bytes: Uint8Array): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (offset: number, text: string) =>
    offset + text.length <= bytes.length && [...text].every((c, i) => bytes[offset + i] === c.charCodeAt(0));
  if (bytes.length >= 24 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v) && ascii(12, "IHDR")) {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let p = 2;
    while (p + 4 <= bytes.length) {
      if (bytes[p++] !== 0xff) break;
      while (p < bytes.length && bytes[p] === 0xff) p++;
      const marker = bytes[p++];
      if (marker === 0xd9 || marker === 0xda) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (p + 2 > bytes.length) break;
      const length = view.getUint16(p);
      if (length < 2 || p + length > bytes.length) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && length >= 7) {
        return { width: view.getUint16(p + 5), height: view.getUint16(p + 3) };
      }
      p += length;
    }
  }
  if (bytes.length >= 20 && ascii(0, "RIFF") && ascii(8, "WEBP")) {
    let p = 12;
    while (p + 8 <= bytes.length) {
      const length = view.getUint32(p + 4, true), start = p + 8;
      if (length > bytes.length - start) break;
      if (ascii(p, "VP8X") && length >= 10)
        return { width: 1 + bytes[start + 4] + (bytes[start + 5] << 8) + (bytes[start + 6] << 16), height: 1 + bytes[start + 7] + (bytes[start + 8] << 8) + (bytes[start + 9] << 16) };
      if (ascii(p, "VP8L") && length >= 5 && bytes[start] === 0x2f) {
        const bits = view.getUint32(start + 1, true);
        return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
      }
      if (ascii(p, "VP8 ") && length >= 10 && bytes[start + 3] === 0x9d && bytes[start + 4] === 0x01 && bytes[start + 5] === 0x2a)
        return { width: view.getUint16(start + 6, true) & 0x3fff, height: view.getUint16(start + 8, true) & 0x3fff };
      p = start + length + (length & 1);
    }
  }
  throw new Error("Choose a valid PNG, JPEG, or WebP image (SVG is not supported).");
}
