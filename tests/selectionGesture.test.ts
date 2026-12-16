import { test } from "node:test";
import assert from "node:assert/strict";
import { createSelectionGesture } from "../app/utils/selectionGesture.ts";

test("selection changes during a pointer gesture update the controls only after release", () => {
  let updates = 0;
  const gesture = createSelectionGesture(() => updates++);
  assert.equal(gesture.defer(), false);
  gesture.begin();
  assert.equal(gesture.defer(), true);
  assert.equal(gesture.defer(), true);
  assert.equal(updates, 0);
  gesture.end();
  assert.equal(updates, 1);
  assert.equal(gesture.defer(), false);
  gesture.end();
  assert.equal(updates, 1);
});

test("a gesture without selection changes does not update controls", () => {
  let updates = 0;
  const gesture = createSelectionGesture(() => updates++);
  gesture.begin();
  gesture.end();
  assert.equal(updates, 0);
});
