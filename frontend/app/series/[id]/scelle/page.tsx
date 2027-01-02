"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import { ProfitPanel } from "@/components/Profit";
import { setSections } from "@/components/Sections";
import { ErrorNote, ShopLink, Waking } from "@/components/ui";
import { cardmarketProduct, fetchSet, vintedSearch, type Sealed, type SetDetail } from "@/lib/collection";
import { eur, when } from "@/lib/format";
import { useCached } from "@/lib/useCached";

/** Dans l'ordre où on les montre. */
const NAMES: Record<Sealed["kind"], string> = {
  booster: "Booster", display: "Display", deck: "Deck scellé", blister: "Booster sous blister", carton: "Carton de displays",
};
const KINDS = Object.keys(NAMES);
const MAIN = ["booster", "display", "deck"];

/** Prix des boosters et displays d'une extension, ou de son deck, neufs, et
 *  ce que rapporte leur achat. */
export default function SealedPage() {
  const id = decodeURIComponent(useParams<{ id: string }>().id);
  const { data: set, error } = useCached(`set.${id}`, () => fetchSet(id));

  const products = set?.sealed && [...set.sealed].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  const western = products?.filter((p) => !p.asian) ?? [];
  const main = western.filter((p) => MAIN.includes(p.kind));
  const others = western.filter((p) => !MAIN.includes(p.kind));
  const asian = products?.filter((p) => p.asian) ?? [];

  return (
    <>
      <PageHeader
        title={set?.code ?? set?.name ?? "Extension"}
        sections={set ? setSections(set) : undefined}
        back={{ href: "/series", label: "Toutes les extensions" }}
      />

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {set && (
          <h2 className="font-display text-xl leading-tight text-ink">
            {set.code && <span className="text-ink-soft">{set.code} </span>}{set.name}
          </h2>
        )}
        {!products && !error && <Waking />}
        {products?.length === 0 && (
          <p className="py-10 text-center text-sm text-ink-soft">Cardmarket n&apos;a pas encore de prix pour cette extension.</p>
        )}

        {set?.profit && <ProfitPanel profit={set.profit} />}
        {set && main.length > 0 && (
          <ul className="grid gap-3 sm:grid-cols-2">
            {main.map((product) => <Product key={product.product_id} product={product} set={set} />)}
          </ul>
        )}
        {others.length > 0 && <Prices products={others} />}
        {set && western.length > 0 && (
          <p className="text-[13px] leading-snug text-ink-soft">
            Tendance Cardmarket{set.prices_at && `, relevée ${when(set.prices_at)}`}.{" "}
            {set.language === "en"
              ? "Cette extension n'est jamais sortie en français."
              : "Français et anglais y sont mêlés : vérifie la langue avant d'acheter."}
          </p>
        )}

        {asian.length > 0 && (
          <section className="space-y-2">
            <h3 className="font-display text-lg text-ink">Version japonaise</h3>
            <Prices products={asian} />
            <p className="text-[13px] leading-snug text-ink-soft">
              Toutes les langues d&apos;Asie y sont mêlées : les offres les plus basses ne sont pas forcément japonaises.
            </p>
          </section>
        )}
      </main>
    </>
  );
}

function Product({ product, set }: { product: Sealed; set: SetDetail }) {
  const code = set.code?.split("+")[0] ?? set.name;
  // Nombre imprimé sur la boîte.
  const boosters = product.kind === "display" ? (code.startsWith("PRB") ? 20 : 24) : null;
  return (
    <li className="flex flex-col gap-4 rounded-lg border border-line-strong bg-card p-4">
      <div className="flex flex-1 items-center gap-4">
        <Photo set={set} fan={product.kind === "display"} />
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-ink">{NAMES[product.kind]}</h3>
          <p className="tabular mt-1 text-[32px] font-extrabold leading-none text-ink">{eur(product.price_eur)}</p>
          <dl className="tabular mt-3 space-y-1 text-[13px] text-ink-soft">
            {product.price_low_eur !== null && (
              <div className="flex justify-between gap-2"><dt>À partir de</dt><dd>{eur(product.price_low_eur)}</dd></div>
            )}
            {boosters && product.price_eur !== null && (
              <div className="flex justify-between gap-2"><dt>Par booster ({boosters})</dt><dd>{eur(product.price_eur / boosters)}</dd></div>
            )}
          </dl>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <ShopLink href={vintedSearch(`${code} ${product.kind}`, null, false)}>Vinted</ShopLink>
        <ShopLink href={cardmarketProduct(product.product_id)}>Cardmarket</ShopLink>
      </div>
    </li>
  );
}

/** Photo officielle du booster ou du deck ; en éventail pour un display. */
function Photo({ set, fan }: { set: SetDetail; fan: boolean }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return (
    <span className="relative flex h-32 w-24 shrink-0 items-center justify-center" aria-hidden>
      {(fan ? ["-translate-x-3.5 -rotate-6", "", "translate-x-3.5 rotate-6"] : [""]).map((place) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={place}
          src={`/cartes/scelle/${set.language}/${set.id}.webp`}
          alt=""
          onError={() => setBroken(true)}
          className={`absolute max-h-full max-w-full drop-shadow-md ${place} ${fan ? "h-28" : ""}`}
        />
      ))}
    </span>
  );
}

function Prices({ products }: { products: Sealed[] }) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line-strong bg-card">
      {products.map((product) => (
        <li key={product.product_id}>
          <a
            href={cardmarketProduct(product.product_id)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-14 items-center gap-3 px-4 py-2 text-ink hover:text-sea"
          >
            <span className="min-w-0 flex-1 text-[15px] font-bold">{NAMES[product.kind]}</span>
            <span className="tabular text-right">
              <span className="block font-bold">{eur(product.price_eur)}</span>
              {product.price_low_eur !== null && (
                <span className="block text-[13px] text-ink-soft">à partir de {eur(product.price_low_eur)}</span>
              )}
            </span>
            <Icon name="out" className="h-4 w-4 shrink-0 text-sea" />
          </a>
        </li>
      ))}
    </ul>
  );
}
