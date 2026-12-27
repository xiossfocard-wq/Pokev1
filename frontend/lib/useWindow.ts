import { useCallback, useEffect, useRef, useState } from "react";
import { usePlace } from "./usePlace";

const STEP = 90;

/**
 * Affiche une longue liste par paquets, au fil du défilement : cinq mille
 * cartes posées d'un coup figeraient le téléphone plusieurs secondes.
 *
 * `key` change quand la liste n'est plus la même (tri, filtre) : on repart
 * alors du début. `place` : nom sous lequel retenir où on en était.
 */
export function useWindow<T>(items: T[], key: string, place?: string) {
  const [state, setState] = useState({ key, count: STEP });
  const count = state.key === key ? state.count : STEP;
  const sentinel = useRef<HTMLDivElement>(null);
  const more = count < items.length;
  const grow = useCallback((wanted: number) => setState({ key, count: wanted }), [key]);
  usePlace(place, key, items.length, count, grow);

  useEffect(() => {
    if (!more || !sentinel.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setState({ key, count: count + STEP }),
      { rootMargin: "900px" }
    );
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [more, key, count]);

  return { shown: items.slice(0, count), sentinel, more };
}
