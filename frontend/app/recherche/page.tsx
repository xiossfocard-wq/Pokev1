"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import CardSheet from "@/components/CardSheet";
import CardMarks from "@/components/CardMarks";
import CardTile, { CardImage, gridClass } from "@/components/CardTile";
import Icon from "@/components/Icon";
import OfferRow from "@/components/OfferRow";
import PageHeader from "@/components/PageHeader";
import RadarNote from "@/components/RadarNote";
import { SEARCH_SECTIONS } from "@/components/Sections";
import { toast } from "@/components/Toaster";
import { EmptyState, ErrorNote, SearchInput, Waking } from "@/components/ui";
import {
  cardRef, deleteWish, fetchWishlist, searchCatalog, vintedUrl, type Card, type CatalogCard, type Wish,
} from "@/lib/collection";
import { errorText, eur, eurShort, plural, when } from "@/lib/format";
import { applyMarks, settledRead, unseenSince } from "@/lib/outbox";
import { useCached } from "@/lib/useCached";
import { useMarks } from "@/lib/useMarks";
import { useWindow } from "@/lib/useWindow";

const TYPING_PAUSE_MS = 250;

export default function SearchPage() {
  const { data, error, refresh } = useCached("wishlist", fetchWishlist);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<CatalogCard[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [open, setOpen] = useState<Card | null>(null);
  const [version, setVersion] = useState(0);

  const { add, wish } = useMarks((id, next) =>
    setResults((known) => known && known.map((c) => (c.id === id ? { ...c, ...next(c) } : c)))
  );

  // Lien « Chercher « luffy » parmi les cartes » du catalogue.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setQuery(q);
  }, []);

  const text = query.trim();
  useEffect(() => {
    if (text.length < 2) {
      setResults(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      settledRead(() => searchCatalog(text))
        .then(({ fresh, at }) => {
          if (!current) return;
          setResults(applyMarks(fresh, unseenSince(at)));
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
  // Celles qu'on peut acheter tout de suite d'abord, puis les plus récentes.
  const wishes = useMemo(
    () => [...(data?.entries ?? [])].sort((a, b) => Number(b.good_offers_count > 0) - Number(a.good_offers_count > 0)),
    [data]
  );
  const { shown, sentinel } = useWindow(wishes, "wishes", searching ? undefined : "wishes");

  async function stop(wish: Wish) {
    try {
      await deleteWish(wish.id);
      toast(`Recherche arrêtée : ${wish.card.name}`);
      refresh();
    } catch (err) {
      toast(errorText(err));
    }
  }

  return (
    <>
      <PageHeader title="Recherche" sections={SEARCH_SECTIONS}>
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
                <div key={card.id}>
                  <CardTile
                    card={card}
                    price={card.price_eur === null ? null : eurShort(card.price_eur)}
                    onClick={() => setOpen(card)}
                  />
                  <CardMarks card={card} onAdd={add} onWish={wish} onOpen={() => setOpen(card)} />
                </div>
              ))}
            </div>
          </>
        ) : (
          <>
            {error && <ErrorNote>{error}</ErrorNote>}
            {!data && !error && <Waking />}
            {data && data.entries.length === 0 && (
              <EmptyState title="Quelle carte cherches-tu ?">
                Touche le cœur d&apos;une carte, ici ou dans le catalogue : elle devient favorite et s&apos;enregistre dans
                tes recherches. Berry prépare la recherche Vinted avec ton prix, et t&apos;alerte quand son radar trouve une offre.
              </EmptyState>
            )}
            {data && data.entries.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-lg text-ink">Avis de recherche</h2>
                  <span className="tabular text-[13px] text-ink-soft">{plural(wishes.length, "carte")}</span>
                </div>
                <RadarNote status={data.radar} />
                {!data.alerts_enabled && (
                  <Link
                    href="/settings"
                    className="flex min-h-11 items-center gap-2.5 rounded-md border border-line-strong bg-card px-3 py-2 text-[15px] text-ink hover:border-sea"
                  >
                    <Icon name="bell" className="h-5 w-5 text-sea" />
                    <span className="min-w-0 flex-1">Active les alertes pour être prévenu sans ouvrir l&apos;app</span>
                    <Icon name="right" className="h-4 w-4 text-ink-soft" />
                  </Link>
                )}
                <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {shown.map((wish) => (
                    <WishCard key={wish.id} wish={wish} onOpen={() => setOpen(wish.card)} onStop={() => stop(wish)} />
                  ))}
                </ul>
                <div ref={sentinel} />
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

function WishCard({ wish, onOpen, onStop }: { wish: Wish; onOpen: () => void; onStop: () => void }) {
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
      <div className="relative mt-2 flex items-center gap-x-4 text-[15px]">
        <a
          href={vintedUrl(wish.card, wish.ceiling_eur)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center gap-1.5 font-bold text-sea hover:underline"
        >
          Voir sur Vinted <Icon name="out" className="h-4 w-4" />
        </a>
        <span className="min-w-0 flex-1 text-[13px] text-ink-soft">
          {wish.offers.length === 0 && (wish.last_hunted_at ? `Cherchée ${when(wish.last_hunted_at)}` : "Pas encore cherchée")}
        </span>
        <button type="button" onClick={onStop} className="min-h-11 text-[13px] text-ink-soft hover:text-bad">
          Arrêter
        </button>
      </div>
    </li>
  );
}
