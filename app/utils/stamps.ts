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
  "dog", "cat", "rabbit", "fox", "moose", "fish", "bird",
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
      "M 50 31 C 40 25 37 15 43 7 C 47 1 53 1 57 7 C 63 15 60 25 50 31 Z " +
      "M 59 39 C 64 28 75 25 83 31 C 90 36 87 43 80 47 C 72 51 64 47 59 39 Z " +
      "M 61 52 C 72 47 82 52 83 61 C 84 70 76 72 69 67 C 63 64 60 58 61 52 Z " +
      "M 56 61 C 66 68 68 79 61 86 C 55 92 49 87 47 80 C 44 72 48 65 56 61 Z " +
      "M 44 61 C 41 73 31 78 22 73 C 14 69 18 61 24 56 C 30 51 38 54 44 61 Z " +
      "M 39 50 C 29 57 18 54 15 45 C 12 37 20 33 27 35 C 35 37 39 43 39 50 Z " +
      "M 42 39 C 31 35 28 24 34 16 C 39 9 46 14 49 21 C 52 28 49 35 42 39 Z " +
      "M 42 48 C 42 40 47 36 53 38 C 60 40 63 47 61 54 C 59 62 51 64 45 59 C 41 56 40 52 42 48 Z",
    ),
  },
  club: {
    label: "Club",
    category: "stamp",
    layers: mono(
      "M 50 46 C 36 46 29 35 34 25 C 39 15 51 17 56 27 C 57 12 72 8 80 18 C 88 28 81 42 68 45 " +
      "C 80 49 82 63 73 70 C 65 77 55 72 52 64 L 57 95 L 41 95 L 47 64 C 43 75 29 77 22 68 C 15 59 22 47 34 45 C 22 42 15 29 22 19 C 30 7 47 15 50 31 Z",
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
  dog: {
    label: "Dog",
    category: "clipart",
    layers: [
      color("M 20 47 C 19 36 27 29 39 30 C 48 18 68 20 75 32 C 87 33 93 43 89 52 C 87 58 81 62 74 62 L 70 82 L 60 82 L 57 62 L 39 62 L 35 82 L 25 82 L 25 59 C 22 56 20 52 20 47 Z", "#C66A32"),
      color("M 30 37 C 19 26 14 29 16 43 C 17 50 22 54 29 53 Z M 72 36 C 78 24 87 26 85 41 C 84 47 80 51 73 51 Z", "#85451F"),
      color("M 46 44 C 51 39 65 39 71 45 C 69 54 63 59 56 59 C 49 59 44 53 46 44 Z M 53 53 C 58 50 67 52 69 57 C 66 62 59 64 54 61 Z", "#F5D6A9"),
      color("M 41 40 C 46 36 51 39 50 44 C 49 48 44 48 41 45 Z M 67 39 C 71 37 75 41 73 45 C 71 48 67 47 66 44 Z M 52 49 C 55 46 61 46 64 49 C 63 54 54 55 52 49 Z", "#382820"),
      color("M 19 45 C 12 40 10 34 13 29 C 19 34 21 40 20 45 Z", "#C66A32"),
    ],
  },
  cat: {
    label: "Cat",
    category: "clipart",
    layers: [
      color("M 22 58 C 20 46 28 38 40 39 C 49 30 67 31 75 40 C 85 42 89 52 84 61 C 80 68 71 70 61 67 L 58 84 L 49 84 L 46 67 L 35 69 C 30 77 23 75 23 69 Z", "#747E83"),
      color("M 32 43 L 30 20 C 30 17 33 16 36 19 L 49 33 Z M 60 33 L 74 18 C 77 15 80 18 79 22 L 77 44 Z", "#59636A"),
      color("M 35 23 L 36 22 L 45 33 L 39 36 Z M 65 33 L 76 21 L 75 35 L 70 39 Z", "#E78A91"),
      color("M 43 46 C 47 41 54 42 56 48 C 54 54 47 55 43 51 Z M 65 47 C 68 42 74 44 74 49 C 73 54 67 55 64 51 Z M 53 54 C 57 51 63 53 64 57 C 62 61 55 61 53 54 Z", "#F5E9D1"),
      color("M 41 44 C 44 40 49 42 49 46 C 49 50 44 51 42 48 Z M 66 44 C 69 41 73 43 73 47 C 72 50 67 50 66 47 Z M 54 53 C 56 50 61 50 63 53 L 59 57 Z", "#25292A"),
    ],
  },
  rabbit: {
    label: "Rabbit",
    category: "clipart",
    layers: [
      color("M 23 68 C 22 55 31 48 43 49 C 47 39 60 36 70 42 C 80 47 83 58 77 67 C 72 75 60 77 51 72 L 47 86 L 36 86 L 35 72 C 30 76 24 74 23 68 Z M 48 44 C 39 31 36 12 42 8 C 49 5 55 27 57 41 Z M 61 42 C 59 24 64 8 71 9 C 78 11 72 32 68 45 Z", "#E8E2D6"),
      color("M 45 37 C 41 26 41 15 44 13 C 48 19 51 30 53 39 Z M 64 39 C 65 26 68 17 71 15 C 73 23 69 34 66 41 Z", "#E7A0A1"),
      color("M 50 54 C 55 49 63 49 68 54 C 67 62 62 66 57 66 C 51 65 48 60 50 54 Z", "#FFFFFF"),
      color("M 44 49 C 48 45 52 47 52 51 C 51 55 46 55 44 52 Z M 67 49 C 70 46 74 48 74 52 C 73 55 68 55 67 52 Z M 55 57 C 58 54 63 55 64 58 L 60 62 Z", "#45413E"),
    ],
  },
  fox: {
    label: "Fox",
    category: "clipart",
    layers: [
      color("M 17 58 C 23 44 35 38 48 40 C 57 30 72 30 80 40 L 88 31 L 88 51 C 91 60 84 68 74 68 L 69 84 L 58 84 L 56 65 L 37 65 L 31 83 L 20 83 L 25 62 Z", "#D97535"),
      color("M 69 42 L 77 20 L 85 34 L 90 31 L 88 47 Z M 73 44 L 78 28 L 83 38 Z", "#F1C7A5"),
      color("M 38 51 C 44 46 50 48 52 54 C 49 62 41 63 37 58 Z M 65 52 C 69 48 75 50 76 55 C 73 62 67 62 64 58 Z M 50 59 C 55 55 61 55 66 59 C 62 68 54 69 50 59 Z", "#FFF0D7"),
      color("M 41 49 C 44 46 48 48 48 51 C 47 55 42 55 41 52 Z M 66 50 C 69 47 73 49 73 52 C 72 56 67 55 66 52 Z M 52 59 C 55 56 61 56 64 59 L 58 64 Z", "#3B2820"),
    ],
  },
  moose: {
    label: "Moose",
    category: "clipart",
    layers: [
      color("M 27 49 C 27 39 35 32 45 32 C 49 25 61 25 66 33 C 77 34 82 43 78 52 C 75 60 67 62 60 60 L 58 82 L 48 82 L 46 60 L 37 61 C 30 59 27 55 27 49 Z", "#795139"),
      color("M 38 36 C 28 29 23 20 25 13 C 33 16 39 22 43 30 M 64 33 C 69 24 77 18 84 18 C 83 27 77 34 69 39 M 29 31 C 21 31 16 27 14 21 C 23 20 29 23 34 28 M 75 33 C 82 30 87 25 88 20 C 80 21 75 25 71 30", "#A98758"),
      color("M 43 43 C 48 39 54 40 56 45 C 54 51 47 52 43 48 Z M 63 44 C 67 40 72 42 73 47 C 71 52 65 52 62 48 Z M 52 51 C 57 48 63 49 65 54 C 61 60 55 60 52 51 Z", "#E4C99B"),
      color("M 43 42 C 46 39 50 41 50 44 C 49 48 45 49 43 46 Z M 64 42 C 67 39 71 41 71 45 C 70 48 65 48 64 45 Z M 53 52 C 56 49 61 49 64 52 L 59 56 Z", "#2B211B"),
    ],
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
