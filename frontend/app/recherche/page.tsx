"use client";

import { useEffect, useState } from "react";
import CardSheet from "@/components/CardSheet";
import CardTile, { CardImage, CountBadge, gridClass } from "@/components/CardTile";
import Icon from "@/components/Icon";
import OfferRow from "@/components/OfferRow";
import PageHeader from "@/components/PageHeader";
import { EmptyState, ErrorNote, SearchInput, Waking } from "@/components/ui";
import { cardRef, fetchWishlist, searchCatalog, type Card, type CatalogCard, type Wish } from "@/lib/collection";
import { errorText, eur, eurShort, plural } from "@/lib/format";
import { useCached } from "@/lib/useCached";

const TYPING_PAUSE_MS = 250;

export default function SearchPage() {
  const { data, error, refresh } = useCached("wishlist", fetchWishlist);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogCard[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState<Card | null>(null);
  const [version, setVersion] = useState(0);

  const text = query.trim();
  useEffect(() => {
    if (text.length < 2) {
      setResults(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      searchCatalog(text)
        .then((cards) => {
          if (!current) return;
          setResults(cards);
          setSearchError(null);
        })
        .catch((err) => current && setSearchError(errorText(err)));
    }, TYPING_PAUSE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text, version]);

  const searching = text.length >= 2;

  return (
    <>
      <PageHeader title="Recherche">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="OP05-119, luffy manga, nami sp…"
          label="Chercher une carte par code ou par nom"
        />
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        {searching ? (
          <>
            {searchError && <ErrorNote>{searchError}</ErrorNote>}
            {results && (
              <p role="status" className="text-sm text-ink-soft">
                {results.length === 0
                  ? "Aucune carte trouvée. Essaie le code imprimé en bas de la carte, comme OP05-119."
                  : results.length === 60
                  ? "Les 60 premières cartes. Ajoute un code, une couleur ou une version pour préciser."
                  : plural(results.length, "carte")}
              </p>
            )}
            <div className={gridClass}>
              {results?.map((card) => (
                <CardTile
                  key={card.id}
                  card={card}
                  price={card.price_eur === null ? null : eurShort(card.price_eur)}
                  corner={
                    card.owned > 0 ? <CountBadge>{card.owned}</CountBadge>
                    : card.wished ? <span className="flex h-6 w-6 items-center justify-center rounded-full bg-sea text-sail"><Icon name="heart" className="h-3.5 w-3.5" /></span>
                    : null
                  }
                  onClick={() => setOpen(card)}
                />
              ))}
            </div>
          </>
        ) : (
          <>
            {error && <ErrorNote>{error}</ErrorNote>}
            {!data && !error && <Waking />}
            {data && data.entries.length === 0 && (
              <EmptyState title="Quelle carte cherches-tu ?">
                Trouve-la ci-dessus et touche « Je la cherche » avec ton prix maximum. L&apos;app la guette sur Vinted
                et te prévient quand elle passe sous ton prix.
              </EmptyState>
            )}
            {data && data.entries.length > 0 && (
              <section className="space-y-3">
                <h2 className="font-display text-lg text-ink">Avis de recherche</h2>
                {!data.alerts_enabled && (
                  <p className="text-xs text-ink-soft">
                    Alertes coupées : configure Telegram ou l&apos;email sur le serveur pour être prévenu sans ouvrir l&apos;app.
                  </p>
                )}
                <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {data.entries.map((wish) => (
                    <WishCard key={wish.id} wish={wish} onOpen={() => setOpen(wish.card)} />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>

      {open && (
        <CardSheet
          card={open}
          onClose={() => setOpen(null)}
          onChanged={() => {
            refresh();
            setVersion((v) => v + 1);
          }}
        />
      )}
    </>
  );
}

function WishCard({ wish, onOpen }: { wish: Wish; onOpen: () => void }) {
  return (
    <li className="poster">
      <button type="button" onClick={onOpen} className="relative flex w-full gap-4 text-left">
        <span className="poster-frame block h-fit w-24 shrink-0 p-1"><CardImage card={wish.card} /></span>
        <span className="min-w-0 flex-1">
          <span aria-hidden="true" className="block font-display text-[22px] leading-tight tracking-[0.1em] text-[#3b230d]">WANTED</span>
          <span className="block truncate font-bold text-ink">{wish.card.name}</span>
          <span className="block truncate text-[13px] text-ink-soft">{cardRef(wish.card)}</span>
          <span className="tabular mt-1 block text-[22px] font-extrabold leading-tight text-[#3b230d]">{eur(wish.ceiling_eur)}</span>
          <span className="tabular block text-[13px] text-ink-soft">
            {wish.max_price_eur !== null ? `ton maximum, cote ${eur(wish.card.price_eur)}` : "au prix du marché"}
          </span>
        </span>
        {wish.good_offers_count > 0 && (
          <span className="h-fit shrink-0 rounded-sm bg-good px-2 py-0.5 text-[13px] font-bold text-sail">
            {plural(wish.good_offers_count, "offre")}
          </span>
        )}
      </button>
      {wish.offers.length > 0 && (
        <div className="relative mt-3 space-y-2">
          {wish.offers.slice(0, 2).map((offer) => <OfferRow key={offer.id} offer={offer} ceiling={wish.ceiling_eur} />)}
        </div>
      )}
      {wish.offers.length === 0 && (
        <p className="relative mt-3 text-[13px] text-ink-soft">
          {wish.last_hunted_at
            ? `Rien trouvé. Dernier passage le ${new Date(`${wish.last_hunted_at}Z`).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}.`
            : "Premier passage au prochain cycle du radar."}
        </p>
      )}
    </li>
  );
}
