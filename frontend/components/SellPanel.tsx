"use client";

import { useEffect, useState } from "react";
import {
  fetchSaleKit, sellItem, updateItem, type CollectionItem, type SaleKit,
} from "@/lib/collection";
import { errorText, eur, parseEur } from "@/lib/format";
import { Button, ErrorNote, Field, inputClass, Select } from "./ui";
import { toast } from "./Toaster";

const SPEEDS = { rapide: "Partir vite", marche: "Prix du marché", patient: "Prendre son temps" };
const PLATFORMS = ["Vinted", "eBay", "Cardmarket", "Main propre", "Autre"].map((p) => ({ value: p, label: p }));

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${label} copié`);
  } catch {
    toast("Copie refusée par le navigateur : sélectionne le texte à la main.");
  }
}

/** Tout pour vendre une carte : prix conseillé, annonce prête, vente conclue. */
export default function SellPanel({
  item,
  onDone,
  onCancel,
}: {
  item: CollectionItem;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [kit, setKit] = useState<SaleKit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [price, setPrice] = useState(item.asking_price_eur ? String(item.asking_price_eur).replace(".", ",") : "");
  const [sold, setSold] = useState(false);
  const [quantity, setQuantity] = useState("1");
  const [fees, setFees] = useState("");
  const [platform, setPlatform] = useState("Vinted");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchSaleKit(item.id).then(setKit).catch((err) => setError(errorText(err)));
  }, [item.id]);

  const priceValue = parseEur(price);
  const feesValue = parseEur(fees);
  const paid = item.purchase_price_eur;
  const count = Number(quantity);

  async function run(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      toast(message);
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-lg border border-ink-700 bg-ink-800/50 p-3">
      {error && <ErrorNote>{error}</ErrorNote>}

      {kit && kit.prices.length > 0 && (
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Prix conseillés">
          {kit.prices.map((p) => (
            <button
              key={p.speed}
              type="button"
              aria-pressed={priceValue === p.price_eur}
              onClick={() => setPrice(String(p.price_eur).replace(".", ","))}
              className={`rounded-md border px-2 py-2 text-center transition-colors ${
                priceValue === p.price_eur ? "border-ember-500 bg-ember-500/15" : "border-ink-600"
              }`}
            >
              <span className="tabular block font-semibold text-parchment-100">{eur(p.price_eur)}</span>
              <span className="block text-[11px] leading-tight text-ink-400">{SPEEDS[p.speed]}</span>
            </button>
          ))}
        </div>
      )}
      {kit && kit.prices.length === 0 && (
        <p className="text-xs text-ink-400">Pas de prix de marché pour cette carte : fixe le tien.</p>
      )}

      <Field label={sold ? "Vendue (€ l'unité)" : "Ton prix (€)"}>
        <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={inputClass} />
      </Field>
      {typeof priceValue === "number" && paid !== null && (
        <p className="text-sm text-ink-400">
          Payée {eur(paid)}, soit{" "}
          <span className={priceValue >= paid ? "text-moss-400" : "text-rust-400"}>
            {priceValue >= paid ? "+" : ""}
            {eur(priceValue - paid)}
          </span>{" "}
          avant frais.
        </p>
      )}

      {sold ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Où">
              <Select value={platform} options={PLATFORMS} onChange={setPlatform} />
            </Field>
            <Field label="Frais et port payés (€)">
              <input inputMode="decimal" value={fees} onChange={(e) => setFees(e.target.value)} placeholder="0" className={inputClass} />
            </Field>
            {item.quantity > 1 && (
              <Field label="Quantité vendue">
                <Select
                  value={quantity}
                  options={Array.from({ length: item.quantity }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
                  onChange={setQuantity}
                />
              </Field>
            )}
          </div>
          <div className="flex gap-2">
            <Button onClick={() => setSold(false)} className="flex-1">Retour</Button>
            <Button
              tone="primary"
              className="flex-1"
              disabled={busy || typeof priceValue !== "number" || feesValue === undefined}
              onClick={() =>
                run(
                  () => sellItem(item.id, {
                    quantity: count, unit_price_eur: priceValue as number, fees_eur: feesValue ?? 0, platform,
                  }),
                  "Vente enregistrée"
                )
              }
            >
              Enregistrer
            </Button>
          </div>
        </>
      ) : (
        <>
          {kit && (
            <div className="space-y-2">
              <p className="select-all rounded-md bg-ink-900 p-2.5 text-sm text-parchment-100">{kit.title}</p>
              <p className="max-h-36 select-all overflow-y-auto whitespace-pre-line rounded-md bg-ink-900 p-2.5 text-xs leading-relaxed text-ink-400">
                {kit.description}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => copy(kit.title, "Titre")}>Copier le titre</Button>
                <Button onClick={() => copy(kit.description, "Texte")}>Copier le texte</Button>
              </div>
              <a
                href="https://www.vinted.fr/items/new"
                target="_blank"
                rel="noopener noreferrer"
                className="block py-1 text-center text-sm text-ember-400 underline-offset-4 hover:underline"
              >
                Créer l&apos;annonce sur Vinted
              </a>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button
              tone="primary"
              disabled={busy || priceValue === undefined}
              onClick={() =>
                run(
                  () => updateItem(item.id, { for_sale: true, asking_price_eur: priceValue ?? null }),
                  "Marquée à vendre"
                )
              }
            >
              {item.for_sale ? "Changer le prix" : "Marquer à vendre"}
            </Button>
            <Button onClick={() => setSold(true)}>C&apos;est vendu</Button>
            {item.for_sale && (
              <Button
                disabled={busy}
                onClick={() =>
                  run(() => updateItem(item.id, { for_sale: false, asking_price_eur: null }), "Retirée de la vente")
                }
              >
                Ne plus vendre
              </Button>
            )}
            <Button onClick={onCancel} className={item.for_sale ? "" : "col-span-2"}>Fermer</Button>
          </div>
        </>
      )}
    </div>
  );
}
