import { useEffect, useLayoutEffect, useRef } from "react";

/** Le serveur n'a pas de page à mesurer. */
const useBrowserEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

const STORE = "berry.places";
const MAX_PLACES = 80;
const SAVE_EVERY_MS = 200;
/** Images laissées à la page pour atteindre sa hauteur. */
const MAX_FRAMES = 30;

interface Place { key: string; y: number; count: number }

/** Les places, de la plus ancienne à la plus récente. */
function readPlaces(): [string, Place][] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export const readPlace = (id: string) => readPlaces().find(([known]) => known === id)?.[1];
export function writePlace(id: string, place: Place) {
  try {
    const others = readPlaces().filter(([known]) => known !== id);
    localStorage.setItem(STORE, JSON.stringify([...others, [id, place]].slice(-MAX_PLACES)));
  } catch {
    /* stockage bloqué */
  }
}

/**
 * Rouvre une longue liste à l'endroit où on l'avait laissée.
 *
 * `key` décrit le tri et le filtre : une place prise dans un autre ordre
 * n'aurait pas de sens. `count` et `grow` : nombre d'éléments affichés d'une
 * liste posée par paquets.
 */
export function usePlace(id: string | undefined, key: string, length: number, count = Infinity, grow?: (count: number) => void) {
  // Tant que la place n'est pas retrouvée, le défilement vient de l'app et
  // non du doigt : l'enregistrer l'effacerait.
  const settled = useRef(false);
  const now = useRef({ key, count });
  now.current = { key, count };

  // Avant l'affichage de l'écran suivant : celui-ci remonte en haut, et ce
  // défilement-là ne doit pas être pris pour la place quittée.
  useBrowserEffect(() => {
    if (!id) return;
    settled.current = false;
    let last: Place | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const keep = () => {
      clearTimeout(timer);
      timer = undefined;
      if (last) writePlace(id, last);
      last = null;
    };
    const onScroll = () => {
      if (!settled.current) return;
      const { key, count } = now.current;
      last = { key, y: Math.round(window.scrollY), count: Number.isFinite(count) ? count : 0 };
      timer ??= setTimeout(keep, SAVE_EVERY_MS);
    };
    // Un geste avant la fin : c'est lui qui décide.
    const onGesture = () => {
      settled.current = true;
    };
    const gestures = ["wheel", "touchmove", "keydown"] as const;
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", keep);
    gestures.forEach((name) => window.addEventListener(name, onGesture, { passive: true }));
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", keep);
      gestures.forEach((name) => window.removeEventListener(name, onGesture));
      keep();
    };
  }, [id]);

  useEffect(() => {
    if (!id || length === 0 || settled.current) return;
    const place = readPlace(id);
    // Pas de place, ou un tri qui n'est pas encore relu.
    if (!place || place.key !== key) return;
    if (grow && count < Math.min(place.count, length)) return grow(place.count);
    let frame = 0;
    let tries = 0;
    const go = () => {
      if (settled.current) return;
      const reach = document.documentElement.scrollHeight - window.innerHeight;
      if (reach < place.y && ++tries < MAX_FRAMES) {
        frame = requestAnimationFrame(go);
        return;
      }
      window.scrollTo({ top: place.y, behavior: "instant" });
      settled.current = true;
    };
    frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [id, key, length, count, grow]);
}
