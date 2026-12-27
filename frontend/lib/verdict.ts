import { eur } from "./format";

export interface Verdict {
  tone: "good" | "fair" | "bad" | "careful";
  title: string;
  text: string;
  /** Ce que tu paierais vraiment, protection acheteurs et port compris. */
  total: number;
  /** Offre à proposer au vendeur, quand elle a une chance d'aboutir. */
  offer: number | null;
}

/** Protection acheteurs de Vinted : 5 % du prix de l'article, plus 0,70 €. */
const RATE = 1.05;
const FIXED = 0.7;

/** Cote en dessous de laquelle les frais pèsent plus que la carte. */
const COMMON_EUR = 2;
/** Une carte chère bradée est souvent une autre version, ou une copie. */
const SUSPECT = { from: 30, ratio: 0.25 };
const GOOD = 0.8;
const FAIR = 1.1;
/** Ce que l'offre vise, et la remise au-delà de laquelle Vinted la refuse. */
const TARGET = 0.85;
const LOWEST_OFFER = 0.6;

/** Compare le prix d'une annonce à la cote de la carte. */
export function judge(price: number, shipping: number, value: number): Verdict {
  const total = price * RATE + FIXED + shipping;
  const ratio = total / value;
  const under = eur(Math.abs(value - total));

  if (value < COMMON_EUR)
    return {
      tone: "fair", total, offer: null,
      title: "Carte courante",
      text: `Elle cote ${eur(value)} : les frais coûtent plus cher qu'elle. À prendre dans un lot.`,
    };
  if (value >= SUSPECT.from && ratio <= SUSPECT.ratio)
    return {
      tone: "careful", total, offer: null,
      title: "Trop beau pour être vrai\u00a0?",
      text: "À ce prix, c'est souvent une autre version ou une copie. Compare l'illustration et demande une photo du dos.",
    };
  if (ratio <= GOOD) return { tone: "good", total, offer: null, title: "Bonne affaire", text: `${under} sous la cote.` };

  // Offre arrondie aux cinquante centimes, comme on en fait sur Vinted.
  const wanted = Math.floor((2 * (TARGET * value - shipping - FIXED)) / RATE) / 2;
  const offer = wanted >= 1 && wanted < price && wanted >= LOWEST_OFFER * price ? wanted : null;
  if (ratio <= FAIR)
    return {
      tone: "fair", total, offer,
      title: "Prix du marché",
      text: `${under} ${total <= value ? "sous" : "au-dessus de"} la cote.`,
    };
  return {
    tone: "bad", total, offer,
    title: "Trop chère",
    text: `${under} au-dessus de la cote.${offer === null ? " Trop loin pour négocier : passe ton chemin." : ""}`,
  };
}
