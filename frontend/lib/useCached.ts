import { useCallback, useEffect, useRef, useState } from "react";
import { readCopy, writeCopy } from "./copies";
import { errorText } from "./format";
import { onSaved, settledRead, unseenSince, type Mark } from "./outbox";

/** Une app laissée ouverte se remet à jour quand on y revient après ce délai. */
const MAX_AGE_MS = 10 * 60_000;

/**
 * Charge une ressource en affichant d'abord la copie de la dernière visite.
 *
 * L'hébergement gratuit met jusqu'à une minute à se réveiller : sans cette
 * copie, ouvrir sa collection dans un magasin voudrait dire regarder un écran
 * vide. `stale` indique qu'on voit la copie en attendant la réponse.
 *
 * `dress` ajoute les cartes marquées que cette réponse ne connaît pas encore.
 * `follow: false` : ne pas relire après un enregistrement.
 */
export function useCached<T>(key: string, fetcher: () => Promise<T>, { dress, follow = true }: {
  dress?: (data: T, marks: Mark[]) => T;
  follow?: boolean;
} = {}) {
  const [data, setData] = useState<T | null>(null);
  const [stale, setStale] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(fetcher);
  latest.current = fetcher;
  const dressed = useRef((data: T, _at: number) => data);
  dressed.current = (data, at) => (dress ? dress(data, unseenSince(at)) : data);
  // Numéro de la dernière demande : une réponse lente ne doit pas écraser
  // celle d'une demande plus récente.
  const request = useRef(0);
  /** Heure de la dernière réponse ; 0 après un échec. */
  const loadedAt = useRef(0);

  /** Rend vrai si la réponse est arrivée et affichée. */
  const refresh = useCallback(async () => {
    const current = ++request.current;
    try {
      const { fresh, at } = await settledRead(() => latest.current());
      if (current !== request.current) return false;
      loadedAt.current = Date.now();
      setData(dressed.current(fresh, at));
      setStale(false);
      setError(null);
      writeCopy(key, fresh, at);
      return true;
    } catch (err) {
      if (current !== request.current) return false;
      loadedAt.current = 0;
      setError(errorText(err));
      return false;
    }
  }, [key]);

  useEffect(() => {
    let current = true;
    // La copie n'écrase jamais une réponse du serveur arrivée avant elle.
    readCopy<T>(key).then((copy) => current && copy && setData((known) => known ?? dressed.current(copy.data, copy.at)));
    refresh();
    // Retour dans l'app, ou retour du réseau.
    const comeBack = () => {
      if (document.visibilityState === "visible" && Date.now() - loadedAt.current > MAX_AGE_MS) refresh();
    };
    document.addEventListener("visibilitychange", comeBack);
    window.addEventListener("online", comeBack);
    const unfollow = follow ? onSaved(refresh) : undefined;
    return () => {
      current = false;
      request.current++;
      document.removeEventListener("visibilitychange", comeBack);
      window.removeEventListener("online", comeBack);
      unfollow?.();
    };
  }, [key, refresh, follow]);

  return {
    data, stale, refresh, setData,
    error: error && data ? `${error} Tu vois ce que l'app a gardé de ta dernière visite.` : error,
  };
}
