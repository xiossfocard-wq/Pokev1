export const BINDER_COLORS: { value: string; label: string; hex: string }[] = [
  { value: "ember", label: "Orange", hex: "#C9761E" },
  { value: "rust", label: "Rouge", hex: "#A8323A" },
  { value: "moss", label: "Vert", hex: "#2F7D57" },
  { value: "sky", label: "Bleu", hex: "#2B6CB0" },
  { value: "violet", label: "Violet", hex: "#6B46A8" },
  { value: "slate", label: "Gris", hex: "#4A5163" },
];

export const binderHex = (color: string) =>
  BINDER_COLORS.find((c) => c.value === color)?.hex ?? BINDER_COLORS[0].hex;
