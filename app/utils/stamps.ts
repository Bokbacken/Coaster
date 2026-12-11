import type { FabricObject } from "fabric";
import type { Stamp } from "./types";

export interface StampLayer {
  path: string;
  /** Omitted for single-color stamps, which use the currently selected color. */
  color?: string;
}

export interface StampGraphic {
  label: string;
  category: "stamp" | "clipart";
  layers: StampLayer[];
}

export const stampIds = [
  "heart", "star", "diamond", "grid2x2", "flower", "club", "spade",
  "dogPaw", "catPaw", "rabbitPaw", "moosePaw",
] as const satisfies readonly Stamp[];

export const clipartIds = [
  "fish", "bird",
] as const satisfies readonly Stamp[];

const mono = (path: string): StampLayer[] => [{ path }];
const color = (path: string, fill: string): StampLayer => ({ path, color: fill });

/** Original built-in vector art. All artwork is authored in a 100 × 100 view box. */
export const stampGraphics: Record<Stamp, StampGraphic> = {
  heart: {
    label: "Heart",
    category: "stamp",
    layers: mono("M 50 91 C 40 80 5 56 5 30 C 5 4 38 0 50 22 C 62 0 95 4 95 30 C 95 56 60 80 50 91 Z"),
  },
  star: {
    label: "Star",
    category: "stamp",
    layers: mono("M 50 2 L 61 36 L 97 36 L 68 57 L 79 92 L 50 71 L 21 92 L 32 57 L 3 36 L 39 36 Z"),
  },
  diamond: {
    label: "Diamond",
    category: "stamp",
    layers: mono("M 50 2 L 98 50 L 50 98 L 2 50 Z"),
  },
  grid2x2: {
    label: "2 × 2 grid",
    category: "stamp",
    layers: mono("M 3 3 L 45 3 L 45 45 L 3 45 Z M 55 3 L 97 3 L 97 45 L 55 45 Z M 3 55 L 45 55 L 45 97 L 3 97 Z M 55 55 L 97 55 L 97 97 L 55 97 Z"),
  },
  flower: {
    label: "Flower",
    category: "stamp",
    layers: mono(
      "M 50 8 C 38 18 42 31 50 39 C 58 31 62 18 50 8 Z " +
      "M 92 50 C 82 38 69 42 61 50 C 69 58 82 62 92 50 Z " +
      "M 50 92 C 62 82 58 69 50 61 C 42 69 38 82 50 92 Z " +
      "M 8 50 C 18 62 31 58 39 50 C 31 42 18 38 8 50 Z " +
      "M 79.7 20.3 C 64 19 58 31 58 42 C 69 42 81 36 79.7 20.3 Z " +
      "M 79.7 79.7 C 81 64 69 58 58 58 C 58 69 64 81 79.7 79.7 Z " +
      "M 20.3 79.7 C 36 81 42 69 42 58 C 31 58 19 64 20.3 79.7 Z " +
      "M 20.3 20.3 C 19 36 31 42 42 42 C 42 31 36 19 20.3 20.3 Z " +
      "M 42 42 C 46 37 54 37 58 42 C 63 46 63 54 58 58 C 54 63 46 63 42 58 C 37 54 37 46 42 42 Z",
    ),
  },
  club: {
    label: "Club",
    category: "stamp",
    layers: mono(
      "M 50 12 C 38 12 32 22 35 33 C 23 27 12 35 14 47 C 16 60 30 63 42 54 " +
      "C 41 68 37 81 31 91 L 69 91 C 63 81 59 68 58 54 " +
      "C 70 63 84 60 86 47 C 88 35 77 27 65 33 C 68 22 62 12 50 12 Z",
    ),
  },
  spade: {
    label: "Spade",
    category: "stamp",
    layers: mono(
      "M 50 4 C 41 17 10 34 8 54 C 6 72 27 79 43 64 C 42 75 39 85 34 95 L 66 95 C 61 85 58 75 57 64 C 73 79 94 72 92 54 C 90 34 59 17 50 4 Z",
    ),
  },
  dogPaw: {
    label: "Dog paw",
    category: "stamp",
    layers: mono(
      "M 18 35 C 10 28 10 15 18 11 C 27 7 34 17 34 28 C 34 37 26 41 18 35 Z " +
      "M 39 27 C 33 18 36 6 45 4 C 55 2 60 14 57 25 C 55 34 45 35 39 27 Z " +
      "M 64 27 C 61 15 67 5 76 7 C 86 9 88 21 82 30 C 77 38 67 36 64 27 Z " +
      "M 82 39 C 78 29 84 20 93 23 C 102 26 103 38 96 45 C 90 51 83 47 82 39 Z " +
      "M 23 64 C 24 49 36 39 51 40 C 65 40 76 49 78 63 C 80 78 68 89 51 90 C 34 91 22 80 23 64 Z",
    ),
  },
  catPaw: {
    label: "Cat paw",
    category: "stamp",
    layers: mono(
      "M 15 34 C 10 26 13 14 20 12 C 29 9 34 20 31 31 C 29 39 20 41 15 34 Z " +
      "M 36 25 C 32 15 38 5 46 6 C 54 7 57 18 52 28 C 48 36 39 34 36 25 Z " +
      "M 61 25 C 59 15 65 6 73 8 C 82 10 83 21 77 29 C 72 36 64 34 61 25 Z " +
      "M 81 35 C 78 25 84 16 92 19 C 100 22 100 33 94 40 C 88 46 82 43 81 35 Z " +
      "M 25 62 C 26 49 37 41 50 42 C 63 43 74 51 75 64 C 76 78 66 87 51 88 C 36 89 24 77 25 62 Z",
    ),
  },
  rabbitPaw: {
    label: "Rabbit paw",
    category: "stamp",
    layers: mono(
      "M 19 42 C 13 31 14 10 21 7 C 29 4 34 23 32 38 C 31 46 23 49 19 42 Z " +
      "M 40 34 C 35 22 38 4 46 3 C 54 2 58 20 55 34 C 53 44 44 44 40 34 Z " +
      "M 64 37 C 61 22 66 7 74 8 C 82 9 83 28 78 41 C 75 49 66 47 64 37 Z " +
      "M 84 48 C 82 39 87 29 94 31 C 102 34 102 44 97 51 C 92 57 85 55 84 48 Z " +
      "M 30 66 C 31 52 41 46 53 47 C 67 48 76 57 75 70 C 74 84 63 91 51 91 C 37 91 29 81 30 66 Z",
    ),
  },
  moosePaw: {
    label: "Moose track",
    category: "stamp",
    layers: mono(
      "M 9 47 C 12 31 28 18 43 16 C 49 15 50 22 48 31 C 46 41 40 53 30 61 C 20 69 6 62 9 47 Z " +
      "M 91 47 C 88 31 72 18 57 16 C 51 15 50 22 52 31 C 54 41 60 53 70 61 C 80 69 94 62 91 47 Z " +
      "M 25 78 C 30 69 39 65 45 70 C 49 74 48 82 43 88 C 37 95 27 92 25 85 Z " +
      "M 75 78 C 70 69 61 65 55 70 C 51 74 52 82 57 88 C 63 95 73 92 75 85 Z",
    ),
  },
  fish: {
    label: "Fish",
    category: "clipart",
    layers: [
      color("M 18 50 C 29 33 51 29 70 39 L 87 26 L 84 48 L 95 50 L 84 53 L 87 75 L 70 61 C 51 71 29 67 18 50 Z", "#4D9FB3"),
      color("M 45 37 C 52 42 56 48 57 54 C 50 58 45 62 42 66 C 38 56 38 46 45 37 Z", "#F2C75C"),
      color("M 25 48 C 29 43 34 43 37 48 C 37 53 31 55 26 52 Z", "#FFFFFF"),
      color("M 29 47 C 32 45 35 47 35 50 C 34 53 30 53 29 50 Z", "#263B48"),
    ],
  },
  bird: {
    label: "Bird",
    category: "clipart",
    layers: [
      color("M 20 58 C 22 43 35 34 51 36 C 62 37 70 45 72 55 L 91 60 L 73 66 C 66 79 50 84 37 77 C 26 73 20 67 20 58 Z", "#E6B64F"),
      color("M 39 57 C 46 45 59 44 67 53 C 59 64 49 70 38 69 Z", "#D88145"),
      color("M 20 57 L 6 50 L 16 67 L 27 65 Z", "#E17D4F"),
      color("M 55 44 C 58 39 65 39 68 44 C 67 50 60 52 55 48 Z", "#FFFFFF"),
      color("M 60 44 C 63 42 66 44 66 47 C 65 50 61 50 60 47 Z", "#33302A"),
    ],
  },
};

