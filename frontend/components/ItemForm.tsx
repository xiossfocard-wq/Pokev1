"use client";

import { useState } from "react";
import {
  CONDITIONS, LANGUAGES,
  type Card, type CollectionItem, type Condition, type NewItem,
} from "@/lib/collection";
import { eur, parseEur } from "@/lib/format";
import { Button, Field, inputClass, Select } from "./ui";
import Icon from "./Icon";

const asInput = (value: number | null | undefined) =>
  value === null || value === undefined ? "" : String(value).replace(".", ",");

/** Ajout ou modification d'exemplaires. */
export default function ItemForm({
  card,
  item,
  busy,
  onSubmit,
  onCancel,
}: {
  card: Card;
  item?: CollectionItem;
  busy: boolean;
  onSubmit: (values: NewItem) => void;
  onCancel: () => void;
}) {
  const [quantity, setQuantity] = useState(item?.quantity ?? 1);
  const [condition, setCondition] = useState<Condition>(item?.condition ?? "NM");
  const [language, setLanguage] = useState(item?.language ?? card.set.language);
  const [paid, setPaid] = useState(asInput(item?.purchase_price_eur));
  const [manual, setManual] = useState(asInput(item?.manual_value_eur));
  const [notes, setNotes] = useState(item?.notes ?? "");

  const paidValue = parseEur(paid);
  const manualValue = parseEur(manual);
  const invalid = paidValue === undefined || manualValue === undefined;

  return (
    <form
      className="space-y-3 rounded-lg border border-line bg-card p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (paidValue === undefined || manualValue === undefined) return;
        onSubmit({
          quantity, condition, language,
          purchase_price_eur: paidValue,
          manual_value_eur: manualValue,
          notes: notes.trim() || null,
        });
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">
          <span className="mb-1 block text-[13px] font-bold text-ink-soft">Quantité</span>
          <div className="flex h-11 items-center justify-between rounded-md border border-line-strong bg-card">
            <button
              type="button"
              aria-label="Un de moins"
              disabled={quantity <= 1}
              onClick={() => setQuantity(quantity - 1)}
              className="flex h-11 w-11 items-center justify-center disabled:opacity-30"
            >
              <Icon name="minus" className="h-4 w-4" />
            </button>
            <span className="tabular font-semibold" aria-live="polite">{quantity}</span>
            <button
              type="button"
              aria-label="Un de plus"
              disabled={quantity >= 999}
              onClick={() => setQuantity(quantity + 1)}
              className="flex h-11 w-11 items-center justify-center disabled:opacity-30"
            >
              <Icon name="plus" className="h-4 w-4" />
            </button>
          </div>
        </div>
        <Field label="État">
          <Select value={condition} options={CONDITIONS} onChange={setCondition} />
        </Field>
        <Field label="Langue" hint={card.set.language === "en" ? "Jamais sortie en français" : undefined}>
          <Select value={language} options={LANGUAGES} onChange={setLanguage} />
        </Field>
        <Field label="Payée (€ l'unité)">
          <input
            inputMode="decimal"
            value={paid}
            onChange={(e) => setPaid(e.target.value)}
            placeholder="Facultatif"
            className={inputClass}
          />
        </Field>
        <Field label="Valeur imposée (€)">
          <input
            inputMode="decimal"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder={card.price_eur === null ? "Facultatif" : `Marché ${eur(card.price_eur)}`}
            className={inputClass}
          />
        </Field>
      </div>
      <p className="text-xs text-ink-soft">
        Valeur imposée : pour une carte gradée, dédicacée ou abîmée, que le prix du marché ne reflète pas.
      </p>
      <Field label="Note">
        <input
          value={notes}
          maxLength={2000}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Où tu l'as eue, défaut particulier…"
          className={inputClass}
        />
      </Field>
      {invalid && <p className="text-xs text-bad">Écris un montant simple, par exemple 12,50.</p>}
      <div className="flex gap-2">
        <Button onClick={onCancel} className="flex-1">Annuler</Button>
        <Button type="submit" tone="primary" disabled={busy || invalid} className="flex-1">
          {item ? "Enregistrer" : "Ajouter"}
        </Button>
      </div>
    </form>
  );
}
