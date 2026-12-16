import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { readSharedThreeMfProfiles, writeSharedThreeMfProfiles } from "../app/utils/sharedThreeMfProfiles.ts";
import { parseThreeMfProfileSet } from "../app/utils/threeMfProfiles.ts";

test("shared 3MF profiles fall back to starter JSON and save atomically", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "coaster-3mf-profiles-"));
  try {
    const starter = await readSharedThreeMfProfiles(directory);
    assert.equal(starter.defaultProfileId, "x1c-coaster-pla");
    const updated = { ...starter, defaultProfileId: starter.profiles[0].id };
    assert.deepEqual(await writeSharedThreeMfProfiles(updated, directory), updated);
    assert.deepEqual(parseThreeMfProfileSet(await readFile(path.join(directory, "3mf-profiles.json"), "utf8")), updated);
    await assert.rejects(() => writeSharedThreeMfProfiles({ ...updated, defaultProfileId: "missing" }, directory));
    assert.deepEqual(await readSharedThreeMfProfiles(directory), updated);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
