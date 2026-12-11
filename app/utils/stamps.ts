import type { Stamp } from "./types";

/** Trusted, built-in paths in a 100 × 100 view box; no SVG input is accepted. */
export const stampPaths: Record<Stamp, string> = {
  heart:
    "M 50 91 C 40 80 5 56 5 30 C 5 4 38 0 50 22 C 62 0 95 4 95 30 C 95 56 60 80 50 91 Z",
  star:
    "M 50 2 L 61 36 L 97 36 L 68 57 L 79 92 L 50 71 L 21 92 L 32 57 L 3 36 L 39 36 Z",
  diamond: "M 50 2 L 98 50 L 50 98 L 2 50 Z",
  grid2x2:
    "M 3 3 H 45 V 45 H 3 Z M 55 3 H 97 V 45 H 55 Z M 3 55 H 45 V 97 H 3 Z M 55 55 H 97 V 97 H 55 Z",
};
