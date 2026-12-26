export const BINDER_COLORS: { value: string; label: string; hex: string }[] = [
  { value: "mer", label: "Bleu mer", hex: "#17506B" },
  { value: "rouge", label: "Rouge", hex: "#8E2A20" },
  { value: "vert", label: "Vert", hex: "#2F6440" },
  { value: "jaune", label: "Or", hex: "#A97A1F" },
  { value: "violet", label: "Violet", hex: "#59396F" },
  { value: "noir", label: "Noir", hex: "#33291F" },
];

export const binderHex = (color: string) =>
  BINDER_COLORS.find((c) => c.value === color)?.hex ?? BINDER_COLORS[0].hex;

/** Couverture assortie à une couleur de carte One Piece. */
export const coverFor = (cardColor: string) => (cardColor === "bleu" ? "mer" : cardColor);
