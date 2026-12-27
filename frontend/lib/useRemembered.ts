import { useCallback, useEffect, useState } from "react";

const PREFIX = "berry.choice.";

/** Un choix (tri, filtre) retrouvé tel qu'on l'a laissé, même après avoir
 *  fermé l'app. `valid` écarte une valeur qui n'existe plus. */
export function useRemembered<T>(key: string, initial: T, valid: (value: T) => boolean): [T, (value: T) => void] {
  const [value, setValue] = useState(initial);

  // Après le premier affichage : le serveur, lui, ne connaît pas ce choix.
  useEffect(() => {
    try {
      const last = JSON.parse(localStorage.getItem(PREFIX + key) ?? "null");
      if (last !== null && valid(last)) setValue(last);
    } catch {
      /* stockage bloqué ou illisible */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const choose = useCallback((next: T) => {
    setValue(next);
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(next));
    } catch {
      /* stockage bloqué */
    }
  }, [key]);
  return [value, choose];
}

/** Valeur d'une liste d'options. */
export const among = <T,>(options: { value: T }[]) => (value: T) => options.some((option) => option.value === value);
