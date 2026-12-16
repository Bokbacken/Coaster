import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { generateCoaster3MF } from "../app/utils/generate3mf.ts";
import { defaults, type ColorMesh } from "../app/utils/types.ts";

const tetrahedron = (color: string): ColorMesh => ({
  color,
  vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  triangles: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3],
});

test("3MF contains one assembly with material and 1-based filament assignments", async () => {
  const blob = await generateCoaster3MF([tetrahedron("#202020"), tetrahedron("#ff0000")], defaults,
    { nozzleSize: 0.6, projectName: "Keychain & coaster" });
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const model = await zip.file("3D/3dmodel.model")!.async("string");
  const settings = await zip.file("Metadata/model_settings.config")!.async("string");
  const project = JSON.parse(await zip.file("Metadata/project_settings.config")!.async("string"));
  assert(zip.file("[Content_Types].xml") && zip.file("_rels/.rels"));
  assert.equal((model.match(/<item /g) ?? []).length, 1);
  assert.equal((model.match(/<component /g) ?? []).length, 2);
  assert.match(model, /xmlns:BambuStudio="http:\/\/schemas\.bambulab\.com\/package\/2021"/);
  assert.match(model, /<metadata name="Application">BambuStudio-02\.05\.00\.00<\/metadata>/);
  assert.match(model, /<metadata name="BambuStudio:3mfVersion">1<\/metadata>/);
  assert.match(model, /<metadata name="Designer">Coaster Studio<\/metadata>/);
  assert.match(model, /<metadata name="Title">Keychain &amp; coaster<\/metadata>/);
  assert.match(model, /<basematerials id="1">/);
  assert.match(model, /pindex="1"/);
  assert.match(settings, /<part id="3" subtype="normal_part"><metadata key="name" value="#FF0000"\/><metadata key="extruder" value="2"\/>/);
  assert.deepEqual(project.filament_colour, ["#202020", "#FF0000"]);
  assert.deepEqual(project.filament_names, ["Color #202020", "Color #FF0000"]);
  assert.deepEqual(project.filament_self_index, ["1", "2"]);
  assert.deepEqual(project.filament_extruder_variant, ["Direct Drive Standard", "Direct Drive Standard"]);
  assert.equal(project.name, "project_settings");
  assert.equal(project.layer_height, "0.2");
  assert.equal(project.initial_layer_print_height, "0.2");
  assert.deepEqual(project.nozzle_diameter, ["0.6", "0.6"]);
});

test("rejects malformed or duplicate color meshes and invalid parameters", async () => {
  await assert.rejects(generateCoaster3MF([], defaults));
  await assert.rejects(generateCoaster3MF([tetrahedron("#ff0000"), tetrahedron("#FF0000")], defaults));
  await assert.rejects(generateCoaster3MF([{ ...tetrahedron("#202020"), triangles: [0, 1, 9] }], defaults));
  await assert.rejects(generateCoaster3MF([tetrahedron("#202020")], { ...defaults, diameter: 0 }));
  await assert.rejects(generateCoaster3MF([tetrahedron("#202020")], defaults, { nozzleSize: 0.3 }));
});
