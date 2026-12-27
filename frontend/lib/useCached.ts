import { useCallback, useEffect, useRef, useState } from "react";
import { readCopy, writeCopy } from "./copies";
import { errorText } from "./format";

/** Une app laissée ouverte se remet à jour quand on y revient après ce délai. */
const MAX_AGE_MS = 10 * 60_000;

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
  /** Heure de la dernière réponse ; 0 après un échec. */
  const loadedAt = useRef(0);

  const refresh = useCallback(async () => {
    const current = ++request.current;
    try {
      const fresh = await latest.current();
      if (current !== request.current) return;
      loadedAt.current = Date.now();
      setData(fresh);
      setStale(false);
      setError(null);
      writeCopy(key, fresh);
    } catch (err) {
      if (current !== request.current) return;
      loadedAt.current = 0;
      setError(errorText(err));
    }
  }, [key]);

  useEffect(() => {
    let current = true;
    // La copie n'écrase jamais une réponse du serveur arrivée avant elle.
    readCopy<T>(key).then((copy) => current && copy && setData((known) => known ?? copy));
    refresh();
    // Retour dans l'app, ou retour du réseau.
    const comeBack = () => {
      if (document.visibilityState === "visible" && Date.now() - loadedAt.current > MAX_AGE_MS) refresh();
    };
    document.addEventListener("visibilitychange", comeBack);
    window.addEventListener("online", comeBack);
    return () => {
      current = false;
      request.current++;
      document.removeEventListener("visibilitychange", comeBack);
      window.removeEventListener("online", comeBack);
    };
  }, [key, refresh]);

  return {
    data, stale, refresh, setData,
    error: error && data ? `${error} Tu vois ce que l'app a gardé de ta dernière visite.` : error,
  };
}
