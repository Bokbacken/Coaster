import test from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import ManifoldModule from "manifold-3d";
import { drawingShapePoints, footprintArea, meshFromRaster, physicalScale, polygonCentroid, polygonHeight, polygonWithHeight, roundingIsLimited, shapePoints, starDepthLimits, unlockedPolygon } from "../app/utils/geometry.ts";
import { generateCoaster3MF } from "../app/utils/generate3mf.ts";
import JSZip from "jszip";
import { validateParams } from "../app/utils/validators.ts";
import { defaults, type ColorMesh, type CoasterParams } from "../app/utils/types.ts";
import { DESIGN_SIZE, WORKSPACE_SIZE } from "../app/utils/canvasSize.ts";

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

test("geometric centroid follows triangle medians for different sizes and corner radii", () => {
  for (const [size, radius] of [[120, 0], [100, 1], [80, 2], [60, 1]]) {
    const outline = drawingShapePoints({ ...defaults, shape: "polygon", polygonSides: 3, polygonEqualSides: true, outerCornerRadius: radius }, [0, 0], [size, size], 0.25);
    const center = polygonCentroid(outline)!;
    const top = Math.min(...outline.map(([, y]) => y)), bottom = Math.max(...outline.map(([, y]) => y));
    const left = Math.min(...outline.map(([x]) => x)), right = Math.max(...outline.map(([x]) => x));
    assert(Math.abs(center[0] - (left + right) / 2) < 0.01);
    assert(center[1] > (top + bottom) / 2);
  }
  assert.deepEqual(polygonCentroid([[0, 0], [6, 0], [0, 9]]), [2, 3]);
  assert.equal(polygonCentroid([[0, 0], [1, 1], [2, 2]]), null);
});

test("dragged polygon and star preserve physical shape parameters and drag direction", () => {
  const shape = { ...defaults, shape: "polygon" as const, polygonEqualSides: false, outerCornerRadius: 2, compensateRounding: true };
  const actual = drawingShapePoints(shape, [200, 200], [80, 140], 0.25);
  const reference = { ...shape, diameter: 30, height: 15 };
  const expected = shapePoints(reference);
  assert.equal(actual.length, expected.length);
  const scale = physicalScale(reference) / (DESIGN_SIZE * 0.25);
  for (let i = 1; i < actual.length; i++) {
    assert(Math.abs((actual[i][0] - actual[0][0]) - (expected[i][0] - expected[0][0]) * scale) < 1e-5);
    assert(Math.abs((actual[i][1] - actual[0][1]) - (expected[i][1] - expected[0][1]) * scale) < 1e-5);
  }
  assert(Math.abs(Math.max(...actual.map(([x]) => x)) - 200) < 1e-5);
  assert(Math.abs(Math.max(...actual.map(([, y]) => y)) - 200) < 1e-5);
  for (const depth of [-1, 0, 5]) {
    const star = { ...shape, shape: "star" as const, starDepth: depth, innerCornerRadius: 1 };
    assert(drawingShapePoints(star, [0, 0], [200, 200], 0.25).length >= 5);
  }
  assert.deepEqual(drawingShapePoints({ ...shape, shape: "star", starDepth: 100 }, [0, 0], [10, 10], 0.25), []);
  assert(drawingShapePoints({ ...shape, starDepth: NaN, innerCornerRadius: NaN }, [0, 0], [100, 100], 0.25).length > 0);
});

test("composited face artwork preserves through-image layer priority in physical slabs", async () => {
  const width = 16, through = new Uint8ClampedArray(width * width * 4);
  const face = new Uint8ClampedArray(through.length), back = new Uint8ClampedArray(through.length);
  through.set([255, 0, 0, 255], (7 * width + 6) * 4);
  for (const above of [false, true]) {
    face.set(above ? [0, 0, 255, 255] : [255, 0, 0, 255], (7 * width + 6) * 4);
    back.set([0, 255, 0, 255], (7 * width + 9) * 4);
    const settings = { ...params, shape: "circle" as const, extendBase: false };
    const meshes = await meshFromRaster(face, width, width, ["#FF0000", "#0000FF"], settings, manifold,
      { pixels: through, colors: ["#FF0000"] }, { pixels: back, colors: ["#00FF00"] });
    const pixelArea = (settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE / width) ** 2;
    for (const [color, thickness] of [["#FF0000", settings.totalThickness - settings.colorDepth - (above ? settings.colorDepth : 0)], ["#00FF00", settings.colorDepth], ...(above ? [["#0000FF", settings.colorDepth] as const] : [])] as const) {
      const solid = toSolid(meshes.find((mesh) => mesh.color === color)!);
      try { assert(Math.abs(solid.volume() - pixelArea * thickness) < 0.01); } finally { solid.delete(); }
    }
  }
});

