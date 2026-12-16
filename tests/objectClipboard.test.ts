import { test } from "node:test";
import assert from "node:assert/strict";
import { ActiveSelection, Rect } from "fabric";
import { nextPasteOffset, serializeSelection } from "../app/utils/objectClipboard.ts";

test("copy preserves layer order and metadata, excluding editing helpers", () => {
  const first = new Rect({ left: 30, top: 40, width: 20, height: 20, fill: "red" });
  Object.assign(first, { coasterPalette: ["#FF0000"], throughColor: true, importedImage: true, positionLocked: true });
  const helper = new Rect({ width: 5, height: 5, excludeFromExport: true });
  const second = new Rect({ left: 80, top: 100, width: 10, height: 20, fill: "blue" });
  Object.assign(second, {
    editableText: { textValue: "example" },
    editableDrawingShape: { shape: "star" },
    editableSpline: { points: [[0, 0], [1, 1]], mmPerPixel: 0.2 },
  });
  const copied = serializeSelection([first, helper, second], [second, helper, first]);
  assert.equal(copied.length, 2);
  assert.deepEqual(JSON.parse(copied[0].json).coasterPalette, ["#FF0000"]);
  assert.equal(JSON.parse(copied[0].json).throughColor, true);
  assert.equal(JSON.parse(copied[0].json).importedImage, true);
  assert.equal(JSON.parse(copied[0].json).positionLocked, true);
  assert.equal(JSON.parse(copied[1].json).editableText.textValue, "example");
  assert.equal(JSON.parse(copied[1].json).editableDrawingShape.shape, "star");
  assert.deepEqual(JSON.parse(copied[1].json).editableSpline, { points: [[0, 0], [1, 1]], mmPerPixel: 0.2 });
});

test("copy captures scene transforms for a transformed multi-selection", () => {
  const first = new Rect({ left: 10, top: 20, width: 20, height: 20 });
  const second = new Rect({ left: 80, top: 50, width: 30, height: 10 });
  const selection = new ActiveSelection([first, second]);
  selection.set({ angle: 35, scaleX: 1.5, scaleY: 0.8 });
  const matrices = [first.calcTransformMatrix(), second.calcTransformMatrix()];
  const copied = serializeSelection([first, second], [first, second]);
  assert.deepEqual(copied.map((item) => item.matrix), matrices);
  assert.notDeepEqual(copied[0].matrix, first.calcOwnMatrix());
});

test("pasting to the other face preserves the copied position", () => {
  const clipboard = {
    objects: [],
    token: "clipboard",
    copiedFace: 0 as const,
    pastesByFace: [0, 0] as [number, number],
  };
  assert.equal(nextPasteOffset(clipboard, 1), 0);
  assert.equal(nextPasteOffset(clipboard, 1), 20);
  assert.equal(nextPasteOffset(clipboard, 0), 20);
  assert.equal(nextPasteOffset(clipboard, 0), 40);
});
