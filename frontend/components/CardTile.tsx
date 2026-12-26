"use client";

import { useState, type ReactNode } from "react";
import type { Card } from "@/lib/collection";

/** Image d'une carte ; son nom et son numéro si l'image manque. */
export function CardImage({ card, large = false }: { card: Card; large?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (!card.image || broken) {
    return (
      <div className="flex aspect-[63/88] w-full flex-col items-center justify-center gap-1 rounded-[5%] bg-ink-700 p-2 text-center">
        <span className="line-clamp-3 text-xs font-medium text-parchment-100">{card.name}</span>
        <span className="font-mono text-[11px] text-ink-400">{card.local_id}</span>
      </div>
    );
  }
  return (
    // Images servies déjà dimensionnées en WebP par le CDN de TCGdex :
    // les repasser dans l'optimiseur de Next n'apporterait rien.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${card.image}/${large ? "high" : "low"}.webp`}
      alt={`${card.name}, ${card.set.name} ${card.local_id}`}
      loading={large ? "eager" : "lazy"}
      decoding="async"
      onError={() => setBroken(true)}
      className="block aspect-[63/88] w-full rounded-[5%] bg-ink-800 object-cover"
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
  return (
    <button type="button" onClick={onClick} className="group block w-full min-w-0 text-left">
      <span className="relative block transition-transform duration-150 group-hover:-translate-y-0.5 group-active:scale-[0.97]">
        <span className={`block transition ${dimmed ? "opacity-35 grayscale" : ""}`}>
          <CardImage card={card} />
        </span>
        {corner && <span className="absolute left-1 top-1">{corner}</span>}
        {price && (
          <span className="tabular absolute bottom-1 right-1 rounded-md bg-ink-950/85 px-1.5 py-0.5 text-xs font-semibold text-parchment-100">
            {price}
          </span>
        )}
      </span>
      <span className="mt-1 block truncate text-xs text-parchment-100">{card.name}</span>
      <span className="block truncate text-[11px] text-ink-400">
        {caption ?? (
          <span className="font-mono">
            {card.set.code ?? card.set.name} {card.local_id}
          </span>
        )}
      </span>
    </button>
  );
}

export function CountBadge({ children }: { children: ReactNode }) {
  return (
    <span className="tabular flex h-6 min-w-6 items-center justify-center rounded-full bg-moss-500 px-1.5 text-xs font-bold text-ink-950 shadow">
      {children}
    </span>
  );
}

export const gridClass =
  "grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7";
