import assert from "node:assert/strict";
import test from "node:test";
import { bambuColors } from "../app/utils/colors.ts";
import {
  amsSlots,
  filamentPalette,
  isEnabledAmsSlot,
  parseFilamentClipboard,
  parseFilamentInventory,
  parseFilamentRegister,
  serializeFilamentInventory,
  type FilamentInventoryItem,
} from "../app/utils/filamentInventory.ts";

const item = (patch: Partial<FilamentInventoryItem> = {}): FilamentInventoryItem => ({
  id: "spool-1", material: "PLA", name: "Jade White", hex: "#E8E8E8",
  productCode: "10100", quantity: 2, amsSlot: "", ...patch,
});
const data = (items: unknown[]) => JSON.stringify({ version: 1, items });

test("filament inventory round-trips and normalizes colors and names", () => {
  const parsed = parseFilamentInventory(data([item({ name: "  Jade White ", hex: "#e8e8e8" })]));
  assert.equal(parsed[0].name, "Jade White");
  assert.equal(parsed[0].hex, "#E8E8E8");
  assert.deepEqual(parseFilamentInventory(serializeFilamentInventory(parsed)), parsed);
});

test("rejects malformed entries, duplicate ids and AMS slots, and unsupported versions", () => {
  const invalid = [
    { ...item(), productCode: "1234" },
    { ...item(), hex: "red" },
    { ...item(), quantity: 1.5 },
    { ...item(), material: "UNKNOWN" },
    { ...item(), amsSlot: "E1" },
    { ...item(), extra: true },
  ];
  for (const entry of invalid) assert.throws(() => parseFilamentInventory(data([entry])));
  assert.throws(() => parseFilamentInventory(data([item(), item()])));
  assert.throws(() => parseFilamentInventory(data([item(), item({ id: "spool-2", amsSlot: "A1" }), item({ id: "spool-3", amsSlot: "A1" })])));
  assert.throws(() => parseFilamentInventory(JSON.stringify({ version: 2, items: [] })));
});

test("palette prioritizes loaded AMS slots, then in-stock inventory, then built-ins without duplicate colors", () => {
  const palette = filamentPalette([
    item({ id: "spool-stock", name: "Stock red", hex: "#DC2626", amsSlot: "", quantity: 2 }),
    item({ id: "spool-b", name: "Loaded blue", hex: "#1E3A8A", amsSlot: "B1", quantity: 1 }),
    item({ id: "spool-a", name: "Loaded black", hex: "#202020", amsSlot: "A2", quantity: 1 }),
    item({ id: "empty", name: "Empty green", hex: "#15803D", quantity: 0 }),
    item({ id: "duplicate", name: "Same red", hex: "#dc2626", quantity: 1 }),
  ]);
  assert.deepEqual(palette.slice(0, 3), [
    { name: "Loaded black", hex: "#202020", loaded: true },
    { name: "Loaded blue", hex: "#1E3A8A", loaded: true },
    { name: "Stock red", hex: "#DC2626" },
  ]);
  assert.equal(palette.some(({ name }) => name === "Empty green"), false);
  assert.equal(palette.filter(({ hex }) => hex.toUpperCase() === "#DC2626").length, 1);
  assert.ok(palette.some(({ hex }) => hex === bambuColors[0].hex));
});

test("v1 registers default to three AMS units and preserve explicit configuration", () => {
  const items = [item({ amsSlot: "D4" })];
  assert.deepEqual(parseFilamentRegister(data(items)), { version: 1, items, amsCount: 3 });
  for (const count of [0, 1, 2, 3, 4]) {
    assert.deepEqual(parseFilamentRegister(serializeFilamentInventory(items, count)), { version: 1, items, amsCount: count });
  }
  for (const count of [-1, 5, 1.5, null, "3"]) {
    assert.throws(() => parseFilamentRegister(JSON.stringify({ version: 1, items, amsCount: count })));
  }
});

test("only enabled slots are loaded and disabling units keeps their assignments", () => {
  const items = [
    item({ id: "d", name: "D", hex: "#333333", amsSlot: "D4" }),
    item({ id: "b", name: "B", hex: "#222222", amsSlot: "B1" }),
    item({ id: "a", name: "A", hex: "#111111", amsSlot: "A4" }),
    item({ id: "dupe", name: "Duplicate", hex: "#333333", amsSlot: "" }),
  ];
  assert.deepEqual(filamentPalette(items, 1).slice(0, 3), [
    { name: "A", hex: "#111111", loaded: true },
    { name: "D", hex: "#333333" },
    { name: "B", hex: "#222222" },
  ]);
  assert.deepEqual(filamentPalette(items, 4).slice(0, 3).map(({ name, loaded }) => [name, loaded]), [
    ["A", true], ["B", true], ["D", true],
  ]);
  assert.equal(filamentPalette(items, 0).some(({ loaded }) => loaded), false);
  for (const count of [0, 1, 2, 3, 4]) {
    assert.equal(amsSlots.filter((slot) => isEnabledAmsSlot(slot, count)).length, count * 4);
  }
  assert.equal(parseFilamentRegister(serializeFilamentInventory(items, 1)).items[0].amsSlot, "D4");
});

test("parses copied Bambu filament entries and AMS 2 Pro slots", () => {
  assert.deepEqual(amsSlots, [
    "A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4",
    "C1", "C2", "C3", "C4", "D1", "D2", "D3", "D4",
  ]);
  const parsed = parseFilamentClipboard(`Bambu Lab PLA Basic
1.75 mm
|
Svart
· 10101
·
#000000
|
3DP-00M-759 · AMS · A1
0 g
/
1000 g

Bambu Lab PLA Basic
1.75 mm
|
Kakaobrun
· 10802
·
#6F5034
|
3DP-00M-759 · AMS 2 Pro · C2
0 g
/
1000 g

Bambu Lab PLA Basic
1.75 mm
|
Indigolila
· 10701
·
#482960
0 g
/
1000 g`);
  assert.deepEqual(parsed, [
    { material: "PLA", name: "Svart", productCode: "10101", hex: "#000000", quantity: 1, amsSlot: "A1" },
    { material: "PLA", name: "Kakaobrun", productCode: "10802", hex: "#6F5034", quantity: 1, amsSlot: "C2" },
    { material: "PLA", name: "Indigolila", productCode: "10701", hex: "#482960", quantity: 1, amsSlot: "" },
  ]);
});

test("rejects copied filament entries with invalid details or duplicate AMS slots", () => {
  const copied = (color: string, slot: string) => `Bambu Lab PLA Basic 1.75 mm | ${color} · 10101 · #000000 | 3DP-00M-759 · AMS · ${slot} 0 g / 1000 g`;
  assert.throws(() => parseFilamentClipboard("no filament data"), /No Bambu Lab filament entries/);
  assert.throws(() => parseFilamentClipboard(copied("Black", "A1").replace("10101", "oops")), /could not be read/);
  assert.throws(() => parseFilamentClipboard(`${copied("Black", "A1")}\n${copied("Blue", "A1")}`), /appears more than once/);
});
