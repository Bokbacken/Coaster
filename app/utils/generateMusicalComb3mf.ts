import JSZip from "jszip";
import type { ColorMesh } from "./types";

const escapeXml = (value: string) => value.replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!);

export async function generateMusicalComb3MF(
  meshes: ColorMesh[],
  title = "Musical comb test",
  placements: [number, number, number][] = [],
): Promise<Blob> {
  if (!Array.isArray(meshes) || meshes.length < 1 || meshes.length > 10) throw new Error("Choose between 1 and 10 model parts.");
  for (const mesh of meshes) {
    if (!mesh || !/^#[0-9a-f]{6}$/i.test(mesh.color) ||
        !Array.isArray(mesh.vertices) || mesh.vertices.length < 9 || mesh.vertices.length % 3 !== 0 ||
        !mesh.vertices.every(Number.isFinite) || !Array.isArray(mesh.triangles) ||
        mesh.triangles.length < 3 || mesh.triangles.length % 3 !== 0 ||
        !mesh.triangles.every((index) => Number.isInteger(index) && index >= 0 && index < mesh.vertices.length / 3)) {
      throw new Error("Invalid musical-comb mesh.");
    }
  }
  if (placements.length && (placements.length !== meshes.length || placements.some((placement) =>
    !Array.isArray(placement) || placement.length !== 3 || !placement.every(Number.isFinite)))) {
    throw new Error("Invalid model-part placement.");
  }
  if (typeof title !== "string" || !title.trim()) throw new Error("Enter a model name.");
  const name = title.trim().slice(0, 120);
  const materials = meshes.map(({ color }) => `<base name="${color.toUpperCase()}" displaycolor="${color.toUpperCase()}"/>`).join("");
  const objects = meshes.map((mesh, index) => {
    const vertices: string[] = [];
    const triangles: string[] = [];
    for (let vertex = 0; vertex < mesh.vertices.length; vertex += 3) {
      vertices.push(`<vertex x="${mesh.vertices[vertex]}" y="${mesh.vertices[vertex + 1]}" z="${mesh.vertices[vertex + 2]}"/>`);
    }
    for (let triangle = 0; triangle < mesh.triangles.length; triangle += 3) {
      triangles.push(`<triangle v1="${mesh.triangles[triangle]}" v2="${mesh.triangles[triangle + 1]}" v3="${mesh.triangles[triangle + 2]}"/>`);
    }
    return `<object id="${index + 2}" type="model" name="${escapeXml(index === 0 ? name : `${name} - Pick`)}" pid="1" pindex="${index}"><mesh><vertices>${vertices.join("")}</vertices><triangles>${triangles.join("")}</triangles></mesh></object>`;
  }).join("");
  const buildItems = meshes.map((_, index) => {
    const [x, y, z] = placements[index] ?? [0, 0, 0];
    const transform = x || y || z ? ` transform="1 0 0 0 1 0 0 0 1 ${x} ${y} ${z}"` : "";
    return `<item objectid="${index + 2}"${transform}/>`;
  }).join("");
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${escapeXml(name)}</metadata><metadata name="Application">Coaster Studio</metadata><resources><basematerials id="1">${materials}</basematerials>${objects}</resources><build>${buildItems}</build></model>`;
  const modelSettings = `<?xml version="1.0" encoding="UTF-8"?><config>${meshes.map((_, index) => {
    const partName = index === 0 ? name : `${name} - Pick`;
    return `<object id="${index + 2}"><metadata key="name" value="${escapeXml(partName)}"/><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"><metadata key="name" value="${escapeXml(partName)}"/><metadata key="extruder" value="1"/></part></object>`;
  }).join("")}</config>`;
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`);
  zip.file("3D/3dmodel.model", model);
  zip.file("Metadata/model_settings.config", modelSettings);
  return zip.generateAsync({ type: "blob", mimeType: "model/3mf", compression: "DEFLATE" });
}
