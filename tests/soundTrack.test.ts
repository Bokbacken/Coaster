import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SOUND_TRACK_NOTES, parseSoundTrackNotes, soundTrackRidgeLines } from "../app/utils/soundTrack.ts";

test("parses note segments and keeps the prototype track within its limits", () => {
  const text = DEFAULT_SOUND_TRACK_NOTES.map(({ name, lengthMm, spacingMm }) =>
    `${name}, ${lengthMm}, ${spacingMm}`).join("\n");
  assert.deepEqual(parseSoundTrackNotes(text), DEFAULT_SOUND_TRACK_NOTES);
  assert.equal(parseSoundTrackNotes("C4, 10, 0.5")[0].lengthMm, 10);
});

test("rejects malformed, oversized, and out-of-range note sequences", () => {
  for (const value of [
    "", "C4,ten,0.5", Array(33).fill("C4,1,0.5").join("\n"),
    "C4,201,0.5", "C4,1,0.2", "C4,101,0.5\nD4,100,0.5",
  ]) assert.throws(() => parseSoundTrackNotes(value));
});

test("computes preview ridge marks from each note's length and spacing", () => {
  const settings = {
    version: 1 as const, widthMm: 5, ridgeHeightMm: 0.6, color: "#123456",
    notes: [{ name: "C4", lengthMm: 10, spacingMm: 2 }],
  };
  assert.deepEqual(soundTrackRidgeLines(settings, 1), [-3.5, -1.5, 0.5, 2.5, 4.5]);
  assert.deepEqual(soundTrackRidgeLines(settings, 0), []);
});
