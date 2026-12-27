"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CardImage } from "@/components/CardTile";
import Icon from "@/components/Icon";
import { ErrorNote } from "@/components/ui";
import { cardRef, fetchWishlist, vintedUrl } from "@/lib/collection";
import { eur } from "@/lib/format";
import { useCached } from "@/lib/useCached";

const REMEMBERED = "berry.tournee";
const today = () => new Date().toLocaleDateString("fr-CA");

/**
 * Tournée de ses favoris sur Vinted : c'est le téléphone qui ouvre chaque
 * recherche déjà remplie, là où Vinted refuse le serveur. Les cartes vues dans
 * la journée sont cochées, pour reprendre où on en était.
 */
export default function VintedRound() {
  const { data, error } = useCached("wishlist", fetchWishlist);
  const [seen, setSeen] = useState<string[]>([]);

  useEffect(() => {
    try {
      const last = JSON.parse(localStorage.getItem(REMEMBERED) ?? "null");
      if (last?.day === today() && Array.isArray(last.ids)) setSeen(last.ids);
    } catch {
      /* stockage bloqué ou illisible */
    }
  }, []);

  function visit(id: string) {
    const ids = seen.includes(id) ? seen : [...seen, id];
    setSeen(ids);
    try {
      localStorage.setItem(REMEMBERED, JSON.stringify({ day: today(), ids }));
    } catch {
      /* stockage bloqué */
    }
  }

  const wishes = data?.entries ?? [];
  const done = wishes.filter((wish) => seen.includes(wish.card.id)).length;
  return (
    <section className="space-y-3" aria-label="Ta tournée Vinted">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-lg text-ink">Ta tournée Vinted</h2>
        {wishes.length > 0 && <span className="tabular text-[13px] text-ink-soft">{done} / {wishes.length} vues aujourd&apos;hui</span>}
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {data && wishes.length === 0 ? (
        <p className="text-[15px] text-ink-soft">
          Aucune carte favorite pour l&apos;instant. Touche le cœur sous une carte du{" "}
          <Link href="/series" className="font-bold text-sea hover:underline">catalogue</Link> : elle apparaîtra ici.
        </p>
      ) : (
        <p className="text-[15px] text-ink-soft">
          Touche une carte : Vinted s&apos;ouvre avec la recherche et ton prix, les plus récentes d&apos;abord. Une annonce
          te plaît ? «&nbsp;Partager&nbsp;» puis Berry te dit si le prix est bon.
        </p>
      )}
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {wishes.map(({ id, card, ceiling_eur }) => {
          const visited = seen.includes(card.id);
          return (
            <li key={id}>
              <a
                href={vintedUrl(card, ceiling_eur)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => visit(card.id)}
                className="flex items-center gap-3 rounded-lg border border-line-strong bg-card p-2.5 hover:border-sea"
              >
                <span className={`w-12 shrink-0 ${visited ? "opacity-50" : ""}`}><CardImage card={card} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-ink">{card.name}</span>
                  <span className="block truncate text-[13px] text-ink-soft">{cardRef(card)}</span>
                  <span className="tabular block text-[13px] text-ink">
                    {ceiling_eur === null ? "Sans prix maximum" : `Jusqu'à ${eur(ceiling_eur)}`}
                  </span>
                </span>
                {visited ? (
                  <span className="flex shrink-0 items-center gap-1 text-[13px] font-bold text-good">
                    <Icon name="check" className="h-4 w-4" /> Vue
                  </span>
                ) : (
                  <span className="flex shrink-0 items-center gap-1 text-[15px] font-bold text-sea">
                    Vinted <Icon name="out" className="h-4 w-4" />
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
