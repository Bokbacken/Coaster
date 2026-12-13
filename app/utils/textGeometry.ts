export type Point = [number, number];

export interface EditableTextSettings {
  textValue: string;
  textSizeMm: number;
  textFont: "Arial" | "Georgia" | "monospace";
  wordArtStyle: "classic" | "bold" | "outline" | "boldOutline" | "italic" | "boldItalic";
  textSpacingMm: number;
  textPathMode: boolean;
  textPathPointCount: 3 | 4 | 5;
  textCircleMode?: boolean;
  textCircleRadiusMm?: number;
  textCircleAngle?: number;
  textCircleClockwise?: boolean;
  textShadowEnabled: boolean;
  textShadowColor: string;
  textShadowOffsetMm: number;
  color: string;
}

export interface EditableTextData extends EditableTextSettings {
  points: Point[];
  mmPerPixel: number;
}

export function textGraphemes(text: string): string[] {
  return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), (segment) => segment.segment);
}

/** A straight baseline centered on the placement click. */
export function straightTextPoints(anchor: Point, count: 3 | 4 | 5): Point[] {
  return Array.from({ length: count }, (_, i) =>
    [anchor[0] - 60 + i * 120 / (count - 1), anchor[1]]);
}

export interface Placement {
  x: number;
  y: number;
  angle: number;
}

/** Center glyphs on a circle, with angle measured clockwise from the top. */
export function layoutCircleGlyphs(center: Point, radius: number, angle: number, clockwise: boolean, widths: number[], gap: number): Placement[] {
  const direction = clockwise ? 1 : -1;
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * Math.max(0, widths.length - 1);
  let cursor = -total / 2;
  return widths.map((width) => {
    const theta = (angle - 90) * Math.PI / 180 + direction * (cursor + width / 2) / radius;
    cursor += width + gap;
    return {
      x: center[0] + radius * Math.cos(theta),
      y: center[1] + radius * Math.sin(theta),
      angle: theta * 180 / Math.PI + direction * 90,
    };
  });
}

/** Sample a Catmull–Rom spline through the supplied control points. */
export function sampleTextSpline(points: Point[], subdivisions = 24): Point[] {
  if (points.length < 2) throw new Error("A text path needs at least two points.");
  const result: Point[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let j = 0; j < subdivisions; j++) {
      const t = j / subdivisions;
      const t2 = t * t, t3 = t2 * t;
      result.push([0, 1].map((axis) => 0.5 * (
        2 * p1[axis] + (-p0[axis] + p2[axis]) * t +
        (2 * p0[axis] - 5 * p1[axis] + 4 * p2[axis] - p3[axis]) * t2 +
        (-p0[axis] + 3 * p1[axis] - 3 * p2[axis] + p3[axis]) * t3
      )) as Point);
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

/** Center text on a spline, extending its end tangents when the text exceeds its length. */
export function layoutSplineGlyphs(points: Point[], widths: number[], gap: number): Placement[] {
  if (!widths.length) return [];
  const path = sampleTextSpline(points);
  const distances = lengths(path);
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
  let cursor = (distances[distances.length - 1] - total) / 2;
  return widths.map((width) => {
    const distance = cursor + width / 2;
    cursor += width + gap;
    const end = distances[distances.length - 1];
    if (distance >= 0 && distance <= end) return sample(path, distances, distance);
    const index = distance < 0 ? 0 : path.length - 2;
    const dx = path[index + 1][0] - path[index][0];
    const dy = path[index + 1][1] - path[index][1];
    const length = Math.hypot(dx, dy);
    const base = distance < 0 ? path[0] : path[path.length - 1];
    const extra = distance < 0 ? distance : distance - end;
    return {
      x: base[0] + (length ? dx / length : 1) * extra,
      y: base[1] + (length ? dy / length : 0) * extra,
      angle: Math.atan2(dy, dx) * 180 / Math.PI,
    };
  });
}

/** Returns the coaster outline's upper path from left to right. */
export function upperEdgePath(points: Point[]): Point[] {
  if (points.length < 3) throw new Error("The coaster outline needs at least three points.");
  const upper = new Map<number, Point>();
  for (const point of points) {
    const key = Math.round(point[0] * 1e6);
    if (!upper.has(key) || point[1] < upper.get(key)![1]) upper.set(key, point);
  }
  const path = [...upper.entries()].sort(([a], [b]) => a - b).map(([, point]) => point);
  if (path.length < 2) throw new Error("The coaster outline has no usable upper edge.");
  return path;
}

/** Offsets an upper-edge polyline into the coaster; inset is in canvas pixels. */
export function insetPath(path: Point[], inset: number): Point[] {
  if (!Number.isFinite(inset) || inset < 0) throw new Error("Text inset must be zero or greater.");
  return path.map(([x, y], i) => {
    const previous = path[Math.max(0, i - 1)];
    const next = path[Math.min(path.length - 1, i + 1)];
    const dx = next[0] - previous[0];
    const dy = next[1] - previous[1];
    const length = Math.hypot(dx, dy) || 1;
    return [x - dy / length * inset, y + dx / length * inset];
  });
}

function lengths(path: Point[]) {
  const distances = [0];
  for (let i = 1; i < path.length; i++) {
    distances.push(distances[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  }
  return distances;
}

function sample(path: Point[], distances: number[], distance: number): Placement {
  let i = 0;
  while (i < distances.length - 2 && distances[i + 1] < distance) i++;
  const span = distances[i + 1] - distances[i] || 1;
  const t = Math.max(0, Math.min(1, (distance - distances[i]) / span));
  const dx = path[i + 1][0] - path[i][0];
  const dy = path[i + 1][1] - path[i][1];
  return {
    x: path[i][0] + dx * t,
    y: path[i][1] + dy * t,
    angle: Math.atan2(dy, dx) * 180 / Math.PI,
  };
}

function nearestDistance(path: Point[], distances: number[], point: Point): number {
  let nearest = 0;
  let minimum = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [x0, y0] = path[i];
    const dx = path[i + 1][0] - x0;
    const dy = path[i + 1][1] - y0;
    const t = Math.max(0, Math.min(1,
      ((point[0] - x0) * dx + (point[1] - y0) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(point[0] - (x0 + dx * t), point[1] - (y0 + dy * t));
    if (d < minimum) {
      minimum = d;
      nearest = distances[i] + Math.hypot(dx, dy) * t;
    }
  }
  return nearest;
}

/** Places each glyph center along the inset top edge, centered at the clicked point. */
export function layoutGlyphs(
  path: Point[],
  widths: number[],
  anchor: Point,
  inset: number,
  gap = 0,
): Placement[] | null {
  if (!widths.length || widths.some((width) => !Number.isFinite(width) || width < 0)) return null;
  const offset = insetPath(path, inset);
  const distances = lengths(offset);
  const total = widths.reduce((sum, width) => sum + width, 0) + gap * (widths.length - 1);
  const start = nearestDistance(offset, distances, anchor) - total / 2;
  if (start < 0 || start + total > distances.at(-1)!) return null;
  let cursor = start;
  return widths.map((width) => {
    const placement = sample(offset, distances, cursor + width / 2);
    cursor += width + gap;
    return placement;
  });
}
