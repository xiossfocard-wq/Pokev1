"use client";

import { useState, type ReactNode } from "react";
import { cardRef, imageUrl, VERSION_LABELS, type Card } from "@/lib/collection";
import Icon from "./Icon";

/** Image d'une carte ; son nom et son code si l'image manque. */
export function CardImage({ card, large = false }: { card: Card; large?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (!card.image || broken) {
    return (
      <span className="flex aspect-[63/88] w-full flex-col items-center justify-center gap-1 rounded-[5%] border border-line-strong bg-sunk p-2 text-center">
        <span className="line-clamp-3 text-xs font-bold text-ink">{card.name}</span>
        <span className="text-[11px] text-ink-soft">{card.code}</span>
      </span>
    );
  }
  return (
    // Déjà réduite par app/cartes : l'optimiseur de Next n'apporterait rien.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={imageUrl(card.image, large)}
      alt={`${card.name}, ${cardRef(card)}`}
      loading={large ? "eager" : "lazy"}
      decoding="async"
      onError={() => setBroken(true)}
      className="block aspect-[63/88] w-full rounded-[5%] bg-sunk object-cover"
    />
  );
}

export default function CardTile({
  card,
  price,
  onClick,
  dimmed = false,
  corner,
  caption,
}: {
  card: Card;
  /** Texte de l'étiquette de prix, absent si le prix est inconnu. */
  price?: string | null;
  onClick: () => void;
  dimmed?: boolean;
  corner?: ReactNode;
  caption?: ReactNode;
}) {
  const version = VERSION_LABELS[card.version];
  return (
    <button type="button" onClick={onClick} className="group block w-full min-w-0 text-left">
      <span className="relative block transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-[0.97]">
        <span className={`block rounded-[5%] shadow-[0_3px_8px_-3px_rgba(42,26,13,.6)] transition ${dimmed ? "opacity-40 grayscale" : ""}`}>
          <CardImage card={card} />
        </span>
        {corner && <span className="absolute -left-1 -top-1">{corner}</span>}
        {price && (
          <span className="tabular absolute bottom-1 right-1 rounded-sm border border-line-strong bg-sail px-1.5 py-px text-[13px] font-bold leading-tight text-ink">
            {price}
          </span>
        )}
      </span>
      <span className="mt-1.5 block truncate text-[13px] font-medium leading-tight text-ink">{card.name}</span>
      <span className="block truncate text-xs text-ink-soft">
        {caption ?? (
          <>
            {card.code}
            {version && <span className="font-bold text-bad"> {version}</span>}
          </>
        )}
      </span>
    </button>
  );
}

export function CountBadge({ children }: { children: ReactNode }) {
  return (
    <span className="tabular flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-sail bg-good px-1 text-xs font-bold text-sail shadow">
      {children}
    </span>
  );
}

/** Carte recherchée. */
export function WishBadge() {
  return (
    <span title="Tu la cherches" className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-sail bg-sea text-sail shadow">
      <Icon name="heart" className="h-3 w-3" />
    </span>
  );
}

export const gridClass =
  "grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7";
