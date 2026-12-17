import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { generateCoaster3MF } from "../app/utils/generate3mf.ts";
import { defaults, type ColorMesh } from "../app/utils/types.ts";
import { readFile } from "node:fs/promises";
import { parseThreeMfProfileSet } from "../app/utils/threeMfProfiles.ts";

const tetrahedron = (color: string): ColorMesh => ({
  color,
  vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  triangles: [0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3],
});

test("3MF contains one assembly with material and 1-based filament assignments", async () => {
  const profile = parseThreeMfProfileSet(await readFile("public/3mf-profiles.json", "utf8")).profiles[0];
  const blob = await generateCoaster3MF([tetrahedron("#202020"), tetrahedron("#ff0000")], defaults,
    { nozzleSize: 0.6, projectName: "Keychain & coaster", profile });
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
  assert.deepEqual(project.filament_colour.slice(0, 2), ["#202020", "#FF0000"]);
  assert.equal(project.filament_colour.length, 12);
  assert.deepEqual(project.filament_names.slice(0, 2), ["Bambu PLA Basic @BBL X1C", "Bambu PLA Basic @BBL X1C"]);
  assert.deepEqual(project.filament_self_index.slice(0, 4), ["1", "1", "2", "2"]);
  assert.equal(project.filament_extruder_variant.length, 24);
  assert.deepEqual(project.filament_extruder_variant.slice(0, 4), ["Direct Drive Standard", "Direct Drive High Flow", "Direct Drive Standard", "Direct Drive High Flow"]);
  assert.equal(project.name, "project_settings");
  assert.equal(project.printer_model, "Bambu Lab X1 Carbon");
  assert.equal(project.printer_settings_id, "Bambu Lab X1 Carbon 0.6 nozzle");
  assert.equal(project.curr_bed_type, "Textured PEI Plate");
  assert.equal(project.print_settings_id, "Coaster med text");
  assert.equal(project.default_print_profile, "0.20mm Standard @BBL X1C");
  assert.equal(project.default_filament_profile, "Bambu PLA Basic @BBL X1C");
  assert.equal(project.filament_settings_id.length, 12);
  assert.deepEqual(project.additional_cooling_fan_speed, Array(12).fill("0"));
  assert.equal(project.brim_type, "no_brim");
  assert.equal(project.infill_wall_overlap, "20%");
  assert.equal(project.wall_generator, "arachne");
  assert.equal(project.layer_height, "0.2");
  assert.equal(project.initial_layer_print_height, "0.2");
  assert.deepEqual(project.nozzle_diameter, ["0.6"]);
});

test("rejects malformed or duplicate color meshes and invalid parameters", async () => {
  await assert.rejects(generateCoaster3MF([], defaults));
  await assert.rejects(generateCoaster3MF([tetrahedron("#ff0000"), tetrahedron("#FF0000")], defaults));
  await assert.rejects(generateCoaster3MF([{ ...tetrahedron("#202020"), triangles: [0, 1, 9] }], defaults));
  await assert.rejects(generateCoaster3MF([tetrahedron("#202020")], { ...defaults, diameter: 0 }));
  await assert.rejects(generateCoaster3MF([tetrahedron("#202020")], defaults, { nozzleSize: 0.3 }));
});

test("every filament slot exports zero auxiliary fan even if a selected profile says otherwise", async () => {
  const profile = parseThreeMfProfileSet(await readFile("public/3mf-profiles.json", "utf8")).profiles[0];
  const blob = await generateCoaster3MF([tetrahedron("#202020")], defaults, {
    profile: { ...profile, filament: { ...profile.filament, settings: { additional_cooling_fan_speed: ["70"] } } },
  });
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const project = JSON.parse(await zip.file("Metadata/project_settings.config")!.async("string"));
  assert.deepEqual(project.additional_cooling_fan_speed, Array(12).fill("0"));
});

test("can export geometry and color assignments without printer profile metadata", async () => {
  const profile = parseThreeMfProfileSet(await readFile("public/3mf-profiles.json", "utf8")).profiles[0];
  const blob = await generateCoaster3MF([tetrahedron("#202020"), tetrahedron("#ff0000")], defaults, {
    profile, includePrinterProfile: false,
  });
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  assert(zip.file("3D/3dmodel.model"));
  assert(zip.file("Metadata/model_settings.config"));
  assert.equal(zip.file("Metadata/project_settings.config"), null);
});
