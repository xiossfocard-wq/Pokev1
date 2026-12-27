"use client";

import { useMemo, useState } from "react";
import CardTile, { CountBadge } from "@/components/CardTile";
import { Button, SearchInput, Sheet } from "@/components/ui";
import { searchText, VERSION_LABELS, type CatalogCard } from "@/lib/collection";
import { eurShort, fold } from "@/lib/format";

const RESULTS = 60;

/** Corriger une lecture : versions de même illustration, autres pistes, ou recherche. */
export default function CardChooser({ title, cards, alike, others, onPick, onEmpty, onClose }: {
  title: string;
  cards: Map<string, CatalogCard>;
  alike: string[];
  others: string[];
  onPick: (card: CatalogCard) => void;
  /** Proposé seulement pour une pochette : « il n'y a pas de carte ici ». */
  onEmpty?: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const texts = useMemo(() => Array.from(cards.values(), (card) => ({ card, text: fold(searchText(card)) })), [cards]);
  const words = fold(query).split(/\s+/).filter(Boolean);
  const found = words.length
    ? texts.filter(({ text }) => words.every((word) => text.includes(word))).slice(0, RESULTS).map(({ card }) => card)
    : [];
  const known = (ids: string[]) => ids.flatMap((id) => cards.get(id) ?? []);

  const grid = (list: CatalogCard[]) => (
    <div className="grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4">
      {list.map((card) => (
        <CardTile
          key={card.id}
          card={card}
          price={card.price_eur === null ? null : eurShort(card.price_eur)}
          corner={card.owned > 0 && <CountBadge>{card.owned}</CountBadge>}
          caption={
            <>
              {card.code} <span className="font-bold text-bad">{VERSION_LABELS[card.version]}</span>
              <span className="block truncate">{card.set.language === "en" ? "Anglais, " : ""}{card.set.name}</span>
            </>
          }
          onClick={() => onPick(card)}
        />
      ))}
    </div>
  );

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="min-h-[60dvh] space-y-5">
        <SearchInput value={query} onChange={setQuery} placeholder="Code ou nom : OP05-119, nami sp…" label="Chercher la bonne carte" />
        {words.length > 0 ? (
          found.length > 0 ? grid(found) : <p className="py-8 text-center text-sm text-ink-soft">Aucune carte trouvée.</p>
        ) : (
          <>
            {alike.length > 0 && (
              <section className="space-y-2">
                <h3 className="font-bold text-ink">{alike.length > 1 ? "Même illustration : quelle version ?" : "Carte lue"}</h3>
                {grid(known(alike))}
              </section>
            )}
            {others.length > 0 && (
              <section className="space-y-2">
                <h3 className="font-bold text-ink">Autres pistes</h3>
                {grid(known(others))}
              </section>
            )}
            {onEmpty && <Button className="w-full" onClick={onEmpty}>Pas de carte à cet endroit</Button>}
          </>
        )}
      </div>
    </Sheet>
  );
}
