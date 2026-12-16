import { defaults, type CoasterParams } from "./types.ts";
import { validateParams } from "./validators.ts";
import { starDepthLimits } from "./geometry.ts";
import { isEditableDrawingShape } from "./drawingShape.ts";
import { isSoundTrackSettings } from "./soundTrack.ts";

export interface ProjectFile {
  version: 1;
  params: CoasterParams;
  colorLimit: number;
  canvas: unknown;
  backCanvas?: unknown;
}

const MAX_FILE = 12 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;
const MAX_OBJECTS = 500;
const MAX_DEPTH = 8;
const MAX_PATH_COMMANDS = 20000;
const hex = /^#[0-9a-f]{6}$/i;
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value) &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

function fail(): never {
  throw new Error("Invalid or unsupported project file.");
}

function keys(value: Record<string, unknown>, allowed: ReadonlySet<string>) {
  if (Object.keys(value).some((key) => !allowed.has(key))) fail();
}

const paramKeys = new Set([
  "shape", "diameter", "height", "cornerRadius", "extendBase", "totalThickness", "colorDepth", "layerHeight",
  "doubleSided", "mirrorImage", "supportColor", "coreColor", "polygonSides", "starPoints", "starDepth",
  "innerCornerRadius", "outerCornerRadius",
  "polygonEqualSides", "compensateRounding", "sameDesignBothSides", "sameDesignFlipHorizontal", "sameDesignFlipVertical",
]);
const polygonParamKeys = new Set(["polygonSides", "starPoints", "starDepth", "innerCornerRadius", "outerCornerRadius"]);
const newParamKeys = new Set(["polygonEqualSides", "compensateRounding", "sameDesignBothSides", "sameDesignFlipHorizontal", "sameDesignFlipVertical"]);
const previousParamKeys = new Set([...paramKeys].filter((key) => !polygonParamKeys.has(key) && !newParamKeys.has(key)));
const noCoreColorParamKeys = new Set([...previousParamKeys].filter((key) => key !== "coreColor"));
const legacyParamKeys = new Set([...previousParamKeys].filter((key) =>
  key !== "cornerRadius" && key !== "extendBase" && key !== "coreColor"));
const numeric = new Set([
  "left", "top", "width", "height", "strokeWidth", "strokeDashOffset", "strokeMiterLimit",
  "scaleX", "scaleY", "angle", "opacity", "skewX", "skewY", "rx", "ry", "radius",
  "startAngle", "endAngle", "x1", "x2", "y1", "y2", "fontSize", "lineHeight",
  "charSpacing", "minWidth", "cropX", "cropY", "pathStartOffset",
  "textDecorationThickness",
]);
const boolean = new Set([
  "flipX", "flipY", "visible", "strokeUniform", "counterClockwise", "underline",
  "overline", "linethrough", "splitByGrapheme", "imageSmoothing", "subTargetCheck",
  "interactive", "selectable", "evented", "throughColor", "importedImage",
  "positionLocked", "lockMovementX", "lockMovementY", "lockScalingX", "lockScalingY",
  "lockRotation", "lockSkewingX", "lockSkewingY",
]);
const enums: Record<string, readonly string[]> = {
  originX: ["left", "center", "right"], originY: ["top", "center", "bottom"],
  strokeLineCap: ["butt", "round", "square"],
  strokeLineJoin: ["round", "bevel", "miter"],
  fillRule: ["nonzero", "evenodd"], paintFirst: ["fill", "stroke"],
  globalCompositeOperation: ["source-over"],
  fontFamily: ["Arial", "Georgia", "monospace"],
  fontStyle: ["normal", "italic", "oblique"],
  textAlign: ["left", "center", "right", "justify", "justify-left", "justify-center", "justify-right"],
  direction: ["ltr", "rtl"], pathSide: ["left", "right"],
  pathAlign: ["baseline", "center", "ascender", "descender"],
};
const allowedTypes = new Set(["Rect", "Circle", "Line", "Path", "Group", "Text", "Textbox", "IText", "Image"]);
const objectKeys = new Set([
  "type", "version", ...numeric, ...boolean, ...Object.keys(enums),
  "fill", "stroke", "backgroundColor", "textBackgroundColor", "strokeDashArray",
  "shadow", "fontWeight", "text", "styles", "path", "objects", "src", "crossOrigin",
  "filters", "resizeFilter", "coasterPalette", "layoutManager", "editableText", "editableDrawingShape", "editableSpline", "positionLocked", "soundTrack",
]);

