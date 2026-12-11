import assert from "node:assert/strict";
import test from "node:test";
import { insetPath, layoutGlyphs, upperEdgePath } from "../app/utils/textGeometry.ts";

test("finds the upper edge across outlines with different winding and shape", () => {
  assert.deepEqual(upperEdgePath([[0, 0], [10, 0], [10, 10], [0, 10]]), [[0, 0], [10, 0]]);
  assert.deepEqual(upperEdgePath([[0, 10], [10, 10], [10, 0], [0, 0]]), [[0, 0], [10, 0]]);
  const triangle = upperEdgePath([[5, 0], [10, 10], [0, 10]]);
  assert.deepEqual(triangle, [[0, 10], [5, 0], [10, 10]]);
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
