import type { ColorMesh } from "./types";

export interface MusicalCombSettings {
  toothCount: number;
  widthMm: number;
  toothWidthMm: number;
  edgeMarginMm: number;
  shortestToothMm: number;
  longestToothMm: number;
  supportDepthMm: number;
  thicknessMm: number;
}

export const DEFAULT_MUSICAL_COMB: MusicalCombSettings = {
  toothCount: 14,
  widthMm: 80,
  toothWidthMm: 3,
  edgeMarginMm: 4,
  shortestToothMm: 27.5,
  longestToothMm: 40,
  supportDepthMm: 8,
  thicknessMm: 2.4,
};

type Point = [number, number];

export function musicalCombOutline(settings: MusicalCombSettings): Point[] {
  validateMusicalCombSettings(settings);
  const { toothCount, widthMm, toothWidthMm, edgeMarginMm } = settings;
  const span = widthMm - 2 * edgeMarginMm;
  const gap = (span - toothCount * toothWidthMm) / (toothCount - 1);
  const points: Point[] = [];

  for (let index = 0; index < toothCount; index++) {
    const ratio = toothCount === 1 ? 0 : index / (toothCount - 1);
    const length = settings.longestToothMm *
      (settings.shortestToothMm / settings.longestToothMm) ** ratio;
    const left = -widthMm / 2 + edgeMarginMm + index * (toothWidthMm + gap);
    const right = left + toothWidthMm;
    if (index === 0) points.push([left, length]);
    points.push([left, 0], [right, 0], [right, length]);
    if (index < toothCount - 1) points.push([right + gap, settings.longestToothMm *
      (settings.shortestToothMm / settings.longestToothMm) ** ((index + 1) / (toothCount - 1))]);
  }

  const top = settings.longestToothMm + settings.supportDepthMm;
  points.push([widthMm / 2, top], [-widthMm / 2, top]);
  return removeCollinearPoints(points);
}

export function validateMusicalCombSettings(settings: MusicalCombSettings): void {
  if (!settings || !Number.isInteger(settings.toothCount) || settings.toothCount < 2 || settings.toothCount > 40) {
    throw new Error("Choose between 2 and 40 tines.");
  }
  const { widthMm, toothWidthMm, edgeMarginMm, shortestToothMm, longestToothMm, supportDepthMm, thicknessMm } = settings;
  if (![widthMm, toothWidthMm, edgeMarginMm, shortestToothMm, longestToothMm, supportDepthMm, thicknessMm].every(Number.isFinite)) {
    throw new Error("Enter a valid number for every comb dimension.");
  }
  if (widthMm < 30 || widthMm > 150) throw new Error("Comb width must be 30–150 mm.");
  if (edgeMarginMm < 1 || edgeMarginMm > widthMm / 4) throw new Error("Edge margin must be at least 1 mm and no more than one quarter of the width.");
  if (toothWidthMm < 1.2 || toothWidthMm > 8) throw new Error("Tine width must be 1.2–8 mm.");
  if (settings.toothCount * toothWidthMm >= widthMm - 2 * edgeMarginMm) {
    throw new Error("The tines do not fit inside the comb width.");
  }
  if (shortestToothMm < 10 || shortestToothMm > 80 || longestToothMm < 10 || longestToothMm > 80 ||
      shortestToothMm > longestToothMm) {
    throw new Error("Tine lengths must be 10–80 mm, with the shortest no longer than the longest.");
  }
  if (supportDepthMm < 4 || supportDepthMm > 20) throw new Error("The support section must be 4–20 mm deep.");
  if (thicknessMm < 1.2 || thicknessMm > 5) throw new Error("Print thickness must be 1.2–5 mm.");
}

