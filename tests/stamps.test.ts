import assert from "node:assert/strict";
import test from "node:test";
import { Group, Path } from "fabric";
import { createStampObject, clipartIds, minimumStampSize, stampGraphics, stampIds } from "../app/utils/stamps.ts";
import type { Stamp } from "../app/utils/types.ts";
import { validateProjectCanvas } from "../app/utils/project.ts";

const fabric = { Group, Path };
const trackIds = ["dogPaw", "catPaw", "rabbitPaw", "moosePaw"] as const;

test("animal tracks are individually designed and do not share a generic silhouette", () => {
  const paths = trackIds.map((id) => stampGraphics[id].layers[0].path);
  assert.equal(new Set(paths).size, trackIds.length);
  assert.deepEqual(trackIds.map((id) => stampGraphics[id].label), [
    "Dog paw", "Cat paw", "Rabbit paw", "Moose track",
  ]);
});

test("available clipart is limited to fish and bird, with printable grouped color layers", () => {
  assert.deepEqual(clipartIds, ["fish", "bird"]);
  assert.equal(minimumStampSize("fish", 40), 200);
  assert.equal(minimumStampSize("fish", 100), 100);
  for (const id of clipartIds) {
    const graphic = stampGraphics[id];
    assert.equal(graphic.category, "clipart");
    assert.ok(graphic.layers.length >= 3, `${id} should have several color layers`);
    assert.ok(new Set(graphic.layers.map((layer) => layer.color)).size >= 3, `${id} should use multiple filament colors`);
    const object = createStampObject(fabric, id, "#123456", 20, 40) as InstanceType<typeof Group>;
    assert.ok(Math.max(object.getScaledWidth(), object.getScaledHeight()) >= 199.9, `${id} should stay large enough for small details to print`);
    assert.ok(object.getObjects().every((layer) => layer instanceof Path));
  }
});

test("stamp and clipart groups survive project validation with their separate color layers", () => {
  const objects = [...stampIds, ...clipartIds].map((id) =>
    createStampObject(fabric, id as Stamp, "#123456", 100).toObject(),
  );
  const canvas = validateProjectCanvas({ version: "7.4.0", objects }) as { objects: unknown[] };
  assert.equal(canvas.objects.length, stampIds.length + clipartIds.length);
  const clipart = canvas.objects.slice(stampIds.length) as { objects: { fill: string }[] }[];
  for (const animal of clipart) {
    assert.ok(new Set(animal.objects.map((layer) => layer.fill)).size >= 3);
  }
});
