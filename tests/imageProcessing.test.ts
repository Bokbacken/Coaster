import assert from "node:assert/strict";
import test from "node:test";
import { blendSmallImageComponents, cropPixelImage, findSmallImageComponents, gaussianBlurImage, imagePixelPalette, isImportedImageMetadata, processImage, rasterDimensions, remapImageColors, removeSmallImageComponents, smoothImageContours, unavailableColorMappings } from "../app/utils/imageProcessing.ts";

const image = (width: number, pixels: number[][]) => ({
  width, height: pixels.length / width, data: new Uint8ClampedArray(pixels.flat()),
});
const rgb = (data: Uint8ClampedArray) => Array.from({ length: data.length / 4 }, (_, i) =>
  Array.from(data.slice(i * 4, i * 4 + 4)));
const black = [0, 0, 0, 255], white = [255, 255, 255, 255], clear = [100, 25, 30, 0];

test("unavailable palette targets are retained and detected when the register changes", () => {
  const mapping = { "#ff0000": "#123456", "#0000ff": "#0000FF" };
  assert.deepEqual(unavailableColorMappings(mapping, ["#123456"]), []);
  assert.deepEqual(unavailableColorMappings(mapping, ["#ABCDEF"]), ["#ff0000"]);
  assert.deepEqual(unavailableColorMappings(mapping, ["#123456"]), []);
  assert.equal(mapping["#ff0000"], "#123456");
});

test("crop margins return an independent image with bounded dimensions", () => {
  const input = image(3, [[1, 0, 0, 255], [2, 0, 0, 255], [3, 0, 0, 255],
    [4, 0, 0, 255], [5, 0, 0, 255], [6, 0, 0, 255]]);
  const before = input.data.slice();
  const cropped = cropPixelImage(input, { left: 33, top: 0, right: 0, bottom: 50 });
  assert.equal(cropped.width, 2);
  assert.equal(cropped.height, 1);
  assert.deepEqual(rgb(cropped.data), [[2, 0, 0, 255], [3, 0, 0, 255]]);
  assert.deepEqual(input.data, before);
  assert.equal(cropPixelImage(image(1, [black]), { left: 45, top: 45, right: 45, bottom: 45 }).width, 1);
});

test("small image component review detects thin disconnected features and removes only flagged pixels", () => {
  const clearPixel = [0, 0, 0, 0], blue = [0, 0, 255, 255], red = [255, 0, 0, 255], green = [0, 255, 0, 255];
  const pixels = Array.from({ length: 5 * 8 }, () => clearPixel);
  const set = (x: number, y: number, color: number[]) => { pixels[y * 8 + x] = color; };
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) set(x, y, blue);
  for (let y = 0; y < 3; y++) set(6, y, red);
  set(5, 3, green); set(6, 3, green); set(5, 4, green); set(6, 4, green);
  const input = image(8, pixels);
  const before = input.data.slice();
  assert.deepEqual(findSmallImageComponents(input, 2), [{ width: 1, height: 3, pixels: 3, color: "#ff0000" }]);
  const removed = removeSmallImageComponents(input, 2);
  assert.equal(removed.removed, 1);
  assert.deepEqual(removed.colors, ["#0000ff", "#00ff00"]);
  assert.equal(removed.data[(1 * 8 + 6) * 4 + 3], 0);
  assert.equal(removed.data[(4 * 8 + 6) * 4 + 3], 255);
  assert.deepEqual(input.data, before);
});

test("small image components can blend into dominant neighboring colors instead of becoming transparent", () => {
  const blue = [0, 0, 255, 255], red = [255, 0, 0, 255];
  const pixels = Array.from({ length: 9 }, () => blue);
  pixels[4] = red;
  const input = image(3, pixels);
  const before = input.data.slice();
  const blended = blendSmallImageComponents(input, 2);
  assert.equal(blended.replaced, 1);
  assert.deepEqual(blended.colors, ["#0000ff"]);
  assert.deepEqual(rgb(blended.data), Array.from({ length: 9 }, () => blue));
  assert.deepEqual(input.data, before);
});

test("Gaussian blur reduces isolated pixel noise and maps back to the source palette", () => {
  const input = image(3, [
    black, black, black,
    black, white, black,
    black, black, black,
  ]);
  const before = input.data.slice();
  const blurred = gaussianBlurImage(input, 1);
  assert.deepEqual(blurred.colors, ["#000000"]);
  assert.deepEqual(rgb(blurred.data), Array.from({ length: 9 }, () => black));
  assert.deepEqual(input.data, before);
  assert.deepEqual(gaussianBlurImage(input, 0).data, input.data);
});

