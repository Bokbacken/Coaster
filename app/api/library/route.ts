import { NextResponse } from "next/server";
import {
  libraryDirectory,
  listLibraryFiles,
  normalizeLibraryName,
  readLibraryRequestBody,
  sameOriginRequest,
  saveLibraryFile,
  validateLibraryContent,
} from "../../utils/sharedLibrary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await listLibraryFiles(libraryDirectory()), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Could not read the shared library." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ error: "Only requests from this app are accepted." }, { status: 403 });
  }
  const params = new URL(request.url).searchParams;
  const kind = params.get("kind") ?? "";
  const contentType = request.headers.get("content-type") ?? "";
  const maxBytes = kind === "project" ? 12 * 1024 * 1024 : kind === "3mf" ? 100 * 1024 * 1024 : 0;
  if (!maxBytes) return NextResponse.json({ error: "Unsupported file type." }, { status: 400 });
  let bytes: Uint8Array;
  let validKind: "project" | "3mf";
  try {
    bytes = await readLibraryRequestBody(request, maxBytes);
    validKind = await validateLibraryContent(kind, contentType, bytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save this file.";
    const status = message.includes("too large") || message.includes("oversized") || message.includes("empty") ? 413 : 400;
    return NextResponse.json({ error: message }, { status });
  }
  try {
    const name = normalizeLibraryName(params.get("name") ?? "");
    const entry = await saveLibraryFile(libraryDirectory(), name, validKind, bytes);
    return NextResponse.json(entry, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not write to the shared library folder." }, { status: 500 });
  }
}
