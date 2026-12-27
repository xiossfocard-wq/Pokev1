"use client";

import { useRef } from "react";
import { cardRef, type CatalogCard } from "@/lib/collection";
import Icon from "./Icon";

/** Sous une carte du catalogue : la case « Je l'ai » et le cœur des favoris. */
export default function CardMarks({ card, onAdd, onWish, onOpen }: {
  card: CatalogCard;
  onAdd: (card: CatalogCard, delta: 1 | -1) => void;
  onWish: (card: CatalogCard, wished: boolean) => void;
  /** Ouvre la fiche, pour choisir quels exemplaires retirer. */
  onOpen: () => void;
}) {
  /** Cochée à l'instant : la décocher ne perd ni prix payé ni note. */
  const justAdded = useRef(false);

  function toggle() {
    if (card.owned === 0) {
      justAdded.current = true;
      onAdd(card, 1);
    } else if (card.owned > 1) {
      onOpen();
    } else if (justAdded.current || window.confirm(`Retirer ${card.name} (${cardRef(card)}) de ta collection ?`)) {
      justAdded.current = false;
      onAdd(card, -1);
    }
  }

  return (
    <div className="-mx-1 flex items-center justify-between">
      <label className="flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-1.5 pl-1 text-[13px] text-ink">
        <input
          type="checkbox"
          checked={card.owned > 0}
          onChange={toggle}
          aria-label={`Je l'ai : ${card.name}, ${cardRef(card)}`}
          className="h-5 w-5 shrink-0 cursor-pointer accent-good"
        />
        <span className={`truncate ${card.owned > 0 ? "font-bold text-good" : ""}`}>
          {card.owned > 1 ? `J'en ai ${card.owned}` : "Je l'ai"}
        </span>
      </label>
      <button
        type="button"
        aria-pressed={card.wished}
        aria-label={`Favorite : ${card.name}, ${cardRef(card)}`}
        title={card.wished ? "Ne plus la chercher" : "Ajouter aux favoris et la chercher"}
        onClick={() => onWish(card, !card.wished)}
        className={`flex h-11 w-10 shrink-0 items-center justify-center transition-colors ${card.wished ? "text-bad" : "text-ink-soft hover:text-bad"}`}
      >
        <Icon name="heart" className={`h-6 w-6 ${card.wished ? "fill-current" : ""}`} />
      </button>
    </div>
  );
}
