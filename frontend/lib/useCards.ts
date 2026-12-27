import { useRef } from "react";
import { toast } from "@/components/Toaster";
import { quickAdd, type CatalogCard } from "./collection";
import { errorText } from "./format";
import { useCached } from "./useCached";

/** Silence après lequel une rafale d'ajouts est considérée finie. */
const QUIET_MS = 800;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Cartes d'une extension, d'un personnage ou d'un équipage, avec l'ajout
 * rapide : le compteur bouge sous le doigt, le serveur suit.
 */
export function useCards<T extends { cards: CatalogCard[] }>(key: string, fetcher: () => Promise<T>) {
  const pending = useRef(0);
  /** Heure du dernier ajout, à son départ puis à son retour. */
  const touched = useRef(0);
  const settle = useRef<ReturnType<typeof setTimeout>>();

  const { data, error, refresh, setData } = useCached(key, async () => {
    for (;;) {
      const before = touched.current;
      const fresh = await fetcher();
      if (pending.current === 0 && touched.current === before) return fresh;
      // Réponse croisée par un ajout : l'afficher ferait reculer les
      // compteurs. On la redemande une fois la rafale finie.
      while (pending.current > 0 || Date.now() - touched.current < QUIET_MS) await pause(QUIET_MS);
    }
  });

  const count = (id: string, delta: number) =>
    setData((known) => known && {
      ...known,
      cards: known.cards.map((c) => (c.id === id ? { ...c, owned: Math.max(0, c.owned + delta) } : c)),
    });

  async function add(card: CatalogCard, delta: 1 | -1) {
    pending.current++;
    touched.current = Date.now();
    count(card.id, delta);
    try {
      await quickAdd(card.id, delta);
    } catch (err) {
      count(card.id, -delta);
      toast(errorText(err));
    } finally {
      touched.current = Date.now();
      clearTimeout(settle.current);
      // La copie de la prochaine visite doit contenir ces ajouts.
      if (--pending.current === 0) settle.current = setTimeout(refresh, QUIET_MS);
    }
  }

  return { data, error, refresh, add };
}
