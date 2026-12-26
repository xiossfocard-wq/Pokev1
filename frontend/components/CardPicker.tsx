"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchCopies, VARIANTS, type OwnedCopy } from "@/lib/collection";
import { errorText, eurShort, fold } from "@/lib/format";
import CardTile, { CountBadge } from "./CardTile";
import { Chips, ErrorNote, SearchInput, Sheet } from "./ui";

/**
 * Choix d'une carte à glisser dans une pochette. Reste ouvert après chaque
 * choix : ranger vingt cartes ne doit pas demander vingt ouvertures.
 */
export default function CardPicker({
  title,
  onPick,
  onClose,
}: {
  title: string;
  onPick: (copy: OwnedCopy) => Promise<boolean>;
  onClose: () => void;
}) {
  const [scope, setScope] = useState<"unfiled" | "all">("unfiled");
  const [copies, setCopies] = useState<OwnedCopy[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    setCopies(null);
    fetchCopies(scope === "all")
      .then((list) => current && setCopies(list))
      .catch((err) => current && setError(errorText(err)));
    return () => {
      current = false;
    };
  }, [scope]);

  const shown = useMemo(() => {
    const needle = fold(query);
    return (copies ?? []).filter((c) =>
      fold(`${c.card.name} ${c.card.set.name} ${c.card.set.code} ${c.card.local_id}`).includes(needle)
    );
  }, [copies, query]);

  async function pick(copy: OwnedCopy) {
    if (busy) return;
    setBusy(true);
    const placed = await onPick(copy);
    if (placed && scope === "unfiled") setCopies((list) => list && list.filter((c) => c !== copy));
    setBusy(false);
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="min-h-[60dvh] space-y-4">
        <SearchInput value={query} onChange={setQuery} placeholder="Nom, extension, numéro" label="Filtrer mes cartes" />
        <Chips
          label="Cartes proposées"
          value={scope}
          onChange={setScope}
          options={[
            { value: "unfiled", label: "À ranger" },
            { value: "all", label: "Toutes mes cartes" },
          ]}
        />
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4" aria-busy={busy}>
          {shown.map((copy) => (
            <CardTile
              key={`${copy.card.id}-${copy.variant}`}
              card={copy.card}
              price={copy.value_eur === null ? null : eurShort(copy.value_eur)}
              corner={copy.quantity > 1 && <CountBadge>{copy.quantity}</CountBadge>}
              caption={copy.variant === "normal" ? undefined : VARIANTS.find((v) => v.value === copy.variant)?.label}
              onClick={() => pick(copy)}
            />
          ))}
        </div>
        {copies && shown.length === 0 && (
          <p className="py-8 text-center text-sm text-ink-400">
            {query
              ? "Aucune de tes cartes ne correspond."
              : scope === "unfiled"
              ? "Tout est rangé. Ajoute des cartes à ta collection pour en ranger d'autres."
              : "Ta collection est vide pour l'instant."}
          </p>
        )}
      </div>
    </Sheet>
  );
}
