import { NextResponse } from "next/server";
import { libraryDirectory, readLibraryRequestBody, sameOriginRequest } from "../../../utils/sharedLibrary";
import { readSharedThreeMfProfiles, writeSharedThreeMfProfiles } from "../../../utils/sharedThreeMfProfiles";
import { parseThreeMfProfileSet } from "../../../utils/threeMfProfiles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const MAX_BYTES = 1_000_000;

export async function GET() {
  try {
    return NextResponse.json(await readSharedThreeMfProfiles(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Could not read the shared 3MF profiles." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ error: "Only requests from this app are accepted." }, { status: 403 });
  }
  const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return NextResponse.json({ error: "Use JSON to save 3MF profiles." }, { status: 415 });
  }
  let bytes: Uint8Array;
  try {
    bytes = await readLibraryRequestBody(request, MAX_BYTES);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read the 3MF profiles.";
    return NextResponse.json({ error: message }, { status: message.includes("too large") ? 413 : 400 });
  }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    const profiles = parseThreeMfProfileSet(parsed);
    return NextResponse.json(await writeSharedThreeMfProfiles(profiles, libraryDirectory()), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid 3MF profiles.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
