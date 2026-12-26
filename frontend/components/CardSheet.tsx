"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  addItem, addWish, CONDITIONS, deleteItem, deleteWish, fetchCard, LANGUAGES, updateItem, VARIANTS,
  type Card, type CardDetail, type CollectionItem,
} from "@/lib/collection";
import { errorText, eur, parseEur } from "@/lib/format";
import { CardImage } from "./CardTile";
import ItemForm from "./ItemForm";
import OfferRow from "./OfferRow";
import SellPanel from "./SellPanel";
import { toast } from "./Toaster";
import { Button, ErrorNote, Field, inputClass, Sheet } from "./ui";

const labelOf = (options: { value: string; label: string }[], value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

type Mode = { kind: "add" | "wish" } | { kind: "edit" | "sell"; id: number } | null;

/** Fiche d'une carte : tout ce qu'on peut en faire, au même endroit. */
export default function CardSheet({
  card,
  onClose,
  onChanged,
  children,
}: {
  /** Ce qu'on sait déjà : affiché tout de suite, complété par le serveur. */
  card: Card;
  onClose: () => void;
  onChanged: () => void;
  /** Actions propres à l'écran appelant (déplacer dans le classeur…). */
  children?: ReactNode;
}) {
  const [detail, setDetail] = useState<CardDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");

  const load = useCallback(
    () => fetchCard(card.id).then(setDetail).catch((err) => setError(errorText(err))),
    [card.id]
  );
  useEffect(() => {
    load();
  }, [load]);

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      toast(message);
      setMode(null);
      await load();
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const shown = detail ?? card;
  const trend = shown.trend_30d_percent;
  const maxValue = parseEur(maxPrice);
  const number = shown.set.count_official ? `${shown.local_id}/${shown.set.count_official}` : shown.local_id;

  function itemRow(item: CollectionItem) {
    if (mode?.kind === "edit" && mode.id === item.id) {
      return (
        <ItemForm
          card={shown}
          item={item}
          busy={busy}
          onCancel={() => setMode(null)}
          onSubmit={(values) => run(() => updateItem(item.id, values), "Modification enregistrée")}
        />
      );
    }
    if (mode?.kind === "sell" && mode.id === item.id) {
      return (
        <SellPanel
          item={item}
          onCancel={() => setMode(null)}
          onDone={() => {
            setMode(null);
            load();
            onChanged();
          }}
        />
      );
    }
    return (
      <div className="rounded-lg border border-ink-700 bg-ink-800/50 p-3">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-sm text-parchment-100">
            <span className="tabular font-semibold">{item.quantity} ×</span> {labelOf(CONDITIONS, item.condition)}
            <span className="block text-xs text-ink-400">
              {labelOf(VARIANTS, item.variant)}, {labelOf(LANGUAGES, item.language).toLowerCase()}
              {item.purchase_price_eur !== null && `, payée ${eur(item.purchase_price_eur)}`}
            </span>
            {item.notes && <span className="mt-1 block text-xs text-ink-400">{item.notes}</span>}
          </p>
          <p className="tabular shrink-0 text-right text-sm font-semibold text-parchment-100">
            {eur(item.unit_value_eur)}
            {item.for_sale && (
              <span className="block text-xs font-normal text-ember-400">
                En vente{item.asking_price_eur !== null && ` ${eur(item.asking_price_eur)}`}
              </span>
            )}
          </p>
        </div>
        <div className="mt-3 flex gap-2">
          <Button className="flex-1" onClick={() => setMode({ kind: "sell", id: item.id })}>Vendre</Button>
          <Button className="flex-1" onClick={() => setMode({ kind: "edit", id: item.id })}>Modifier</Button>
          <Button
            tone="danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Retirer ${item.quantity} × ${shown.name} de ta collection ?`)) {
                run(() => deleteItem(item.id), "Retirée de ta collection");
              }
            }}
          >
            Retirer
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Sheet title={shown.name} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex gap-4">
          <div className="w-[42%] max-w-[210px] shrink-0">
            <CardImage card={shown} large />
          </div>
          <div className="min-w-0 flex-1">
            <Link href={`/series/${encodeURIComponent(shown.set.id)}`} className="text-sm text-ember-400 hover:underline">
              {shown.set.name}
            </Link>
            <p className="mt-0.5 font-mono text-xs text-ink-400">{number}</p>
            {shown.rarity && <p className="mt-0.5 text-xs text-ink-400">{shown.rarity}</p>}

            <p className="tabular mt-3 font-display text-3xl leading-none text-parchment-100">{eur(shown.price_eur)}</p>
            {trend !== null && trend !== 0 && (
              <p className={`tabular mt-1 text-xs ${trend > 0 ? "text-moss-400" : "text-rust-400"}`}>
                {trend > 0 ? "+" : ""}
                {trend.toLocaleString("fr-FR")} % face à la moyenne sur 30 jours
              </p>
            )}
            <dl className="tabular mt-3 space-y-1 text-xs text-ink-400">
              {shown.price_low_eur !== null && (
                <div className="flex justify-between gap-2"><dt>À partir de</dt><dd>{eur(shown.price_low_eur)}</dd></div>
              )}
              {shown.price_reverse_eur !== null && (
                <div className="flex justify-between gap-2"><dt>Reverse</dt><dd>{eur(shown.price_reverse_eur)}</dd></div>
              )}
            </dl>
            <p className="mt-2 text-[11px] leading-snug text-ink-400">
              {shown.price_eur === null && shown.price_checked_at === null
                ? "Prix en cours de récupération."
                : "Tendance Cardmarket, toutes langues."}
            </p>
          </div>
        </div>

        {children}
        {error && <ErrorNote>{error}</ErrorNote>}

        {mode?.kind === "add" ? (
          <ItemForm
            card={shown}
            busy={busy}
            onCancel={() => setMode(null)}
            onSubmit={(values) => run(() => addItem(card.id, values), "Ajoutée à ta collection")}
          />
        ) : mode?.kind === "wish" ? (
          <form
            className="space-y-3 rounded-lg border border-ink-700 bg-ink-800/50 p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (maxValue !== undefined) run(() => addWish(card.id, maxValue), "Recherche lancée");
            }}
          >
            <Field label="Prix maximum (€)" hint="Vide : le prix du marché sert de plafond.">
              <input
                inputMode="decimal"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                className={inputClass}
                autoFocus
              />
            </Field>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setMode(null)}>Annuler</Button>
              <Button type="submit" tone="primary" className="flex-1" disabled={busy || maxValue === undefined}>
                Surveiller
              </Button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button tone="primary" disabled={busy} onClick={() => setMode({ kind: "add" })}>Je l&apos;ai</Button>
            {detail?.wish ? (
              <Button
                disabled={busy}
                onClick={() => detail.wish && run(() => deleteWish(detail.wish!.id), "Recherche arrêtée")}
              >
                Ne plus chercher
              </Button>
            ) : (
              <Button disabled={busy || !detail} onClick={() => setMode({ kind: "wish" })}>Je la cherche</Button>
            )}
          </div>
        )}

        {detail && detail.items.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-parchment-100">Dans ta collection</h3>
            {detail.items.map((item) => (
              <div key={item.id}>{itemRow(item)}</div>
            ))}
          </section>
        )}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold text-parchment-100">En vente en ce moment</h3>
          {detail?.offers.slice(0, 5).map((offer) => (
            <OfferRow key={offer.id} offer={offer} ceiling={detail.wish?.max_price_eur ?? detail.price_eur} />
          ))}
          {detail && detail.offers.length === 0 && (
            <p className="text-sm text-ink-400">Aucune annonce repérée par le radar pour l&apos;instant.</p>
          )}
          {detail && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <Link
                href={`/?q=${encodeURIComponent(detail.search_query)}`}
                className="py-1 text-ember-400 underline-offset-4 hover:underline"
              >
                Chercher sur Vinted et eBay
              </Link>
              <a
                href={`https://www.cardmarket.com/fr/Pokemon/Products/Search?searchString=${encodeURIComponent(detail.search_query)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="py-1 text-ember-400 underline-offset-4 hover:underline"
              >
                Voir sur Cardmarket
              </a>
            </div>
          )}
        </section>
      </div>
    </Sheet>
  );
}
