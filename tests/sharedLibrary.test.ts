import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { defaults } from "../app/utils/types.ts";
import {
  listLibraryFiles,
  normalizeLibraryName,
  readLibraryFile,
  sameOriginRequest,
  saveLibraryFile,
  validateLibraryContent,
} from "../app/utils/sharedLibrary.ts";

const projectText = JSON.stringify({
  version: 1,
  params: defaults,
  colorLimit: 12,
  canvas: { version: "7.4.0", objects: [] },
});
const projectBytes = new TextEncoder().encode(projectText);
const modelBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]);

test("normalizes shared file names into safe printable slugs", () => {
  assert.equal(normalizeLibraryName("../Måns & friends"), "Mans-friends");
  assert.equal(normalizeLibraryName("..."), "coaster");
  assert.equal(normalizeLibraryName("A".repeat(90)).length, 60);
});

test("validates uploaded projects and 3MF archive signatures", () => {
  assert.equal(validateLibraryContent("project", "application/json; charset=utf-8", projectBytes), "project");
  assert.equal(validateLibraryContent("3mf", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", modelBytes), "3mf");
  assert.throws(() => validateLibraryContent("project", "application/json", new TextEncoder().encode("{}")));
  assert.throws(() => validateLibraryContent("project", "text/plain", projectBytes));
  assert.throws(() => validateLibraryContent("3mf", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", new Uint8Array([1, 2, 3, 4])));
  assert.throws(() => validateLibraryContent("exe", "application/octet-stream", modelBytes));
});

test("stores, lists and reads library files without allowing path traversal", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-library-"));
  try {
    const savedProject = await saveLibraryFile(directory, "Måns project", "project", projectBytes);
    const savedModel = await saveLibraryFile(directory, "Printer-ready", "3mf", modelBytes);
    assert.match(savedProject.id, /^[0-9a-f-]{36}$/i);
    assert.equal(savedProject.name, "Mans-project");
    const entries = await listLibraryFiles(directory);
    assert.equal(entries.length, 2);
    assert.deepEqual(new Set(entries.map((entry) => entry.kind)), new Set(["project", "3mf"]));
    const read = await readLibraryFile(directory, savedProject.id);
    assert.equal(read?.entry.name, "Mans-project");
    assert.deepEqual(Buffer.from(read?.bytes ?? []), Buffer.from(projectBytes));
    assert.equal(await readLibraryFile(directory, "../../etc/passwd"), null);
    assert.equal(await readLibraryFile(directory, "00000000-0000-0000-0000-000000000000"), null);
    assert.equal(savedModel.kind, "3mf");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("accepts only same-host browser writes to the shared catalog", () => {
  assert.equal(sameOriginRequest(new Request("http://coaster.local/api/library", {
    method: "POST",
    headers: { origin: "http://coaster.local", host: "coaster.local" },
  })), true);
  assert.equal(sameOriginRequest(new Request("http://coaster.local/api/library", {
    method: "POST",
    headers: { origin: "http://attacker.example", host: "coaster.local" },
  })), false);
  assert.equal(sameOriginRequest(new Request("http://coaster.local/api/library", {
    method: "POST",
    headers: { host: "coaster.local" },
  })), false);
});
