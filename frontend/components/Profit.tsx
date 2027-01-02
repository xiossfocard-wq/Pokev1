import DealScoreBadge from "@/components/DealScoreBadge";
import type { Profit } from "@/lib/collection";
import { eur, eurRound } from "@/lib/format";

const GREEN = "#23633A";
const GOLD = "#8A5B0E"; // or foncé, lisible sur le papier
const RED = "#97261E";

/** `mean` : « en moyenne », quand le contenu dépend de la chance. */
const VERDICTS: Record<Profit["verdict"], { label: string; color: string; advice: (mean: string) => string }> = {
  rentable: { label: "Rentable", color: GREEN, advice: (mean) => `Prix accessible, et les cartes le remboursent${mean}.` },
  cher_rentable: { label: "Cher mais rentable", color: GREEN, advice: (mean) => `Gros prix, mais les cartes le remboursent${mean}.` },
  accessible: { label: "Accessible", color: GOLD, advice: (mean) => `Prix accessible, mais les cartes n'en remboursent${mean} qu'une partie.` },
  pas_rentable: { label: "Pas rentable", color: RED, advice: (mean) => `Les cartes valent${mean} moins que le prix : mieux vaut les acheter à l'unité.` },
};

/** Valeur des cartes pour un euro dépensé, pour ranger les extensions. */
export const payback = (profit?: Profit | null) => (profit ? profit.value_eur / profit.price_eur : -1);

/** Verdict et score, sur une ligne du catalogue. */
export function ProfitTag({ profit }: { profit: Profit }) {
  const { label, color } = VERDICTS[profit.verdict];
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-ink-soft">
      {label}
      <span className="tabular min-w-6 rounded-sm px-1 text-center font-bold leading-[18px] text-sail" style={{ background: color }}>
        {profit.score}<span className="sr-only"> sur 100</span>
      </span>
    </span>
  );
}

/** Faut-il acheter le display, ou le deck ? Score, verdict et chiffres. */
export function ProfitPanel({ profit }: { profit: Profit }) {
  const { label, color, advice } = VERDICTS[profit.verdict];
  const display = profit.typical_eur !== undefined;
  const facts: [string, string][] = display
    ? [
        ["Prix du display", eur(profit.price_eur)],
        ["Valeur des cartes, en moyenne", eurRound(profit.value_eur)],
        ["Une fois sur deux, moins de", eurRound(profit.typical_eur ?? 0)],
        ["Displays qui remboursent leur prix", `${profit.repaid_percent} sur 100`],
      ]
    : [["Prix du deck", eur(profit.price_eur)], ["Valeur des cartes", eurRound(profit.value_eur)]];
  if (profit.gift) {
    const gift = profit.gift === "alternatives" ? "3 versions alternatives offertes" : `le booster ${profit.gift.toUpperCase()} offert`;
    facts.push([`Dont ${gift}`, eurRound(profit.gift_eur ?? 0)]);
  }

  return (
    <section aria-labelledby="rentabilite" className="space-y-3 rounded-lg border border-line-strong bg-card p-4">
      <div className="flex items-center gap-4">
        <DealScoreBadge score={profit.score} size={64} label="Rentabilité" color={color} />
        <div className="min-w-0 flex-1">
          <h3 id="rentabilite" className="font-display text-lg leading-tight" style={{ color }}>{label}</h3>
          <p className="mt-1 text-[15px] leading-snug text-ink">{advice(display ? " en moyenne" : "")}</p>
        </div>
      </div>
      <dl className="tabular divide-y divide-line border-y border-line text-[15px] text-ink">
        {facts.map(([name, value]) => (
          <div key={name} className="flex justify-between gap-3 py-1.5">
            <dt className="text-ink-soft">{name}</dt>
            <dd className="shrink-0 font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-[13px] leading-snug text-ink-soft">
        Score : valeur des cartes pour 100&nbsp;€ dépensés, aux cotes Cardmarket, avant frais de vente et sans celles à moins de 1&nbsp;€.{" "}
        {display
          ? "C'est une estimation : Bandai ne publie pas ses taux de tirage, ceux-ci viennent de displays ouverts par des joueurs. Un booster vendu seul peut venir d'un display dont les belles cartes sont déjà sorties."
          : "Le nombre d'exemplaires de chaque carte est estimé."}
      </p>
    </section>
  );
}
