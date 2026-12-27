import { useRef } from "react";
import { toast } from "@/components/Toaster";
import { addWishes, quickAdd, unwish, type CatalogCard } from "./collection";
import { errorText } from "./format";

/** Silence après lequel une rafale d'appuis est considérée finie. */
const QUIET_MS = 800;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type Marks = Pick<CatalogCard, "owned" | "wished">;

/**
 * Marquer des cartes comme possédées ou favorites depuis une grille : l'écran
 * change sous le doigt, le serveur suit.
 */
export function useMarks(
  change: (id: string, next: (known: Marks) => Marks) => void,
  /** Appelé une fois la rafale finie. */
  onSettled?: () => void,
) {
  const pending = useRef(0);
  /** Heure du dernier appui, à son départ puis à son retour. */
  const touched = useRef(0);
  const settle = useRef<ReturnType<typeof setTimeout>>();
  const settled = useRef(onSettled);
  settled.current = onSettled;
  /** Dernière demande de chaque carte : cocher puis décocher doit arriver dans cet ordre. */
  const queue = useRef(new Map<string, Promise<unknown>>());

  async function mark(id: string, next: (known: Marks) => Marks, undo: (known: Marks) => Marks, action: () => Promise<unknown>) {
    pending.current++;
    touched.current = Date.now();
    change(id, next);
    const turn = (queue.current.get(id) ?? Promise.resolve()).catch(() => {}).then(action);
    queue.current.set(id, turn);
    try {
      await turn;
      return true;
    } catch (err) {
      change(id, undo);
      toast(errorText(err));
      return false;
    } finally {
      touched.current = Date.now();
      if (queue.current.get(id) === turn) queue.current.delete(id);
      clearTimeout(settle.current);
      if (--pending.current === 0) settle.current = setTimeout(() => settled.current?.(), QUIET_MS);
    }
  }

  /** Une carte trouvée n'est plus cherchée : le serveur l'enlève des favoris. */
  const add = (card: CatalogCard, delta: 1 | -1) =>
    mark(
      card.id,
      (known) => ({ owned: Math.max(0, known.owned + delta), wished: delta > 0 ? false : known.wished }),
      (known) => ({ owned: Math.max(0, known.owned - delta), wished: delta > 0 ? card.wished : known.wished }),
      () => quickAdd(card.id, delta),
    );

  async function wish(card: CatalogCard, wished: boolean) {
    const done = await mark(
      card.id,
      (known) => ({ ...known, wished }),
      (known) => ({ ...known, wished: !wished }),
      () => (wished ? addWishes([card.id]) : unwish(card.id)),
    );
    if (done) toast(wished ? `Favorite, ajoutée à tes recherches : ${card.name}` : `Retirée de tes recherches : ${card.name}`);
  }

  /**
   * Lecture qui ne croise aucun appui : l'afficher ferait reculer l'écran. On
   * la redemande une fois la rafale finie.
   */
  async function steady<T>(fetcher: () => Promise<T>): Promise<T> {
    for (;;) {
      const before = touched.current;
      const fresh = await fetcher();
      if (pending.current === 0 && touched.current === before) return fresh;
      while (pending.current > 0 || Date.now() - touched.current < QUIET_MS) await pause(QUIET_MS);
    }
  }

  return { add, wish, steady };
}
