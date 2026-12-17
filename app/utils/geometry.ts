import { defaults, type ColorMesh, type CoasterParams, type DrawingShapeSettings } from "./types.ts";
import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d";
import { DESIGN_SIZE, WORKSPACE_MARGIN, WORKSPACE_SIZE } from "./canvasSize.ts";
import { isSoundTrackSettings, type SoundTrackPlacement } from "./soundTrack.ts";

type Point = [number, number];
const stablePoints = (points: Point[]): Point[] =>
  points.map(([x, y]) => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6]);

/** Area centroid of a closed outline; degenerate outlines have no area centroid. */
export function polygonCentroid(points: Point[]): Point | null {
  if (points.length < 3) return null;
  let twiceArea = 0, x = 0, y = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i], [bx, by] = points[(i + 1) % points.length];
    const cross = ax * by - bx * ay;
    twiceArea += cross;
    x += (ax + bx) * cross;
    y += (ay + by) * cross;
  }
  return Math.abs(twiceArea) < 1e-8 ? null : [x / (3 * twiceArea), y / (3 * twiceArea)];
}

/** Physical size represented by the 600-unit design canvas, in millimetres. */
export function physicalScale(params: CoasterParams): number {
  if (params.shape === "polygon") {
    const height = params.polygonEqualSides ? unlockedPolygon(params).height : params.height;
    return Math.max(params.diameter, height);
  }
  if (params.shape === "star" && params.compensateRounding) {
    const bounds = pointBounds(parametricOutline(params, 128));
    return Math.max(params.diameter, 2 * Math.max(Math.abs(bounds.minX), Math.abs(bounds.maxX), Math.abs(bounds.minY), Math.abs(bounds.maxY)));
  }
  return params.shape === "roundedRect" ? Math.max(params.diameter, params.height) : params.diameter;
}

/** Keep star valleys away from the centre and all vertices within the outer circumcircle. */
export function starDepthLimits(params: CoasterParams): { min: number; max: number } {
  const count = Number.isFinite(params.starPoints) ? Math.max(3, Math.min(12, Math.round(params.starPoints))) : 3;
  const radius = params.diameter / 2;
  const chord = radius * Math.cos(Math.PI / count);
  return { min: chord - radius, max: chord - 0.1 };
}

