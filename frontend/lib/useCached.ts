import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "./format";

/**
 * Charge une ressource en affichant d'abord la copie de la dernière visite.
 *
 * L'hébergement gratuit met jusqu'à une minute à se réveiller : sans cette
 * copie, ouvrir sa collection dans un magasin voudrait dire regarder un écran
 * vide. `stale` indique qu'on voit la copie en attendant la réponse.
 */
export function useCached<T>(key: string, fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [stale, setStale] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(fetcher);
  latest.current = fetcher;
  // Numéro de la dernière demande : une réponse lente ne doit pas écraser
  // celle d'une demande plus récente.
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++request.current;
    try {
      const fresh = await latest.current();
      if (current !== request.current) return;
      setData(fresh);
      setStale(false);
      setError(null);
      try {
        localStorage.setItem(`pokeradar.cache.${key}`, JSON.stringify(fresh));
      } catch {
        /* stockage plein ou bloqué : la copie est un confort, pas un besoin */
      }
    } catch (err) {
      if (current === request.current) setError(errorText(err));
    }
  }, [key]);

  useEffect(() => {
    try {
      const copy = localStorage.getItem(`pokeradar.cache.${key}`);
      if (copy) setData(JSON.parse(copy));
    } catch {
      /* copie illisible : on attend le serveur */
    }
    refresh();
    return () => {
      request.current++;
    };
  }, [key, refresh]);

  return { data, stale, error, refresh, setData };
}
