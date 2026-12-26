"use client";

import type { Listing, SortField, SortOrder } from "@/lib/api";
import ListingCard from "./ListingCard";
import ListingSkeleton from "./ListingSkeleton";
import SortBar from "./SortBar";

/** Annonces repérées par le radar, triables. */
export default function ListingList({
  listings,
  total,
  loading,
  sortBy,
  order,
  onSortChange,
  onListingChanged,
}: {
  listings: Listing[];
  /** Nombre avant filtrage côté navigateur, pour dire « 12 sur 100 ». */
  total: number;
  loading: boolean;
  sortBy: SortField;
  order: SortOrder;
  onSortChange: (sortBy: SortField, order: SortOrder) => void;
  onListingChanged?: (updated: Listing) => void;
}) {
  const filtered = listings.length !== total;

  return (
    <section aria-label="Annonces Vinted" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h2 className="tabular font-display text-lg text-ink">
          {filtered ? `${listings.length} sur ${total} annonces` : `${total} annonce${total > 1 ? "s" : ""}`}
        </h2>
        <SortBar sortBy={sortBy} order={order} onChange={onSortChange} />
      </div>

      {!loading && listings.length === 0 && (
        <div className="rounded-lg border border-dashed border-line-strong px-4 py-10 text-center">
          <p className="font-bold text-ink">
            {filtered ? "Rien ne passe ces filtres." : "Aucune annonce à l'horizon."}
          </p>
          <p className="mt-1 text-sm text-ink-soft">
            {filtered
              ? "Élargis la fiabilité ou baisse le score minimum."
              : "Le prochain passage du radar en trouvera peut-être."}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">
        {loading
          ? [1, 2, 3, 4].map((n) => <ListingSkeleton key={n} />)
          : listings.map((l) => <ListingCard key={l.id} listing={l} onChanged={onListingChanged} />)}
      </div>
    </section>
  );
}
