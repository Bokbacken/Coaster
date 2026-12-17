import assert from "node:assert/strict";
import test from "node:test";
import { defaults } from "../app/utils/types.ts";
import { validateParams } from "../app/utils/validators.ts";
import { starDepthLimits } from "../app/utils/geometry.ts";

test("defaults and the supported dimension boundaries are valid", () => {
  assert.equal(defaults.totalThickness, 1.6);
  for (const diameter of [10, 50, 100, 200]) {
    assert.deepEqual(validateParams({ ...defaults, diameter }).errors, []);
  }
  assert.deepEqual(validateParams({ ...defaults, shape: "roundedRect", diameter: 10, height: 10, cornerRadius: 0 }).errors, []);
  assert.deepEqual(validateParams({ ...defaults, shape: "polygon", polygonEqualSides: false, height: 10 }).errors, []);
});

test("depth must align with layers and leave a solid base", () => {
  assert.match(validateParams({ ...defaults, colorDepth: 0.3 }).errors.join(), /multiple/);
  assert.match(validateParams({ ...defaults, totalThickness: 1, colorDepth: 1 }).errors.join(), /base layer/);
  assert.match(validateParams({ ...defaults, colorDepth: 2 }).errors.join(), /0.2–1/);
});

test("double-sided design retains two layers of core including boundary tolerance", () => {
  assert.match(validateParams({ ...defaults, doubleSided: true, totalThickness: 1.4 }).errors.join(), /core/);
  assert.deepEqual(validateParams({ ...defaults, totalThickness: 1.6, doubleSided: true }).errors, []);
  assert.deepEqual(validateParams({ ...defaults, layerHeight: 0.1, doubleSided: true }).errors, []);
});

test("rejects out-of-range, non-finite, unsupported and unsafe parameters", () => {
  for (const diameter of [9, 201, NaN, Infinity]) {
    assert.ok(validateParams({ ...defaults, diameter }).errors.length > 0);
  }
  assert.ok(validateParams({ ...defaults, shape: "roundedRect", height: 9, cornerRadius: 0 }).errors.length > 0);
  assert.ok(validateParams({ ...defaults, shape: "polygon", polygonEqualSides: false, height: 9 }).errors.length > 0);
  assert.ok(validateParams({ ...defaults, totalThickness: 0 }).errors.length > 0);
  assert.ok(validateParams({ ...defaults, shape: "roundedRect", height: 0 }).errors.length > 0);
  assert.ok(validateParams({ ...defaults, layerHeight: 0.15 }).errors.length > 0);
  assert.ok(validateParams({ ...defaults, supportColor: '"><script>' }).errors.length > 0);
});

test("volume is strictly below 100 cubic centimetres", () => {
  assert.match(validateParams({ ...defaults, diameter: 200, totalThickness: 5 }).errors.join(), /100 cm³/);
  assert.match(validateParams({ ...defaults, shape: "roundedRect", diameter: 200, height: 200, totalThickness: 5 }).errors.join(), /100 cm³/);
  assert.deepEqual(validateParams({ ...defaults, shape: "roundedRect", diameter: 200, height: 100, totalThickness: 5 }).errors, []);
  assert.deepEqual(validateParams({ ...defaults, shape: "triangle", diameter: 200, totalThickness: 5 }).errors, []);
});

test("warns about a color layer thinner than one print layer", () => {
  assert.match(validateParams({ ...defaults, colorDepth: 0.1 }).warnings.join(), /thinner/);
});

test("validates corner radii and warns for double-sided irregular bases", () => {
  assert.deepEqual(validateParams({ ...defaults, shape: "triangle", doubleSided: true, totalThickness: 1.6 }).warnings
    .some((warning) => /irregular base/.test(warning)), true);
  assert.match(validateParams({ ...defaults, shape: "triangle", cornerRadius: 30 }).errors.join(), /Corner radius/);
  assert.match(validateParams({ ...defaults, shape: "roundedRect", cornerRadius: 51 }).errors.join(), /Corner radius/);
  assert.deepEqual(validateParams({ ...defaults, shape: "roundedRect", cornerRadius: 20 }).errors, []);
  assert.match(validateParams({ ...defaults, coreColor: "black" }).errors.join(), /core filament/);
});

test("irrelevant rectangle height cannot block other shapes", () => {
  for (const shape of ["circle", "triangle", "cloud"] as const) {
    assert.deepEqual(validateParams({ ...defaults, shape, height: NaN }).errors, []);
  }
  assert.ok(validateParams({ ...defaults, shape: "roundedRect", height: NaN }).errors.length > 0);
});

test("validates regular polygon and star geometry settings", () => {
  assert.deepEqual(validateParams({ ...defaults, shape: "polygon", polygonSides: 8, outerCornerRadius: 4 }).errors, []);
  assert.deepEqual(validateParams({
    ...defaults, shape: "star", starPoints: 7, starDepth: 20, innerCornerRadius: 3, outerCornerRadius: 2,
  }).errors, []);
  assert.ok(validateParams({ ...defaults, shape: "polygon", polygonSides: 2 }).errors.length > 0);
  assert.ok(validateParams({ ...defaults, shape: "star", starPoints: 13 }).errors.length > 0);
  const star = { ...defaults, shape: "star" as const };
  const { min, max } = starDepthLimits(star);
  for (const depth of [min, -1, 0, max]) assert.deepEqual(validateParams({ ...star, starDepth: depth }).errors, []);
  for (const depth of [min - 0.01, max + 0.01]) assert.ok(validateParams({ ...star, starDepth: depth }).errors.length);
  assert.ok(validateParams({ ...defaults, shape: "polygon", height: NaN }).errors.length > 0);
});
