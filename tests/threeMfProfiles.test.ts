import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  parseThreeMfProfileSet,
  selectedThreeMfProfile,
  serializeThreeMfProfileSet,
} from "../app/utils/threeMfProfiles.ts";

const starter = JSON.parse(await readFile("public/3mf-profiles.json", "utf8"));

test("starter profile contains the X1C printer, plate, custom process and zero-fan PLA setup", () => {
  const parsed = parseThreeMfProfileSet(starter);
  const profile = selectedThreeMfProfile(parsed, "missing");
  assert.equal(profile.machine.model, "Bambu Lab X1 Carbon");
  assert.equal(profile.machine.bedType, "Textured PEI Plate");
  assert.equal(profile.process.settingsId, "Coaster med text");
  assert.equal(profile.filament.settingsId, "Bambu PLA Basic @BBL X1C");
  assert.deepEqual(profile.filament.settings.additional_cooling_fan_speed, ["0"]);
  assert.deepEqual(parseThreeMfProfileSet(serializeThreeMfProfileSet(parsed)), parsed);
});

test("profiles allow several choices and require a matching default", () => {
  const second = { ...starter.profiles[0], id: "another-profile", name: "Another profile" };
  const parsed = parseThreeMfProfileSet({ ...starter, profiles: [...starter.profiles, second], defaultProfileId: second.id });
  assert.equal(selectedThreeMfProfile(parsed, second.id).name, second.name);
  assert.throws(() => parseThreeMfProfileSet({ ...starter, defaultProfileId: "missing" }));
  assert.throws(() => parseThreeMfProfileSet({ ...starter, profiles: [starter.profiles[0], starter.profiles[0]] }));
});

test("rejects malformed, oversized, nested and prototype-setting profile data", () => {
  assert.throws(() => parseThreeMfProfileSet("{"));
  assert.throws(() => parseThreeMfProfileSet(" ".repeat(1_000_001)));
  assert.throws(() => parseThreeMfProfileSet({ ...starter, profiles: [{
    ...starter.profiles[0], process: { ...starter.profiles[0].process, settings: { invalid: { execute: true } } },
  }] }));
  assert.throws(() => parseThreeMfProfileSet({ ...starter, profiles: [{
    ...starter.profiles[0], process: { ...starter.profiles[0].process, settings: JSON.parse('{"__proto__":"unsafe"}') },
  }] }));
});
