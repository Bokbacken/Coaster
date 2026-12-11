import assert from "node:assert/strict";
import test from "node:test";
import { bambuColors } from "../app/utils/colors.ts";
import {
  filamentPalette,
  parseFilamentInventory,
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
    { name: "Loaded black", hex: "#202020" },
    { name: "Loaded blue", hex: "#1E3A8A" },
    { name: "Stock red", hex: "#DC2626" },
  ]);
  assert.equal(palette.some(({ name }) => name === "Empty green"), false);
  assert.equal(palette.filter(({ hex }) => hex.toUpperCase() === "#DC2626").length, 1);
  assert.ok(palette.some(({ hex }) => hex === bambuColors[0].hex));
});
