import assert from "node:assert/strict";
import test from "node:test";
import { Circle, FabricObject, Group, Line, Path, Rect } from "fabric";
import { defaults } from "../app/utils/types.ts";
import { parseProject, validateProjectCanvas } from "../app/utils/project.ts";

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aX8AAAAASUVORK5CYII=";
const project = (canvas: unknown = { version: "7.4.0", objects: [] }) =>
  ({ version: 1, params: { ...defaults }, colorLimit: 32, canvas });
const parse = (value: unknown) => parseProject(JSON.stringify(value));

test("back canvas round trips independently and omitted legacy backs stay omitted", () => {
  const legacy = project();
  assert.equal(Object.hasOwn(parse(legacy), "backCanvas"), false);
  const backCanvas = { objects: [{ type: "Rect", width: 10, height: 20, fill: "#123456" }] };
  assert.deepEqual(parse({ ...legacy, backCanvas }).backCanvas, backCanvas);
  assert.deepEqual(parse({ ...legacy, backCanvas: { objects: [] } }).backCanvas, { objects: [] });
  assert.throws(() => parse({ ...legacy, backCanvas: { objects: [{ type: "Image", src: "https://example.com/image.png" }] } }));
  assert.throws(() => parse({ ...legacy, backCanvas: null }));
});

test("same-design flips are optional in old projects and round-trip", () => {
  const { sameDesignBothSides: _ignored, sameDesignFlipHorizontal: _ignoredHorizontal,
    sameDesignFlipVertical: _ignoredVertical, ...oldParams } = defaults;
  void _ignored; void _ignoredHorizontal; void _ignoredVertical;
  assert.equal(parse({ ...project(), params: oldParams }).params.sameDesignBothSides, false);
  assert.equal(parse({ ...project(), params: oldParams }).params.sameDesignFlipHorizontal, false);
  assert.equal(parse({ ...project(), params: oldParams }).params.sameDesignFlipVertical, false);
  assert.equal(parse(project()).params.sameDesignBothSides, false);
  const flipped = parse({ ...project(), params: { ...defaults, doubleSided: true, sameDesignBothSides: true,
    sameDesignFlipHorizontal: true, sameDesignFlipVertical: true } }).params;
  assert.equal(flipped.sameDesignBothSides, true);
  assert.equal(flipped.sameDesignFlipHorizontal, true);
  assert.equal(flipped.sameDesignFlipVertical, true);
  assert.throws(() => parse({ ...project(), params: { ...defaults, sameDesignBothSides: true } }));
});

test("round trips native shapes, groups, paths, text and flattened PNG palettes", () => {
  const native = ([
    new Rect({ width: 10, height: 20, fill: "#123456" }),
    new Circle({ radius: 5, fill: "#123456" }),
    new Line([1, 2, 3, 4], { stroke: "#123456" }),
    new Path("M 0 0 L 1 1 Z", { fill: "#123456" }),
    new Group([new Rect({ width: 1, height: 1 })]),
  ] as FabricObject[]).map((object) => object.toObject());
  const input = project({ version: "7.4.0", objects: [
    ...native, { type: "Textbox", text: "Editable", fontFamily: "Arial", styles: [] },
    { type: "Image", src: png, filters: [], crossOrigin: null, coasterPalette: ["#123456"] },
  ] });
  assert.deepEqual(parse(input), input);
});

test("through-color is an optional boolean on imported images only", () => {
  for (const throughColor of [true, false, undefined]) {
    const input = project({ objects: [{ type: "Image", src: png, coasterPalette: ["#123456"], throughColor }] });
    assert.deepEqual(parse(input), JSON.parse(JSON.stringify(input)));
  }
  for (const throughColor of ["true", 1, null]) {
    assert.throws(() => parse(project({ objects: [{ type: "Image", src: png, throughColor }] })));
  }
  assert.throws(() => parse(project({ objects: [{ type: "Rect", throughColor: true }] })));
});

