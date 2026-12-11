export type Point = [number, number];

export interface Placement {
  x: number;
  y: number;
  angle: number;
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
