"use client";

import { useMemo, useState, type ReactNode } from "react";
import CardSheet from "@/components/CardSheet";
import CardMarks from "@/components/CardMarks";
import CardTile, { CountBadge, gridClass } from "@/components/CardTile";
import Icon from "@/components/Icon";
import { Chips, SortButton } from "@/components/ui";
import type { CatalogCard } from "@/lib/collection";
import { eurShort } from "@/lib/format";
import { useWindow } from "@/lib/useWindow";

export type CardView = "all" | "owned" | "missing" | "rares";
export type CardSort = "number" | "price" | "cheap" | "trend";

export const SORTS: { value: CardSort; label: string }[] = [
  { value: "number", label: "Par numéro" },
  { value: "price", label: "Plus chères" },
  { value: "cheap", label: "Moins chères" },
  { value: "trend", label: "En hausse" },
];

// Une carte sans cote va toujours à la fin, quel que soit le sens.
const COMPARE: Record<Exclude<CardSort, "number">, (a: CatalogCard, b: CatalogCard) => number> = {
  price: (a, b) => (b.price_eur ?? -1) - (a.price_eur ?? -1),
  cheap: (a, b) => (a.price_eur ?? Infinity) - (b.price_eur ?? Infinity),
  trend: (a, b) => (b.trend_30d_percent ?? -Infinity) - (a.trend_30d_percent ?? -Infinity),
};

/** Bouton de l'en-tête qui fait basculer la grille en ajout rapide. */
export function QuickButton({ quick, disabled, onClick }: { quick: boolean; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={quick}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md px-4 text-[15px] font-bold transition-colors disabled:opacity-40 ${
        quick ? "bg-good text-sail" : "border border-line-strong bg-card text-ink hover:border-good"
      }`}
    >
      <Icon name={quick ? "check" : "bolt"} className="h-4 w-4" />
      {quick ? "Terminer" : <span>Ajout<span className="sr-only sm:not-sr-only"> rapide</span></span>}
    </button>
  );
}

/** Filtres et tri, à poser dans l'en-tête ; rappel du geste en ajout rapide. */
export function CardFilters({ quick, view, onView, sort, onSort, rares = false }: {
  quick: boolean;
  view: CardView;
  onView: (view: CardView) => void;
  sort: CardSort;
  onSort: (sort: CardSort) => void;
  /** Propose aussi « Belles cartes ». */
  rares?: boolean;
}) {
  if (quick)
    return (
      <p className="text-sm text-good">
        Touche chaque carte que tu as. Un appui = un exemplaire, le « − » en retire un.
      </p>
    );
  return (
    <div className="flex items-center gap-2">
      {/* Les pastilles défilent sans passer sous le bouton de tri. */}
      <div className="-ml-4 min-w-0 flex-1 overflow-hidden pl-4 [mask-image:linear-gradient(to_right,#000_calc(100%-20px),transparent)]">
        <Chips<CardView>
          label="Afficher"
          value={view}
          onChange={onView}
          options={[
            { value: "all", label: "Toutes" },
            ...(rares ? [{ value: "rares" as const, label: "Belles cartes" }] : []),
            { value: "owned", label: "Possédées" },
            { value: "missing", label: "Manquantes" },
          ]}
        />
      </div>
      <SortButton value={sort} options={SORTS} onChange={onSort} />
    </div>
  );
}

const inView = (card: CatalogCard, view: CardView) =>
  view === "all" || (view === "rares" ? card.rare : (view === "owned") === card.owned > 0);

/** Cartes d'une extension, d'un personnage ou d'un équipage. */
export default function CardGrid({ cards, view, sort, quick, dim, onAdd, onWish, onChanged, empty, place }: {
  /** Dans l'ordre des numéros. */
  cards: CatalogCard[];
  view: CardView;
  sort: CardSort;
  quick: boolean;
  /** Grise les cartes que tu n'as pas. */
  dim: boolean;
  onAdd: (card: CatalogCard, delta: 1 | -1) => void;
  onWish: (card: CatalogCard, wished: boolean) => void;
  onChanged: () => void;
  empty: ReactNode;
  /** Nom sous lequel retenir où on en était. */
  place: string;
}) {
  const [open, setOpen] = useState<CatalogCard | null>(null);
  // Une carte cochée dans « Manquantes » reste à sa place jusqu'au prochain
  // filtre : sinon les suivantes glisseraient sous le doigt.
  const [held, setHeld] = useState<{ view: CardView; ids: Set<string> }>({ view, ids: new Set() });
  if (held.view !== view) setHeld({ view, ids: new Set() });
  const list = useMemo(() => {
    const kept = cards.filter((card) => inView(card, view) || held.ids.has(card.id));
    return sort === "number" ? kept : kept.sort(COMPARE[sort]);
  }, [cards, view, sort, held]);
  const { shown, sentinel } = useWindow(list, `${view}|${sort}`, place);
  const greyed = dim && cards.some((card) => card.owned > 0);

  function mark(card: CatalogCard, delta: 1 | -1) {
    setHeld((known) => ({ ...known, ids: new Set(known.ids).add(card.id) }));
    onAdd(card, delta);
  }

  return (
    <>
      <div className={gridClass}>
        {shown.map((card) => (
          <div key={card.id} className="relative">
            <CardTile
              card={card}
              price={card.price_eur === null ? null : eurShort(card.price_eur)}
              dimmed={greyed && view !== "missing" && card.owned === 0}
              corner={
                quick && card.owned > 0
                  ? <CountBadge>{card.owned > 1 ? card.owned : <Icon name="check" className="h-4 w-4" />}</CountBadge>
                  : null
              }
              onClick={() => (quick ? mark(card, 1) : setOpen(card))}
            />
            {!quick && <CardMarks card={card} onAdd={mark} onWish={onWish} onOpen={() => setOpen(card)} />}
            {quick && card.owned > 0 && (
              <button
                type="button"
                aria-label={`Retirer un exemplaire de ${card.name}`}
                onClick={() => mark(card, -1)}
                className="absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-paper/95 text-ink">
                  <Icon name="minus" className="h-4 w-4" />
                </span>
              </button>
            )}
          </div>
        ))}
      </div>
      <div ref={sentinel} />
      {cards.length > 0 && list.length === 0 && (
        <p className="py-10 text-center text-sm text-ink-soft">{empty}</p>
      )}
      {open && <CardSheet card={open} onClose={() => setOpen(null)} onChanged={onChanged} />}
    </>
  );
}