export function minimumStampSize(stamp: Stamp, coasterDiameter: number): number {
  const diameter = Number.isFinite(coasterDiameter) && coasterDiameter > 0 ? coasterDiameter : 100;
  const isClipart = stampGraphics[stamp].category === "clipart";
  return Math.max(isClipart ? 100 : 20, Math.ceil((isClipart ? 8000 : 3200) / diameter));
}

/** Compatibility export for callers that need a single monochrome path. */
export const stampPaths = Object.fromEntries(
  Object.entries(stampGraphics).map(([id, graphic]) => [id, graphic.layers.map((layer) => layer.path).join(" ")]),
) as Record<Stamp, string>;

/** Build a selectable Fabric group so every clipart color remains a real layer. */
export function createStampObject(
  fabric: Pick<typeof import("fabric"), "Path" | "Group">,
  stamp: Stamp,
  selectedColor: string,
  size: number,
  coasterDiameter = 100,
): FabricObject {
  const graphic = stampGraphics[stamp];
  const paths = graphic.layers.map((layer) => new fabric.Path(layer.path, {
    fill: layer.color ?? selectedColor,
    strokeWidth: 0,
    objectCaching: false,
  }));
  const group = new fabric.Group(paths, {
    left: 300,
    top: 300,
    originX: "center",
    originY: "center",
    objectCaching: false,
  });
  const minimumSize = minimumStampSize(stamp, coasterDiameter);
  const clampedSize = Math.max(minimumSize, Math.min(600, size || 80));
  group.scale(clampedSize / Math.max(group.width, group.height));
  group.setCoords();
  return group;
}
