export const bambuColors = [
  { name: "Black", hex: "#202020" },
  { name: "White", hex: "#E8E8E8" },
  { name: "Blue", hex: "#1E3A8A" },
  { name: "Red", hex: "#DC2626" },
  { name: "Green", hex: "#15803D" },
  { name: "Yellow", hex: "#FCD34D" },
  { name: "Orange", hex: "#F97316" },
  { name: "Purple", hex: "#7C3AED" },
];

export function colorName(hex: string) {
  return bambuColors.find((color) => color.hex.toLowerCase() === hex.toLowerCase())?.name ?? hex.toUpperCase();
}
