import type { ColorMesh, CoasterParams } from "./types";
import type { CrossSection, Manifold, ManifoldToplevel } from "manifold-3d";

type Point = [number, number];
const stablePoints = (points: Point[]): Point[] =>
  points.map(([x, y]) => [Math.round(x * 1e6) / 1e6, Math.round(y * 1e6) / 1e6]);

/** Outline in the same 600 × 600 coordinate system as the design canvas. */
export function shapePoints(params: CoasterParams, segments = 128): Point[] {
  const n = Number.isFinite(segments) ? Math.min(4096, Math.max(12, Math.floor(segments))) : 128;
  const points: Point[] = [];
  if (params.shape === "triangle") {
    const h = 300 * Math.sqrt(3);
    return stablePoints([[300, 300 - h / 2], [600, 300 + h / 2], [0, 300 + h / 2]]);
  }
  if (params.shape === "roundedRect") {
    const scale = 600 / Math.max(params.diameter, params.height);
    const w = params.diameter * scale, h = params.height * scale;
    const r = Math.min(w, h) * 0.15;
    const corners: Point[] = [[w / 2 - r, -h / 2 + r], [w / 2 - r, h / 2 - r],
      [-w / 2 + r, h / 2 - r], [-w / 2 + r, -h / 2 + r]];
    const steps = Math.max(3, Math.ceil(n / 4));
    corners.forEach(([cx, cy], corner) => {
      for (let i = 0; i <= steps; i++) {
        const a = -Math.PI / 2 + corner * Math.PI / 2 + i * Math.PI / (2 * steps);
        points.push([300 + cx + r * Math.cos(a), 300 + cy + r * Math.sin(a)]);
      }
    });
    return stablePoints(points);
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

/** Physical outline area in mm², using the same polygon as the exported mesh. */
export function footprintArea(params: CoasterParams): number {
  const points = shapePoints(params);
  const scale = Math.max(params.diameter, params.shape === "roundedRect" ? params.height : params.diameter) / 600;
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
  scale: number, flip: boolean): Point[][] {
  const contours: Point[][] = [];
  let active = new Map<string, { x0: number; x1: number; y0: number; y1: number }>();
  const emit = ({ x0, x1, y0, y1 }: { x0: number; x1: number; y0: number; y1: number }) => {
    let left = (x0 / width * 600 - 300) * scale;
    let right = (x1 / width * 600 - 300) * scale;
    if (flip) [left, right] = [-right, -left];
    const top = (300 - y0 / height * 600) * scale;
    const bottom = (300 - y1 / height * 600) * scale;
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

/** Build solids from an RGBA raster and validated parameters; alpha below 128 is transparent. */
export async function meshFromRaster(
  rgba: Uint8ClampedArray, width: number, height: number, colors: string[],
  params: CoasterParams, manifold: ManifoldToplevel,
): Promise<ColorMesh[]> {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width > 1200 || height > 1200 || rgba.length !== width * height * 4) {
    throw new Error("Invalid raster dimensions.");
  }
  if (!Array.isArray(colors) || colors.some((color) => typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color))) {
    throw new Error("Design colors must be six-digit hex colors.");
  }
  const palette = [...new Set(colors.map((color) => color.toUpperCase()))];
  if (palette.length > 32767) throw new Error("Too many design colors.");
  const rgb = palette.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)));
  const labels = new Int16Array(width * height).fill(-1);
  for (let p = 0; p < labels.length; p++) {
    if (rgba[p * 4 + 3] < 128 || !palette.length) continue;
    let best = Infinity, index = -1;
    for (let i = 0; i < rgb.length; i++) {
      const d = rgb[i].reduce((sum, component, channel) => sum + (component - rgba[p * 4 + channel]) ** 2, 0);
      if (d < best) { best = d; index = i; }
    }
    labels[p] = index;
  }
  const allocated: Array<CrossSection | Manifold> = [];
  const own = <T extends CrossSection | Manifold>(object: T): T => { allocated.push(object); return object; };
  try {
    const scale = Math.max(params.diameter, params.shape === "roundedRect" ? params.height : params.diameter) / 600;
    // Canvas has downward Y; reversing it also reverses contour winding.
    const outline = own(new manifold.CrossSection([shapePoints(params).map(([x, y]) =>
      [(x - 300) * scale, (300 - y) * scale] as Point).reverse()]));
    const pieces: { color: string; solid: Manifold }[] = [];
    for (let i = 0; i < palette.length; i++) {
      if (palette[i] === params.supportColor.toUpperCase()) continue;
      const sides: Manifold[] = [];
      for (const bottom of params.doubleSided ? [false, true] : [false]) {
        const contours = rasterContours(labels, width, height, i, scale, params.mirrorImage !== bottom);
        if (!contours.length) continue;
        const region = own(new manifold.CrossSection(contours));
        const clipped = own(region.intersect(outline));
        if (clipped.isEmpty()) continue;
        const solid = own(clipped.extrude(params.colorDepth));
        sides.push(bottom ? solid : own(solid.translate([0, 0, params.totalThickness - params.colorDepth])));
      }
      if (sides.length) pieces.push({ color: palette[i], solid: sides.length === 1 ? sides[0] : own(manifold.Manifold.union(sides)) });
    }
    const full = own(outline.extrude(params.totalThickness));
    const cut = pieces.length ? own(manifold.Manifold.union(pieces.map((p) => p.solid))) : null;
    const base = cut ? own(full.subtract(cut)) : full;
    const solids = [{ color: params.supportColor.toUpperCase(), solid: base }, ...pieces];
    return solids.filter(({ solid }) => !solid.isEmpty()).map(({ color, solid }) => {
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
