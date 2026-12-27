import { useRef } from "react";
import type { CatalogCard } from "./collection";
import { useCached } from "./useCached";
import { useMarks } from "./useMarks";

/** Cartes d'une extension, d'un personnage ou d'un équipage, à marquer d'un geste. */
export function useCards<T extends { cards: CatalogCard[] }>(key: string, fetcher: () => Promise<T>) {
  const steady = useRef<ReturnType<typeof useMarks>["steady"]>((read) => read());
  const { data, error, refresh, setData } = useCached(key, () => steady.current(fetcher));
  const marks = useMarks(
    (id, next) =>
      setData((known) => known && { ...known, cards: known.cards.map((c) => (c.id === id ? { ...c, ...next(c) } : c)) }),
    // La copie de la prochaine visite doit contenir ces changements.
    refresh,
  );
  steady.current = marks.steady;
  return { data, error, refresh, add: marks.add, wish: marks.wish };
}