function roundedPolygon(vertices: Point[], radii: number | number[], segments: number, onLimited?: () => void, shareEdges = false): Point[] {
  const radiusAt = (index: number) => Array.isArray(radii) ? radii[index] ?? 0 : radii;
  if (vertices.every((_, index) => radiusAt(index) <= 0)) return vertices;
  const signedArea = vertices.reduce((sum, [x, y], i) => {
    const [nx, ny] = vertices[(i + 1) % vertices.length];
    return sum + x * ny - nx * y;
  }, 0);
  const direction = Math.sign(signedArea) || 1;
  const points: Point[] = [];
  const steps = Math.max(3, Math.ceil(segments / vertices.length));
  const requested = vertices.map(([x, y], i) => {
    const [px, py] = vertices[(i + vertices.length - 1) % vertices.length];
    const [nx, ny] = vertices[(i + 1) % vertices.length];
    const a = Math.hypot(px - x, py - y), b = Math.hypot(nx - x, ny - y);
    const cosine = ((px - x) * (nx - x) + (py - y) * (ny - y)) / (a * b);
    const angle = Math.acos(Math.max(-1, Math.min(1, cosine)));
    return angle > 1e-6 && Math.abs(Math.PI - angle) >= 1e-6 ? Math.max(0, radiusAt(i)) / Math.tan(angle / 2) : 0;
  });
  vertices.forEach(([x, y], i) => {
    const [px, py] = vertices[(i + vertices.length - 1) % vertices.length];
    const [nx, ny] = vertices[(i + 1) % vertices.length];
    const prevLength = Math.hypot(px - x, py - y), nextLength = Math.hypot(nx - x, ny - y);
    const ux = (px - x) / prevLength, uy = (py - y) / prevLength;
    const vx = (nx - x) / nextLength, vy = (ny - y) / nextLength;
    const angle = Math.acos(Math.max(-1, Math.min(1, ux * vx + uy * vy)));
    const radius = Math.max(0, radiusAt(i));
    if (!radius || !Number.isFinite(angle) || angle < 1e-6 || Math.abs(Math.PI - angle) < 1e-6) {
      points.push([x, y]);
      return;
    }
    const wanted = requested[i];
    const tangent = shareEdges
      ? wanted * Math.min(1, prevLength / (wanted + requested[(i + vertices.length - 1) % vertices.length] || 1),
        nextLength / (wanted + requested[(i + 1) % vertices.length] || 1))
      : Math.min(wanted, prevLength / 2, nextLength / 2);
    const actualRadius = tangent * Math.tan(angle / 2);
    if (actualRadius < radius - 1e-8) onLimited?.();
    const turn = (x - px) * (ny - y) - (y - py) * (nx - x);
    const convex = turn * direction > 0;
    const bisectorLength = Math.hypot(ux + vx, uy + vy);
    const centerDistance = actualRadius / Math.sin(angle / 2);
    const cx = x + (ux + vx) / bisectorLength * centerDistance;
    const cy = y + (uy + vy) / bisectorLength * centerDistance;
    const startX = x + ux * tangent, startY = y + uy * tangent;
    const endX = x + vx * tangent, endY = y + vy * tangent;
    points.push([startX, startY]);
    const start = Math.atan2(startY - cy, startX - cx);
    const end = Math.atan2(endY - cy, endX - cx);
    let sweep = end - start;
    const arcDirection = direction * (convex ? 1 : -1);
    if (arcDirection > 0) while (sweep < 0) sweep += 2 * Math.PI;
    else while (sweep > 0) sweep -= 2 * Math.PI;
    for (let j = 1; j <= steps; j++) {
      const a = start + sweep * j / steps;
      points.push([cx + actualRadius * Math.cos(a), cy + actualRadius * Math.sin(a)]);
    }
  });
  return points;
}

function pointBounds(points: Point[]) {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
}

function polygonUnit(count: number): Point[] {
  const rotation = count === 4 ? -Math.PI / 4 : -Math.PI / 2;
  return Array.from({ length: count }, (_, i) => {
    const angle = rotation + i * 2 * Math.PI / count;
    return [Math.cos(angle), Math.sin(angle)];
  });
}

/** Polygon/star outline in millimetres. Compensation changes the sharp outline, not the radii or star depth. */
function parametricOutline(params: CoasterParams, segments: number, onSize?: (size: number) => void, onLimited?: () => void): Point[] {
  const polygon = params.shape === "polygon";
  const count = Math.max(3, Math.min(12, Math.round((polygon ? params.polygonSides : params.starPoints) || 3)));
  const unit = polygonUnit(count);
  const unitBounds = pointBounds(unit);
  const outerRadius = Number.isFinite(params.outerCornerRadius) ? Math.max(0, params.outerCornerRadius) : 0;
  const innerRadius = Number.isFinite(params.innerCornerRadius) ? Math.max(0, params.innerCornerRadius) : 0;
  const make = (size: number, rounded = true, report?: () => void): Point[] => {
    if (polygon) {
      const height = params.polygonEqualSides ? size * unitBounds.height / unitBounds.width : params.height;
      const vertices: Point[] = unit.map(([x, y]) => [
        ((x - unitBounds.minX) / unitBounds.width - 0.5) * size,
        ((y - unitBounds.minY) / unitBounds.height - 0.5) * height,
      ]);
      return roundedPolygon(vertices, rounded ? outerRadius : 0, segments, report, params.compensateRounding);
    }
    const limits = starDepthLimits(params);
    const depth = Math.max(limits.min, Math.min(limits.max, params.starDepth || 0));
    const outer = size / 2;
    const inner = outer * Math.cos(Math.PI / count) - depth;
    const vertices: Point[] = [], radii: number[] = [];
    const vertexCount = depth === 0 ? count : count * 2;
    const rotation = count === 4 ? -Math.PI / 4 : -Math.PI / 2;
    for (let i = 0; i < vertexCount; i++) {
      const isOuter = depth === 0 || i % 2 === 0;
      const r = isOuter ? outer : inner;
      const angle = rotation + i * 2 * Math.PI / vertexCount;
      vertices.push([r * Math.cos(angle), r * Math.sin(angle)]);
      radii.push(rounded ? (isOuter ? outerRadius : innerRadius) : 0);
    }
    return roundedPolygon(vertices, radii, segments, report, params.compensateRounding);
  };
  if (!params.compensateRounding || !Number.isFinite(params.diameter) || params.diameter <= 0) {
    onSize?.(params.diameter);
    return make(params.diameter, true, onLimited);
  }
  const targetWidth = polygon ? params.diameter : pointBounds(make(params.diameter, false)).width;
  // Solve against the same tessellated outline used by preview and export.
  let low = params.diameter, high = params.diameter;
  while (pointBounds(make(high)).width < targetWidth && high < params.diameter * 16) high *= 2;
  for (let i = 0; i < 36; i++) {
    const mid = (low + high) / 2;
    if (pointBounds(make(mid)).width < targetWidth) low = mid;
    else high = mid;
  }
  onSize?.(high);
  return make(high, true, onLimited);
}