function validatePng(value: unknown) {
  if (typeof value !== "string" || value.length > MAX_IMAGE ||
      !value.startsWith("data:image/png;base64,") || (value.length - 22) % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(value.slice(22))) fail();
  try {
    const bytes = atob(value.slice(22, 66));
    if (bytes.length < 24 || bytes.slice(0, 8) !== "\x89PNG\r\n\x1a\n" ||
        bytes.slice(12, 16) !== "IHDR") fail();
    const uint = (offset: number) => (
      bytes.charCodeAt(offset) * 0x1000000 + bytes.charCodeAt(offset + 1) * 0x10000 +
      bytes.charCodeAt(offset + 2) * 0x100 + bytes.charCodeAt(offset + 3)
    );
    if (uint(8) !== 13 || uint(16) < 1 || uint(16) > 2048 || uint(20) < 1 || uint(20) > 2048) fail();
  } catch {
    fail();
  }
}

/** Validate before passing any project data to Fabric's asynchronous deserializer. */
export function validateProjectCanvas(canvas: unknown): unknown {
  if (!record(canvas)) fail();
  keys(canvas, new Set(["version", "objects"]));
  if (canvas.version !== undefined && (typeof canvas.version !== "string" || !/^\d+\.\d+\.\d+$/.test(canvas.version))) fail();
  if (!Array.isArray(canvas.objects)) fail();
  let count = 0;
  let commands = 0;
  const visit = (value: unknown, depth: number) => {
    if (!record(value) || depth > MAX_DEPTH || ++count > MAX_OBJECTS) fail();
    keys(value, objectKeys);
    if (typeof value.type !== "string" || !allowedTypes.has(value.type)) fail();
    if (value.version !== undefined && (typeof value.version !== "string" || !/^\d+\.\d+\.\d+$/.test(value.version))) fail();
    for (const [key, val] of Object.entries(value)) {
      if (numeric.has(key)) {
        if (typeof val !== "number" || !Number.isFinite(val) || Math.abs(val) > 100000) fail();
        if (["width", "height", "radius", "rx", "ry", "strokeWidth", "fontSize", "minWidth"].includes(key) && val < 0) fail();
        if (key === "opacity" && (val < 0 || val > 1)) fail();
      } else if (boolean.has(key)) {
        if (typeof val !== "boolean") fail();
      } else if (Object.hasOwn(enums, key)) {
        if (typeof val !== "string" || !enums[key].includes(val)) fail();
      } else if (["fill", "stroke", "backgroundColor", "textBackgroundColor"].includes(key)) {
        if (val !== null && val !== "" && val !== "rgb(0,0,0)" &&
            (typeof val !== "string" || !hex.test(val))) fail();
      }
    }
    if (value.strokeDashArray !== undefined && value.strokeDashArray !== null &&
        (!Array.isArray(value.strokeDashArray) || value.strokeDashArray.length > 32 ||
         value.strokeDashArray.some((n: unknown) => typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 10000))) fail();
    if (value.shadow != null || value.resizeFilter != null) fail();
    if (value.coasterPalette !== undefined &&
        (!Array.isArray(value.coasterPalette) || value.coasterPalette.length > 500 ||
         value.coasterPalette.some((color: unknown) => typeof color !== "string" || !hex.test(color)))) fail();
    if (value.editableText !== undefined) {
      const data = value.editableText;
      if (value.type !== "Group" || !record(data)) fail();
      const fields = ["textValue", "textSizeMm", "textFont", "wordArtStyle", "textSpacingMm",
        "textPathMode", "textPathPointCount", "textShadowEnabled", "textShadowColor",
        "textShadowOffsetMm", "color", "points", "mmPerPixel"];
      const circleFields = ["textCircleMode", "textCircleRadiusMm", "textCircleAngle", "textCircleClockwise"];
      keys(data, new Set([...fields, ...circleFields]));
      if (fields.some((field) => !(field in data)) ||
          (data.textCircleMode !== undefined && typeof data.textCircleMode !== "boolean") ||
          (data.textCircleClockwise !== undefined && typeof data.textCircleClockwise !== "boolean") ||
          (data.textCircleRadiusMm !== undefined && (typeof data.textCircleRadiusMm !== "number" || !Number.isFinite(data.textCircleRadiusMm) || data.textCircleRadiusMm < 2 || data.textCircleRadiusMm > 200)) ||
          (data.textCircleAngle !== undefined && (typeof data.textCircleAngle !== "number" || !Number.isFinite(data.textCircleAngle) || data.textCircleAngle < -360 || data.textCircleAngle > 360)) ||
          (data.textCircleMode === true && (data.textPathMode === true || data.textCircleRadiusMm === undefined || data.textCircleAngle === undefined || data.textCircleClockwise === undefined)) ||
          typeof data.textValue !== "string" || data.textValue.length > 200 ||
          !["Arial", "Georgia", "monospace"].includes(data.textFont as string) ||
          !["classic", "bold", "outline", "boldOutline", "italic", "boldItalic"].includes(data.wordArtStyle as string) ||
          typeof data.textPathMode !== "boolean" || typeof data.textShadowEnabled !== "boolean" ||
          ![3, 4, 5].includes(data.textPathPointCount as number) ||
          typeof data.color !== "string" || !hex.test(data.color) ||
          typeof data.textShadowColor !== "string" || !hex.test(data.textShadowColor) ||
          typeof data.textSizeMm !== "number" || data.textSizeMm < 2 || data.textSizeMm > 20 ||
          typeof data.textSpacingMm !== "number" || data.textSpacingMm < -2 || data.textSpacingMm > 10 ||
          typeof data.textShadowOffsetMm !== "number" || data.textShadowOffsetMm < 0 || data.textShadowOffsetMm > 5 ||
          typeof data.mmPerPixel !== "number" || data.mmPerPixel < 0.001 || data.mmPerPixel > 100 ||
          [data.textSizeMm, data.textSpacingMm, data.textShadowOffsetMm, data.mmPerPixel].some((n) => !Number.isFinite(n)) ||
          !Array.isArray(data.points) || data.points.length !== data.textPathPointCount ||
          data.points.some((point: unknown) => !Array.isArray(point) || point.length !== 2 ||
            point.some((n: unknown) => typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > 100000))) fail();
    }
    if (value.editableDrawingShape !== undefined &&
        (value.type !== "Path" || !isEditableDrawingShape(value.editableDrawingShape))) fail();
    if (value.editableSpline !== undefined) {
      const data = value.editableSpline;
      if (value.type !== "Path" || !record(data)) fail();
      keys(data, new Set(["points", "mmPerPixel"]));
      if (typeof data.mmPerPixel !== "number" || !Number.isFinite(data.mmPerPixel) ||
          data.mmPerPixel < 0.001 || data.mmPerPixel > 100 ||
          !Array.isArray(data.points) || data.points.length < 5 || data.points.length > 128 ||
          data.points.some((point: unknown) => !Array.isArray(point) || point.length !== 2 ||
            point.some((n: unknown) => typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > 100000))) fail();
    }
    if (value.soundTrack !== undefined &&
        (depth !== 1 || value.type !== "Group" || !isSoundTrackSettings(value.soundTrack))) fail();
    if (value.fontWeight !== undefined && value.fontWeight !== "normal" &&
        value.fontWeight !== "bold" && (typeof value.fontWeight !== "number" ||
          !Number.isFinite(value.fontWeight) || value.fontWeight < 100 || value.fontWeight > 900)) fail();
    if (value.text !== undefined && (typeof value.text !== "string" || value.text.length > 4096)) fail();
    if (value.styles !== undefined && !(Array.isArray(value.styles) && value.styles.length === 0) &&
        !(record(value.styles) && Object.keys(value.styles).length === 0)) fail();
    if (value.layoutManager !== undefined) {
      if (!record(value.layoutManager)) fail();
      keys(value.layoutManager, new Set(["type", "strategy"]));
      if (value.layoutManager.type !== "layoutManager" || value.layoutManager.strategy !== "fit-content") fail();
    }
    if (value.type === "Group") {
      if (!Array.isArray(value.objects)) fail();
      value.objects.forEach((child: unknown) => visit(child, depth + 1));
    } else if (value.objects !== undefined || value.layoutManager !== undefined) fail();
    if (value.type === "Image") {
      validatePng(value.src);
      if (value.crossOrigin !== undefined && value.crossOrigin !== null) fail();
      if (value.filters !== undefined && (!Array.isArray(value.filters) || value.filters.length !== 0)) fail();
    } else if (value.src !== undefined || value.crossOrigin !== undefined || value.filters !== undefined || value.resizeFilter !== undefined || value.throughColor !== undefined || value.importedImage !== undefined) fail();
    if (value.type === "Path") {
      if (!Array.isArray(value.path) || (commands += value.path.length) > MAX_PATH_COMMANDS) fail();
      for (const segment of value.path) {
        if (!Array.isArray(segment) || segment.length < 1 || segment.length > 8 ||
            typeof segment[0] !== "string" || !/^[MLCQZ]$/.test(segment[0]) ||
            segment.length !== ({ M: 3, L: 3, C: 7, Q: 5, Z: 1 } as Record<string, number>)[segment[0]] ||
            segment.slice(1).some((n: unknown) => typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > 100000)) fail();
      }
    } else if (value.path !== undefined && value.path !== null) fail();
  };
  canvas.objects.forEach((object: unknown) => visit(object, 1));
  return canvas;
}

