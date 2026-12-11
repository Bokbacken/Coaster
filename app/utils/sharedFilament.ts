import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import {
  parseFilamentInventory,
  serializeFilamentInventory,
  type FilamentInventoryItem,
} from "./filamentInventory.ts";
import { libraryDirectory } from "./sharedLibrary.ts";

const SHARED_REGISTER = "filament-inventory.json";

export async function readSharedFilamentInventory(directory = libraryDirectory()): Promise<FilamentInventoryItem[] | null> {
  try {
    return parseFilamentInventory(await readFile(path.join(directory, SHARED_REGISTER), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function writeSharedFilamentInventory(
  items: unknown,
  directory = libraryDirectory(),
): Promise<FilamentInventoryItem[]> {
  if (!Array.isArray(items)) throw new Error("Invalid shared filament register.");
  const text = serializeFilamentInventory(items as FilamentInventoryItem[]);
  await mkdir(directory, { recursive: true });
  const temporaryPath = path.join(directory, `.${randomUUID()}.tmp`);
  const targetPath = path.join(directory, SHARED_REGISTER);
  const handle = await open(temporaryPath, "wx", 0o600);
  try {
    await handle.writeFile(text, "utf8");
  } catch (error) {
    await handle.close();
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
  await handle.close();
  try {
    await rename(temporaryPath, targetPath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
  return parseFilamentInventory(text);
}
