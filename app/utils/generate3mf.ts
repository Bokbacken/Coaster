import JSZip from "jszip";
import type { ColorMesh, CoasterParams } from "./types";
import { assertValidParams } from "./geometry.ts";
import { validateParams } from "./validators.ts";
import type { ThreeMfProfile } from "./threeMfProfiles.ts";

const escapeXml = (value: string) => value.replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!);

/** Export one 3MF assembly whose components retain their individual filament assignments. */
export async function generateCoaster3MF(
  meshes: ColorMesh[], params: CoasterParams,
  options: { nozzleSize?: number; projectName?: string; profile?: ThreeMfProfile; includePrinterProfile?: boolean } = {},
): Promise<Blob> {
  assertValidParams(params, validateParams);
  const nozzleSize = options.nozzleSize ?? 0.4;
  if (![0.2, 0.4, 0.6, 0.8].includes(nozzleSize)) throw new Error("Choose a supported 0.2–0.8 mm nozzle size.");
  if (options.projectName !== undefined && typeof options.projectName !== "string") {
    throw new Error("Project name must be text.");
  }
  if (options.includePrinterProfile !== undefined && typeof options.includePrinterProfile !== "boolean") {
    throw new Error("Printer profile selection must be a boolean.");
  }
  const projectName = (options.projectName ?? "Coaster").trim()
    .replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 120) || "Coaster";
  if (!Array.isArray(meshes) || !meshes.length) throw new Error("At least one color mesh is required.");
  const seen = new Set<string>();
  for (const mesh of meshes) {
    if (!mesh || typeof mesh.color !== "string" || !/^#[0-9a-f]{6}$/i.test(mesh.color) ||
        !Array.isArray(mesh.vertices) || mesh.vertices.length < 9 || mesh.vertices.length % 3 !== 0 ||
        !mesh.vertices.every(Number.isFinite) || !Array.isArray(mesh.triangles) ||
        mesh.triangles.length < 3 || mesh.triangles.length % 3 !== 0 ||
        !mesh.triangles.every((index) => Number.isInteger(index) && index >= 0 && index < mesh.vertices.length / 3)) {
      throw new Error("Invalid color mesh.");
    }
    const color = mesh.color.toUpperCase();
    if (seen.has(color)) throw new Error("Each mesh must have a distinct color.");
    seen.add(color);
  }
  const assemblyId = meshes.length + 2;
  const materials = meshes.map(({ color }) =>
    `<base name="${escapeXml(color.toUpperCase())}" displaycolor="${color.toUpperCase()}"/>`).join("");
  const objects = meshes.map((mesh, i) => {
    const vertices: string[] = [], triangles: string[] = [];
    for (let j = 0; j < mesh.vertices.length; j += 3) {
      vertices.push(`<vertex x="${mesh.vertices[j]}" y="${mesh.vertices[j + 1]}" z="${mesh.vertices[j + 2]}"/>`);
    }
    for (let j = 0; j < mesh.triangles.length; j += 3) {
      triangles.push(`<triangle v1="${mesh.triangles[j]}" v2="${mesh.triangles[j + 1]}" v3="${mesh.triangles[j + 2]}"/>`);
    }
    return `<object id="${i + 2}" type="model" name="${escapeXml(mesh.color.toUpperCase())}" pid="1" pindex="${i}"><mesh><vertices>${vertices.join("")}</vertices><triangles>${triangles.join("")}</triangles></mesh></object>`;
  }).join("");
  const components = meshes.map((_, i) => `<component objectid="${i + 2}"/>`).join("");
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"><metadata name="Title">${escapeXml(projectName)}</metadata><metadata name="Application">BambuStudio-02.05.00.00</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><metadata name="Designer">Coaster Studio</metadata><resources><basematerials id="1">${materials}</basematerials>${objects}<object id="${assemblyId}" type="model" name="${escapeXml(projectName)}"><components>${components}</components></object></resources><build><item objectid="${assemblyId}"/></build></model>`;
  const parts = meshes.map((mesh, i) =>
    `<part id="${i + 2}" subtype="normal_part"><metadata key="name" value="${escapeXml(mesh.color.toUpperCase())}"/><metadata key="extruder" value="${i + 1}"/></part>`).join("");
  const modelSettings = `<?xml version="1.0" encoding="UTF-8"?><config><object id="${assemblyId}"><metadata key="name" value="${escapeXml(projectName)}"/>${parts}</object></config>`;
  const colors = meshes.map(({ color }) => color.toUpperCase());
  const includePrinterProfile = options.includePrinterProfile ?? true;
  const profile = includePrinterProfile ? options.profile : undefined;
  const slotCount = Math.max(12, colors.length);
  const settings = {
    name: "project_settings",
    ...(profile?.process.settings ?? {}),
    ...(profile?.filament.settings ?? {}),
    printer_model: profile?.machine.model ?? "Bambu Lab X1 Carbon",
    printer_settings_id: (profile?.machine.settingsId ?? `Bambu Lab X1 Carbon ${nozzleSize.toFixed(1)} nozzle`)
      .replace(/\b0\.[2468](?= nozzle$)/, nozzleSize.toFixed(1)),
    printer_variant: nozzleSize.toFixed(1),
    printer_technology: profile?.machine.technology ?? "FFF",
    curr_bed_type: profile?.machine.bedType ?? "Textured PEI Plate",
    nozzle_diameter: [nozzleSize.toFixed(1)],
    extruder_nozzle_diameter: [nozzleSize.toFixed(1)],
    default_print_profile: profile?.process.inherits ?? "0.20mm Standard @BBL X1C",
    print_settings_id: profile?.process.settingsId ?? "Coaster med text",
    default_filament_profile: profile?.filament.inherits ?? "Bambu PLA Basic @BBL X1C",
    filament_settings_id: Array(slotCount).fill(profile?.filament.settingsId ?? "Bambu PLA Basic @BBL X1C"),
    filament_ids: Array(slotCount).fill(profile?.filament.id ?? "GFA00"),
    filament_vendor: Array(slotCount).fill(profile?.filament.vendor ?? "Bambu Lab"),
    filament_type: Array(slotCount).fill(profile?.filament.type ?? "PLA"),
    filament_colour: [...colors, ...Array(slotCount - colors.length).fill("#FFFFFF")],
    extruder_colour: [...colors, ...Array(slotCount - colors.length).fill("#FFFFFF")],
    filament_names: Array(slotCount).fill(profile?.filament.settingsId ?? "Bambu PLA Basic @BBL X1C"),
    filament_self_index: Array.from({ length: slotCount }, (_, index) => [String(index + 1), String(index + 1)]).flat(),
    filament_extruder_variant: Array.from({ length: slotCount }, () => {
      const variants = profile?.filament.settings.filament_extruder_variant;
      return Array.isArray(variants) && variants.every((variant) => typeof variant === "string")
        ? [variants[0] ?? "Direct Drive Standard", variants[1] ?? variants[0] ?? "Direct Drive Standard"]
        : ["Direct Drive Standard", "Direct Drive High Flow"];
    }).flat(),
    additional_cooling_fan_speed: Array(slotCount).fill("0"),
    layer_height: String(params.layerHeight),
    initial_layer_print_height: String(params.layerHeight),
    ...(profile?.process.settings && Object.keys(profile.process.settings).length
      ? { different_settings_to_system: [Object.keys(profile.process.settings).join(";"), ...Array(11).fill("")] }
      : {}),
  };
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`);
  zip.file("3D/3dmodel.model", model);
  zip.file("Metadata/model_settings.config", modelSettings);
  if (includePrinterProfile) zip.file("Metadata/project_settings.config", JSON.stringify(settings));
  return zip.generateAsync({ type: "blob", mimeType: "model/3mf", compression: "DEFLATE" });
}
