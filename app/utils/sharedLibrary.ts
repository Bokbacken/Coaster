import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readdir, readFile, rename, unlink } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import JSZip from "jszip";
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
const MODEL_XML_LIMIT = 100 * 1024 * 1024;
const PACKAGE_XML_LIMIT = 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENTRY_FILE = /^([a-z0-9][a-z0-9._-]{0,59})--([0-9a-f-]{36})\.(json|3mf)$/i;

export function libraryDirectory() {
  return path.join(process.cwd(), "coaster-library");
}

export function sameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host) return false;
  try {
    const forwardedProtocol = request.headers.get("x-forwarded-proto")?.split(",")[0].trim().toLowerCase();
    const protocol = forwardedProtocol
      ? `${forwardedProtocol.replace(/:$/, "")}:`
      : new URL(request.url).protocol;
    if (protocol !== "http:" && protocol !== "https:") return false;
    return new URL(origin).origin === new URL(`${protocol}//${host}`).origin;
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

export async function readLibraryRequestBody(request: Request, limit: number) {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > limit) throw new Error("File is too large.");
  if (!request.body) throw new Error("No file was received.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      throw new Error("File is too large.");
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function readZipText(file: JSZip.JSZipObject, limit: number) {
  const stream = file.nodeStream("nodebuffer") as Readable;
  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;
    stream.on("data", (chunk: Buffer | Uint8Array) => {
      const current = Buffer.from(chunk);
      total += current.length;
      if (total > limit) {
        settled = true;
        stream.destroy();
        reject(new Error("The 3MF package contains an oversized XML entry."));
      } else {
        chunks.push(current);
      }
    });
    stream.on("error", (error) => { if (!settled) reject(error); });
    stream.on("end", () => { if (!settled) resolve(Buffer.concat(chunks, total)); });
  });
  return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
}

function containsOrderedTags(xml: string, tags: string[]) {
  let position = 0;
  for (const tag of tags) {
    let index = xml.indexOf(tag, position);
    while (index >= 0) {
      const next = xml[index + tag.length];
      if (next === ">" || /\s/.test(next ?? "")) break;
      index = xml.indexOf(tag, index + tag.length);
    }
    if (index < 0) return false;
    position = index + tag.length;
  }
  return true;
}

export async function validateLibraryContent(kind: string, contentType: string, bytes: Uint8Array): Promise<LibraryKind> {
  if (kind !== "project" && kind !== "3mf") throw new Error("Unsupported library file type.");
  const maxBytes = kind === "project" ? PROJECT_LIMIT : MODEL_LIMIT;
  const expectedType = kind === "project" ? "application/json" : "application/vnd.ms-package.3dmanufacturing-3dmodel+xml";
  if (bytes.length < 1 || bytes.length > maxBytes || contentType.split(";")[0].trim().toLowerCase() !== expectedType) {
    throw new Error("The file is empty, too large, or has an unsupported content type.");
  }
  if (kind === "project") {
    parseProject(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } else {
    try {
      const archive = await JSZip.loadAsync(bytes);
      const typesFile = archive.file("[Content_Types].xml");
      const relationshipsFile = archive.file("_rels/.rels");
      const modelFile = archive.file("3D/3dmodel.model");
      if (Object.keys(archive.files).length > 10000 || !typesFile || !relationshipsFile || !modelFile ||
          typesFile.dir || relationshipsFile.dir || modelFile.dir) throw new Error();
      const [types, relationships, model] = await Promise.all([
        readZipText(typesFile, PACKAGE_XML_LIMIT),
        readZipText(relationshipsFile, PACKAGE_XML_LIMIT),
        readZipText(modelFile, MODEL_XML_LIMIT),
      ]);
      const modelStructure = containsOrderedTags(model, [
        "<model", "<resources", "</resources", "<build", "</build", "</model",
      ]);
      if (!/<Types\b[\s\S]*<\/Types\s*>/i.test(types) ||
          !/<Default\b[^>]*Extension=["']model["'][^>]*ContentType=["'][^"']*3dmanufacturing-3dmodel\+xml["'][^>]*\/?>/i.test(types) ||
          !/<Relationships\b[\s\S]*<\/Relationships\s*>/i.test(relationships) ||
          !/<Relationship\b[^>]*Target=["']\/3D\/3dmodel\.model["'][^>]*\/?>/i.test(relationships) ||
          !modelStructure ||
          /<!DOCTYPE|<!ENTITY/i.test(types + relationships + model)) throw new Error();
    } catch (error) {
      if (error instanceof Error && error.message.includes("oversized XML")) throw error;
      throw new Error("The file is not a valid 3MF package.");
    }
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
  const temporaryPath = path.join(directory, `.${id}.tmp`);
  const handle = await open(temporaryPath, "wx", 0o600);
  try {
    await handle.writeFile(bytes);
  } catch (error) {
    await handle.close();
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
  await handle.close();
  try {
    await rename(temporaryPath, filePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
  const info = await lstat(filePath);
  return { id, name: normalizeLibraryName(name), kind, size: info.size, modifiedAt: info.mtime.toISOString() };
}

export async function updateLibraryFile(
  directory: string,
  id: string,
  kind: LibraryKind,
  bytes: Uint8Array,
): Promise<LibraryEntry | null> {
  if (!UUID.test(id)) return null;
  await mkdir(directory, { recursive: true });
  const files = await readdir(directory);
  const oldName = files.find((fileName) => {
    const match = ENTRY_FILE.exec(fileName);
    const extension = kind === "project" ? "json" : "3mf";
    return match?.[2].toLowerCase() === id.toLowerCase() && match[3].toLowerCase() === extension;
  });
  if (!oldName) return null;
  const oldPath = path.join(directory, oldName);
  const oldInfo = await lstat(oldPath);
  if (!oldInfo.isFile()) return null;
  const filePath = oldPath;
  const safeName = oldName.slice(0, oldName.lastIndexOf("--"));
  const temporaryPath = path.join(directory, `.${randomUUID()}.tmp`);
  const handle = await open(temporaryPath, "wx", 0o600);
  try {
    await handle.writeFile(bytes);
  } catch (error) {
    await handle.close();
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
  await handle.close();
  try {
    await rename(temporaryPath, filePath);
  } catch (error) {
    await unlink(temporaryPath).catch(() => undefined);
    throw error;
  }
  const info = await lstat(filePath);
  return { id: id.toLowerCase(), name: safeName, kind, size: info.size, modifiedAt: info.mtime.toISOString() };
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
    const info = await lstat(filePath);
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
  const filePath = path.join(directory, fileName);
  const info = await lstat(filePath);
  if (!info.isFile()) return null;
  const entry = (await listLibraryFiles(directory)).find((candidate) => candidate.id === id.toLowerCase());
  if (!entry) return null;
  return { entry, bytes: await readFile(filePath) };
}

export async function deleteLibraryFile(directory: string, id: string) {
  if (!UUID.test(id)) return false;
  const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const fileName = files.find((name) => {
    const match = ENTRY_FILE.exec(name);
    return match?.[2].toLowerCase() === id.toLowerCase();
  });
  if (!fileName) return false;
  const filePath = path.join(directory, fileName);
  const info = await lstat(filePath);
  if (!info.isFile()) return false;
  await unlink(filePath);
  return true;
}
