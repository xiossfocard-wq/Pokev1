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

/** « il y a 12 min », « hier à 18:04 », « le 3 déc. à 9:15 ». L'heure du serveur est en UTC. */
export function when(iso: string): string {
  const date = new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`);
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  if (minutes < 12 * 60) return `il y a ${Math.round(minutes / 60)} h`;
  const time = date.toLocaleTimeString("fr-FR", { hour: "numeric", minute: "2-digit" });
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  if (date >= midnight) return `à ${time}`;
  if (date.getTime() >= midnight.getTime() - 86_400_000) return `hier à ${time}`;
  return `le ${date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })} à ${time}`;
}

/** Minuscules sans accents, pour filtrer une liste au clavier. */
export function fold(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.detail || `Le serveur a répondu ${error.status}.`;
  if (!navigator.onLine) return "Pas de connexion internet.";
  return "Serveur injoignable. S'il vient de se réveiller, réessaie dans une minute.";
}
