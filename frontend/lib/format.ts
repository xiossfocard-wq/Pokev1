import { ApiError } from "./api";

const cents = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const round = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});

export function eur(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : cents.format(value);
}

export const eurRound = (value: number) => round.format(value);

/** Version courte pour les vignettes : pas de centimes au-delà de 100 €. */
export function eurShort(value: number): string {
  return (value >= 100 ? round : cents).format(value);
}

export function signedEur(value: number): string {
  return `${value > 0 ? "+" : ""}${cents.format(value)}`;
}

/** « 12,50 » ou « 12.50 » → 12.5 ; vide → null ; illisible → undefined. */
export function parseEur(raw: string): number | null | undefined {
  const cleaned = raw.replace(/[\s€]/g, "").replace(",", ".");
  if (cleaned === "") return null;
  return /^\d{1,6}(\.\d*)?$/.test(cleaned) ? Number(cleaned) : undefined;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("fr-FR")} ${count > 1 ? many : one}`;
}

/** Minuscules sans accents, pour filtrer une liste au clavier. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.detail || `Le serveur a répondu ${error.status}.`;
  return "Serveur injoignable. S'il vient de se réveiller, réessaie dans une minute.";
}
