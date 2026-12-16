import type { CoasterParams } from "./types";
import { footprintArea, polygonHeight, starDepthLimits } from "./geometry.ts";

export function validateParams(params: CoasterParams): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { diameter, height, totalThickness, colorDepth, layerHeight } = params;
  const dimensions = [diameter, totalThickness, colorDepth, layerHeight];
  if (typeof params.extendBase !== "boolean") errors.push("Choose whether artwork extends the base.");
  if (typeof params.polygonEqualSides !== "boolean" || typeof params.compensateRounding !== "boolean") errors.push("Choose valid polygon and rounding options.");
  if (typeof params.doubleSided !== "boolean" || typeof params.sameDesignBothSides !== "boolean" ||
      typeof params.sameDesignFlipHorizontal !== "boolean" || typeof params.sameDesignFlipVertical !== "boolean" ||
      typeof params.mirrorImage !== "boolean") errors.push("Choose valid printing-side options.");
  if (params.sameDesignBothSides && !params.doubleSided) errors.push("Matching front and back artwork requires double-sided printing.");
  if (params.shape === "roundedRect") dimensions.push(height, params.cornerRadius);
  if (params.shape === "polygon") dimensions.push(height);
  if (params.shape === "triangle") dimensions.push(params.cornerRadius);
  if (params.shape === "polygon") dimensions.push(params.outerCornerRadius);
  if (params.shape === "star") dimensions.push(params.starDepth, params.innerCornerRadius, params.outerCornerRadius);
  if (!dimensions.every(Number.isFinite)) {
    return { errors: ["Enter a valid number in every dimension field."], warnings };
  }
  if (!["circle", "triangle", "roundedRect", "cloud", "polygon", "star"].includes(params.shape)) errors.push("Choose a supported shape.");
  if (diameter < 10 || diameter > 200) errors.push("Width / diameter must be 10–200 mm.");
  if (params.shape === "roundedRect" && (height < 10 || height > 200)) errors.push("Height must be 10–200 mm.");
  if (params.shape === "polygon" && !params.polygonEqualSides && (polygonHeight(params) < 10 || polygonHeight(params) > 250)) errors.push("Polygon height must be 10–250 mm.");
  if ((params.shape === "triangle" || params.shape === "roundedRect") && (params.cornerRadius < 0 ||
      (params.shape === "roundedRect" && params.cornerRadius > Math.min(diameter, height) / 2) ||
      (params.shape === "triangle" && params.cornerRadius > diameter * Math.sqrt(3) / 6))) {
    errors.push("Corner radius is too large for this shape.");
  }
  if (params.shape === "polygon" &&
      (!Number.isInteger(params.polygonSides) || params.polygonSides < 3 || params.polygonSides > 12 ||
       params.outerCornerRadius < 0 || params.outerCornerRadius > Math.min(diameter, params.polygonEqualSides ? polygonHeight({ ...params, outerCornerRadius: 0, compensateRounding: false }) : height) / 4)) {
    errors.push("Polygons need 3–12 sides and a corner radius no larger than one quarter of their smaller dimension.");
  }
  const starLimits = starDepthLimits(params);
  if (params.shape === "star" &&
      (!Number.isInteger(params.starPoints) || params.starPoints < 3 || params.starPoints > 12 ||
       params.starDepth < starLimits.min - 1e-9 || params.starDepth > starLimits.max + 1e-9 ||
       params.innerCornerRadius < 0 || params.innerCornerRadius > diameter / 4 ||
       params.outerCornerRadius < 0 || params.outerCornerRadius > diameter / 4)) {
    errors.push(`Stars need 3–12 points, a depth from ${starLimits.min.toFixed(2)} to ${starLimits.max.toFixed(2)} mm, and corner radii no larger than one quarter of their width.`);
  }
  if (totalThickness < 1 || totalThickness > 5) errors.push("Thickness must be 1–5 mm.");
  if (colorDepth < 0.2 || colorDepth > 1) errors.push("Color depth must be 0.2–1 mm.");
  if (![0.1, 0.2].includes(layerHeight)) errors.push("Choose a 0.1 or 0.2 mm layer height.");
  if (Math.abs(colorDepth / layerHeight - Math.round(colorDepth / layerHeight)) > 1e-6) {
    errors.push("Color depth must be a multiple of layer height.");
  }
  if (colorDepth < layerHeight) warnings.push("Color depth is thinner than one layer.");
  if (params.doubleSided) {
    if (params.shape !== "circle") warnings.push("Double-sided artwork on an irregular base is mirrored independently of the base outline.");
    if (colorDepth > (totalThickness - 2 * layerHeight) / 2 + 1e-6) {
      errors.push("Double-sided color leaves too little core: keep at least two base layers.");
    }
  } else if (colorDepth > totalThickness - layerHeight + 1e-6) {
    errors.push("Color depth must leave at least one base layer.");
  }
  if (footprintArea(params) * totalThickness / 1000 >= 100) errors.push("Coaster volume must be below 100 cm³.");
  if (!/^#[0-9a-f]{6}$/i.test(params.supportColor)) errors.push("Choose a valid base color.");
  if (!/^#[0-9a-f]{6}$/i.test(params.coreColor)) errors.push("Choose a valid core filament color.");
  return { errors, warnings };
}
