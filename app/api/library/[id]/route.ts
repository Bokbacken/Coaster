import { NextResponse } from "next/server";
import { deleteLibraryFile, libraryDirectory, readLibraryFile, readLibraryRequestBody, sameOriginRequest, updateLibraryFile, validateLibraryContent } from "../../../utils/sharedLibrary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const file = await readLibraryFile(libraryDirectory(), id);
    if (!file) return NextResponse.json({ error: "File not found." }, { status: 404 });
    const extension = file.entry.kind === "project" ? "json" : "3mf";
    const contentType = file.entry.kind === "project"
      ? "application/json"
      : "application/vnd.ms-package.3dmanufacturing-3dmodel+xml";
    return new Response(file.bytes, {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${file.entry.name}.${extension}"`,
        "Content-Length": String(file.bytes.byteLength),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Could not read this file." }, { status: 500 });
  }
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ error: "Only requests from this app are accepted." }, { status: 403 });
  }
  const { id } = await context.params;
  const query = new URL(request.url).searchParams;
  const kind = query.get("kind") ?? "";
  const contentType = request.headers.get("content-type") ?? "";
  if (kind !== "project" || contentType.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Only editable project files can be updated." }, { status: 400 });
  }
  try {
    const bytes = await readLibraryRequestBody(request, 12 * 1024 * 1024);
    const validKind = await validateLibraryContent(kind, contentType, bytes);
    const entry = await updateLibraryFile(libraryDirectory(), id, validKind, bytes);
    if (!entry) return NextResponse.json({ error: "The shared project no longer exists." }, { status: 404 });
    return NextResponse.json(entry, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not update this project.";
    const status = message.includes("too large") || message.includes("oversized") || message.includes("empty") ? 413 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ error: "Only requests from this app are accepted." }, { status: 403 });
  }
  try {
    const { id } = await context.params;
    const deleted = await deleteLibraryFile(libraryDirectory(), id);
    if (!deleted) return NextResponse.json({ error: "File not found." }, { status: 404 });
    return NextResponse.json({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not delete this file." }, { status: 500 });
  }
}
