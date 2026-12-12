import assert from "node:assert/strict";
import test from "node:test";
import { Group, Path } from "fabric";
import { createStampObject, minimumStampSize, stampGraphics, stampIds } from "../app/utils/stamps.ts";
import { validateProjectCanvas } from "../app/utils/project.ts";

const fabric = { Group, Path };
const trackIds = ["dogPaw", "catPaw", "chickenPaw", "moosePaw"] as const;

test("animal tracks are individually designed and do not share a generic silhouette", () => {
  const paths = trackIds.map((id) => stampGraphics[id].layers[0].path);
  assert.equal(new Set(paths).size, trackIds.length);
  assert.deepEqual(trackIds.map((id) => stampGraphics[id].label), [
    "Dog paw", "Cat paw", "Chicken track", "Moose track",
  ]);
});

test("stamps use the standard printable minimum size", () => {
  assert.equal(minimumStampSize("heart", 40), 80);
  assert.equal(minimumStampSize("heart", 100), 32);
  assert.equal(minimumStampSize("heart", 0), 32);
});

test("stamp groups remain ordinary Fabric shapes in project JSON", () => {
  const objects = stampIds.map((id) =>
    createStampObject(fabric, id, "#123456", 100).toObject(),
  );
  const canvas = validateProjectCanvas({ version: "7.4.0", objects }) as { objects: unknown[] };
  assert.equal(canvas.objects.length, stampIds.length);
  assert.ok(canvas.objects.every((object) => (object as { type: string }).type === "Group"));
  const group = canvas.objects[0] as { objects: { type: string; fill: string }[] };
  assert.ok(group.objects.length > 0);
  assert.ok(group.objects.every((shape) => shape.type === "Path" && shape.fill === "#123456"));

  const savedGroup = structuredClone(group);
  savedGroup.objects = [structuredClone(group.objects[0]), structuredClone(group.objects[0])];
  savedGroup.objects[0].fill = "#ABCDEF";
  savedGroup.objects[1].fill = "#FEDCBA";
  const existingProjectCanvas = validateProjectCanvas({ objects: [savedGroup] }) as {
    objects: { objects: { fill: string }[] }[];
  };
  assert.deepEqual(existingProjectCanvas.objects[0].objects.slice(0, 2).map((shape) => shape.fill), [
    "#ABCDEF", "#FEDCBA",
  ]);
});
