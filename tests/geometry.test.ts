import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import ManifoldModule from "manifold-3d";
import { footprintArea, meshFromRaster, shapePoints } from "../app/utils/geometry.ts";
import { validateParams } from "../app/utils/validators.ts";
import { defaults, type ColorMesh, type CoasterParams } from "../app/utils/types.ts";

const manifold = await ManifoldModule({ locateFile: () => resolve("public/manifold.wasm") });
manifold.setup();
const params: CoasterParams = {
  ...defaults, shape: "roundedRect", diameter: 100, height: 80,
  totalThickness: 1.6, colorDepth: 0.4, doubleSided: true,
};

function toSolid(mesh: ColorMesh) {
  return new manifold.Manifold(new manifold.Mesh({
    numProp: 3, vertProperties: new Float32Array(mesh.vertices), triVerts: new Uint32Array(mesh.triangles),
  }));
}

test("inlays are watertight, disjoint, clipped, and reflected on the back", async () => {
  const width = 16, pixels = new Uint8ClampedArray(width * width * 4);
  for (let y = 3; y < 9; y++) for (let x = 2; x < 6; x++) pixels.set([252, 5, 5, 255], (y * width + x) * 4);
  for (let y = 7; y < 12; y++) for (let x = 8; x < 13; x++) pixels.set([0, 0, 255, 255], (y * width + x) * 4);
  const result = await meshFromRaster(pixels, width, width, ["#FF0000", "#0000FF"], params, manifold);
  assert.deepEqual(result.map((mesh) => mesh.color), ["#202020", "#FF0000", "#0000FF"]);
  const solids = result.map(toSolid);
  try {
    for (const solid of solids) assert(solid.volume() > 0);
    for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
      const overlap = solids[i].intersect(solids[j]);
      try { assert(Math.abs(overlap.volume()) < 1e-5); } finally { overlap.delete(); }
    }
    const red = result[1].vertices;
    const topX: number[] = [], bottomX: number[] = [];
    for (let i = 0; i < red.length; i += 3) {
      if (red[i + 2] > 1) topX.push(red[i]);
      if (red[i + 2] < 0.5) bottomX.push(red[i]);
    }
    assert(Math.max(...topX) < 0 && Math.min(...bottomX) > 0);
    assert(Math.abs(Math.min(...topX) + Math.max(...bottomX)) < 1e-5);
  } finally { solids.forEach((solid) => solid.delete()); }
  const mirrored = await meshFromRaster(pixels, width, width, ["#FF0000", "#0000FF"],
    { ...params, doubleSided: false, mirrorImage: true }, manifold);
  const x = mirrored[1].vertices.filter((_, i) => i % 3 === 0);
  assert(Math.min(...x) > 0);
});

test("empty, base-colored, transparent and diagonally touching artwork", async () => {
  const pixels = new Uint8ClampedArray(4 * 4 * 4);
  pixels.set([255, 0, 0, 255], 0);
  pixels.set([255, 0, 0, 255], 5 * 4);
  pixels.set([0, 0, 255, 40], 2 * 4);
  const result = await meshFromRaster(pixels, 4, 4, ["#ff0000", "#0000ff"], { ...params, shape: "circle" }, manifold);
  assert.deepEqual(result.map((mesh) => mesh.color), ["#202020", "#FF0000"]);
  for (const mesh of result) { const solid = toSolid(mesh); assert(solid.volume() > 0); solid.delete(); }
  const baseOnly = await meshFromRaster(pixels, 4, 4, ["#ff0000"], { ...params, supportColor: "#FF0000" }, manifold);
  assert.equal(baseOnly.length, 1);
  const empty = await meshFromRaster(new Uint8ClampedArray(4), 1, 1, [], params, manifold);
  assert.equal(empty.length, 1);
});

test("artwork is clipped exactly to the coaster outline", async () => {
  const pixels = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([255, 0, 0, 255], i);
  const settings = { ...params, shape: "circle" as const, doubleSided: false };
  const result = await meshFromRaster(pixels, 8, 8, ["#ff0000"], settings, manifold);
  const base = toSolid(result[0]), red = toSolid(result[1]);
  try {
    const area = footprintArea(settings);
    assert(Math.abs(red.volume() - area * settings.colorDepth) < 0.01);
    assert(Math.abs(base.volume() - area * (settings.totalThickness - settings.colorDepth)) < 0.01);
  } finally { base.delete(); red.delete(); }
});

test("all outlines have valid solids and invalid inputs are rejected", async () => {
  for (const shape of ["circle", "triangle", "roundedRect", "cloud"] as const) {
    const settings = { ...params, shape };
    assert(shapePoints(settings).length >= 3);
    const [mesh] = await meshFromRaster(new Uint8ClampedArray(4), 1, 1, [], settings, manifold);
    const solid = toSolid(mesh);
    assert(solid.volume() > 0);
    solid.delete();
  }
  await assert.rejects(meshFromRaster(new Uint8ClampedArray(4), 1, 1, ["red"], params, manifold));
  assert(validateParams({ ...params, colorDepth: 2 }).errors.length > 0);
});

test("the mesher accepts high-resolution vector-rendered snapshots", async () => {
  const size = 1200;
  const empty = await meshFromRaster(new Uint8ClampedArray(size * size * 4), size, size, [], params, manifold);
  assert.equal(empty.length, 1);
  await assert.rejects(meshFromRaster(new Uint8ClampedArray(4), size + 1, 1, [], params, manifold), /Invalid raster dimensions/);
});
