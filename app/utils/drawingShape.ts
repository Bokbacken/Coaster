import { drawingShapePoints } from "./geometry.ts";
import type { DrawingShapeSettings } from "./types.ts";

export type EditableDrawingShape = Omit<DrawingShapeSettings, "filled"> & {
  filled?: boolean;
  width: number;
  height: number;
  mmPerPixel: number;
};

const fields = ["shape", "polygonSides", "polygonEqualSides", "compensateRounding",
  "starPoints", "starDepth", "innerCornerRadius", "outerCornerRadius", "width", "height", "mmPerPixel"];
const fieldsWithFill = [...fields, "filled"];

export function isEditableDrawingShape(value: unknown): value is EditableDrawingShape {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) return false;
  const data = value as Record<string, unknown>;
  if (![fields.length, fieldsWithFill.length].includes(Object.keys(data).length) ||
      Object.keys(data).some((key) => !fieldsWithFill.includes(key)) ||
      !["polygon", "star"].includes(data.shape as string) ||
      typeof data.polygonEqualSides !== "boolean" || typeof data.compensateRounding !== "boolean" ||
      (data.filled !== undefined && typeof data.filled !== "boolean")) return false;
  for (const key of ["polygonSides", "starPoints"]) {
    if (typeof data[key] !== "number" || !Number.isInteger(data[key]) || data[key] < 3 || data[key] > 12) return false;
  }
  for (const key of ["starDepth", "innerCornerRadius", "outerCornerRadius", "width", "height", "mmPerPixel"]) {
    if (typeof data[key] !== "number" || !Number.isFinite(data[key]) || Math.abs(data[key]) > 10000) return false;
  }
  const shape = data as EditableDrawingShape;
  return shape.width >= 0 && shape.height >= 0 && shape.width <= 800 && shape.height <= 800 &&
    shape.mmPerPixel >= 0.001 && shape.mmPerPixel <= 100 &&
    shape.innerCornerRadius >= 0 && shape.outerCornerRadius >= 0 &&
    drawingShapePoints({ ...shape, filled: shape.filled ?? true }, [0, 0], [shape.width, shape.height], shape.mmPerPixel).length > 2;
}

export function drawingShapeSettings(data: EditableDrawingShape): DrawingShapeSettings {
  const { width: _width, height: _height, mmPerPixel: _mmPerPixel, ...settings } = data;
  void _width; void _height; void _mmPerPixel;
  return { ...settings, filled: data.filled ?? true };
}