test("position locks round-trip on objects and reject non-boolean values", () => {
  const locked = { type: "Rect", width: 10, height: 10, positionLocked: true,
    lockMovementX: true, lockMovementY: true, lockScalingX: true, lockScalingY: true,
    lockRotation: true, lockSkewingX: true, lockSkewingY: true };
  assert.deepEqual((parse(project({ objects: [locked] })) as { canvas: { objects: unknown[] } }).canvas.objects[0], locked);
  assert.deepEqual((parse(project({ objects: [{ type: "Rect", width: 10, height: 10 }] })) as { canvas: { objects: unknown[] } }).canvas.objects[0],
    { type: "Rect", width: 10, height: 10 });
  assert.throws(() => validateProjectCanvas({ objects: [{ ...locked, positionLocked: "yes" }] }));
  assert.throws(() => validateProjectCanvas({ objects: [{ ...locked, lockMovementX: 1 }] }));
});

test("sound-track settings round-trip on groups and reject unsafe dimensions", () => {
  const soundTrack = {
    version: 1, widthMm: 7.5, ridgeHeightMm: 0.6, color: "#123456",
    notes: [{ name: "F4", lengthMm: 12, spacingMm: 0.45 }],
  };
  const group = { type: "Group", objects: [], soundTrack };
  assert.deepEqual(validateProjectCanvas({ objects: [group] }), { objects: [group] });
  for (const invalid of [
    { ...soundTrack, widthMm: 0 },
    { ...soundTrack, ridgeHeightMm: 2 },
    { ...soundTrack, notes: [{ name: "F4", lengthMm: -1, spacingMm: 0.45 }] },
    { ...soundTrack, notes: [{ name: "F4", lengthMm: 201, spacingMm: 0.45 }] },
    { ...soundTrack, extra: true },
  ]) {
    assert.throws(() => validateProjectCanvas({ objects: [{ ...group, soundTrack: invalid }] }));
  }
  assert.throws(() => validateProjectCanvas({ objects: [{ type: "Rect", soundTrack }] }));
});

test("import marker round trips and is restricted to boolean image metadata", () => {
  const input = project({ objects: [{ type: "Image", src: png, importedImage: true, throughColor: false, coasterPalette: ["#123456"] }] });
  assert.deepEqual(parse(input), input);
  assert.throws(() => parse(project({ objects: [{ type: "Image", src: png, importedImage: "true" }] })));
  assert.throws(() => parse(project({ objects: [{ type: "Rect", importedImage: true }] })));
});

test("validates bounded editable text metadata without affecting legacy groups", () => {
  const editableText = {
    textValue: "Hello", textSizeMm: 5, textFont: "Arial", wordArtStyle: "boldItalic",
    textSpacingMm: 1, textPathMode: true, textPathPointCount: 3,
    textShadowEnabled: true, textShadowColor: "#123456", textShadowOffsetMm: 1,
    color: "#FFFFFF", points: [[0, 0], [10, -5], [20, 0]], mmPerPixel: 0.2,
  };
  const canvas = { objects: [{ type: "Group", objects: [], editableText }] };
  assert.deepEqual(validateProjectCanvas(canvas), canvas);
  const circle = { ...editableText, textPathMode: false, textCircleMode: true, textCircleRadiusMm: 25, textCircleAngle: -90, textCircleClockwise: true };
  const circleCanvas = { objects: [{ type: "Group", objects: [], editableText: circle }] };
  assert.deepEqual(parse({ ...project(circleCanvas), backCanvas: circleCanvas }).backCanvas, circleCanvas);
  for (const bad of [{ textCircleRadiusMm: 0 }, { textCircleAngle: Infinity }, { textCircleClockwise: "yes" }, { textPathMode: true }, { textCircleRadiusMm: undefined }]) {
    assert.throws(() => validateProjectCanvas({ objects: [{ type: "Group", objects: [], editableText: { ...circle, ...bad } }] }));
  }
  for (const bad of [
    { points: [[0, 0]] }, { points: [[0, 0], [10, Infinity], [20, 0]] },
    { textSpacingMm: -3 }, { textValue: "x".repeat(201) }, { color: "red" },
    { textShadowOffsetMm: 6 }, { mmPerPixel: 0 }, { unexpected: true },
  ]) {
    assert.throws(() => validateProjectCanvas({ objects: [{ type: "Group", objects: [], editableText: { ...editableText, ...bad } }] }));
  }
  assert.throws(() => validateProjectCanvas({ objects: [{ type: "Rect", editableText }] }));
});

