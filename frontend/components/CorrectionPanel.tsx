"use client";

import { useState } from "react";
import { correctListing, type CorrectionAction, type Listing } from "@/lib/api";
import { errorText } from "@/lib/format";

interface CorrectionPanelProps {
  listing: Listing;
  cardmarketUrl: string;
  searchUrl: string;
  onChanged?: (updated: Listing) => void;
}

function formatEur(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

const BTN = "inline-flex min-h-10 items-center rounded-md border bg-card px-3 text-[13px] font-bold transition-colors disabled:opacity-40";
const BTN_QUIET = `${BTN} border-line-strong text-ink-soft hover:border-line-strong hover:text-ink`;
const BTN_NEUTRAL = `${BTN} border-line-strong text-ink hover:border-sea hover:text-sea`;
const BTN_DANGER = `${BTN} border-line-strong text-ink hover:border-bad hover:text-bad`;
const BTN_PRIMARY = `${BTN} border-sea bg-sunk text-sea hover:bg-sunk`;

/**
 * Détail du marché + actions de correction, révélés au survol d'une carte.
 *
 * Toujours rendu EN DEHORS du lien principal de la carte : on ne peut pas
 * imbriquer des liens ou des boutons dans un lien.
 */
export default function CorrectionPanel({ listing, cardmarketUrl, searchUrl, onChanged }: CorrectionPanelProps) {
  const [busy, setBusy] = useState(false);
  const [editingPrice, setEditingPrice] = useState(false);
  const [priceInput, setPriceInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  const detail = listing.price_detail;
  const reviewed = listing.manual_reviewed_at !== null;
  const hasRange = listing.price_low_eur != null && listing.price_high_eur != null;
  const versions = detail?.candidates_count ?? 0;

  async function apply(action: CorrectionAction, price?: number) {
    setBusy(true);
    setError(null);
    try {
      const updated = await correctListing(listing.id, action, price);
      setEditingPrice(false);
      setPriceInput("");
      onChanged?.(updated);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function submitPrice() {
    const value = Number(priceInput.replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) {
      setError("Entre un prix supérieur à 0, par exemple 42,50");
      return;
    }
    apply("set_price", value);
  }

  return (
    <div className="border-t border-line bg-card px-3 py-3">
      {detail ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
          <dt className="text-ink-soft">Carte retenue</dt>
          <dd className="text-ink">
            {detail.matched_card}
            {detail.matched_code && (
              <span className="ml-1.5 text-ink-soft">{detail.matched_code}</span>
            )}
          </dd>

          {detail.series_name && (
            <>
              <dt className="text-ink-soft">Extension</dt>
              <dd className="text-ink">{detail.series_name}</dd>
            </>
          )}

          <dt className="text-ink-soft">Prix marché</dt>
          <dd className="tabular text-ink">
            {formatEur(detail.price_eur)}
            {hasRange && (
              <span className="ml-1.5 text-ink-soft">
                moyennes récentes : {formatEur(listing.price_low_eur)}–{formatEur(listing.price_high_eur)}
              </span>
            )}
          </dd>

          {versions > 1 && (
            <>
              <dt className="text-ink-soft">Versions</dt>
              <dd className="text-ink">
                {versions} pour ce code
                {detail.candidates_min_eur != null && (
                  <span className="tabular text-ink-soft">
                    {" "}de {formatEur(detail.candidates_min_eur)} à {formatEur(detail.candidates_max_eur)}
                  </span>
                )}
              </dd>
            </>
          )}

          <dt className="text-ink-soft">Pourquoi</dt>
          <dd className="text-ink-soft">{detail.reason}</dd>
        </dl>
      ) : (
        <p className="text-[13px] text-ink-soft">
          Aucun code de carte lisible dans ce titre : impossible de donner un prix sûr.
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap gap-2 border-t border-line pt-2.5">
        <a href={cardmarketUrl} target="_blank" rel="noopener noreferrer" className={BTN_NEUTRAL}>
          Vérifier sur Cardmarket ↗
        </a>
        <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={BTN_QUIET}>
          Recherche Google ↗
        </a>
      </div>

      <div className="mt-2.5 border-t border-line pt-2.5">
        {reviewed ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-sea">
              {listing.manual_status === "wrong_card"
                ? "Tu as signalé que la carte ne correspond pas."
                : listing.manual_status === "hidden"
                ? "Tu as masqué cette annonce."
                : `Prix corrigé par toi : ${formatEur(listing.manual_reference_price)}.`}
            </span>
            <button type="button" disabled={busy} onClick={() => apply("reset")} className={BTN_QUIET}>
              Annuler ma correction
            </button>
          </div>
        ) : editingPrice ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[13px] text-ink-soft" htmlFor={`prix-${listing.id}`}>
              Prix réel du marché
            </label>
            <input
              id={`prix-${listing.id}`}
              type="text"
              inputMode="decimal"
              autoFocus
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submitPrice();
                if (e.key === "Escape") setEditingPrice(false);
              }}
              placeholder="42,50"
              className="tabular w-24 rounded-md border border-line bg-card px-2 py-1.5 text-[13px] text-ink placeholder:text-ink-soft focus:border-sea focus:outline-none"
            />
            <button type="button" disabled={busy} onClick={submitPrice} className={BTN_PRIMARY}>
              Valider
            </button>
            <button
              type="button"
              onClick={() => setEditingPrice(false)}
              className="text-[13px] text-ink-soft underline hover:text-ink"
            >
              Annuler
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => apply("wrong_card")} className={BTN_DANGER}>
              Ce n&apos;est pas la bonne carte
            </button>
            <button type="button" disabled={busy} onClick={() => setEditingPrice(true)} className={BTN_NEUTRAL}>
              Corriger le prix
            </button>
            <button type="button" disabled={busy} onClick={() => apply("hide")} className={BTN_QUIET}>
              Masquer
            </button>
          </div>
        )}

        {error && <p className="mt-1.5 text-[13px] text-bad">{error}</p>}
      </div>
    </div>
  );
}
