import type { CoasterParams } from "./types";

export function validateParams(params: CoasterParams): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const { diameter, height, totalThickness, colorDepth, layerHeight } = params;
  if (![diameter, height, totalThickness, colorDepth, layerHeight].every(Number.isFinite)) {
    return { errors: ["Enter a valid number in every dimension field."], warnings };
  }
  if (!["circle", "triangle", "roundedRect", "cloud"].includes(params.shape)) errors.push("Choose a supported shape.");
  if (diameter < 50 || diameter > 200) errors.push("Width / diameter must be 50–200 mm.");
  if (height < 50 || height > 200) errors.push("Height must be 50–200 mm.");
  if (totalThickness < 1 || totalThickness > 5) errors.push("Thickness must be 1–5 mm.");
  if (colorDepth < 0.2 || colorDepth > 1) errors.push("Color depth must be 0.2–1 mm.");
  if (![0.1, 0.2].includes(layerHeight)) errors.push("Choose a 0.1 or 0.2 mm layer height.");
  if (Math.abs(colorDepth / layerHeight - Math.round(colorDepth / layerHeight)) > 1e-6) {
    errors.push("Color depth must be a multiple of layer height.");
  }
  if (colorDepth < layerHeight) warnings.push("Color depth is thinner than one layer.");
  if (params.doubleSided) {
    if (colorDepth > (totalThickness - 2 * layerHeight) / 2 + 1e-6) {
      errors.push("Double-sided color leaves too little core: keep at least two base layers.");
    }
  } else if (colorDepth > totalThickness - layerHeight + 1e-6) {
    errors.push("Color depth must leave at least one base layer.");
  }
  const area = params.shape === "circle" ? Math.PI * (diameter / 2) ** 2
    : params.shape === "triangle" ? Math.sqrt(3) / 4 * diameter ** 2
    : params.shape === "roundedRect" ? diameter * height - (4 - Math.PI) * (Math.min(diameter, height) * 0.15) ** 2
    : diameter ** 2;
  if (area * totalThickness / 1000 >= 100) errors.push("Coaster volume must be below 100 cm³.");
  if (!/^#[0-9a-f]{6}$/i.test(params.supportColor)) errors.push("Choose a valid base color.");
  return { errors, warnings };
}
