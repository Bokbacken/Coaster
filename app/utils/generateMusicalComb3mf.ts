import JSZip from "jszip";
import type { ColorMesh } from "./types";

const escapeXml = (value: string) => value.replace(/[&<>"']/g, (char) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!);

export async function generateMusicalComb3MF(mesh: ColorMesh, title = "Musical comb test"): Promise<Blob> {
  if (!mesh || !/^#[0-9a-f]{6}$/i.test(mesh.color) ||
      !Array.isArray(mesh.vertices) || mesh.vertices.length < 9 || mesh.vertices.length % 3 !== 0 ||
      !mesh.vertices.every(Number.isFinite) || !Array.isArray(mesh.triangles) ||
      mesh.triangles.length < 3 || mesh.triangles.length % 3 !== 0 ||
      !mesh.triangles.every((index) => Number.isInteger(index) && index >= 0 && index < mesh.vertices.length / 3)) {
    throw new Error("Invalid musical-comb mesh.");
  }
  if (typeof title !== "string" || !title.trim()) throw new Error("Enter a model name.");
  const name = title.trim().slice(0, 120);
  const color = mesh.color.toUpperCase();
  const vertices: string[] = [];
  const triangles: string[] = [];
  for (let index = 0; index < mesh.vertices.length; index += 3) {
    vertices.push(`<vertex x="${mesh.vertices[index]}" y="${mesh.vertices[index + 1]}" z="${mesh.vertices[index + 2]}"/>`);
  }
  for (let index = 0; index < mesh.triangles.length; index += 3) {
    triangles.push(`<triangle v1="${mesh.triangles[index]}" v2="${mesh.triangles[index + 1]}" v3="${mesh.triangles[index + 2]}"/>`);
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${escapeXml(name)}</metadata><metadata name="Application">Coaster Studio</metadata><resources><basematerials id="1"><base name="${color}" displaycolor="${color}"/></basematerials><object id="2" type="model" name="${escapeXml(name)}" pid="1" pindex="0"><mesh><vertices>${vertices.join("")}</vertices><triangles>${triangles.join("")}</triangles></mesh></object></resources><build><item objectid="2"/></build></model>`;
  const modelSettings = `<?xml version="1.0" encoding="UTF-8"?><config><object id="2"><metadata key="name" value="${escapeXml(name)}"/><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"><metadata key="name" value="${escapeXml(name)}"/><metadata key="extruder" value="1"/></part></object></config>`;
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/octet-stream"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`);
  zip.file("3D/3dmodel.model", model);
  zip.file("Metadata/model_settings.config", modelSettings);
  return zip.generateAsync({ type: "blob", mimeType: "model/3mf", compression: "DEFLATE" });
}
