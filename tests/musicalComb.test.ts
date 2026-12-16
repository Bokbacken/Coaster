import assert from "node:assert/strict";
import { describe, it } from "node:test";
import JSZip from "jszip";
import { generateMusicalComb3MF } from "../app/utils/generateMusicalComb3mf.ts";
import {
  DEFAULT_MUSICAL_COMB,
  generateMusicalCombMesh,
  musicalCombOutline,
  validateMusicalCombSettings,
} from "../app/utils/musicalComb.ts";

describe("musical comb prototype", () => {
  it("creates a centered, watertight 14-tine mesh that lies flat", () => {
    const mesh = generateMusicalCombMesh();
    const xs = mesh.vertices.filter((_, index) => index % 3 === 0);
    const ys = mesh.vertices.filter((_, index) => index % 3 === 1);
    const zs = mesh.vertices.filter((_, index) => index % 3 === 2);
    assert.equal(Math.min(...xs), -40);
    assert.equal(Math.max(...xs), 40);
    assert.equal(Math.min(...ys), 0);
    assert.equal(Math.max(...ys), 48);
    assert.equal(Math.min(...zs), 0);
    assert.equal(Math.max(...zs), DEFAULT_MUSICAL_COMB.thicknessMm);
    assert.equal(musicalCombOutline(DEFAULT_MUSICAL_COMB).length, 58);

    const edges = new Map<string, number>();
    for (let index = 0; index < mesh.triangles.length; index += 3) {
      const triangle = mesh.triangles.slice(index, index + 3);
      for (let edge = 0; edge < 3; edge++) {
        const a = triangle[edge], b = triangle[(edge + 1) % 3];
        const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    assert.ok([...edges.values()].every((count) => count === 2), "every mesh edge must belong to exactly two triangles");
  });

  it("rejects dimensions that cannot produce printable separated tines", () => {
    assert.throws(() => validateMusicalCombSettings({ ...DEFAULT_MUSICAL_COMB, toothCount: 41 }), /between 2 and 40/);
    assert.throws(() => validateMusicalCombSettings({ ...DEFAULT_MUSICAL_COMB, toothWidthMm: 6 }), /do not fit/);
    assert.throws(() => validateMusicalCombSettings({ ...DEFAULT_MUSICAL_COMB, shortestToothMm: 45 }), /shortest no longer/);
  });

  it("packages a mesh as a millimetre 3MF with its chosen model name", async () => {
    const blob = await generateMusicalComb3MF(generateMusicalCombMesh(), "14-tine test");
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const model = await zip.file("3D/3dmodel.model")?.async("string");
    assert.match(model ?? "", /unit="millimeter"/);
    assert.match(model ?? "", /14-tine test/);
    assert.match(model ?? "", /<build><item objectid="2"\/><\/build>/);
    assert.ok(await zip.file("Metadata/model_settings.config")?.async("string"));
  });
});
