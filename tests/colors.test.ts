import assert from "node:assert/strict";
import test from "node:test";
import { bambuColors, usedColors } from "../app/utils/colors.ts";

test("the preset palette contains at least twelve unique colors", () => {
  assert(bambuColors.length >= 12);
  assert.equal(new Set(bambuColors.map((item) => item.hex.toUpperCase())).size, bambuColors.length);
});

test("the base color counts once even when it is also used in the design", () => {
  assert.deepEqual(usedColors("#202020", ["#202020", "#dc2626", "#DC2626"]), ["#202020", "#DC2626"]);
});