/** Effective rounded height in millimetres. */
export function polygonHeight(params: CoasterParams): number {
  return pointBounds(parametricOutline({ ...params, shape: "polygon" }, 128)).height;
}

/** Preserve the exact sharp geometry when switching a regular polygon to independent dimensions. */
export function unlockedPolygon(params: CoasterParams): CoasterParams {
  let size = params.diameter;
  parametricOutline(params, 128, (value) => { size = value; });
  const count = Math.max(3, Math.min(12, Math.round(params.polygonSides || 3)));
  const bounds = pointBounds(polygonUnit(count));
  return { ...params, polygonEqualSides: false, height: size * bounds.height / bounds.width };
}

/** Set the independent polygon height using the finished, rounded outline. */
export function polygonWithHeight(params: CoasterParams, target: number): CoasterParams {
  if (!Number.isFinite(target) || target <= 0) return { ...params, height: target };
  let low = 0.001, high = Math.max(target * 2, params.height * 2, 1);
  for (let i = 0; i < 30; i++) {
    const height = (low + high) / 2;
    if (polygonHeight({ ...params, height }) < target) low = height;
    else high = height;
  }
  return { ...params, height: (low + high) / 2 };
}

export function roundingIsLimited(params: CoasterParams): boolean {
  let limited = false;
  parametricOutline(params, 128, undefined, () => { limited = true; });
  return limited;
}

/** Outline in the same 600 × 600 coordinate system as the design canvas. */
export function shapePoints(params: CoasterParams, segments = 128): Point[] {
  const n = Number.isFinite(segments) ? Math.min(4096, Math.max(12, Math.floor(segments))) : 128;
  const points: Point[] = [];
  const scale = DESIGN_SIZE / physicalScale(params);
  const radius = Number.isFinite(params.cornerRadius) ? Math.max(0, params.cornerRadius) * scale : 0;
  if (params.shape === "triangle") {
    const h = 300 * Math.sqrt(3);
    return stablePoints(roundedPolygon([[300, 300 - h / 2], [600, 300 + h / 2], [0, 300 + h / 2]], radius, n));
  }

  if (params.shape === "roundedRect") {
    const w = params.diameter * scale, h = params.height * scale;
    const r = Math.min(radius, Math.min(w, h) / 2);
    return stablePoints(roundedPolygon([[300 + w / 2, 300 - h / 2], [300 + w / 2, 300 + h / 2],
      [300 - w / 2, 300 + h / 2], [300 - w / 2, 300 - h / 2]], r, n));
  }
  if (params.shape === "polygon") {
    const outline = parametricOutline(params, n);
    const bounds = pointBounds(outline);
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    return stablePoints(outline.map(([x, y]) => [300 + (x - cx) * scale, 300 + (y - cy) * scale]));
  }
  if (params.shape === "star") {
    const outline = parametricOutline(params, n);
    return stablePoints(outline.map(([x, y]) => [300 + x * scale, 300 + y * scale]));
  }
  for (let i = 0; i < n; i++) {
    const a = 2 * Math.PI * i / n;
    const r = params.shape === "cloud" ? 255 * (1 + 0.14 * Math.cos(5 * a)) : 300;
    points.push([300 + r * Math.cos(a), 300 + r * Math.sin(a)]);
  }
  if (params.shape === "cloud") {
    const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    return stablePoints(points.map(([x, y]) => [600 * (x - minX) / (maxX - minX), 600 * (y - minY) / (maxY - minY)]));
  }
  return stablePoints(points);
}

