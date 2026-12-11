import { NextResponse } from "next/server";
import { libraryDirectory, readLibraryFile } from "../../../utils/sharedLibrary";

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