test("back-face through-image previews participate in the composited surface stack", async () => {
  const width = 16, through = new Uint8ClampedArray(width * width * 4);
  const front = new Uint8ClampedArray(through.length), back = new Uint8ClampedArray(through.length);
  const index = (7 * width + 6) * 4;
  const backIndex = (7 * width + 9) * 4;
  through.set([255, 0, 0, 255], index);
  const settings = { ...params, shape: "circle" as const, extendBase: false };
  const pixelArea = (settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE / width) ** 2;
  for (const [backColor, expectedRed, expectedBlue] of [
    [[255, 0, 0, 255], settings.totalThickness, 0],
    [[0, 0, 255, 255], settings.totalThickness - settings.colorDepth, settings.colorDepth],
  ] as const) {
    back.set(backColor, backIndex);
    const meshes = await meshFromRaster(front, width, width, ["#FF0000", "#0000FF"], settings, manifold,
      { pixels: through, colors: ["#FF0000"] }, { pixels: back, colors: ["#FF0000", "#0000FF"] });
    const red = toSolid(meshes.find((mesh) => mesh.color === "#FF0000")!);
    try {
      assert(Math.abs(red.volume() - pixelArea * expectedRed) < 0.01);
      if (expectedBlue) {
        const blue = toSolid(meshes.find((mesh) => mesh.color === "#0000FF")!);
        try { assert(Math.abs(blue.volume() - pixelArea * expectedBlue) < 0.01); } finally { blue.delete(); }
      } else assert.equal(meshes.some((mesh) => mesh.color === "#0000FF"), false);
    } finally { red.delete(); }
    back.fill(0);
  }
});

test("independent faces and through layers remain disjoint, watertight and correctly mirrored", async () => {
  const width = 16, front = new Uint8ClampedArray(width * width * 4);
  const back = new Uint8ClampedArray(front.length), throughFront = new Uint8ClampedArray(front.length), throughBack = new Uint8ClampedArray(front.length);
  front.set([255, 0, 0, 255], (7 * width + 5) * 4);
  back.set([0, 0, 255, 255], (8 * width + 4) * 4);
  throughFront.set([255, 255, 0, 255], (6 * width + 6) * 4);
  // Back x=9 maps to front x=6 in physical coordinates, regardless of mirrorImage.
  throughBack.set([0, 255, 0, 255], (6 * width + 9) * 4);
  throughBack.set([0, 255, 0, 255], (7 * width + 10) * 4);
  for (const mirrorImage of [false, true]) {
    const settings = { ...params, shape: "circle" as const, extendBase: false, mirrorImage };
    const meshes = await meshFromRaster(front, width, width, ["#FF0000"], settings, manifold,
      { pixels: throughFront, colors: ["#FFFF00"] },
      { pixels: back, colors: ["#0000FF"], throughColor: { pixels: throughBack, colors: ["#00FF00"] } });
    const solids = meshes.map(toSolid);
    try {
      for (const solid of solids) assert(solid.volume() > 0);
      for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
        const overlap = solids[i].intersect(solids[j]);
        try { assert(Math.abs(overlap.volume()) < 1e-5); } finally { overlap.delete(); }
      }
      assert(Math.abs(solids.reduce((sum, solid) => sum + solid.volume(), 0) - footprintArea(settings) * settings.totalThickness) < 0.02);
      for (const [color, bottom] of [["#FF0000", false], ["#0000FF", true]] as const) {
        const vertices = meshes.find((mesh) => mesh.color === color)!.vertices;
        const x = vertices.filter((_, i) => i % 3 === 0), z = vertices.filter((_, i) => i % 3 === 2);
        assert(mirrorImage !== bottom ? Math.min(...x) > 0 : Math.max(...x) < 0);
        assert(bottom ? Math.max(...z) <= settings.colorDepth + 1e-5 : Math.min(...z) >= settings.totalThickness - settings.colorDepth - 1e-5);
      }
      const green = solids[meshes.findIndex((mesh) => mesh.color === "#00FF00")];
      const pixelArea = (settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE / width) ** 2;
      assert(Math.abs(green.volume() - pixelArea * (settings.totalThickness - settings.colorDepth)) < 0.01,
        "front through color wins the reflected overlap; front surface replaces the other pixel's top slab");
    } finally { solids.forEach((solid) => solid.delete()); }
  }
  const empty = await meshFromRaster(front, width, width, ["#FF0000"], { ...params, extendBase: false }, manifold,
    undefined, { pixels: new Uint8ClampedArray(front.length), colors: [] });
  const z = empty.find((mesh) => mesh.color === "#FF0000")!.vertices.filter((_, i) => i % 3 === 2);
  assert(Math.min(...z) >= params.totalThickness - params.colorDepth - 1e-5);
});