/** Place a parametric shape using physical radii/depth, without scaling its rounded outline. */
export function drawingShapePoints(settings: DrawingShapeSettings, start: Point, end: Point, mmPerPixel: number): Point[] {
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const size = settings.shape === "star" || settings.polygonEqualSides ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.abs(dx);
  if (!(size > 0) || !(mmPerPixel > 0) || !Number.isFinite(mmPerPixel)) return [];
  const params: CoasterParams = { ...defaults, ...settings, diameter: size * mmPerPixel, height: Math.abs(dy) * mmPerPixel };
  if (settings.shape === "polygon" && !settings.polygonEqualSides && !(params.height > 0)) return [];
  if (!Number.isFinite(settings.outerCornerRadius) || settings.outerCornerRadius < 0) return [];
  if (settings.shape === "star" && (!Number.isFinite(settings.starDepth) ||
      !Number.isFinite(settings.innerCornerRadius) || settings.innerCornerRadius < 0)) return [];
  const limits = starDepthLimits(params);
  if (settings.shape === "star" && (settings.starDepth < limits.min || settings.starDepth > limits.max)) return [];
  const scale = physicalScale(params) / (DESIGN_SIZE * mmPerPixel);
  const outline = shapePoints(params).map(([x, y]): Point => [(x - 300) * scale, (y - 300) * scale]);
  const bounds = pointBounds(outline);
  const left = dx < 0 ? start[0] - bounds.width : start[0];
  const top = dy < 0 ? start[1] - bounds.height : start[1];
  return outline.map(([x, y]) => [x - bounds.minX + left, y - bounds.minY + top]);
}

/** Physical outline area in mm², using the same polygon as the exported mesh. */
export function footprintArea(params: CoasterParams): number {
  const points = shapePoints(params);
  const scale = physicalScale(params) / DESIGN_SIZE;
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[(i + 1) % points.length];
    twiceArea += x1 * y2 - x2 * y1;
  }
  return Math.abs(twiceArea) * scale * scale / 2;
}

export function assertValidParams(
  params: CoasterParams, validate: (params: CoasterParams) => { errors: string[] },
): void {
  const { errors } = validate(params);
  if (errors.length) throw new Error(errors.join(" "));
  if (typeof params.doubleSided !== "boolean" || typeof params.mirrorImage !== "boolean") {
    throw new Error("Mirror and double-sided settings must be boolean.");
  }
}

