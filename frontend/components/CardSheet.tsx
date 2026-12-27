"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  cardmarketUrl, characterUrl, CONDITIONS, deleteItem, deleteWish, fetchCard, LANGUAGES,
  RARITY_LABELS, updateItem, VERSION_LABELS, vintedUrl, type Card, type CardDetail, type CollectionItem,
} from "@/lib/collection";
import { errorText, eur, eurShort, parseEur } from "@/lib/format";
import { save, type Mark } from "@/lib/outbox";
import CardTile, { CardImage, CountBadge } from "./CardTile";
import ItemForm from "./ItemForm";
import OfferRow from "./OfferRow";
import SellPanel from "./SellPanel";
import Icon from "./Icon";
import { toast } from "./Toaster";
import { Button, ErrorNote, Field, inputClass, Sheet } from "./ui";

const labelOf = (options: { value: string; label: string }[], value: string) =>
  options.find((o) => o.value === value)?.label ?? value;

type Mode = { kind: "add" | "wish" } | { kind: "edit" | "sell"; id: number } | null;

/** Fiche d'une carte : tout ce qu'on peut en faire, au même endroit. */
export default function CardSheet({
  card: opened,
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
  // On peut passer d'une version à l'autre sans quitter la fiche.
  const [card, setCard] = useState<Card>(opened);
  const [detail, setDetail] = useState<CardDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");
  const top = useRef<HTMLDivElement>(null);

  const wanted = useRef(card.id);
  wanted.current = card.id;
  const load = useCallback(
    () =>
      fetchCard(card.id)
        .then((fresh) => fresh.id === wanted.current && setDetail(fresh))
        .catch((err) => setError(errorText(err))),
    [card.id]
  );
  useEffect(() => {
    load();
  }, [load]);

  function show(version: Card) {
    setCard(version);
    setDetail(null);
    setMode(null);
    setError(null);
    top.current?.scrollIntoView({ block: "start" });
  }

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

  /** Gardé sur l'appareil d'abord : fermer l'app tout de suite ne perd rien. */
  async function keep(mark: Omit<Mark, "id">, message: string) {
    setBusy(true);
    setError(null);
    const saved = await save(mark);
    toast(saved ? message : "Serveur injoignable : gardée sur cet appareil, renvoi automatique");
    setMode(null);
    setBusy(false);
    if (!saved) return;
    await load();
    onChanged();
  }

  const shown = detail ?? card;
  const trend = shown.trend_30d_percent;
  const maxValue = parseEur(maxPrice);
  const version = VERSION_LABELS[shown.version];
  const facts = [
    shown.rarity && (RARITY_LABELS[shown.rarity] ?? shown.rarity),
    shown.colors.join(" et "),
    shown.power !== null && `puissance ${shown.power}`,
  ].filter(Boolean).join(", ");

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
      <div className="rounded-lg border border-line bg-card p-3">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 text-sm text-ink">
            <span className="tabular font-semibold">{item.quantity} ×</span> {labelOf(CONDITIONS, item.condition)}
            <span className="block text-xs text-ink-soft">
              {labelOf(LANGUAGES, item.language)}
              {item.purchase_price_eur !== null && `, payée ${eur(item.purchase_price_eur)}`}
            </span>
            {item.notes && <span className="mt-1 block text-xs text-ink-soft">{item.notes}</span>}
          </p>
          <p className="tabular shrink-0 text-right text-sm font-semibold text-ink">
            {eur(item.unit_value_eur)}
            {item.for_sale && (
              <span className="block text-xs font-normal text-sea">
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
      <div className="space-y-5" ref={top}>
        <div className="flex gap-4">
          <div className="w-[42%] max-w-[210px] shrink-0">
            <CardImage card={shown} large />
          </div>
          <div className="min-w-0 flex-1">
            <Link href={`/series/${encodeURIComponent(shown.set.id)}`} onClick={onClose} className="text-sm text-sea hover:underline">
              {shown.set.name}
            </Link>
            <p className="mt-0.5 font-bold text-ink">
              {shown.code}
              {version && <span className="text-bad"> {version}</span>}
            </p>
            <p className="text-[13px] text-ink-soft">{facts}</p>
            {shown.character && (
              <Link href={characterUrl(shown.character)} onClick={onClose} className="inline-block py-0.5 text-[13px] font-bold text-sea hover:underline">
                Toutes ses cartes
              </Link>
            )}

            <p className="tabular mt-3 text-[34px] font-extrabold leading-none text-ink">{eur(shown.price_eur)}</p>
            {trend !== null && trend !== 0 && (
              <p className={`tabular mt-1 text-xs ${trend > 0 ? "text-good" : "text-bad"}`}>
                {trend > 0 ? "+" : ""}
                {trend.toLocaleString("fr-FR")} % face à la moyenne sur 30 jours
              </p>
            )}
            <dl className="tabular mt-3 space-y-1 text-xs text-ink-soft">
              {shown.price_low_eur !== null && (
                <div className="flex justify-between gap-2"><dt>À partir de</dt><dd>{eur(shown.price_low_eur)}</dd></div>
              )}
              {shown.price_asia_eur !== null && (
                <div className="flex justify-between gap-2"><dt>Version japonaise</dt><dd>{eur(shown.price_asia_eur)}</dd></div>
              )}
            </dl>
            <p className="mt-2 text-[11px] leading-snug text-ink-soft">
              {shown.price_eur === null ? "Pas de cote Cardmarket pour cette carte." : "Tendance Cardmarket, toutes langues occidentales."}
            </p>
          </div>
        </div>

        {detail?.place && (
          <Link
            href={`/classeurs/${detail.place.binder_id}?page=${detail.place.page}`}
            onClick={onClose}
            className="flex min-h-11 items-center gap-2.5 rounded-md border border-line-strong bg-card px-3 text-[15px] text-ink hover:border-sea"
          >
            <Icon name="binder" className="h-5 w-5 text-sea" />
            <span className="min-w-0 flex-1 truncate font-bold">{detail.place.binder_name}</span>
            <span className="tabular shrink-0 text-ink-soft">page {detail.place.page}, case {detail.place.pocket}</span>
          </Link>
        )}

        {card.id === opened.id && children}
        {error && <ErrorNote>{error}</ErrorNote>}

        {mode?.kind === "add" ? (
          <ItemForm
            card={shown}
            busy={busy}
            onCancel={() => setMode(null)}
            onSubmit={(values) => keep({ card_id: card.id, action: "add", item: values }, "Ajoutée à ta collection")}
          />
        ) : mode?.kind === "wish" ? (
          <form
            className="space-y-3 rounded-lg border border-line bg-card p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (maxValue !== undefined) keep({ card_id: card.id, action: "wish", max_price_eur: maxValue }, "Recherche lancée");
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
              <Button disabled={busy || !detail} onClick={() => setMode({ kind: "wish" })}>
                <Icon name="heart" className="h-4 w-4 text-bad" /> Je la cherche
              </Button>
            )}
          </div>
        )}

        {detail && detail.items.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-bold text-ink">Dans ta collection</h3>
            {detail.items.map((item) => (
              <div key={item.id}>{itemRow(item)}</div>
            ))}
          </section>
        )}

        {detail && detail.versions.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-bold text-ink">Autres versions</h3>
            <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pt-1">
              {detail.versions.map((other) => (
                <div key={other.id} className="w-24 shrink-0">
                  <CardTile
                    card={other}
                    price={other.price_eur === null ? null : eurShort(other.price_eur)}
                    corner={other.owned > 0 && <CountBadge>{other.owned}</CountBadge>}
                    caption={VERSION_LABELS[other.version] ?? (other.set.language === "en" ? "Normale, anglais" : "Normale")}
                    onClick={() => show(other)}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h3 className="font-bold text-ink">En vente en ce moment</h3>
          {detail?.offers.slice(0, 5).map((offer) => (
            <OfferRow key={offer.id} offer={offer} ceiling={detail.wish?.max_price_eur ?? detail.price_eur} />
          ))}
          {detail && detail.offers.length === 0 && (
            <p className="text-sm text-ink-soft">Aucune annonce repérée par le radar pour l&apos;instant.</p>
          )}
          {detail && (
            <div className="grid grid-cols-2 gap-2">
              <ShopLink href={vintedUrl(detail, detail.wish?.max_price_eur)}>Vinted</ShopLink>
              <ShopLink href={cardmarketUrl(detail)}>Cardmarket</ShopLink>
            </div>
          )}
          {detail && (
            <Link
              href={`/radar?q=${encodeURIComponent(detail.search_query)}`}
              onClick={onClose}
              className="inline-flex min-h-11 items-center text-[15px] text-sea underline-offset-4 hover:underline"
            >
              Envoyer le radar sur cette carte
            </Link>
          )}
        </section>
      </div>
    </Sheet>
  );
}

function ShopLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-line-strong bg-card px-3 text-[15px] font-bold text-ink hover:border-sea hover:text-sea"
    >
      {children} <Icon name="out" className="h-4 w-4 text-sea" />
    </a>
  );
}