test("editable polygon and star metadata round trips and rejects invalid geometry", () => {
  const editableDrawingShape = {
    shape: "star", polygonSides: 6, polygonEqualSides: true, compensateRounding: false,
    starPoints: 5, starDepth: 3, innerCornerRadius: 1, outerCornerRadius: 2,
    width: 120, height: 100, mmPerPixel: 0.2,
  };
  const path = { type: "Path", path: [["M", 0, 0], ["L", 10, 10], ["Z"]], editableDrawingShape };
  const input = project({ objects: [path, { type: "Path", path: [["M", 0, 0]] }] });
  assert.deepEqual(parse(input), input);
  for (const bad of [
    { starPoints: 2 }, { starDepth: 1000 }, { innerCornerRadius: -1 }, { mmPerPixel: 0 },
    { width: 0, height: 0 }, { width: 801 }, { shape: "circle" }, { extra: true },
  ]) assert.throws(() => validateProjectCanvas({ objects: [{ ...path, editableDrawingShape: { ...editableDrawingShape, ...bad } }] }));
  assert.throws(() => validateProjectCanvas({ objects: [{ type: "Rect", editableDrawingShape }] }));
});

test("editable spline metadata round trips and rejects invalid paths or control points", () => {
  const editableSpline = {
    points: [[0, 0], [10, 5], [20, 0], [30, -5], [40, 0]],
    mmPerPixel: 0.2,
  };
  const path = { type: "Path", path: [["M", 0, 0], ["L", 10, 10]], editableSpline };
  assert.deepEqual(validateProjectCanvas({ objects: [path] }), { objects: [path] });
  for (const bad of [
    { points: [[0, 0]] },
    { points: [[0, 0], [10, 5], [20, 0], [30, -5], [Infinity, 0]] },
    { mmPerPixel: 0 },
    { extra: true },
  ]) {
    assert.throws(() => validateProjectCanvas({ objects: [{ ...path, editableSpline: { ...editableSpline, ...bad } }] }));
  }
  assert.throws(() => validateProjectCanvas({ objects: [{ type: "Rect", editableSpline }] }));
});

test("rejects remote, nested, non-PNG and oversized image data", () => {
  for (const src of ["https://example.com/image.png", "data:image/svg+xml;base64,PHN2Zz4=", png.replace("AAAAEAAAAB", "AAAJAAAAAA")]) {
    assert.throws(() => parse(project({ objects: [{ type: "Group", objects: [{ type: "Image", src }] }] })));
  }
  assert.throws(() => parse(project({ objects: [{ type: "Rect", fill: { type: "pattern", source: "https://example.com" } }] })));
  assert.throws(() => parse(project({ objects: [{ type: "Rect", clipPath: { type: "Image", src: png } }] })));
  assert.throws(() => parse(project({ objects: [{ type: "Image", src: png, filters: [{ type: "BlendImage", image: { src: png } }] }] })));
});

test("rejects invalid parameters, versions, limits and unknown properties", () => {
  for (const input of [
    { ...project(), version: 2 },
    { ...project(), colorLimit: 0 },
    { ...project(), colorLimit: 33 },
    { ...project(), params: { ...defaults, height: null } },
    { ...project(), params: { ...defaults, diameter: 9 } },
    { ...project(), params: { ...defaults, doubleSided: "false" } },
    project({ objects: [{ type: "Triangle" }] }),
    project({ objects: [{ type: "Rect", __proto__: null, custom: "bad" }] }),
    project({ objects: [], backgroundImage: { type: "Image", src: png } }),
  ]) assert.throws(() => parse(input));
  assert.throws(() => parseProject('{"version":1,"__proto__":{} }'));
});