export function parseProject(text: string): ProjectFile {
  if (typeof text !== "string" || text.length > MAX_FILE) fail();
  let value: unknown;
  try { value = JSON.parse(text); } catch { fail(); }
  if (!record(value)) fail();
  keys(value, new Set(["version", "params", "colorLimit", "canvas", "backCanvas"]));
  if (value.version !== 1 || !record(value.params)) fail();
  const rawParams = value.params;
  keys(rawParams, paramKeys);
  for (const key of newParamKeys) {
    if (rawParams[key] !== undefined && typeof rawParams[key] !== "boolean") fail();
  }
  for (const key of polygonParamKeys) {
    const field = rawParams[key];
    if (field !== undefined && (typeof field !== "number" || !Number.isFinite(field) || (key !== "starDepth" && field < 0) || Math.abs(field) > 10000)) fail();
  }
  for (const key of ["polygonSides", "starPoints"] as const) {
    const field = rawParams[key];
    if (field !== undefined && (typeof field !== "number" || !Number.isInteger(field) || field < 3 || field > 12)) fail();
  }
  const previousParams = Object.fromEntries(Object.entries(rawParams).filter(([key]) => !polygonParamKeys.has(key) && !newParamKeys.has(key)));
  const isLegacy = Object.keys(previousParams).length === legacyParamKeys.size &&
    Object.keys(previousParams).every((key) => legacyParamKeys.has(key));
  const missingCoreColor = !isLegacy && Object.keys(previousParams).length === noCoreColorParamKeys.size &&
    Object.keys(previousParams).every((key) => noCoreColorParamKeys.has(key));
  if ((!isLegacy && !missingCoreColor && Object.keys(previousParams).length !== previousParamKeys.size) ||
      typeof rawParams.shape !== "string" ||
      typeof rawParams.doubleSided !== "boolean" || typeof rawParams.mirrorImage !== "boolean" ||
      (!isLegacy && typeof rawParams.extendBase !== "boolean") ||
      typeof rawParams.supportColor !== "string" ||
      (!isLegacy && !missingCoreColor && typeof rawParams.coreColor !== "string") ||
      ["diameter", "height", "totalThickness", "colorDepth", "layerHeight"].some(
        (key) => typeof rawParams[key] !== "number" || !Number.isFinite(rawParams[key]) || Math.abs(rawParams[key] as number) > 10000,
      ) ||
      (!isLegacy && (typeof rawParams.cornerRadius !== "number" || !Number.isFinite(rawParams.cornerRadius) || Math.abs(rawParams.cornerRadius) > 10000))) fail();
  const params = {
    ...defaults,
    ...rawParams,
    polygonEqualSides: rawParams.polygonEqualSides ?? (rawParams.shape === "polygon" ? false : defaults.polygonEqualSides),
    compensateRounding: rawParams.compensateRounding ?? false,
    sameDesignBothSides: rawParams.sameDesignBothSides ?? false,
    sameDesignFlipHorizontal: rawParams.sameDesignFlipHorizontal ?? false,
    sameDesignFlipVertical: rawParams.sameDesignFlipVertical ?? false,
    cornerRadius: isLegacy
      ? rawParams.shape === "roundedRect" ? 0.15 * Math.min(rawParams.diameter as number, rawParams.height as number) : 0
      : rawParams.cornerRadius,
    extendBase: isLegacy ? false : rawParams.extendBase,
    coreColor: isLegacy || missingCoreColor ? rawParams.supportColor : rawParams.coreColor,
  } as unknown as CoasterParams;
  // Older projects allowed deeper stars; keep them loadable with a nondegenerate outline.
  if (params.shape === "star" && params.starDepth > starDepthLimits(params).max &&
      params.starDepth <= params.diameter * 0.45) {
    params.starDepth = starDepthLimits(params).max;
  }
  if (validateParams(params).errors.length || !Number.isInteger(value.colorLimit) ||
      (value.colorLimit as number) < 1 || (value.colorLimit as number) > 32) fail();
  validateProjectCanvas(value.canvas);
  if (Object.hasOwn(value, "backCanvas")) validateProjectCanvas(value.backCanvas);
  return { ...value, params } as unknown as ProjectFile;
}
