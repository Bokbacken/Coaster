import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  readSharedFilamentInventory,
  readSharedFilamentRegister,
  writeSharedFilamentInventory,
  writeSharedFilamentRegister,
} from "../app/utils/sharedFilament.ts";

const item = {
  id: "shared-spool",
  material: "PLA",
  name: "Jade White",
  hex: "#E8E8E8",
  productCode: "10100",
  quantity: 2,
  amsSlot: "A1",
};

test("shared filament register is stored in one file and replaces atomically", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-filaments-"));
  try {
    assert.equal(await readSharedFilamentInventory(directory), null);
    assert.deepEqual(await writeSharedFilamentInventory([item], directory), [item]);
    assert.deepEqual(await readSharedFilamentInventory(directory), [item]);
    assert.deepEqual(JSON.parse(await readFile(path.join(directory, "filament-inventory.json"), "utf8")), {
      version: 1,
      items: [item],
      amsCount: 3,
    });

    await assert.rejects(() => writeSharedFilamentInventory([{ ...item, amsSlot: "E1" }], directory));
    assert.deepEqual(await readSharedFilamentInventory(directory), [item]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("shared register reads legacy v1 data and persists the AMS count", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-filaments-"));
  try {
    await writeFile(path.join(directory, "filament-inventory.json"), JSON.stringify({ version: 1, items: [item] }));
    assert.equal((await readSharedFilamentRegister(directory))?.amsCount, 3);
    const saved = await writeSharedFilamentRegister([{ ...item, amsSlot: "D4" }], 1, directory);
    assert.deepEqual(await readSharedFilamentRegister(directory), saved);
    assert.equal(saved.items[0].amsSlot, "D4");
    await assert.rejects(() => writeSharedFilamentRegister([item], 5, directory));
    await assert.rejects(() => writeSharedFilamentRegister([item], null, directory));
    assert.deepEqual(await readSharedFilamentRegister(directory), saved);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("shared filament register rejects duplicate AMS slots and excessive entries", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-filaments-"));
  try {
    await assert.rejects(() => writeSharedFilamentInventory([item, { ...item, id: "second" }], directory));
    await assert.rejects(() => writeSharedFilamentInventory(Array.from({ length: 501 }, (_, index) => ({
      ...item, id: `spool-${index}`, amsSlot: "",
    })), directory));
    assert.equal(await readSharedFilamentInventory(directory), null);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