test("through-color images span aligned faces and surface inlays replace their volume", async () => {
  const width = 16;
  const surface = new Uint8ClampedArray(width * width * 4);
  const through = new Uint8ClampedArray(surface.length);
  for (let y = 5; y < 9; y++) for (let x = 4; x < 7; x++) through.set([255, 0, 0, 255], (y * width + x) * 4);
  // Surface paint overlaps part of the image, including a support-colored pixel.
  surface.set([0, 0, 255, 255], (6 * width + 5) * 4);
  surface.set([32, 32, 32, 255], (7 * width + 5) * 4);
  for (const doubleSided of [false, true]) for (const mirrorImage of [false, true]) {
    const settings = { ...params, shape: "circle" as const, extendBase: false, doubleSided, mirrorImage, coreColor: "#00FF00" };
    const meshes = await meshFromRaster(surface, width, width, ["#0000FF", "#202020"], settings, manifold,
      { pixels: through, colors: ["#FF0000"] });
    const solids = meshes.map(toSolid);
    try {
      for (const solid of solids) assert(solid.volume() > 0);
      for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
        const overlap = solids[i].intersect(solids[j]);
        try { assert(Math.abs(overlap.volume()) < 1e-5); } finally { overlap.delete(); }
      }
      assert(Math.abs(solids.reduce((sum, solid) => sum + solid.volume(), 0) -
        footprintArea(settings) * settings.totalThickness) < 0.02);
      const red = meshes.find((mesh) => mesh.color === "#FF0000")!;
      const redSolid = solids[meshes.indexOf(red)];
      const pixelArea = (settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE / width) ** 2;
      assert(Math.abs(redSolid.volume() - pixelArea * (12 * settings.totalThickness - 2 * settings.colorDepth)) < 0.01);
      const redX = red.vertices.filter((_, i) => i % 3 === 0);
      const redZ = red.vertices.filter((_, i) => i % 3 === 2);
      assert(mirrorImage ? Math.min(...redX) > 0 : Math.max(...redX) < 0);
      assert(Math.abs(Math.min(...redZ)) < 1e-6);
      assert(Math.abs(Math.max(...redZ) - settings.totalThickness) < 1e-5);
      const blue = meshes.find((mesh) => mesh.color === "#0000FF")!;
      const blueZ = blue.vertices.filter((_, i) => i % 3 === 2);
      assert(Math.max(...blueZ) - Math.min(...blueZ) <= settings.totalThickness + 1e-5);
      if (!doubleSided) assert(Math.min(...blueZ) >= settings.totalThickness - settings.colorDepth - 1e-5);
    } finally { solids.forEach((solid) => solid.delete()); }
  }
});

test("reused back artwork supports independent horizontal and vertical flips", async () => {
  const width = 16, pixels = new Uint8ClampedArray(width * width * 4);
  pixels.set([255, 0, 0, 255], (5 * width + 5) * 4);
  const center = (mesh: ColorMesh, zTarget: number, axis: 0 | 1) => {
    const values: number[] = [];
    for (let i = 0; i < mesh.vertices.length; i += 3) {
      if (Math.abs(mesh.vertices[i + 2] - zTarget) < 1e-5) values.push(mesh.vertices[i + axis]);
    }
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  for (const flipHorizontal of [false, true]) for (const flipVertical of [false, true]) {
    const settings = { ...params, shape: "circle" as const, extendBase: false, sameDesignBothSides: true,
      sameDesignFlipHorizontal: flipHorizontal, sameDesignFlipVertical: flipVertical };
    const meshes = await meshFromRaster(pixels, width, width, ["#FF0000"], settings, manifold);
    const red = meshes.find((mesh) => mesh.color === "#FF0000")!;
    const frontX = center(red, settings.totalThickness, 0), frontY = center(red, settings.totalThickness, 1);
    const backX = center(red, 0, 0), backY = center(red, 0, 1);
    assert(Math.abs(backX - (flipHorizontal ? -frontX : frontX)) < 1e-5);
    assert(Math.abs(backY - (flipVertical ? -frontY : frontY)) < 1e-5,
      `${flipHorizontal}/${flipVertical}: front y ${frontY}, back y ${backY}`);
  }
});

test("extended bases do not duplicate a side loop when reused artwork is vertically flipped", async () => {
  const width = 16, pixels = new Uint8ClampedArray(width * width * 4);
  for (let y = 6; y < 10; y++) for (let x = 6; x < 16; x++) {
    pixels.set([255, 0, 0, 255], (y * width + x) * 4);
  }
  const settings = { ...params, shape: "circle" as const, doubleSided: true, extendBase: true,
    sameDesignBothSides: true, sameDesignFlipHorizontal: false, sameDesignFlipVertical: true };
  const meshes = await meshFromRaster(pixels, width, width, ["#FF0000"], settings, manifold);
  const base = toSolid(meshes.find((mesh) => mesh.color === settings.supportColor)!);
  try {
    const xs = meshes.flatMap((mesh) => mesh.vertices.filter((_, index) => index % 3 === 0));
    const edge = settings.diameter / 2;
    assert(Math.max(...xs) > edge + 1);
    assert(Math.min(...xs) > -edge - 1);
    assert(base.volume() > 0);
  } finally { base.delete(); }
});

test("support-colored through pixels replace a differently colored core", async () => {
  const pixels = new Uint8ClampedArray(16 * 16 * 4);
  for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) pixels.set([32, 32, 32, 255], (y * 16 + x) * 4);
  const settings = { ...params, extendBase: false, coreColor: "#00FF00" };
  const meshes = await meshFromRaster(new Uint8ClampedArray(pixels.length), 16, 16, [], settings, manifold,
    { pixels, colors: ["#202020"] });
  const base = toSolid(meshes.find((mesh) => mesh.color === "#202020")!);
  const core = toSolid(meshes.find((mesh) => mesh.color === "#00FF00")!);
  try {
    assert.deepEqual(meshes.map((mesh) => mesh.color), ["#202020", "#00FF00"]);
    const imageArea = 16 * (settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE / 16) ** 2;
    const expectedCore = (footprintArea(settings) - imageArea) * (settings.totalThickness - 2 * settings.colorDepth);
    assert(Math.abs(core.volume() - expectedCore) < 0.01);
    assert(Math.abs(base.volume() + core.volume() - footprintArea(settings) * settings.totalThickness) < 0.01);
    const overlap = base.intersect(core);
    try { assert(Math.abs(overlap.volume()) < 1e-5); } finally { overlap.delete(); }
  } finally { base.delete(); core.delete(); }
});

