import { bambuColors } from "./colors.ts";

export const filamentMaterials = ["PLA", "PETG", "ABS", "ASA", "TPU", "PA", "PC", "Other"] as const;
export const amsSlots = ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "C1", "C2", "C3", "C4", "D1", "D2", "D3", "D4"] as const;

export type FilamentMaterial = typeof filamentMaterials[number];
export type AmsSlot = typeof amsSlots[number];
export interface FilamentInventoryItem {
  id: string;
  material: FilamentMaterial;
  name: string;
  hex: string;
  productCode: string;
  quantity: number;
  amsSlot: AmsSlot | "";
}

export type ParsedFilamentEntry = Omit<FilamentInventoryItem, "id">;

export const FILAMENT_INVENTORY_KEY = "coaster-filament-inventory-v1";
export const DEFAULT_AMS_COUNT = 3;
export const MAX_AMS_COUNT = 4;
export interface FilamentRegister {
  version: 1;
  items: FilamentInventoryItem[];
  amsCount: number;
}
const MAX_ITEMS = 500;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function parseFilamentRegister(text: string): FilamentRegister {
  if (typeof text !== "string" || text.length > 1_000_000) throw new Error("Filament file is too large or invalid.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("This is not a valid filament register file.");
  }
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.items) || value.items.length > MAX_ITEMS ||
      Object.keys(value).some((key) => !["version", "items", "amsCount"].includes(key)) ||
      (value.amsCount !== undefined && (typeof value.amsCount !== "number" ||
        !Number.isInteger(value.amsCount) || value.amsCount < 0 || value.amsCount > MAX_AMS_COUNT))) {
    throw new Error("Unsupported or invalid filament register format.");
  }
  const ids = new Set<string>();
  const slots = new Set<string>();
  const items = value.items.map((raw): FilamentInventoryItem => {
    const keys = ["id", "material", "name", "hex", "productCode", "quantity", "amsSlot"];
    if (!isRecord(raw) || Object.keys(raw).length !== keys.length ||
        Object.keys(raw).some((key) => !keys.includes(key))) throw new Error("A filament entry has an invalid format.");
    const { id, material, name, hex, productCode, quantity, amsSlot } = raw;
    if (typeof id !== "string" || !/^[\w-]{1,80}$/.test(id) || ids.has(id) ||
        typeof material !== "string" || !filamentMaterials.includes(material as FilamentMaterial) ||
        typeof name !== "string" || !name.trim() || name.trim().length > 80 ||
        typeof hex !== "string" || !/^#[\da-f]{6}$/i.test(hex) ||
        typeof productCode !== "string" || (productCode !== "" && !/^\d{5}$/.test(productCode)) ||
        typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0 || quantity > 999 ||
        typeof amsSlot !== "string" || (amsSlot !== "" && !amsSlots.includes(amsSlot as AmsSlot)) ||
        (amsSlot !== "" && slots.has(amsSlot))) {
      throw new Error("A filament entry has invalid values. Check its color, material, product code, quantity and AMS slot.");
    }
    ids.add(id);
    if (amsSlot) slots.add(amsSlot);
    return {
      id,
      material: material as FilamentMaterial,
      name: name.trim(),
      hex: hex.toUpperCase(),
      productCode,
      quantity,
      amsSlot: amsSlot as AmsSlot | "",
    };
  });
  return { version: 1, items, amsCount: (value.amsCount as number | undefined) ?? DEFAULT_AMS_COUNT };
}

export function parseFilamentInventory(text: string): FilamentInventoryItem[] {
  return parseFilamentRegister(text).items;
}

export function serializeFilamentInventory(items: readonly FilamentInventoryItem[], amsCount = DEFAULT_AMS_COUNT): string {
  const validated = parseFilamentRegister(JSON.stringify({ version: 1, items, amsCount }));
  return JSON.stringify(validated, null, 2);
}

export function parseFilamentClipboard(text: string): ParsedFilamentEntry[] {
  if (typeof text !== "string" || text.length > 100_000) {
    throw new Error("Copied filament text is too large or invalid.");
  }
  const entries = text.trim().split(/(?=Bambu Lab\s+)/i).filter((entry) => /^Bambu Lab\s+/i.test(entry.trim()));
  if (entries.length === 0) throw new Error("No Bambu Lab filament entries were found in the copied text.");

  const slots = new Set<string>();
  return entries.map((entry): ParsedFilamentEntry => {
    const normalized = entry.replace(/\s+/g, " ").trim();
    const match = normalized.match(
      /^Bambu Lab\s+(.+?)\s+\d+(?:[.,]\d+)?\s*mm\s*\|\s*(.+?)\s*[·•]\s*(\d{5})\s*[·•]\s*(#[\da-f]{6})(?:\s*\|\s*(.*?))?(?:\s+\d+\s*g(?:\s*\/\s*\d+\s*g)?)?$/i,
    );
    if (!match) throw new Error("A copied filament entry could not be read. Copy the full filament details and try again.");
    const [, materialLabel, name, productCode, hex, details = ""] = match;
    const materialMatch = materialLabel.match(/\b(PLA|PETG|ABS|ASA|TPU|PA|PC)\b/i);
    if (!materialMatch) throw new Error(`Unsupported filament material in "${materialLabel}".`);

    const slotMatch = details.match(/\bAMS(?:\s+2\s+Pro)?\s*[·•]\s*([A-D][1-4])\b/i);
    const amsSlot = (slotMatch?.[1].toUpperCase() ?? "") as AmsSlot | "";
    if (amsSlot && slots.has(amsSlot)) throw new Error(`AMS slot ${amsSlot} appears more than once in the copied text.`);
    if (amsSlot) slots.add(amsSlot);
    return {
      material: materialMatch[1].toUpperCase() as FilamentMaterial,
      name: name.trim(),
      productCode,
      hex: hex.toUpperCase(),
      quantity: 1,
      amsSlot,
    };
  });
}

/** Loaded AMS filament colors come first, followed by stocked and then suggested colors. */
export function isEnabledAmsSlot(slot: AmsSlot | "", amsCount: number): boolean {
  return slot !== "" && amsSlots.indexOf(slot) < amsCount * 4;
}

export function filamentPalette(items: readonly FilamentInventoryItem[], amsCount = DEFAULT_AMS_COUNT): { name: string; hex: string; loaded?: boolean }[] {
  const activeItems = items
    .filter((item) => item.quantity > 0)
    .slice()
    .sort((a, b) => {
      const aLoaded = isEnabledAmsSlot(a.amsSlot, amsCount);
      const bLoaded = isEnabledAmsSlot(b.amsSlot, amsCount);
      if (aLoaded !== bLoaded) return aLoaded ? -1 : 1;
      return aLoaded ? a.amsSlot.localeCompare(b.amsSlot) : 0;
    });
  const seen = new Set<string>();
  return [...activeItems.map(({ name, hex, amsSlot }) => ({
    name, hex, ...(isEnabledAmsSlot(amsSlot, amsCount) ? { loaded: true } : {}),
  })), ...bambuColors]
    .filter(({ hex }) => {
      const normalized = hex.toUpperCase();
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
}