test("contour smoothing removes isolated pixel noise without inventing colors or mutating input", () => {
  const input = image(5, [
    black, black, black, black, black,
    black, black, black, black, black,
    black, black, white, black, black,
    black, black, black, black, black,
    black, black, black, black, black,
  ]);
  const before = input.data.slice();
  const smoothed = smoothImageContours(input, 1);
  assert.deepEqual(smoothed.colors, ["#000000"]);
  assert.deepEqual(rgb(smoothed.data), Array.from({ length: 25 }, () => black));
  assert.deepEqual(input.data, before);
  assert.deepEqual(smoothImageContours(input, 0).data, input.data);
});

test("only identifiable imports are recolorable and palettes use actual visible pixels", () => {
  assert.equal(isImportedImageMetadata({ importedImage: true }), true);
  assert.equal(isImportedImageMetadata({ throughColor: false }), true);
  assert.equal(isImportedImageMetadata({}), false);
  assert.equal(isImportedImageMetadata({ importedImage: false, throughColor: true }), false);
  assert.deepEqual(imagePixelPalette(image(3, [black, clear, white])), ["#000000", "#ffffff"]);
  assert.throws(() => imagePixelPalette(image(2, [black, white]), 1), /more than 1/);
  assert.throws(() => imagePixelPalette(image(1, [[12, 34, 56, 128]])), /partially transparent/);
});

test("remapping merges colors simultaneously, preserves transparency and reports actual output", () => {
  const input = image(5, [[255, 0, 0, 255], [0, 0, 255, 255], [0, 255, 0, 128], clear, [0, 255, 0, 255]]);
  const before = input.data.slice();
  const result = remapImageColors(input, { "#FF0000": "#0000FF", "#0000ff": "#00ff00" });
  assert.deepEqual(rgb(result.data), [[0, 0, 255, 255], [0, 255, 0, 255], [0, 255, 0, 128], clear, [0, 255, 0, 255]]);
  assert.deepEqual(result.colors, ["#0000ff", "#00ff00"]);
  assert.deepEqual(input.data, before);
  assert.throws(() => remapImageColors(input, { "#ff0000": "not a color" }), /Invalid image color/);
});

test("remapping works after contour strengthening and preserves removed pixels", () => {
  const processed = processImage(image(4, [black, white, clear, clear]), { maxColors: 2, strengthen: 1 });
  const result = remapImageColors(processed, { "#000000": "#123456", "#ffffff": "#123456" });
  assert.deepEqual(result.colors, ["#123456"]);
  assert.deepEqual(rgb(result.data), [[18, 52, 86, 255], [18, 52, 86, 255], [18, 52, 86, 255], [0, 0, 0, 0]]);
});

test("alpha and optional white thresholds create solid or transparent pixels", () => {
  const input = image(5, [[5, 6, 7, 127], [5, 6, 7, 128], [245, 246, 255, 255], [244, 255, 255, 255], clear]);
  const result = processImage(input, { maxColors: 4, removeWhite: true, whiteThreshold: 245 });
  assert.deepEqual(rgb(result.data), [[0, 0, 0, 0], [5, 6, 7, 255], [0, 0, 0, 0], [244, 255, 255, 255], [0, 0, 0, 0]]);
  assert.deepEqual(result.colors, ["#050607", "#f4ffff"]);
  assert.equal(processImage(input, { maxColors: 4 }).data[11], 255);
});

test("preserves distinct colors when possible and supports monochrome", () => {
  const input = image(4, [[255, 0, 0, 255], [0, 255, 0, 255], [0, 0, 255, 255], [128, 128, 128, 255]]);
  assert.deepEqual(processImage(input, { maxColors: 4 }).colors, ["#0000ff", "#00ff00", "#808080", "#ff0000"]);
  assert.equal(processImage(input, { maxColors: 1 }).colors.length, 1);
});

test("RGBA transparency matches all four original channels with inclusive tolerance", () => {
  const input = image(5, [
    [100, 150, 200, 220], [110, 140, 210, 230],
    [111, 150, 200, 220], [100, 150, 200, 231], [100, 150, 189, 220],
  ]);
  const before = input.data.slice();
  const result = processImage(input, {
    maxColors: 4, transparentColor: [100, 150, 200, 220], colorTolerance: 10,
  });
  assert.deepEqual(rgb(result.data).map((pixel) => pixel[3]), [0, 0, 255, 255, 255]);
  assert.equal(processImage(input, { maxColors: 4, transparentColor: [100, 150, 200, 220] }).data[7], 255);
  assert.deepEqual(input.data, before);
});

