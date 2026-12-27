"use client";

import { useEffect, useState } from "react";
import { plural } from "@/lib/format";
import { startOutbox, useOutbox } from "@/lib/outbox";

/** Ce qui se règle en moins de temps n'a pas besoin d'être annoncé. */
const PATIENCE_MS = 1500;

/** Dit que des cartes cochées ou des favoris attendent encore le serveur. */
export default function SaveStatus() {
  const { count, failed } = useOutbox();
  const [late, setLate] = useState(false);
  const waiting = count > 0;

  useEffect(startOutbox, []);
  useEffect(() => {
    if (!waiting) return setLate(false);
    const timer = setTimeout(() => setLate(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [waiting]);

  if (!waiting || !late) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[104px] z-20 flex justify-center px-4 md:bottom-6 md:pl-[112px]">
      <span className="rounded-full border border-gold bg-sail px-4 py-2 text-center text-sm font-bold text-ink shadow-xl">
        {failed
          ? `${plural(count, "changement gardé", "changements gardés")} sur cet appareil, renvoi automatique`
          : `Enregistrement de ${plural(count, "changement")}…`}
      </span>
    </div>
  );
}
