import assert from "node:assert/strict";
import test from "node:test";
import { insetPath, layoutCircleGlyphs, layoutGlyphs, layoutSplineGlyphs, sampleTextSpline, straightTextPoints, textGraphemes, upperEdgePath } from "../app/utils/textGeometry.ts";

test("circle layout centers text at the requested angle and follows the selected direction", () => {
  const top = layoutCircleGlyphs([10, 20], 10, 0, true, [2, 2, 2], 1);
  assert(Math.abs(top[1].x - 10) < 1e-10);
  assert(Math.abs(top[1].y - 10) < 1e-10);
  assert(Math.abs(top[1].angle) < 1e-10);
  assert(top[0].x < top[1].x && top[2].x > top[1].x);
  const reverse = layoutCircleGlyphs([10, 20], 10, 0, false, [2, 2, 2], 1);
  assert(reverse[0].x > reverse[1].x && reverse[2].x < reverse[1].x);
  assert.equal(reverse[1].angle, -180);
  const right = layoutCircleGlyphs([10, 20], 10, 90, true, [2], 0);
  assert.deepEqual(right[0], { x: 20, y: 20, angle: 90 });
  assert.deepEqual(layoutCircleGlyphs([0, 0], 10, 0, true, [], 0), []);
});

test("finds the upper edge across outlines with different winding and shape", () => {
  assert.deepEqual(upperEdgePath([[0, 0], [10, 0], [10, 10], [0, 10]]), [[0, 0], [10, 0]]);
  assert.deepEqual(upperEdgePath([[0, 10], [10, 10], [10, 0], [0, 0]]), [[0, 0], [10, 0]]);
  const triangle = upperEdgePath([[5, 0], [10, 10], [0, 10]]);
  assert.deepEqual(triangle, [[0, 10], [5, 0], [10, 10]]);
});

test("spline follows control points and lays out text beyond short endpoints without dropping glyphs", () => {
  const points: [number, number][] = [[0, 0], [5, -5], [10, 0]];
  const path = sampleTextSpline(points);
  assert.deepEqual(path[0], points[0]);
  assert.deepEqual(path[24], points[1]);
  assert.deepEqual(path.at(-1), points[2]);
  const positions = layoutSplineGlyphs(points, [20, 20, 20], 2);
  assert.equal(positions.length, 3);
  assert(positions[0].x < 0);
  assert(positions[2].x > 10);
  const moved = layoutSplineGlyphs([[0, 0], [5, 5], [10, 0]], [2, 2, 2], 0);
  assert(moved[1].y > layoutSplineGlyphs(points, [2, 2, 2], 0)[1].y);
});

test("spline spacing changes glyph positions", () => {
  const path: [number, number][] = [[0, 0], [50, 0], [100, 0]];
  const normal = layoutSplineGlyphs(path, [10, 10, 10], 0);
  const spaced = layoutSplineGlyphs(path, [10, 10, 10], 5);
  assert.equal(spaced[1].x, normal[1].x);
  assert.equal(spaced[0].x, normal[0].x - 5);
  assert.equal(spaced[2].x, normal[2].x + 5);
});

test("straight text is centered at the placement point for every point count", () => {
  for (const count of [3, 4, 5] as const) {
    const points = straightTextPoints([250, 300], count);
    const positions = layoutSplineGlyphs([points[0], points.at(-1)!], [10, 10, 10], 5);
    assert.deepEqual(positions[1], { x: 250, y: 300, angle: 0 });
  }
});

test("keeps composed letters and emoji sequences together as glyphs", () => {
  assert.deepEqual(textGraphemes("e\u0301👨‍👩‍👧‍👦🇺🇸"), ["e\u0301", "👨‍👩‍👧‍👦", "🇺🇸"]);
});

test("insets the upper edge toward the coaster interior", () => {
  assert.deepEqual(insetPath([[0, 0], [10, 0]], 3), [[0, 3], [10, 3]]);
  assert.throws(() => insetPath([[0, 0], [10, 0]], -1), /zero or greater/);
});

test("lays glyphs on the curved path tangent and rejects text that cannot fit", () => {
  const edge: [number, number][] = [];
  for (let i = 0; i <= 100; i++) {
    const angle = Math.PI + Math.PI * i / 100;
    edge.push([50 + 50 * Math.cos(angle), 50 + 50 * Math.sin(angle)]);
  }
  const positions = layoutGlyphs(edge, [8, 8, 8], [50, 0], 5);
  assert(positions);
  assert.equal(positions.length, 3);
  assert(positions[0].y > positions[1].y);
  assert(positions[2].y > positions[1].y);
  assert(positions[0].angle < 0);
  assert(positions[2].angle > 0);
  assert.equal(layoutGlyphs(edge, [1000], [50, 0], 5), null);
});