test("base-colored surfaces reserve inlays without exporting duplicate base solids", async () => {
  const width = 16, surface = new Uint8ClampedArray(width * width * 4);
  const through = new Uint8ClampedArray(surface.length);
  for (let y = 5; y < 9; y++) for (let x = 5; x < 9; x++) {
    surface.set([32, 32, 32, 255], (y * width + x) * 4);
    through.set([255, 0, 0, 255], (y * width + x) * 4);
  }
  const settings = { ...params, doubleSided: false, extendBase: false };
  const meshes = await meshFromRaster(surface, width, width, ["#202020"], settings, manifold,
    { pixels: through, colors: ["#FF0000"] });
  assert.deepEqual(meshes.map((mesh) => mesh.color), ["#202020", "#FF0000"]);
  const [base, red] = meshes.map(toSolid);
  try {
    const imageArea = 16 * (settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE / width) ** 2;
    assert(Math.abs(red.volume() - imageArea * (settings.totalThickness - settings.colorDepth)) < 0.01);
    assert(Math.abs(base.volume() + red.volume() - footprintArea(settings) * settings.totalThickness) < 0.01);
    const overlap = base.intersect(red);
    try { assert(Math.abs(overlap.volume()) < 1e-5); } finally { overlap.delete(); }
  } finally { base.delete(); red.delete(); }
});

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

test("double-sided core color occupies only the supported middle slab", async () => {
  const width = 16, pixels = new Uint8ClampedArray(width * width * 4);
  for (let y = 4; y < 9; y++) for (let x = 5; x < 11; x++) pixels.set([255, 0, 0, 255], (y * width + x) * 4);
  const settings = { ...params, shape: "circle" as const, totalThickness: 1.6, colorDepth: 0.4,
    coreColor: "#0000FF", extendBase: false };
  const meshes = await meshFromRaster(pixels, width, width, ["#FF0000"], settings, manifold);
  assert.deepEqual(meshes.map((mesh) => mesh.color), ["#202020", "#0000FF", "#FF0000"]);
  const solids = meshes.map(toSolid);
  try {
    const area = footprintArea(settings);
    assert(Math.abs(solids[1].volume() - area * (settings.totalThickness - 2 * settings.colorDepth)) < 0.01);
    assert(Math.abs(solids.reduce((sum, solid) => sum + solid.volume(), 0) - area * settings.totalThickness) < 0.01);
    for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) {
      const overlap = solids[i].intersect(solids[j]);
      try { assert(Math.abs(overlap.volume()) < 1e-5); } finally { overlap.delete(); }
    }
  } finally { solids.forEach((solid) => solid.delete()); }
  const sharedCore = await meshFromRaster(pixels, width, width, ["#FF0000"], { ...settings, coreColor: "#FF0000" }, manifold);
  assert.deepEqual(sharedCore.map((mesh) => mesh.color), ["#202020", "#FF0000"]);
});

test("empty, base-colored, transparent and diagonally touching artwork", async () => {
  const pixels = new Uint8ClampedArray(4 * 4 * 4);
  pixels.set([255, 0, 0, 255], 0);
  pixels.set([255, 0, 0, 255], 5 * 4);
  pixels.set([0, 0, 255, 40], 2 * 4);
  const result = await meshFromRaster(pixels, 4, 4, ["#ff0000", "#0000ff"], { ...params, shape: "circle", extendBase: false }, manifold);
  assert.deepEqual(result.map((mesh) => mesh.color), ["#202020", "#FF0000"]);
  for (const mesh of result) { const solid = toSolid(mesh); assert(solid.volume() > 0); solid.delete(); }
  const baseOnly = await meshFromRaster(pixels, 4, 4, ["#ff0000"], { ...params, supportColor: "#FF0000", coreColor: "#FF0000", extendBase: false }, manifold);
  assert.equal(baseOnly.length, 1);
  const empty = await meshFromRaster(new Uint8ClampedArray(4), 1, 1, [], params, manifold);
  assert.equal(empty.length, 1);
});

