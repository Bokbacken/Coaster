export type ThreeMfSetting = string | number | boolean | (string | number | boolean)[];
export interface ThreeMfProfile {
  id: string;
  name: string;
  machine: {
    model: string;
    settingsId: string;
    variant: string;
    technology: string;
    bedType: string;
  };
  process: {
    settingsId: string;
    inherits: string;
    settings: Record<string, ThreeMfSetting>;
  };
  filament: {
    settingsId: string;
    inherits: string;
    id: string;
    vendor: string;
    type: string;
    settings: Record<string, ThreeMfSetting>;
  };
}
export interface ThreeMfProfileSet {
  version: 1;
  defaultProfileId: string;
  profiles: ThreeMfProfile[];
}

const PROFILE_ID = /^[a-z0-9][a-z0-9._-]{0,59}$/i;
const SETTING_KEY = /^[a-z][a-z0-9_]{0,99}$/;
const MAX_FILE = 1_000_000;
const MAX_PROFILES = 30;
const MAX_SETTINGS = 500;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function exactKeys(value: Record<string, unknown>, expected: readonly string[]) {
  return Object.keys(value).length === expected.length &&
    Object.keys(value).every((key) => expected.includes(key));
}

function text(value: unknown, max = 120): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= max &&
    !/[\u0000-\u001f\u007f]/.test(value);
}

function parseSettings(value: unknown): Record<string, ThreeMfSetting> {
  if (!isRecord(value) || Object.keys(value).length > MAX_SETTINGS) {
    throw new Error("A 3MF profile has invalid or too many slicer settings.");
  }
  for (const [key, setting] of Object.entries(value)) {
    if (!SETTING_KEY.test(key) || ["__proto__", "constructor", "prototype"].includes(key)) {
      throw new Error("A 3MF profile contains an invalid setting name.");
    }
    const validScalar = (item: unknown) =>
      (typeof item === "string" && item.length <= 5000 && !/[\u0000]/.test(item)) ||
      typeof item === "boolean" ||
      (typeof item === "number" && Number.isFinite(item));
    if (Array.isArray(setting)) {
      if (setting.length > 64 || !setting.every(validScalar)) {
        throw new Error(`The "${key}" setting must contain only simple values.`);
      }
    } else if (!validScalar(setting)) {
      throw new Error(`The "${key}" setting must be a simple value or array.`);
    }
  }
  return value as Record<string, ThreeMfSetting>;
}

export function parseThreeMfProfileSet(input: string | unknown): ThreeMfProfileSet {
  if (typeof input === "string" && input.length > MAX_FILE) throw new Error("The 3MF profiles file is too large.");
  let value: unknown = input;
  if (typeof input === "string") {
    try { value = JSON.parse(input); } catch { throw new Error("This is not valid JSON."); }
  }
  if (!isRecord(value) || !exactKeys(value, ["version", "defaultProfileId", "profiles"]) ||
      value.version !== 1 || !Array.isArray(value.profiles) || value.profiles.length < 1 ||
      value.profiles.length > MAX_PROFILES) {
    throw new Error("Unsupported or invalid 3MF profiles file.");
  }
  const ids = new Set<string>();
  const profiles = value.profiles.map((profile): ThreeMfProfile => {
    if (!isRecord(profile) || !exactKeys(profile, ["id", "name", "machine", "process", "filament"]) ||
        typeof profile.id !== "string" || !PROFILE_ID.test(profile.id) || ids.has(profile.id) ||
        !text(profile.name, 120)) {
      throw new Error("A 3MF profile has an invalid or duplicate id/name.");
    }
    ids.add(profile.id);
    const { machine, process, filament } = profile;
    if (!isRecord(machine) || !exactKeys(machine, ["model", "settingsId", "variant", "technology", "bedType"]) ||
        !["model", "settingsId", "variant", "technology", "bedType"].every((key) => text(machine[key], 120)) ||
        !isRecord(process) || !exactKeys(process, ["settingsId", "inherits", "settings"]) ||
        !text(process.settingsId) || !text(process.inherits) ||
        !isRecord(filament) || !exactKeys(filament, ["settingsId", "inherits", "id", "vendor", "type", "settings"]) ||
        !text(filament.settingsId) || !text(filament.inherits) || !text(filament.id, 80) ||
        !text(filament.vendor, 80) || !text(filament.type, 80)) {
      throw new Error(`The "${profile.name}" profile has invalid printer, process, or filament details.`);
    }
    return {
      id: profile.id,
      name: profile.name.trim(),
      machine: machine as ThreeMfProfile["machine"],
      process: {
        settingsId: (process.settingsId as string).trim(),
        inherits: (process.inherits as string).trim(),
        settings: parseSettings(process.settings),
      },
      filament: {
        settingsId: (filament.settingsId as string).trim(),
        inherits: (filament.inherits as string).trim(),
        id: (filament.id as string).trim(),
        vendor: (filament.vendor as string).trim(),
        type: (filament.type as string).trim(),
        settings: parseSettings(filament.settings),
      },
    };
  });
  if (typeof value.defaultProfileId !== "string" || !ids.has(value.defaultProfileId)) {
    throw new Error("Choose a valid default 3MF profile.");
  }
  return { version: 1, defaultProfileId: value.defaultProfileId, profiles };
}

export function serializeThreeMfProfileSet(value: unknown): string {
  return JSON.stringify(parseThreeMfProfileSet(value), null, 2);
}

export function selectedThreeMfProfile(set: ThreeMfProfileSet, id: string): ThreeMfProfile {
  return set.profiles.find((profile) => profile.id === id) ??
    set.profiles.find((profile) => profile.id === set.defaultProfileId)!;
}
