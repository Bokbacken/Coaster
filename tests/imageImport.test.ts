import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { pasteRasterImage, readRasterImage } from "../app/utils/imageImport.ts";

function stubGlobal(t: TestContext, name: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, name, original);
    else Reflect.deleteProperty(globalThis, name);
  });
}

function png(width = 3, height = 4) {
  const bytes = new Uint8Array(24);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  bytes.set([73, 72, 68, 82], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width); view.setUint32(20, height);
  return new File([bytes], "clipboard.png", { type: "image/png" });
}

function paste(files: File[], editable = false) {
  let prevented = false;
  const event = {
    clipboardData: {
      items: files.map((file) => ({ kind: "file", type: file.type, getAsFile: () => file })),
      files,
    },
    target: { closest: () => editable ? {} : null },
    defaultPrevented: false,
    preventDefault: () => { prevented = true; },
  } as unknown as ClipboardEvent;
  return { event, prevented: () => prevented };
}

test("image paste consumes only supported raster clipboard files when active and enabled", () => {
  for (const type of ["image/png", "image/jpeg", "image/webp"]) {
    const file = new File(["raster"], "pasted", { type });
    const clipboard = paste([file]);
    let selected: File | undefined;
    assert.equal(pasteRasterImage(clipboard.event, true, false, (image) => { selected = image; }), true);
    assert.equal(selected, file);
    assert.equal(clipboard.prevented(), true);
  }
  for (const [active, disabled, editable] of [[false, false, false], [true, true, false], [true, false, true]]) {
    const clipboard = paste([png()], editable);
    assert.equal(pasteRasterImage(clipboard.event, active, disabled, () => assert.fail("Unexpected import")), false);
    assert.equal(clipboard.prevented(), false);
  }
});

test("text, HTML, URLs, SVG and previously handled paste are left untouched", () => {
  for (const type of ["text/plain", "text/html", "text/uri-list", "image/svg+xml"]) {
    const clipboard = paste([new File(["https://example.invalid/image.png"], "image", { type })]);
    assert.equal(pasteRasterImage(clipboard.event, true, false, () => assert.fail("Unexpected import")), false);
    assert.equal(clipboard.prevented(), false);
  }
  const clipboard = paste([png()]);
  Object.defineProperty(clipboard.event, "defaultPrevented", { value: true });
  assert.equal(pasteRasterImage(clipboard.event, true, false, () => assert.fail("Unexpected import")), false);
  assert.equal(pasteRasterImage({ ...clipboard.event, clipboardData: null }, true, false, () => assert.fail()), false);
});

test("clipboard file-list fallback is supported", () => {
  const clipboard = paste([png()]);
  Object.defineProperty(clipboard.event.clipboardData, "items", { value: [] });
  let imported = false;
  assert.equal(pasteRasterImage(clipboard.event, true, false, () => { imported = true; }), true);
  assert.equal(imported, true);
});

test("file and paste pipeline rejects invalid data and oversized sources before decoding", async (t) => {
  let decodes = 0;
  stubGlobal(t, "createImageBitmap", async () => { decodes++; throw new Error("Unexpected decode"); });
  for (const file of [
    new Blob([]), new Blob([new Uint8Array(10 * 1024 * 1024 + 1)]),
    new Blob(["<svg/>"], { type: "image/png" }), png(8193, 1), png(6000, 5000), png(0, 4),
  ]) await assert.rejects(readRasterImage(file));
  assert.equal(decodes, 0);
});

test("decoded dimensions are checked and bitmaps closed on rejection", async (t) => {
  let closes = 0;
  stubGlobal(t, "createImageBitmap", async () => ({
    width: 8193, height: 1, close: () => { closes++; },
  }));
  await assert.rejects(readRasterImage(png()), /Decoded image is too large/);
  assert.equal(closes, 1);
});

test("shared decoding pipeline resizes to 600 pixels and releases the bitmap", async (t) => {
  let closes = 0;
  const bitmap = { width: 1200, height: 600, close: () => { closes++; } };
  stubGlobal(t, "createImageBitmap", async () => bitmap);
  const context = {
    drawImage: (...args: unknown[]) => assert.deepEqual(args, [bitmap, 0, 0, 600, 300]),
    getImageData: () => ({ data: new Uint8ClampedArray(600 * 300 * 4) }),
  };
  const canvas = { width: 0, height: 0, getContext: () => context };
  stubGlobal(t, "document", { createElement: () => canvas });
  const result = await readRasterImage(png());
  assert.equal(result.width, 600);
  assert.equal(result.height, 300);
  assert.equal(result.data.length, 600 * 300 * 4);
  assert.equal(closes, 1);
});

test("canvas-read failures propagate and allocated bitmaps are closed", async (t) => {
  let closes = 0;
  stubGlobal(t, "createImageBitmap", async () => ({
    width: 3, height: 4, close: () => { closes++; },
  }));
  stubGlobal(t, "document", {
    createElement: () => ({
      getContext: () => ({
        drawImage: () => {},
        getImageData: () => { throw new Error("Unreadable pixels"); },
      }),
    }),
  });
  await assert.rejects(readRasterImage(png()), /Unreadable pixels/);
  assert.equal(closes, 1);
});
