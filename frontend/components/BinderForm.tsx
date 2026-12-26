"use client";

import { useEffect, useState } from "react";
import { fetchSets, fetchSuggestions, type Binder, type CardSet, type NewBinder } from "@/lib/collection";
import { choicesFrom, newBinderFor, type Choice } from "@/lib/binderChoices";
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
  const [kind, setKind] = useState<Binder["kind"]>(binder?.kind ?? "auto");
  const [name, setName] = useState(binder?.name ?? "");
  const [color, setColor] = useState(binder?.color ?? "mer");
  const [pockets, setPockets] = useState(String(binder?.pockets ?? 9));
  const [setId, setSetId] = useState(binder?.set_id ?? "");
  const [versions, setVersions] = useState(binder?.include_versions ?? true);
  const [sets, setSets] = useState<CardSet[]>([]);
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [choiceKey, setChoiceKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (kind === "set" && !binder && sets.length === 0) {
      fetchSets().then((r) => setSets(r.sets)).catch((err) => setError(errorText(err)));
    }
  }, [kind, binder, sets.length]);

  useEffect(() => {
    if (!binder) fetchSuggestions().then((s) => setChoices(choicesFrom(s))).catch((err) => setError(errorText(err)));
  }, [binder]);

  const choice = kind === "auto" ? choices?.find((c) => c.key === choiceKey) : undefined;
  const suggested = kind === "auto" ? choice?.label : kind === "set" ? sets.find((s) => s.id === setId)?.name : undefined;
  const finalName = name.trim() || suggested || "";
  const incomplete = !binder && ((kind === "set" && !setId) || (kind === "auto" && !choice));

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
              name: finalName, color, kind, set_id: kind === "set" ? setId : null, include_versions: versions,
              rule: choice?.rule ?? null, rule_value: choice?.value ?? null, pockets: Number(pockets) as Binder["pockets"],
            })
          );
        }}
      >
        {error && <ErrorNote>{error}</ErrorNote>}
        {!binder && (
          <div className="grid gap-2" role="radiogroup" aria-label="Type de classeur">
            {([
              ["auto", "Automatique", "Belles cartes, un personnage ou une couleur. Se remplit et se met à jour tout seul."],
              ["set", "Extension complète", "Toutes les cartes dans l'ordre, les manquantes restent en gris."],
              ["free", "Libre", "Tu poses tes cartes où tu veux, comme dans ton vrai classeur."],
            ] as const).map(([value, title, text]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                onClick={() => setKind(value)}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  kind === value ? "border-sea bg-card ring-1 ring-sea" : "border-line-strong"
                }`}
              >
                <span className="block text-sm font-medium text-ink">{title}</span>
                <span className="block text-xs text-ink-soft">{text}</span>
              </button>
            ))}
          </div>
        )}
        {kind === "auto" && !binder && (
          <Field label="Contenu" hint="Une carte n'est que dans un seul classeur : les belles cartes d'abord, puis les personnages, puis les couleurs.">
            <select
              value={choiceKey}
              className={inputClass}
              onChange={(e) => {
                setChoiceKey(e.target.value);
                const picked = choices?.find((c) => c.key === e.target.value);
                if (picked) setColor(newBinderFor(picked).color);
              }}
            >
              <option value="">
                {!choices ? "Chargement…" : choices.length ? "Choisis ce qu'il contient" : "Ajoute d'abord des cartes à ta collection"}
              </option>
              {([["rares", "Belles cartes"], ["color", "Par couleur"], ["character", "Par personnage"]] as const).map(([rule, title]) => {
                const group = choices?.filter((c) => c.rule === rule) ?? [];
                return group.length > 0 && (
                  <optgroup key={rule} label={title}>
                    {group.map((c) => <option key={c.key} value={c.key}>{c.label} ({c.count})</option>)}
                  </optgroup>
                );
              })}
            </select>
          </Field>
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
            placeholder={suggested ?? "Nom du classeur"}
            className={inputClass}
          />
        </Field>
        <Field label="Format">
          <Select value={pockets} options={POCKETS} onChange={setPockets} />
        </Field>
        {kind === "set" && (
          <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
            <input
              type="checkbox"
              checked={versions}
              onChange={(e) => setVersions(e.target.checked)}
              className="h-5 w-5 accent-sea"
            />
            Inclure les versions rares (alternatives, SP, manga…)
          </label>
        )}
        <div>
          <span className="mb-1 block text-xs font-medium text-ink-soft">Couleur</span>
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
                  className={`h-8 w-8 rounded-full ${color === c.value ? "ring-2 ring-ink ring-offset-2 ring-offset-card" : ""}`}
                  style={{ background: c.hex }}
                />
              </button>
            ))}
          </div>
        </div>
        <Button type="submit" tone="primary" className="w-full" disabled={busy || !finalName || incomplete}>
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
