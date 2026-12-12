import { NextResponse } from "next/server";
import { libraryDirectory, sameOriginRequest } from "../../../utils/sharedLibrary";
import { readSharedFilamentRegister, writeSharedFilamentRegister } from "../../../utils/sharedFilament";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 1_000_000;

export async function GET() {
  try {
    const register = await readSharedFilamentRegister();
    if (!register) return NextResponse.json({ error: "No shared filament register has been saved yet." }, { status: 404 });
    return NextResponse.json(register, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not read the shared filament register." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ error: "Only requests from this app are accepted." }, { status: 403 });
  }
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json({ error: "Use JSON to save the filament register." }, { status: 415 });
  }
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BYTES) {
    return NextResponse.json({ error: "Filament register is too large (maximum 1 MB)." }, { status: 413 });
  }
  if (!request.body) return NextResponse.json({ error: "No filament register was received." }, { status: 400 });
  let bytes: Uint8Array;
  try {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BYTES) {
        await reader.cancel();
        return NextResponse.json({ error: "Filament register is too large (maximum 1 MB)." }, { status: 413 });
      }
      chunks.push(value);
    }
    bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
  } catch {
    return NextResponse.json({ error: "Could not read the filament register." }, { status: 400 });
  }
  try {
    const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (body === null || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).some((key) => key !== "version" && key !== "items" && key !== "amsCount") ||
        (body as { version?: unknown }).version !== 1) {
      throw new Error("Unsupported shared filament register format.");
    }
    const { items, amsCount } = body as { items?: unknown; amsCount?: unknown };
    const register = await writeSharedFilamentRegister(items, amsCount, libraryDirectory());
    return NextResponse.json(register, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid filament register.";
    const status = message.includes("too large") ? 413 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
