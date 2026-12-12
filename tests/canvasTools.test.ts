import test from "node:test";
import assert from "node:assert/strict";
import { floodFill, mergeFillMask, normalizeHex, rasterPalette, splinePath } from "../app/utils/canvasTools.ts";
import { DESIGN_SIZE, WORKSPACE_MARGIN, WORKSPACE_SIZE, sceneToWorkspace } from "../app/utils/canvasSize.ts";

function raster(width: number, height: number) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) } as ImageData;
}

function pixel(image: ImageData, x: number, y: number) {
  return [...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];
}

test("hex normalization rejects arbitrary paint and expands shorthand", () => {
  assert.equal(normalizeHex("#aBc"), "#AABBCC");
  assert.equal(normalizeHex("#dc2626"), "#DC2626");
  for (const value of ["red", "url(example.svg)", "#12", "#12345678", ""]) {
    assert.equal(normalizeHex(value), null);
  }
});

test("spline interpolates every clicked point with smooth cubic joins", () => {
  const points = [{ x: 10, y: 20 }, { x: 20, y: 40 }, { x: 50, y: 10 },
    { x: 90, y: 30 }, { x: 100, y: 60 }];
  const path = splinePath(points);
  const curves = [...path.matchAll(/ C ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+)/g)];
  assert(path.startsWith("M 10 20"));
  assert.equal(curves.length, points.length - 1);
  curves.forEach((curve, i) => {
    assert.deepEqual([Number(curve[5]), Number(curve[6])], [points[i + 1].x, points[i + 1].y]);
    if (i < curves.length - 1) {
      const next = curves[i + 1];
      assert(Math.abs(Number(curve[5]) - Number(curve[3]) -
        (Number(next[1]) - Number(curve[5]))) < 1e-10);
      assert(Math.abs(Number(curve[6]) - Number(curve[4]) -
        (Number(next[2]) - Number(curve[6]))) < 1e-10);
    }
  });
  assert.equal(splinePath([]), "");
});

test("flood fill respects disconnected background and the coaster mask", () => {
  const image = raster(7, 5);
  const mask = raster(7, 5);
  for (let y = 1; y < 4; y++) {
    for (let x = 1; x < 6; x++) mask.data[(y * 7 + x) * 4 + 3] = 255;
    image.data.set([220, 38, 38, 255], (y * 7 + 3) * 4);
  }
  assert(floodFill(image, mask.data, { x: 1, y: 2 }, "#1E3A8A", "#202020", ["#DC2626"]));
  assert.deepEqual(pixel(image, 1, 2), [30, 58, 138, 255]);
  assert.deepEqual(pixel(image, 5, 2), [0, 0, 0, 0]);
  assert.deepEqual(pixel(image, 3, 2), [220, 38, 38, 255]);
  assert.deepEqual(pixel(image, 0, 2), [0, 0, 0, 0]);
  assert.equal(floodFill(image, mask.data, { x: 0, y: 0 },
    "#DC2626", "#202020", ["#DC2626", "#1E3A8A"]), false);
  assert.equal(floodFill(image, mask.data, { x: -1, y: 2 },
    "#DC2626", "#202020", ["#DC2626", "#1E3A8A"]), false);
  assert.equal(floodFill(image, mask.data, { x: 1, y: 2 },
    "#1E3A8A", "#202020", ["#DC2626", "#1E3A8A"]), false);
});

test("flood fill tolerates raster color fringes without crossing other colors", () => {
  const image = raster(4, 1);
  const mask = raster(4, 1);
  mask.data.fill(255);
  image.data.set([220, 38, 38, 255, 216, 40, 35, 255, 220, 38, 38, 190, 30, 58, 138, 255]);
  assert(floodFill(image, mask.data, { x: 0, y: 0 }, "#15803D", "#202020", ["#DC2626", "#1E3A8A"]));
  for (let x = 0; x < 3; x++) assert.deepEqual(pixel(image, x, 0), [21, 128, 61, 255]);
  assert.deepEqual(pixel(image, 3, 0), [30, 58, 138, 255]);
});

test("the bounded margin maps scene coordinates consistently for fill and erase rasters", () => {
  assert.equal(WORKSPACE_SIZE, DESIGN_SIZE + 2 * WORKSPACE_MARGIN);
  assert.deepEqual(sceneToWorkspace({ x: 0, y: 0 }), { x: 100, y: 100 });
  assert.deepEqual(sceneToWorkspace({ x: -WORKSPACE_MARGIN, y: DESIGN_SIZE + WORKSPACE_MARGIN }),
    { x: 0, y: WORKSPACE_SIZE });
  const image = raster(WORKSPACE_SIZE, WORKSPACE_SIZE);
  const mask = new Uint8ClampedArray(WORKSPACE_SIZE * WORKSPACE_SIZE * 4).fill(255);
  const marginPixel = sceneToWorkspace({ x: -80, y: 300 });
  assert(floodFill(image, mask, marginPixel, "#DC2626", "#202020", []));
  assert.deepEqual(pixel(image, marginPixel.x, marginPixel.y), [220, 38, 38, 255]);
});

test("blank fills stay inside the coaster while opaque overhangs remain fillable", () => {
  const image = raster(7, 5);
  const shape = raster(7, 5);
  for (let y = 1; y < 4; y++) for (let x = 1; x < 6; x++) shape.data[(y * 7 + x) * 4 + 3] = 255;
  image.data.set([220, 38, 38, 255], (3 * 7) * 4);
  const mask = mergeFillMask(shape.data, image.data);
  assert(floodFill(image, mask, { x: 3, y: 2 }, "#1E3A8A", "#202020", ["#DC2626"]));
  assert.deepEqual(pixel(image, 3, 2), [30, 58, 138, 255]);
  assert.deepEqual(pixel(image, 0, 2), [0, 0, 0, 0]);
  assert.deepEqual(pixel(image, 0, 3), [220, 38, 38, 255]);
  assert.deepEqual(pixel(image, 6, 2), [0, 0, 0, 0]);
  assert(floodFill(image, mask, { x: 0, y: 3 }, "#15803D", "#202020", ["#DC2626", "#1E3A8A"]));
  assert.deepEqual(pixel(image, 0, 3), [21, 128, 61, 255]);
  assert.deepEqual(pixel(image, 6, 3), [0, 0, 0, 0]);
});

test("raster palette retains filament identities and drops erased colors", () => {
  const data = new Uint8ClampedArray([216, 40, 35, 255, 30, 58, 138, 0, 220, 38, 38, 200]);
  assert.deepEqual(rasterPalette(data, ["#DC2626", "#1E3A8A", "#DC2626"]), ["#DC2626"]);
  assert.deepEqual(rasterPalette(new Uint8ClampedArray(16), ["#DC2626"]), []);
});