test("color removal is opt-in and combines with white and opacity thresholds", () => {
  const input = image(5, [[20, 40, 60, 200], white, [1, 2, 3, 199], [1, 2, 3, 200], [20, 40, 60, 201]]);
  assert.equal(processImage(input, { maxColors: 4 }).data[3], 255);
  const result = processImage(input, {
    maxColors: 4, transparentColor: [20, 40, 60, 200], alphaThreshold: 200, removeWhite: true,
  });
  assert.deepEqual(rgb(result.data).map((pixel) => pixel[3]), [0, 0, 0, 255, 255]);
  assert.deepEqual(processImage(input, {
    maxColors: 4, transparentColor: [20, 40, 60, 200], colorTolerance: 255,
  }).colors, []);
});

test("quantization is deterministic, bounded and palette exactly matches output", () => {
  const input = image(32, Array.from({ length: 256 }, (_, i) => [i, (i * 17) % 256, (i * 53) % 256, 255]));
  const before = input.data.slice();
  const a = processImage(input, { maxColors: 6, strengthen: 2 });
  const b = processImage(input, { maxColors: 6, strengthen: 2 });
  const maximum = processImage(input, { maxColors: 256 });
  assert.deepEqual(a, b);
  assert.ok(maximum.colors.length <= 16);
  assert.deepEqual(input.data, before);
  assert.ok(a.colors.length <= 6);
  const actual = new Set(rgb(a.data).filter((pixel) => pixel[3]).map((pixel) =>
    `#${pixel.slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("")}`));
  assert.deepEqual([...actual].sort(), a.colors);
  assert.ok(rgb(a.data).every((pixel) => pixel[3] === 0 || pixel[3] === 255));
});

test("strengthening spreads darker pixels without wrapping edges and does not invent colors", () => {
  const input = image(5, [
    clear, clear, clear, clear, clear,
    black, white, white, white, clear,
    clear, clear, clear, clear, clear,
  ]);
  const result = processImage(input, { maxColors: 2, strengthen: 1 });
  const pixels = rgb(result.data);
  assert.deepEqual(pixels[6], black);
  assert.deepEqual(pixels[9], white);
  assert.deepEqual(pixels[4], white);
  assert.deepEqual(result.colors, ["#000000", "#ffffff"]);
  assert.deepEqual(rgb(processImage(input, { maxColors: 2 }).data)[6], white);
  const edge = processImage(image(4, [clear, clear, clear, black, clear, clear, clear, clear]), { maxColors: 1, strengthen: 1 });
  assert.deepEqual(rgb(edge.data)[4], [0, 0, 0, 0]);
});

test("transparent images produce no colors and grayscale stays neutral", () => {
  assert.deepEqual(processImage(image(1, [clear]), { maxColors: 3 }).colors, []);
  const result = processImage(image(4, [black, [80, 80, 80, 255], [160, 160, 160, 255], white]), { maxColors: 2 });
  assert.equal(result.colors.length, 2);
  for (const [r, g, b] of rgb(result.data)) assert.ok(r === g && g === b);
});

test("raster dimension sniffing rejects SVG and reads PNG, JPEG and WebP headers", () => {
  const png = new Uint8Array(24);
  png.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
  png.set([73, 72, 68, 82], 12);
  png[19] = 3; png[23] = 4;
  assert.deepEqual(rasterDimensions(png), { width: 3, height: 4 });
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 7, 8, 0, 4, 0, 3]);
  assert.deepEqual(rasterDimensions(jpeg), { width: 3, height: 4 });
  const webp = new Uint8Array(30);
  webp.set(new TextEncoder().encode("RIFF"), 0);
  webp.set(new TextEncoder().encode("WEBPVP8X"), 8);
  webp[16] = 10; webp[24] = 2; webp[27] = 3;
  assert.deepEqual(rasterDimensions(webp), { width: 3, height: 4 });
  assert.throws(() => rasterDimensions(new TextEncoder().encode("<svg></svg>")), /PNG, JPEG, or WebP/);
  assert.throws(() => rasterDimensions(jpeg.slice(0, 8)), /valid/);
});

test("rejects malformed or oversized pixel buffers", () => {
  assert.throws(() => processImage({ width: 601, height: 1, data: new Uint8ClampedArray(2404) }, { maxColors: 2 }));
  assert.throws(() => processImage({ width: 2, height: 1, data: new Uint8ClampedArray(4) }, { maxColors: 2 }));
});