/** Pixel-edge contours, merged vertically where consecutive runs match. */
function rasterContours(labels: Int16Array, width: number, height: number, color: number,
  scale: number, flip: boolean, flipY = false): Point[][] {
  const contours: Point[][] = [];
  let active = new Map<string, { x0: number; x1: number; y0: number; y1: number }>();
  const emit = ({ x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number }) => {
    let left = (x0 / width * WORKSPACE_SIZE - WORKSPACE_SIZE / 2) * scale;
    let right = (x1 / width * WORKSPACE_SIZE - WORKSPACE_SIZE / 2) * scale;
    if (flip) [left, right] = [-right, -left];
    let top = (WORKSPACE_SIZE / 2 - y0 / height * WORKSPACE_SIZE) * scale;
    let bottom = (WORKSPACE_SIZE / 2 - y1 / height * WORKSPACE_SIZE) * scale;
    if (flipY) [top, bottom] = [-bottom, -top];
    contours.push([[left, bottom], [right, bottom], [right, top], [left, top]]);
  };
  for (let y = 0; y < height; y++) {
    const next = new Map<string, { x0: number; x1: number; y0: number; y1: number }>();
    for (let x = 0; x < width;) {
      if (labels[y * width + x] !== color) { x++; continue; }
      const start = x++;
      while (x < width && labels[y * width + x] === color) x++;
      const key = `${start},${x}`;
      const old = active.get(key);
      next.set(key, old ? { ...old, y1: y + 1 } : { x0: start, x1: x, y0: y, y1: y + 1 });
      active.delete(key);
    }
    active.forEach(emit);
    active = next;
  }
  active.forEach(emit);
  return contours;
}

function pointInPolygon([x, y]: Point, polygon: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function rejectUnsupportedExternalIslands(
  labels: Int16Array, width: number, height: number, outline: Point[], params: CoasterParams,
): void {
  const seen = new Uint8Array(labels.length);
  const queue = new Int32Array(labels.length);
  const flips = params.doubleSided
    ? [
      { x: params.mirrorImage, y: false },
      {
        x: params.sameDesignBothSides
          ? params.mirrorImage !== params.sameDesignFlipHorizontal
          : !params.mirrorImage,
        y: params.sameDesignBothSides && params.sameDesignFlipVertical,
      },
    ]
    : [{ x: params.mirrorImage, y: false }];
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] < 0 || seen[start]) continue;
    let head = 0, tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    const touchesOutline = flips.map(() => false);
    while (head < tail) {
      const index = queue[head++], x = index % width, y = Math.floor(index / width);
      const canvasX = (x + 0.5) / width * WORKSPACE_SIZE - WORKSPACE_MARGIN;
      const canvasY = (y + 0.5) / height * WORKSPACE_SIZE - WORKSPACE_MARGIN;
      flips.forEach((flip, side) => {
        const px = flip.x ? DESIGN_SIZE - canvasX : canvasX;
        const py = flip.y ? DESIGN_SIZE - canvasY : canvasY;
        if (pointInPolygon([px, py], outline)) touchesOutline[side] = true;
      });
      for (const neighbor of [x > 0 ? index - 1 : -1, x + 1 < width ? index + 1 : -1,
        y > 0 ? index - width : -1, y + 1 < height ? index + width : -1]) {
        if (neighbor >= 0 && labels[neighbor] >= 0 && !seen[neighbor]) {
          seen[neighbor] = 1;
          queue[tail++] = neighbor;
        }
      }
    }
    if (touchesOutline.some((touches) => !touches)) {
      throw new Error("Artwork extends the base as a disconnected island. Connect it to the coaster or turn off base extension.");
    }
  }
}