/** Builds one watertight, flat-printable mesh; the length progression is a starting point, not calibrated tuning. */
export function generateMusicalCombMesh(
  settings: MusicalCombSettings = DEFAULT_MUSICAL_COMB,
  color = "#7B8E63",
): ColorMesh {
  const outline = musicalCombOutline(settings);
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error("Choose a valid model color.");
  return extrudeOutline(outline, settings.thicknessMm, color);
}

export function generateMusicalCombPickMesh(thicknessMm = DEFAULT_MUSICAL_COMB.thicknessMm, color = "#7B8E63"): ColorMesh {
  if (!Number.isFinite(thicknessMm) || thicknessMm < 1.2 || thicknessMm > 5) throw new Error("Print thickness must be 1.2–5 mm.");
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error("Choose a valid model color.");
  return extrudeOutline([
    [-11, 0], [-1.2, 0], [-0.8, -1.2], [0.8, -1.2],
    [1.2, 0], [11, 0], [11, 7], [-11, 7],
  ], thicknessMm, color);
}

function extrudeOutline(outline: Point[], thicknessMm: number, color: string): ColorMesh {
  const topTriangles = triangulate(outline);
  const count = outline.length;
  const vertices = [
    ...outline.flatMap(([x, y]) => [x, y, 0]),
    ...outline.flatMap(([x, y]) => [x, y, thicknessMm]),
  ];
  const triangles: number[] = [];

  for (const [a, b, c] of topTriangles) {
    triangles.push(a + count, b + count, c + count, c, b, a);
  }
  for (let index = 0; index < count; index++) {
    const next = (index + 1) % count;
    triangles.push(index, next, next + count, index, next + count, index + count);
  }
  return { color: color.toUpperCase(), vertices, triangles };
}

function removeCollinearPoints(points: Point[]): Point[] {
  const result = points.filter((point, index) => {
    const previous = points[(index + points.length - 1) % points.length];
    return Math.hypot(point[0] - previous[0], point[1] - previous[1]) > 1e-8;
  });
  let changed = true;
  while (changed) {
    changed = false;
    for (let index = 0; index < result.length; index++) {
      const previous = result[(index + result.length - 1) % result.length];
      const current = result[index];
      const next = result[(index + 1) % result.length];
      const cross = (current[0] - previous[0]) * (next[1] - current[1]) -
        (current[1] - previous[1]) * (next[0] - current[0]);
      if (Math.abs(cross) < 1e-8) {
        result.splice(index, 1);
        changed = true;
        break;
      }
    }
  }
  return result;
}

function triangulate(points: Point[]): [number, number, number][] {
  const indices = points.map((_, index) => index);
  const area = points.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length];
    return sum + x * nextY - nextX * y;
  }, 0) / 2;
  if (area < 0) indices.reverse();
  const triangles: [number, number, number][] = [];
  let remaining = indices;

  while (remaining.length > 3) {
    let clipped = false;
    for (let position = 0; position < remaining.length; position++) {
      const previous = remaining[(position + remaining.length - 1) % remaining.length];
      const current = remaining[position];
      const next = remaining[(position + 1) % remaining.length];
      if (cross(points[previous], points[current], points[next]) <= 1e-8) continue;
      if (remaining.some((candidate) => candidate !== previous && candidate !== current && candidate !== next &&
          pointInTriangle(points[candidate], points[previous], points[current], points[next]))) continue;
      triangles.push([previous, current, next]);
      remaining = remaining.filter((_, index) => index !== position);
      clipped = true;
      break;
    }
    if (!clipped) throw new Error("Could not triangulate the comb outline.");
  }
  triangles.push([remaining[0], remaining[1], remaining[2]]);
  return area < 0 ? triangles.map(([a, b, c]) => [c, b, a]) : triangles;
}

function cross([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function pointInTriangle(point: Point, a: Point, b: Point, c: Point): boolean {
  const ab = cross(a, b, point), bc = cross(b, c, point), ca = cross(c, a, point);
  return ab >= -1e-8 && bc >= -1e-8 && ca >= -1e-8;
}
