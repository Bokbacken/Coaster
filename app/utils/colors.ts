export const bambuColors = [
  { name: "Black", hex: "#202020" },
  { name: "White", hex: "#E8E8E8" },
  { name: "Blue", hex: "#1E3A8A" },
  { name: "Red", hex: "#DC2626" },
  { name: "Green", hex: "#15803D" },
  { name: "Yellow", hex: "#FCD34D" },
  { name: "Orange", hex: "#F97316" },
  { name: "Purple", hex: "#7C3AED" },
  { name: "Dark gray", hex: "#52525B" },
  { name: "Light gray", hex: "#A1A1AA" },
  { name: "Ivory", hex: "#F5E9CB" },
  { name: "Brown", hex: "#783F24" },
  { name: "Tan", hex: "#C19A6B" },
  { name: "Pink", hex: "#EC4899" },
  { name: "Light pink", hex: "#F9A8D4" },
  { name: "Burgundy", hex: "#881337" },
  { name: "Light blue", hex: "#38BDF8" },
  { name: "Turquoise", hex: "#14B8A6" },
  { name: "Navy", hex: "#172554" },
  { name: "Lime", hex: "#84CC16" },
  { name: "Forest green", hex: "#14532D" },
  { name: "Olive", hex: "#787D39" },
  { name: "Gold", hex: "#CA8A04" },
  { name: "Lavender", hex: "#C4B5FD" },
];

export function colorName(hex: string) {
  return bambuColors.find((color) => color.hex.toLowerCase() === hex.toLowerCase())?.name ?? hex.toUpperCase();
}

/** Includes structural filaments and treats different casing as the same color. */
export function usedColors(base: string, colors: readonly string[], additional: readonly string[] = []): string[] {
  return [...new Set([base, ...colors, ...additional].map((color) => color.toUpperCase()))];
}