/** Build solids from an RGBA raster and validated parameters; alpha below 128 is transparent. */
export async function meshFromRaster(
  rgba: Uint8ClampedArray, width: number, height: number, colors: string[],
  params: CoasterParams, manifold: ManifoldToplevel,
  throughColor?: { pixels: Uint8ClampedArray; colors: string[] },
  back?: { pixels: Uint8ClampedArray; colors: string[]; throughColor?: { pixels: Uint8ClampedArray; colors: string[] } },
  soundTracks: SoundTrackPlacement[] = [],
): Promise<ColorMesh[]> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > WORKSPACE_SIZE * 2 || height > WORKSPACE_SIZE * 2 || rgba.length !== width * height * 4) {
    throw new Error("Invalid raster dimensions.");
  }
  const labelRaster = (pixels: Uint8ClampedArray, inputColors: string[]) => {
    if (!(pixels instanceof Uint8ClampedArray) || pixels.length !== width * height * 4) {
      throw new Error("Invalid raster dimensions.");
    }
    if (!Array.isArray(inputColors) || inputColors.some((color) => typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))) {
      throw new Error("Design colors must be six-digit hex colors.");
    }
    const palette = [...new Set(inputColors.map((color) => color.toUpperCase()))];
    if (palette.length > 32767) throw new Error("Too many design colors.");
    const rgb = palette.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
    const labels = new Int16Array(width * height).fill(-1);
    for (let p = 0; p < labels.length; p++) {
      if (pixels[p * 4 + 3] < 128 || !palette.length) continue;
      let best = Infinity, index = -1;
      for (let i = 0; i < rgb.length; i++) {
        const d = rgb[i].reduce((sum, component, channel) => sum + (component - pixels[p * 4 + channel]) ** 2, 0);
        if (d < best) { best = d; index = i; }
      }
      labels[p] = index;
    }
    return { palette, labels };
  };
  const front = labelRaster(rgba, colors);
  const backSurface = back ? labelRaster(back.pixels, back.colors) : front;
  const { labels } = front;
  const through = throughColor ? labelRaster(throughColor.pixels, throughColor.colors) : undefined;
  const backThrough = back?.throughColor ? labelRaster(back.throughColor.pixels, back.throughColor.colors) : undefined;
  if (!Array.isArray(soundTracks) || soundTracks.length > 100) throw new Error("Invalid sound-track settings.");
  const throughLayers = [
    ...(through ? [{ ...through, flip: params.mirrorImage }] : []),
    ...(params.doubleSided && backThrough ? [{ ...backThrough, flip: !params.mirrorImage }] : []),
  ];
  const surfaces = [
    { ...front, flip: params.mirrorImage, flipY: false, bottom: false },
    ...(params.doubleSided ? [{
      ...backSurface,
      flip: params.sameDesignBothSides
        ? params.mirrorImage !== params.sameDesignFlipHorizontal
        : !params.mirrorImage,
      flipY: params.sameDesignBothSides && params.sameDesignFlipVertical,
      bottom: true,
    }] : []),
  ];
  const allocated: Array<CrossSection | Manifold> = [];
  const own = <T extends CrossSection | Manifold>(object: T): T => { allocated.push(object); return object; };
  try {
    const scale = physicalScale(params) / DESIGN_SIZE;
    const points = shapePoints(params);
    if (params.extendBase) {
      for (const surface of surfaces) {
        const combined = new Int16Array(labels.length).fill(-1);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          const index = y * width + x;
          const surfaceX = surface.flip ? width - 1 - x : x;
          const surfaceY = surface.flipY ? height - 1 - y : y;
          const surfaceIndex = surfaceY * width + surfaceX;
          if (surface.labels[surfaceIndex] >= 0 || throughLayers.some((layer) =>
            layer.labels[y * width + (layer.flip ? width - 1 - x : x)] >= 0)) combined[index] = 0;
        }
        rejectUnsupportedExternalIslands(combined, width, height, points, { ...params, doubleSided: false, mirrorImage: false });
      }
    }
    // Canvas has downward Y; reversing it also reverses contour winding.
    const outline = own(new manifold.CrossSection([points.map(([x, y]) =>
      [(x - DESIGN_SIZE / 2) * scale, (DESIGN_SIZE / 2 - y) * scale] as Point).reverse()]));
    let footprint = outline;
    if (params.extendBase) {
      const exteriorSections: CrossSection[] = [];
      for (const surface of surfaces) for (let i = 0; i < surface.palette.length; i++) {
        const contours = rasterContours(surface.labels, width, height, i, scale, surface.flip, surface.flipY);
        if (contours.length) exteriorSections.push(own(new manifold.CrossSection(contours)));
      }
      for (const layer of throughLayers) for (let i = 0; i < layer.palette.length; i++) {
        const contours = rasterContours(layer.labels, width, height, i, scale, layer.flip);
        if (contours.length) exteriorSections.push(own(new manifold.CrossSection(contours)));
      }
      if (exteriorSections.length) footprint = own(manifold.CrossSection.union([outline, ...exteriorSections]));
      if (footprint.area() * params.totalThickness / 1000 >= 100) {
        throw new Error("The extended coaster volume must be below 100 cm³.");
      }
    }
    const pieces: { color: string; solid: Manifold }[] = [];
    for (const surface of surfaces) {
      for (let i = 0; i < surface.palette.length; i++) {
        if (!throughLayers.length && surface.palette[i] === params.supportColor.toUpperCase()) continue;
        const contours = rasterContours(surface.labels, width, height, i, scale, surface.flip, surface.flipY);
        if (!contours.length) continue;
        const region = own(new manifold.CrossSection(contours));
        const clipped = own(region.intersect(footprint));
        if (clipped.isEmpty()) continue;
        const solid = own(clipped.extrude(params.colorDepth));
        pieces.push({ color: surface.palette[i], solid: surface.bottom ? solid : own(solid.translate([0, 0, params.totalThickness - params.colorDepth])) });
      }
    }
    const surfaceCut = pieces.length ? own(manifold.Manifold.union(pieces.map((piece) => piece.solid))) : null;
    let throughCut: Manifold | null = null;
    for (const layer of throughLayers) for (let i = 0; i < layer.palette.length; i++) {
      const contours = rasterContours(layer.labels, width, height, i, scale, layer.flip);
      if (!contours.length) continue;
      const region = own(new manifold.CrossSection(contours));
      const clipped = own(region.intersect(footprint));
      if (clipped.isEmpty()) continue;
      let solid = own(clipped.extrude(params.totalThickness));
      if (surfaceCut) solid = own(solid.subtract(surfaceCut));
      if (throughCut) solid = own(solid.subtract(throughCut));
      if (!solid.isEmpty()) {
        pieces.push({ color: layer.palette[i], solid });
        throughCut = throughCut ? own(manifold.Manifold.union([throughCut, solid])) : solid;
      }
    }
    for (const track of soundTracks) {
      if (!track || !isSoundTrackSettings(track.settings) || !Array.isArray(track.matrix) || track.matrix.length !== 6 ||
          track.matrix.some((value) => !Number.isFinite(value) || Math.abs(value) > 10000)) {
        throw new Error("Invalid sound-track settings.");
      }
      const [a, b, c, d, e, f] = track.matrix;
      const determinant = a * d - b * c;
      if (Math.abs(determinant) < 1e-8) throw new Error("Sound track must not be collapsed.");
      const totalLength = track.settings.notes.reduce((sum, note) => sum + note.lengthMm, 0);
      const halfLengthPx = totalLength / (2 * scale);
      const halfWidthPx = track.settings.widthMm / (2 * scale);
      const bound = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];
      const corners = [
        bound(-halfLengthPx, -halfWidthPx), bound(-halfLengthPx, halfWidthPx),
        bound(halfLengthPx, -halfWidthPx), bound(halfLengthPx, halfWidthPx),
      ];
      if (corners.some(([x, y]) => Math.abs((x - DESIGN_SIZE / 2) * scale) > 500 ||
          Math.abs((DESIGN_SIZE / 2 - y) * scale) > 500)) throw new Error("Sound track is too far from the coaster.");
      const profile: Point[] = [[-totalLength / 2, 0]];
      let cursor = -totalLength / 2;
      for (const note of track.settings.notes) {
        const sectionEnd = cursor + note.lengthMm;
        while (cursor < sectionEnd - 1e-8) {
          const step = Math.min(note.spacingMm, sectionEnd - cursor);
          const peak = cursor + step * 0.75;
          if (peak - profile[profile.length - 1][0] > 1e-8 || profile[profile.length - 1][1] !== track.settings.ridgeHeightMm) {
            profile.push([peak, track.settings.ridgeHeightMm]);
          }
          cursor += step;
          profile.push([cursor, 0]);
        }
      }
      const ridgeSection = own(new manifold.CrossSection([profile.reverse()]));
      const ridgePrism = own(ridgeSection.extrude(track.settings.widthMm));
      const sourceMesh = ridgePrism.getMesh();
      const vertices: number[] = [];
      for (let i = 0; i < sourceMesh.vertProperties.length / sourceMesh.numProp; i++) {
        const localX = sourceMesh.vertProperties[i * sourceMesh.numProp] / scale;
        const ridgeZ = sourceMesh.vertProperties[i * sourceMesh.numProp + 1];
        const localY = (sourceMesh.vertProperties[i * sourceMesh.numProp + 2] - track.settings.widthMm / 2) / scale;
        const worldX = a * localX + c * localY + e;
        const worldY = b * localX + d * localY + f;
        vertices.push(
          (worldX - DESIGN_SIZE / 2) * scale,
          (DESIGN_SIZE / 2 - worldY) * scale,
          params.totalThickness + ridgeZ,
        );
      }
      const triangles = Array.from(sourceMesh.triVerts);
      if (determinant < 0) {
        for (let i = 0; i < triangles.length; i += 3) [triangles[i + 1], triangles[i + 2]] = [triangles[i + 2], triangles[i + 1]];
      }
      const transformed = own(new manifold.Manifold(new manifold.Mesh({
        numProp: 3,
        vertProperties: new Float32Array(vertices),
        triVerts: new Uint32Array(triangles),
        mergeFromVert: sourceMesh.mergeFromVert,
        mergeToVert: sourceMesh.mergeToVert,
      })));
      const clip = own(footprint.extrude(track.settings.ridgeHeightMm).translate([0, 0, params.totalThickness]));
      const clipped = own(transformed.intersect(clip));
      if (!clipped.isEmpty()) pieces.push({ color: track.settings.color.toUpperCase(), solid: clipped });
    }
    const full = own(footprint.extrude(params.totalThickness));
    const cut = pieces.length ? own(manifold.Manifold.union(pieces.map((p) => p.solid))) : null;
    let base = cut ? own(full.subtract(cut)) : full;
    const solids: { color: string; solid: Manifold }[] = [];
    if (params.doubleSided && params.coreColor.toUpperCase() !== params.supportColor.toUpperCase()) {
      const coreThickness = params.totalThickness - 2 * params.colorDepth;
      let core = own(footprint.extrude(coreThickness).translate([0, 0, params.colorDepth]));
      if (cut) core = own(core.subtract(cut));
      base = own(base.subtract(core));
      solids.push({ color: params.coreColor.toUpperCase(), solid: core });
    }
    solids.unshift({ color: params.supportColor.toUpperCase(), solid: base });
    solids.push(...pieces);
    const grouped = new Map<string, Manifold[]>();
    for (const { color, solid } of solids) {
      if (solid.isEmpty()) continue;
      grouped.set(color, [...(grouped.get(color) ?? []), solid]);
    }
    return [...grouped].map(([color, sameColorSolids]) => {
      const solid = sameColorSolids.length === 1 ? sameColorSolids[0] : own(manifold.Manifold.union(sameColorSolids));
      const mesh = solid.getMesh();
      const parent = Array.from({ length: mesh.vertProperties.length / mesh.numProp }, (_, i) => i);
      const root = (i: number): number => {
        while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
        return i;
      };
      for (let i = 0; i < mesh.mergeFromVert.length; i++) parent[root(mesh.mergeFromVert[i])] = root(mesh.mergeToVert[i]);
      const indices = new Map<number, number>();
      const vertices: number[] = [], triangles: number[] = [];
      for (const vertex of mesh.triVerts) {
        const r = root(vertex);
        if (!indices.has(r)) {
          indices.set(r, vertices.length / 3);
          vertices.push(mesh.vertProperties[r * mesh.numProp], mesh.vertProperties[r * mesh.numProp + 1], mesh.vertProperties[r * mesh.numProp + 2]);
        }
        triangles.push(indices.get(r)!);
      }
      return { color, vertices, triangles };
    });
  } finally {
    for (let i = allocated.length - 1; i >= 0; i--) allocated[i].delete();
  }
}