test("artwork is clipped exactly to the coaster outline", async () => {
  const pixels = new Uint8ClampedArray(8 * 8 * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([255, 0, 0, 255], i);
  const settings = { ...params, shape: "circle" as const, doubleSided: false, extendBase: false };
  const result = await meshFromRaster(pixels, 8, 8, ["#ff0000"], settings, manifold);
  const base = toSolid(result[0]), red = toSolid(result[1]);
  try {
    const area = footprintArea(settings);
    assert(Math.abs(red.volume() - area * settings.colorDepth) < 0.01);
    assert(Math.abs(base.volume() - area * (settings.totalThickness - settings.colorDepth)) < 0.01);
  } finally { base.delete(); red.delete(); }
});

test("all outlines have valid solids and invalid inputs are rejected", async () => {
  for (const shape of ["circle", "triangle", "roundedRect", "cloud", "polygon", "star"] as const) {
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

test("triangle and rectangle corner radii round the outline without changing its bounds", () => {
  const triangle = { ...defaults, shape: "triangle" as const, cornerRadius: 0 };
  const sharpTriangle = shapePoints(triangle);
  const roundedTriangle = shapePoints({ ...triangle, cornerRadius: 8 });
  assert.equal(sharpTriangle.length, 3);
  assert(roundedTriangle.length > 3);
  assert(Math.min(...roundedTriangle.map(([x]) => x)) > 0);
  assert(Math.max(...roundedTriangle.map(([x]) => x)) < 600);
  const sharpRect = shapePoints({ ...defaults, shape: "roundedRect", cornerRadius: 0 });
  const roundedRect = shapePoints({ ...defaults, shape: "roundedRect", cornerRadius: 8 });
  assert.equal(sharpRect.length, 4);
  assert(roundedRect.length > 4);
  assert(footprintArea({ ...defaults, shape: "roundedRect", cornerRadius: 8 }) <
    footprintArea({ ...defaults, shape: "roundedRect", cornerRadius: 0 }));
});

test("regular polygons and stars support independent inside and outside corner radii", async () => {
  const polygon = { ...defaults, shape: "polygon" as const, polygonSides: 7 };
  assert.equal(shapePoints(polygon).length, 7);
  const roundedPolygon = shapePoints({ ...polygon, outerCornerRadius: 4 });
  assert(roundedPolygon.length > 7);

  const star = {
    ...defaults, shape: "star" as const, starPoints: 6, starDepth: 28,
    innerCornerRadius: 0, outerCornerRadius: 0,
  };
  assert.equal(shapePoints(star).length, 12);
  const roundedStar = shapePoints({ ...star, innerCornerRadius: 3, outerCornerRadius: 2 });
  assert(roundedStar.length > 12);
  assert(footprintArea({ ...star, innerCornerRadius: 3 }) > footprintArea(star));
  assert(footprintArea({ ...star, outerCornerRadius: 2 }) < footprintArea(star));

  for (const settings of [polygon, { ...polygon, outerCornerRadius: 3 }, star,
    { ...star, innerCornerRadius: 3, outerCornerRadius: 2 }]) {
    const [mesh] = await meshFromRaster(new Uint8ClampedArray(4), 1, 1, [], settings, manifold);
    const solid = toSolid(mesh);
    assert(solid.volume() > 0);
    solid.delete();
  }
  assert(validateParams({ ...star, starPoints: 2 }).errors.length > 0);
  assert(validateParams({ ...star, starDepth: 60 }).errors.length > 0);
  assert(validateParams({ ...polygon, polygonSides: 2 }).errors.length > 0);
});

test("star depth is the signed distance from the tip chord and zero omits midpoint vertices", () => {
  for (const count of [3, 4, 5, 12]) {
    const star = { ...defaults, shape: "star" as const, starPoints: count };
    const { min, max } = starDepthLimits(star);
    for (const depth of [min, 0, Math.min(10, max), max]) {
      const points = shapePoints({ ...star, starDepth: depth });
      if (depth === 0) { assert.equal(points.length, count); continue; }
      const [a, middle, b] = points;
      const cross = (b[0] - a[0]) * (middle[1] - a[1]) - (b[1] - a[1]) * (middle[0] - a[0]);
      const actual = cross / Math.hypot(b[0] - a[0], b[1] - a[1]) * physicalScale(star) / DESIGN_SIZE;
      assert(Math.abs(actual - depth) < 1e-5, `${count} tips depth ${depth}: ${actual}`);
    }
    const rounded = shapePoints({ ...star, starDepth: 0, outerCornerRadius: 20 });
    const polygonOnly = shapePoints({ ...star, starDepth: 0, outerCornerRadius: 20, innerCornerRadius: 20 });
    assert.deepEqual(rounded, polygonOnly);
  }
});

test("rounded star corners follow convexity in both depth directions without crossings", () => {
  const base = { ...defaults, shape: "star" as const, starPoints: 5, starDepth: -5 };
  assert(footprintArea({ ...base, innerCornerRadius: 3 }) < footprintArea(base));
  assert(footprintArea({ ...base, outerCornerRadius: 3 }) < footprintArea(base));
  const cross = (a: number[], b: number[], c: number[]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (const count of [3, 5, 12]) {
    const star = { ...base, starPoints: count };
    const { min, max } = starDepthLimits(star);
    for (const depth of [min, 0, max]) {
      const points = shapePoints({ ...star, starDepth: depth, innerCornerRadius: 25, outerCornerRadius: 25 });
      for (let i = 0; i < points.length; i++) for (let j = i + 2; j < points.length; j++) {
        if (i === 0 && j === points.length - 1) continue;
        const a = points[i], b = points[(i + 1) % points.length];
        const c = points[j], d = points[(j + 1) % points.length];
        assert(!(cross(a, b, c) * cross(a, b, d) < -1e-10 &&
          cross(c, d, a) * cross(c, d, b) < -1e-10));
      }
    }
  }
});

test("polygon dimensions and axis-aligned square agree with exported solid", async () => {
  for (const [width, height] of [[100, 80], [80, 120]]) {
    const settings = { ...defaults, shape: "polygon" as const, polygonSides: 4, polygonEqualSides: false, diameter: width, height,
      outerCornerRadius: 0, extendBase: false };
    const points = shapePoints(settings);
    const x = points.map(([x]) => x), y = points.map(([, y]) => y);
    const scale = physicalScale(settings) / DESIGN_SIZE;
    assert(Math.abs((Math.max(...x) - Math.min(...x)) * scale - width) < 1e-5);
    assert(Math.abs((Math.max(...y) - Math.min(...y)) * scale - height) < 1e-5);
    assert(Math.abs(footprintArea(settings) - width * height) < 1e-3);
    const [mesh] = await meshFromRaster(new Uint8ClampedArray(4), 1, 1, [], settings, manifold);
    const solid = toSolid(mesh);
    try { assert(Math.abs(solid.volume() - footprintArea(settings) * settings.totalThickness) < 0.02); }
    finally { solid.delete(); }
  }
});

function dimensions(settings: CoasterParams) {
  const points = shapePoints(settings), scale = physicalScale(settings) / DESIGN_SIZE;
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  return [(Math.max(...xs) - Math.min(...xs)) * scale, (Math.max(...ys) - Math.min(...ys)) * scale];
}

test("locked polygons have equal sides and derived height for every side count", () => {
  for (let count = 3; count <= 12; count++) {
    const settings = { ...defaults, shape: "polygon" as const, polygonSides: count };
    const points = shapePoints(settings);
    const lengths = points.map(([x, y], i) => Math.hypot(x - points[(i + 1) % count][0], y - points[(i + 1) % count][1]));
    assert(Math.max(...lengths) - Math.min(...lengths) < 2e-6);
    const [width, height] = dimensions(settings);
    assert(Math.abs(width - 100) < 1e-5);
    assert(Math.abs(height - polygonHeight(settings)) < 1e-5);
    if (count === 3) assert(Math.abs(height - 50 * Math.sqrt(3)) < 1e-5);
    if (count === 4) assert(Math.abs(height - 100) < 1e-5);
  }
});

test("width compensation uses physical radii for polygons and stars", () => {
  for (let count = 3; count <= 12; count++) {
    for (const shape of ["polygon", "star"] as const) {
      for (const radius of [0, 3, 20]) {
        const settings = { ...defaults, shape, polygonSides: count, starPoints: count,
          starDepth: 10, outerCornerRadius: radius, innerCornerRadius: 2, compensateRounding: true };
        const target = shape === "polygon" ? 100 : dimensions({ ...settings, outerCornerRadius: 0, innerCornerRadius: 0, compensateRounding: false })[0];
        assert(Math.abs(dimensions(settings)[0] - target) < 1e-4, `${shape} ${count} radius ${radius}`);
        assert(shapePoints(settings).every(([x, y]) => x >= -1e-5 && x <= 600.00001 && y >= -1e-5 && y <= 600.00001));
      }
    }
  }
  const polygon = { ...defaults, shape: "polygon" as const, polygonSides: 3, outerCornerRadius: 5 };
  assert(dimensions(polygon)[0] < 100);
  const compensated = { ...polygon, compensateRounding: true };
  assert(Math.abs(dimensions(compensated)[1] - polygonHeight(compensated)) < 1e-5);
  const square = { ...compensated, polygonSides: 4, polygonEqualSides: false, height: 80 };
  assert(Math.abs(dimensions(square)[0] - 100) < 1e-5);
  assert(Math.abs(dimensions(square)[1] - 80) < 1e-5);
  const points = shapePoints(compensated);
  const [a, b, c] = points.slice(0, 3);
  const ab = Math.hypot(a[0] - b[0], a[1] - b[1]), bc = Math.hypot(b[0] - c[0], b[1] - c[1]), ca = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  assert(Math.abs(ab * bc * ca / (2 * cross) * physicalScale(compensated) / DESIGN_SIZE - 5) < 1e-4);
  assert(roundingIsLimited({ ...defaults, shape: "star", starDepth: 30, outerCornerRadius: 25, innerCornerRadius: 25 }));
  assert(!roundingIsLimited({ ...defaults, shape: "star", starDepth: 20, outerCornerRadius: 8, innerCornerRadius: 0, compensateRounding: true }));
});

test("star compensation preserves sharp stars, point depth and independent corner radii", () => {
  for (let count = 3; count <= 12; count++) {
    const star = { ...defaults, shape: "star" as const, starPoints: count, starDepth: 10 };
    assert.deepEqual(shapePoints(star), shapePoints({ ...star, compensateRounding: true }));
    const rounded = { ...star, compensateRounding: true, outerCornerRadius: 2, innerCornerRadius: 1 };
    assert.notDeepEqual(shapePoints(rounded), shapePoints({ ...rounded, innerCornerRadius: 0 }));
    assert.notDeepEqual(shapePoints(rounded), shapePoints({ ...rounded, outerCornerRadius: 0 }));
    const sharp = { ...rounded, outerCornerRadius: 0, innerCornerRadius: 0 };
    // The compensated sharp tips have the same size when the radii are zero.
    const [a, middle, b] = shapePoints(sharp);
    const cross = (b[0] - a[0]) * (middle[1] - a[1]) - (b[1] - a[1]) * (middle[0] - a[0]);
    assert(Math.abs(cross / Math.hypot(b[0] - a[0], b[1] - a[1]) * physicalScale(sharp) / DESIGN_SIZE - 10) < 1e-5);
  }
  const settings = { ...defaults, shape: "star" as const, starPoints: 5, starDepth: 20,
    compensateRounding: true, outerCornerRadius: 2, innerCornerRadius: 1 };
  const points = shapePoints(settings), chunk = Math.ceil(128 / 10) + 1;
  const radius = (i: number) => {
    const [a, b, c] = points.slice(i * chunk, i * chunk + 3);
    const ab = Math.hypot(a[0] - b[0], a[1] - b[1]), bc = Math.hypot(b[0] - c[0], b[1] - c[1]), ca = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
    return ab * bc * ca / (2 * cross) * physicalScale(settings) / DESIGN_SIZE;
  };
  assert(Math.abs(radius(0) - 2) < 1e-4);
  assert(Math.abs(radius(1) - 1) < 1e-4);
  const lines = Array.from({ length: 10 }, (_, i) => [points[i * chunk + chunk - 1], points[((i + 1) % 10) * chunk]]);
  const intersection = (i: number) => {
    const [[x1, y1], [x2, y2]] = lines[(i + 9) % 10], [[x3, y3], [x4, y4]] = lines[i];
    const det = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    const a = x1 * y2 - y1 * x2, b = x3 * y4 - y3 * x4;
    return [(a * (x3 - x4) - (x1 - x2) * b) / det, (a * (y3 - y4) - (y1 - y2) * b) / det];
  };
  const [a, middle, b] = [intersection(0), intersection(1), intersection(2)];
  const cross = (b[0] - a[0]) * (middle[1] - a[1]) - (b[1] - a[1]) * (middle[0] - a[0]);
  assert(Math.abs(cross / Math.hypot(b[0] - a[0], b[1] - a[1]) * physicalScale(settings) / DESIGN_SIZE - 20) < 1e-4);
});

test("unlock preserves the rounded geometry and height remains independently editable", () => {
  for (let count = 3; count <= 12; count++) for (const compensateRounding of [false, true]) {
    const locked = { ...defaults, shape: "polygon" as const, polygonSides: count, outerCornerRadius: 8, compensateRounding };
    const unlocked = unlockedPolygon(locked);
    assert(Math.abs(polygonHeight(locked) - polygonHeight(unlocked)) < 1e-6);
    assert.deepEqual(shapePoints(locked), shapePoints(unlocked));
    const resized = polygonWithHeight(unlocked, 90);
    assert(Math.abs(polygonHeight(resized) - 90) < 1e-4);
    if (compensateRounding) assert(Math.abs(dimensions(resized)[0] - 100) < 1e-4);
  }
});

test("polygon outlines stay centered when compensation is toggled or sides are unlocked", () => {
  for (let count = 3; count <= 12; count++) for (const polygonEqualSides of [true, false]) {
    const base = { ...defaults, shape: "polygon" as const, polygonSides: count,
      polygonEqualSides, height: 85, outerCornerRadius: 8 };
    for (const compensateRounding of [false, true, false]) {
      const settings = { ...base, compensateRounding };
      for (const candidate of polygonEqualSides ? [settings, unlockedPolygon(settings)] : [settings]) {
        const points = shapePoints(candidate);
        for (const axis of [0, 1]) {
          const coords = points.map((point) => point[axis]);
          assert(Math.abs((Math.min(...coords) + Math.max(...coords)) / 2 - 300) < 1e-5);
        }
      }
    }
  }
});

test("compensated polygon and star dimensions survive manifold and 3MF export", async () => {
  for (const settings of [
    { ...defaults, shape: "polygon" as const, polygonSides: 3, outerCornerRadius: 8, compensateRounding: true, extendBase: false },
    { ...defaults, shape: "star" as const, starPoints: 5, starDepth: 20, innerCornerRadius: 2, outerCornerRadius: 3, compensateRounding: true, extendBase: false },
  ]) {
    const [mesh] = await meshFromRaster(new Uint8ClampedArray(4), 1, 1, [], settings, manifold);
    const solid = toSolid(mesh);
    try { assert(Math.abs(solid.volume() - footprintArea(settings) * settings.totalThickness) < 0.03); }
    finally { solid.delete(); }
    const blob = await generateCoaster3MF([mesh], settings);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file("3D/3dmodel.model")!.async("string");
    const xs = [...xml.matchAll(/<vertex x="([^"]+)"/g)].map((match) => Number(match[1]));
    assert(xs.length > 0);
    const expected = settings.shape === "polygon" ? 100 : dimensions({ ...settings, outerCornerRadius: 0, innerCornerRadius: 0, compensateRounding: false })[0];
    assert(Math.abs(Math.max(...xs) - Math.min(...xs) - expected) < 1e-3);
  }
});

test("polygon preview dimensions match manifold and 3MF across sides and toggles", async () => {
  for (let count = 3; count <= 12; count++) for (const polygonEqualSides of [false, true]) for (const compensateRounding of [false, true]) {
    const settings = { ...defaults, shape: "polygon" as const, polygonSides: count, polygonEqualSides,
      compensateRounding, height: 75, outerCornerRadius: [0, 5, 15][count % 3], extendBase: false };
    const [width, height] = dimensions(settings);
    if (compensateRounding) assert(Math.abs(width - settings.diameter) < 1e-4);
    const [mesh] = await meshFromRaster(new Uint8ClampedArray(4), 1, 1, [], settings, manifold);
    const solid = toSolid(mesh);
    try { assert(Math.abs(solid.volume() - footprintArea(settings) * settings.totalThickness) < 0.03); }
    finally { solid.delete(); }
    const blob = await generateCoaster3MF([mesh], settings);
    const xml = await (await JSZip.loadAsync(await blob.arrayBuffer())).file("3D/3dmodel.model")!.async("string");
    const vertices = [...xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g)];
    const xs = vertices.map((match) => Number(match[1])), ys = vertices.map((match) => Number(match[2]));
    assert(Math.abs(Math.max(...xs) - Math.min(...xs) - width) < 1e-3);
    assert(Math.abs(Math.max(...ys) - Math.min(...ys) - height) < 1e-3);
  }
});

test("base extension includes overhanging and base-colored pixels, and rejects detached islands", async () => {
  const width = 8, pixels = new Uint8ClampedArray(width * width * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([255, 0, 0, 255], i);
  const settings = { ...params, shape: "triangle" as const, doubleSided: false, extendBase: true };
  const extended = await meshFromRaster(pixels, width, width, ["#ff0000"], settings, manifold);
  const extendedSolids = extended.map(toSolid);
  try {
    const volume = extendedSolids.reduce((sum, solid) => sum + solid.volume(), 0);
    const workspaceDiameter = settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE;
    assert(Math.abs(volume - workspaceDiameter ** 2 * settings.totalThickness) < 0.01);
  } finally { extendedSolids.forEach((solid) => solid.delete()); }
  const clipped = await meshFromRaster(pixels, width, width, ["#ff0000"], { ...settings, extendBase: false }, manifold);
  const clippedSolids = clipped.map(toSolid);
  try {
    const volume = clippedSolids.reduce((sum, solid) => sum + solid.volume(), 0);
    assert(Math.abs(volume - footprintArea(settings) * settings.totalThickness) < 0.01);
  } finally { clippedSolids.forEach((solid) => solid.delete()); }
  const island = new Uint8ClampedArray(width * width * 4);
  island.set([255, 0, 0, 255], 0);
  await assert.rejects(meshFromRaster(island, width, width, ["#ff0000"], settings, manifold), /disconnected island/);
  const baseColor = new Uint8ClampedArray(width * width * 4);
  for (let i = 0; i < baseColor.length; i += 4) baseColor.set([32, 32, 32, 255], i);
  const baseExtended = await meshFromRaster(baseColor, width, width, ["#202020"], { ...settings, supportColor: "#202020" }, manifold);
  const baseSolid = toSolid(baseExtended[0]);
  try {
    const workspaceDiameter = settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE;
    assert(Math.abs(baseSolid.volume() - workspaceDiameter ** 2 * settings.totalThickness) < 0.01);
  }
  finally { baseSolid.delete(); }
});

test("the added workspace margin reaches beyond every original canvas edge", async () => {
  const width = 80, pixels = new Uint8ClampedArray(width * width * 4);
  for (let y = 0; y < width; y++) for (let x = 0; x < width; x++) {
    if (x === width / 2 || y === width / 2) pixels.set([255, 0, 0, 255], (y * width + x) * 4);
  }
  const settings = { ...params, shape: "circle" as const, doubleSided: false, extendBase: true };
  const meshes = await meshFromRaster(pixels, width, width, ["#FF0000"], settings, manifold);
  const vertices = meshes.flatMap((mesh) => mesh.vertices);
  const coordinates = { x: [] as number[], y: [] as number[] };
  for (let i = 0; i < vertices.length; i += 3) {
    coordinates.x.push(vertices[i]);
    coordinates.y.push(vertices[i + 1]);
  }
  const expectedEdge = settings.diameter * WORKSPACE_SIZE / DESIGN_SIZE / 2;
  assert(Math.abs(Math.min(...coordinates.x) + expectedEdge) < 0.01);
  assert(Math.abs(Math.max(...coordinates.x) - expectedEdge) < 0.01);
  assert(Math.abs(Math.min(...coordinates.y) + expectedEdge) < 0.01);
  assert(Math.abs(Math.max(...coordinates.y) - expectedEdge) < 0.01);
});

test("the mesher accepts high-resolution vector-rendered snapshots", async () => {
  const size = WORKSPACE_SIZE * 2;
  const empty = await meshFromRaster(new Uint8ClampedArray(size * size * 4), size, size, [], params, manifold);
  assert.equal(empty.length, 1);
  await assert.rejects(meshFromRaster(new Uint8ClampedArray(4), size + 1, 1, [], params, manifold), /Invalid raster dimensions/);
});

test("sound-track ridges export as a separate colored solid and respect placement transforms", async () => {
  const settings = { ...params, doubleSided: false, extendBase: false };
  const track = {
    settings: {
      version: 1 as const, widthMm: 7.5, ridgeHeightMm: 0.6, color: "#FF0000",
      notes: [{ name: "F4", lengthMm: 50, spacingMm: 0.45 }],
    },
    matrix: [0, 1, -1, 0, DESIGN_SIZE / 2, DESIGN_SIZE / 2] as [number, number, number, number, number, number],
  };
  const meshes = await meshFromRaster(new Uint8ClampedArray(4), 1, 1, [], settings, manifold, undefined, undefined, [track]);
  const ridgeMesh = meshes.find((mesh) => mesh.color === "#FF0000");
  assert(ridgeMesh);
  const solid = toSolid(ridgeMesh);
  try {
    assert(solid.volume() > 0);
    const z = ridgeMesh.vertices.filter((_, index) => index % 3 === 2);
    assert(Math.abs(Math.max(...z) - (settings.totalThickness + track.settings.ridgeHeightMm)) < 1e-4);
    assert(Math.abs(Math.min(...z) - settings.totalThickness) < 1e-4);
    for (let index = 0; index < ridgeMesh.vertices.length; index += 3) {
      assert(Math.abs(ridgeMesh.vertices[index]) < 30);
      assert(Math.abs(ridgeMesh.vertices[index + 1]) < 30);
    }
  } finally { solid.delete(); }
});
