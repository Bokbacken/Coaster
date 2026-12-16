export interface SoundTrackNote {
  name: string;
  lengthMm: number;
  spacingMm: number;
}

export interface SoundTrackSettings {
  version: 1;
  widthMm: number;
  ridgeHeightMm: number;
  color: string;
  notes: SoundTrackNote[];
}

export interface SoundTrackPlacement {
  settings: SoundTrackSettings;
  matrix: [number, number, number, number, number, number];
}

export const DEFAULT_SOUND_TRACK_NOTES = [
  { name: "F4", lengthMm: 12, spacingMm: 0.45 },
  { name: "E4", lengthMm: 12, spacingMm: 0.48 },
  { name: "D4", lengthMm: 10, spacingMm: 0.54 },
  { name: "C4", lengthMm: 16, spacingMm: 0.6 },
];

export function soundTrackRidgeLines(settings: SoundTrackSettings, mmPerPixel: number): number[] {
  if (!isSoundTrackSettings(settings) || !Number.isFinite(mmPerPixel) || mmPerPixel <= 0) return [];
  const totalLength = settings.notes.reduce((sum, note) => sum + note.lengthMm, 0);
  let cursor = -totalLength / (2 * mmPerPixel);
  const lines: number[] = [];
  for (const note of settings.notes) {
    const spacing = note.spacingMm / mmPerPixel;
    const end = cursor + note.lengthMm / mmPerPixel;
    while (cursor < end - 1e-8) {
      const step = Math.min(spacing, end - cursor);
      lines.push(cursor + step * 0.75);
      cursor += step;
    }
  }
  return lines;
}

export function parseSoundTrackNotes(value: string): SoundTrackNote[] {
  if (typeof value !== "string" || value.length > 2000) throw new Error("Enter up to 32 sound-track notes.");
  const rows = value.split(/\r?\n/).map((row) => row.trim()).filter(Boolean);
  if (!rows.length || rows.length > 32) throw new Error("Enter between 1 and 32 sound-track notes.");
  const notes = rows.map((row) => {
    const match = /^([a-z0-9#_-]{1,8})\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)$/i.exec(row);
    if (!match) throw new Error("Use one note per line: name, length in mm, spacing in mm.");
    const [, name, length, spacing] = match;
    return { name, lengthMm: Number(length), spacingMm: Number(spacing) };
  });
  if (notes.some((note) => !Number.isFinite(note.lengthMm) || note.lengthMm <= 0 || note.lengthMm > 200 ||
      !Number.isFinite(note.spacingMm) || note.spacingMm < 0.3 || note.spacingMm > 5) ||
      notes.reduce((sum, note) => sum + note.lengthMm, 0) > 200) {
    throw new Error("Each length must be over 0 and at most 200 mm, total length at most 200 mm, and spacing 0.3–5 mm.");
  }
  return notes;
}

export function isSoundTrackSettings(value: unknown): value is SoundTrackSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (Object.keys(value).some((key) => !["version", "widthMm", "ridgeHeightMm", "color", "notes"].includes(key))) return false;
  const settings = value as Partial<SoundTrackSettings>;
  return settings.version === 1 &&
    typeof settings.widthMm === "number" && Number.isFinite(settings.widthMm) && settings.widthMm >= 1 && settings.widthMm <= 30 &&
    typeof settings.ridgeHeightMm === "number" && Number.isFinite(settings.ridgeHeightMm) && settings.ridgeHeightMm >= 0.2 && settings.ridgeHeightMm <= 1 &&
    typeof settings.color === "string" && /^#[0-9a-f]{6}$/i.test(settings.color) &&
    Array.isArray(settings.notes) && settings.notes.length >= 1 && settings.notes.length <= 32 &&
    settings.notes.every((note) => note && typeof note === "object" && !Array.isArray(note) &&
      Object.keys(note).every((key) => ["name", "lengthMm", "spacingMm"].includes(key)) &&
      typeof note.name === "string" && /^[a-z0-9#_-]{1,8}$/i.test(note.name) &&
      typeof note.lengthMm === "number" && Number.isFinite(note.lengthMm) && note.lengthMm > 0 && note.lengthMm <= 200 &&
      typeof note.spacingMm === "number" && Number.isFinite(note.spacingMm) && note.spacingMm >= 0.3 && note.spacingMm <= 5) &&
    settings.notes.reduce((sum, note) => sum + note.lengthMm, 0) <= 200;
}
