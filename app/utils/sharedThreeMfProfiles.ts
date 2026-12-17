import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { parseThreeMfProfileSet, serializeThreeMfProfileSet, type ThreeMfProfileSet } from "./threeMfProfiles.ts";
import { libraryDirectory } from "./sharedLibrary.ts";

const PROFILE_FILE = "3mf-profiles.json";
const STARTER_FILE = path.join(process.cwd(), "public", PROFILE_FILE);

export async function readSharedThreeMfProfiles(directory = libraryDirectory()): Promise<ThreeMfProfileSet> {
  try {
    return parseThreeMfProfileSet(await readFile(path.join(directory, PROFILE_FILE), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return parseThreeMfProfileSet(await readFile(STARTER_FILE, "utf8"));
  }
}

export async function writeSharedThreeMfProfiles(
  input: unknown,
  directory = libraryDirectory(),
): Promise<ThreeMfProfileSet> {
  const text = serializeThreeMfProfileSet(input);
  await mkdir(directory, { recursive: true });
  const temporaryPath = path.join(directory, `.${randomUUID()}.tmp`);
  const targetPath = path.join(directory, PROFILE_FILE);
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
  return parseThreeMfProfileSet(text);
}
