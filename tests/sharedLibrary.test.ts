import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { defaults } from "../app/utils/types.ts";
import {
  deleteLibraryFile,
  listLibraryFiles,
  normalizeLibraryName,
  readLibraryFile,
  sameOriginRequest,
  saveLibraryFile,
  updateLibraryFile,
  validateLibraryContent,
} from "../app/utils/sharedLibrary.ts";

const projectText = JSON.stringify({
  version: 1,
  params: defaults,
  colorLimit: 12,
  canvas: { version: "7.4.0", objects: [] },
});
const projectBytes = new TextEncoder().encode(projectText);
const modelArchive = new JSZip();
modelArchive.file("[Content_Types].xml", '<Types><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>');
modelArchive.file("_rels/.rels", '<Relationships><Relationship Target="/3D/3dmodel.model"/></Relationships>');
modelArchive.file("3D/3dmodel.model", "<model><resources></resources><build></build></model>");
const modelBytes = await modelArchive.generateAsync({ type: "uint8array" });

test("normalizes shared file names into safe printable slugs", () => {
  assert.equal(normalizeLibraryName("../Måns & friends"), "Mans-friends");
  assert.equal(normalizeLibraryName("..."), "coaster");
  assert.equal(normalizeLibraryName("A".repeat(90)).length, 60);
});

test("validates uploaded projects and required 3MF package entries", async () => {
  assert.equal(await validateLibraryContent("project", "application/json; charset=utf-8", projectBytes), "project");
  assert.equal(await validateLibraryContent("3mf", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", modelBytes), "3mf");
  await assert.rejects(() => validateLibraryContent("project", "application/json", new TextEncoder().encode("{}")));
  await assert.rejects(() => validateLibraryContent("project", "text/plain", projectBytes));
  await assert.rejects(() => validateLibraryContent("3mf", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", new Uint8Array([0x50, 0x4b, 0x03, 0x04])));
  const invalidModel = new JSZip();
  invalidModel.file("[Content_Types].xml", "<Types/>");
  invalidModel.file("_rels/.rels", "<Relationships/>");
  invalidModel.file("3D/3dmodel.model", "");
  await assert.rejects(() => invalidModel.generateAsync({ type: "uint8array" })
    .then((bytes) => validateLibraryContent("3mf", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", bytes)));
  const oversizedModel = new JSZip();
  oversizedModel.file("[Content_Types].xml", "x".repeat(1024 * 1024 + 1));
  oversizedModel.file("_rels/.rels", "<Relationships/>");
  oversizedModel.file("3D/3dmodel.model", "<model><resources></resources><build></build></model>");
  await assert.rejects(() => oversizedModel.generateAsync({ type: "uint8array" })
    .then((bytes) => validateLibraryContent("3mf", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", bytes)));
  await assert.rejects(() => validateLibraryContent("exe", "application/octet-stream", modelBytes));
});

test("stores, lists and reads library files without allowing path traversal", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-library-"));
  try {
    const savedProject = await saveLibraryFile(directory, "Måns project", "project", projectBytes);
    const savedModel = await saveLibraryFile(directory, "Printer-ready", "3mf", modelBytes);
    await symlink(path.join(directory, `${savedProject.name}--${savedProject.id}.json`),
      path.join(directory, `alias--${randomUUID()}.json`));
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

test("deletes only the requested regular shared-library file", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-library-delete-"));
  try {
    const saved = await saveLibraryFile(directory, "Delete me", "project", projectBytes);
    const aliasId = randomUUID();
    await symlink(path.join(directory, `${saved.name}--${saved.id}.json`),
      path.join(directory, `${saved.name}--${aliasId}.json`));
    assert.equal(await deleteLibraryFile(directory, aliasId), false);
    assert.equal(await deleteLibraryFile(directory, "../../etc/passwd"), false);
    assert.equal(await deleteLibraryFile(directory, saved.id), true);
    assert.equal(await deleteLibraryFile(directory, saved.id), false);
    assert.equal((await listLibraryFiles(directory)).length, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("updates a shared project in place without creating duplicate filenames", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-library-update-"));
  try {
    const saved = await saveLibraryFile(directory, "My design", "project", projectBytes);
    const changedProject = new TextEncoder().encode(JSON.stringify({
      version: 1, params: { ...defaults, diameter: 110 }, colorLimit: 12, canvas: { objects: [] },
    }));
    const updated = await updateLibraryFile(directory, saved.id, "project", changedProject);
    assert.equal(updated?.id, saved.id);
    assert.equal(updated?.name, saved.name);
    assert.equal((await listLibraryFiles(directory)).length, 1);
    assert.deepEqual(Buffer.from((await readLibraryFile(directory, saved.id))?.bytes ?? []), Buffer.from(changedProject));
    assert.equal(await updateLibraryFile(directory, randomUUID(), "project", changedProject), null);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("saving a shared project under a different name creates a separate library entry", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-library-save-as-"));
  try {
    const original = await saveLibraryFile(directory, "My design", "project", projectBytes);
    const copyBytes = new TextEncoder().encode(JSON.stringify({
      version: 1, params: { ...defaults, diameter: 110 }, colorLimit: 12, canvas: { objects: [] },
    }));
    const copy = await saveLibraryFile(directory, "My design copy", "project", copyBytes);
    assert.notEqual(copy.id, original.id);
    assert.equal(copy.name, "My-design-copy");
    assert.deepEqual((await listLibraryFiles(directory)).map(({ id }) => id).sort(), [original.id, copy.id].sort());
    assert.deepEqual(Buffer.from((await readLibraryFile(directory, original.id))?.bytes ?? []), Buffer.from(projectBytes));
    assert.deepEqual(Buffer.from((await readLibraryFile(directory, copy.id))?.bytes ?? []), Buffer.from(copyBytes));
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
    headers: { origin: "https://coaster.local", host: "coaster.local" },
  })), false);
  assert.equal(sameOriginRequest(new Request("http://internal/api/library", {
    method: "POST",
    headers: { origin: "https://coaster.local", host: "coaster.local", "x-forwarded-proto": "https" },
  })), true);
  assert.equal(sameOriginRequest(new Request("http://coaster.local/api/library", {
    method: "POST",
    headers: { host: "coaster.local" },
  })), false);
});
