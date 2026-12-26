"use client";

import { useEffect, useState } from "react";
import { fetchSets, type Binder, type CardSet, type NewBinder } from "@/lib/collection";
import { BINDER_COLORS } from "@/lib/binderColors";
import { errorText } from "@/lib/format";
import { Button, ErrorNote, Field, inputClass, Select, Sheet } from "./ui";

const POCKETS = [
  { value: "4", label: "4 pochettes (2 × 2)" },
  { value: "9", label: "9 pochettes (3 × 3)" },
  { value: "12", label: "12 pochettes (4 × 3)" },
];

/** Création, ou réglages d'un classeur existant. */
export default function BinderForm({
  binder,
  onSubmit,
  onDelete,
  onClose,
}: {
  binder?: Binder;
  onSubmit: (values: NewBinder) => Promise<unknown>;
  onDelete?: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<Binder["kind"]>(binder?.kind ?? "free");
  const [name, setName] = useState(binder?.name ?? "");
  const [color, setColor] = useState(binder?.color ?? "ember");
  const [pockets, setPockets] = useState(String(binder?.pockets ?? 9));
  const [setId, setSetId] = useState(binder?.set_id ?? "");
  const [secret, setSecret] = useState(binder?.include_secret ?? true);
  const [sets, setSets] = useState<CardSet[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (kind === "set" && !binder && sets.length === 0) {
      fetchSets().then((r) => setSets(r.sets)).catch((err) => setError(errorText(err)));
    }
  }, [kind, binder, sets.length]);

  const finalName = name.trim() || sets.find((s) => s.id === setId)?.name || "";

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title={binder ? "Réglages du classeur" : "Nouveau classeur"} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          run(() =>
            onSubmit({
              name: finalName, color, kind, set_id: kind === "set" ? setId : null,
              include_secret: secret, pockets: Number(pockets) as Binder["pockets"],
            })
          );
        }}
      >
        {error && <ErrorNote>{error}</ErrorNote>}
        {!binder && (
          <div className="grid gap-2" role="radiogroup" aria-label="Type de classeur">
            {([
              ["free", "Classeur libre", "Tu ranges tes cartes où tu veux."],
              ["set", "Extension complète", "Toutes les cartes dans l'ordre. Se remplit seul, les manquantes restent en gris."],
            ] as const).map(([value, title, text]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                onClick={() => setKind(value)}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  kind === value ? "border-ember-500 bg-ember-500/10" : "border-ink-600"
                }`}
              >
                <span className="block text-sm font-medium text-parchment-100">{title}</span>
                <span className="block text-xs text-ink-400">{text}</span>
              </button>
            ))}
          </div>
        )}
        {kind === "set" && !binder && (
          <Field label="Extension">
            <Select
              value={setId}
              onChange={setSetId}
              options={[
                { value: "", label: sets.length ? "Choisis une extension" : "Chargement…" },
                ...sets.map((s) => ({ value: s.id, label: s.code ? `${s.name} (${s.code})` : s.name })),
              ]}
            />
          </Field>
        )}
        <Field label="Nom">
          <input
            value={name}
            maxLength={128}
            onChange={(e) => setName(e.target.value)}
            placeholder={kind === "set" ? finalName || "Nom de l'extension" : "Mes plus belles cartes"}
            className={inputClass}
          />
        </Field>
        <Field label="Format">
          <Select value={pockets} options={POCKETS} onChange={setPockets} />
        </Field>
        {kind === "set" && (
          <label className="flex min-h-11 items-center gap-3 text-sm text-parchment-100">
            <input
              type="checkbox"
              checked={secret}
              onChange={(e) => setSecret(e.target.checked)}
              className="h-5 w-5 accent-ember-500"
            />
            Inclure les cartes secrètes (au-delà du total imprimé)
          </label>
        )}
        <div>
          <span className="mb-1 block text-xs font-medium text-ink-400">Couleur</span>
          <div className="flex gap-1" role="radiogroup" aria-label="Couleur">
            {BINDER_COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                role="radio"
                aria-checked={color === c.value}
                aria-label={c.label}
                onClick={() => setColor(c.value)}
                className="flex h-11 w-11 items-center justify-center"
              >
                <span
                  className={`h-8 w-8 rounded-full ${color === c.value ? "ring-2 ring-parchment-100 ring-offset-2 ring-offset-ink-900" : ""}`}
                  style={{ background: c.hex }}
                />
              </button>
            ))}
          </div>
        </div>
        <Button type="submit" tone="primary" className="w-full" disabled={busy || !finalName || (kind === "set" && !setId)}>
          {binder ? "Enregistrer" : "Créer le classeur"}
        </Button>
        {onDelete && (
          <Button tone="danger" className="w-full" disabled={busy} onClick={() => run(onDelete)}>
            Supprimer le classeur
          </Button>
        )}
      </form>
    </Sheet>
  );
}
