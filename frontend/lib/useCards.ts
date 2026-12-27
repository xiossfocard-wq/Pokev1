import type { CatalogCard } from "./collection";
import { applyMarks } from "./outbox";
import { useCached } from "./useCached";
import { useMarks } from "./useMarks";

/** Cartes d'une extension, d'un personnage ou d'un équipage, à marquer d'un geste. */
export function useCards<T extends { cards: CatalogCard[] }>(key: string, fetcher: () => Promise<T>) {
  const { data, error, refresh, setData } = useCached(key, fetcher, {
    dress: (known, marks) => ({ ...known, cards: applyMarks(known.cards, marks) }),
  });
  const { add, wish } = useMarks((id, next) =>
    setData((known) => known && { ...known, cards: known.cards.map((c) => (c.id === id ? { ...c, ...next(c) } : c)) })
  );
  return { data, error, refresh, add, wish };
}