test("loads legacy parameters with the previous rectangle radius and clipped artwork behavior", () => {
  const { cornerRadius: _cornerRadius, extendBase: _extendBase, coreColor: _coreColor, ...legacyDefaults } = defaults;
  void _cornerRadius;
  void _extendBase;
  void _coreColor;
  const loaded = parse({ ...project(), params: { ...legacyDefaults, shape: "roundedRect", diameter: 100, height: 80, totalThickness: 1.5 } });
  assert.equal(loaded.params.cornerRadius, 12);
  assert.equal(loaded.params.extendBase, false);
  assert.equal(loaded.params.coreColor, defaults.supportColor);
  assert.equal(loaded.params.totalThickness, 1.5);
  const withoutCore = { ...defaults } as Partial<typeof defaults>;
  delete withoutCore.coreColor;
  const intermediate = parse({ ...project(), params: withoutCore });
  assert.equal(intermediate.params.coreColor, defaults.supportColor);
});

test("migrates projects saved before polygon settings and accepts new parametric shapes", () => {
  const { polygonSides: _polygonSides, starPoints: _starPoints, starDepth: _starDepth,
    innerCornerRadius: _innerCornerRadius, outerCornerRadius: _outerCornerRadius, ...previousParams } = defaults;
  void _polygonSides; void _starPoints; void _starDepth; void _innerCornerRadius; void _outerCornerRadius;
  const old = parse({ ...project(), params: previousParams });
  assert.equal(old.params.polygonSides, defaults.polygonSides);
  assert.equal(old.params.innerCornerRadius, defaults.innerCornerRadius);

  const polygon = parse(project());
  polygon.params.shape = "polygon";
  polygon.params.polygonSides = 8;
  assert.equal(parse(polygon).params.polygonSides, 8);
  const star = parse(project());
  star.params.shape = "star";
  star.params.starPoints = 7;
  star.params.starDepth = 24;
  star.params.innerCornerRadius = 2;
  star.params.outerCornerRadius = 1;
  assert.equal(parse(star).params.starPoints, 7);
  star.params.starDepth = -1;
  assert.equal(parse(star).params.starDepth, -1);
  star.params.starPoints = 3;
  star.params.starDepth = 30;
  assert(parse(star).params.starDepth < 25);
});

test("persists polygon lock and compensation and preserves older outlines", () => {
  for (const shape of ["polygon", "star"] as const) for (const polygonEqualSides of [false, true]) for (const compensateRounding of [false, true]) {
    const input = project();
    Object.assign(input.params, { shape, polygonEqualSides, compensateRounding, polygonSides: 3, outerCornerRadius: 4 });
    assert.deepEqual(parse(input).params, input.params);
  }
  const legacy = project();
  Object.assign(legacy.params, { shape: "polygon", polygonSides: 4, diameter: 100, height: 80 });
  const old = legacy.params as Partial<typeof defaults>;
  delete old.polygonEqualSides;
  delete old.compensateRounding;
  const loaded = parse(legacy);
  assert.equal(loaded.params.polygonEqualSides, false);
  assert.equal(loaded.params.compensateRounding, false);
  assert.equal(loaded.params.height, 80);
  for (const key of ["polygonEqualSides", "compensateRounding"]) {
    assert.throws(() => parse({ ...project(), params: { ...defaults, [key]: "true" } }));
  }
});

test("rejects excessive size, object count, depth and paths", () => {
  assert.throws(() => parseProject(" ".repeat(12 * 1024 * 1024 + 1)));
  assert.throws(() => validateProjectCanvas({ objects: Array.from({ length: 501 }, () => ({ type: "Rect" })) }));
  let node: unknown = { type: "Rect" };
  for (let i = 0; i < 9; i++) node = { type: "Group", objects: [node] };
  assert.throws(() => validateProjectCanvas({ objects: [node] }));
  assert.throws(() => validateProjectCanvas({ objects: [{ type: "Path", path: Array(20001).fill(["M", 0, 0]) }] }));
});
