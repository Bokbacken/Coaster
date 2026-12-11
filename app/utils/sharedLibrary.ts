import { randomUUID } from "node:crypto";
import { mkdir, open, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parseProject } from "./project.ts";

export type LibraryKind = "project" | "3mf";
export type LibraryEntry = {
  id: string;
  name: string;
  kind: LibraryKind;
  size: number;
  modifiedAt: string;
};

const PROJECT_LIMIT = 12 * 1024 * 1024;
const MODEL_LIMIT = 100 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTRY_FILE = /^([a-z0-9][a-z0-9._-]{0,59})--([0-9a-f-]{36})\.(json|3mf)$/i;

export function libraryDirectory() {
  return path.resolve(process.env.COASTER_LIBRARY_DIR || path.join(process.cwd(), "coaster-library"));
}

export function sameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function normalizeLibraryName(input: string) {
  const normalized = input.normalize("NFKD").replace(/\p{M}/gu, "").trim()
    .replace(/[^a-zA-Z0-9._ -]/g, "")
    .replace(/[\s.]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return normalized || "coaster";
}

export function validateLibraryContent(kind: string, contentType: string, bytes: Uint8Array): LibraryKind {
  if (kind !== "project" && kind !== "3mf") throw new Error("Unsupported library file type.");
  const maxBytes = kind === "project" ? PROJECT_LIMIT : MODEL_LIMIT;
  const expectedType = kind === "project" ? "application/json" : "application/vnd.ms-package.3dmanufacturing-3dmodel+xml";
  if (bytes.length < 1 || bytes.length > maxBytes || contentType.split(";")[0].trim().toLowerCase() !== expectedType) {
    throw new Error("The file is empty, too large, or has an unsupported content type.");
  }
  if (kind === "project") {
    parseProject(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } else if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b ||
      !([0x03, 0x05, 0x07].includes(bytes[2]) && [0x04, 0x06, 0x08].includes(bytes[3]))) {
    throw new Error("The file is not a valid 3MF ZIP archive.");
  }
  return kind;
}

export async function saveLibraryFile(
  directory: string,
  name: string,
  kind: LibraryKind,
  bytes: Uint8Array,
): Promise<LibraryEntry> {
  await mkdir(directory, { recursive: true });
  const id = randomUUID();
  const fileName = `${normalizeLibraryName(name)}--${id}.${kind === "project" ? "json" : "3mf"}`;
  const filePath = path.join(directory, fileName);
  const handle = await open(filePath, "wx", 0o600);
  try {
    await handle.writeFile(bytes);
  } catch (error) {
    await handle.close();
    await import("node:fs/promises").then(({ unlink }) => unlink(filePath).catch(() => undefined));
    throw error;
  }
  await handle.close();
  const info = await stat(filePath);
  return { id, name: normalizeLibraryName(name), kind, size: info.size, modifiedAt: info.mtime.toISOString() };
}

export async function listLibraryFiles(directory: string): Promise<LibraryEntry[]> {
  let names: string[];
  try {
    names = await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const entries = await Promise.all(names.map(async (fileName) => {
    const match = ENTRY_FILE.exec(fileName);
    if (!match) return null;
    const filePath = path.join(directory, fileName);
    const info = await stat(filePath);
    if (!info.isFile()) return null;
    return {
      id: match[2].toLowerCase(),
      name: match[1],
      kind: match[3].toLowerCase() === "json" ? "project" as const : "3mf" as const,
      size: info.size,
      modifiedAt: info.mtime.toISOString(),
    };
  }));
  return entries.filter((entry): entry is LibraryEntry => entry !== null)
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
}

export async function readLibraryFile(directory: string, id: string) {
  if (!UUID.test(id)) return null;
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const fileName = files.find((name) => {
    const match = ENTRY_FILE.exec(name);
    return match?.[2].toLowerCase() === id.toLowerCase();
  });
  if (!fileName) return null;
  const entry = (await listLibraryFiles(directory)).find((candidate) => candidate.id === id.toLowerCase());
  if (!entry) return null;
  return { entry, bytes: await readFile(path.join(directory, fileName)) };
}
