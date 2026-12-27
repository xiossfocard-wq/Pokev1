"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  fetchListings,
  fetchCatalogStatus,
  fetchRadarStatus,
  fetchSettings,
  searchListings,
  triggerCheckNow,
  type Listing,
  type CatalogStatus,
  type RadarStatus,
  type SortField,
  type SortOrder,
} from "@/lib/api";
import Icon from "@/components/Icon";
import ListingList from "@/components/ListingList";
import PageHeader from "@/components/PageHeader";
import ListingCard from "@/components/ListingCard";
import RadarNote from "@/components/RadarNote";
import { SEARCH_SECTIONS } from "@/components/Sections";
import VintedRound from "@/components/VintedRound";
import StatStrip from "@/components/StatStrip";
import { Button, ErrorNote, SearchInput } from "@/components/ui";
import { useRemembered } from "@/lib/useRemembered";
import { vintedSearch } from "@/lib/collection";
import FilterChips, { applyFilters, DEFAULT_FILTERS, type Filters } from "@/components/FilterChips";

const REFRESH_INTERVAL_MS = 60_000;
const DEFAULT_DEAL_THRESHOLD = 70;

export default function DashboardPage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useRemembered<SortField>("radar.sort", "deal_score", (last) => ["deal_score", "margin_net", "first_seen_at", "price"].includes(last));
  const [order, setOrder] = useRemembered<SortOrder>("radar.order", "desc", (last) => ["asc", "desc"].includes(last));
  const [filters, setFilters] = useRemembered<Filters>("radar.filters", DEFAULT_FILTERS, (last) =>
    ["all", "reliable", "probable", "uncertain"].includes(last.confidence) && typeof last.minScore === "number");
  const [catalog, setCatalog] = useState<CatalogStatus | null>(null);
  const [status, setStatus] = useState<RadarStatus | null>(null);
  const [dealThreshold, setDealThreshold] = useState(DEFAULT_DEAL_THRESHOLD);
  const [checking, setChecking] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<Listing[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchProgress, setSearchProgress] = useState("");

  // Une recherche peut durer 6 minutes et un "Collecter" declenche un
  // rechargement 4 s plus tard : si l'utilisateur quitte la page entre
  // temps, plus rien ne doit toucher a l'etat.
  const mounted = useRef(true);
  const searchAbort = useRef<AbortController | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      searchAbort.current?.abort();
    };
  }, []);

  // `silent` : rafraîchir sans vider l'écran. Le rafraîchissement
  // automatique ne doit pas remplacer les annonces par des squelettes.
  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        setListings(await fetchListings({ sortBy, order }));
      } catch {
        setError(
          "Impossible de joindre le backend. S'il vient de se réveiller (hébergement gratuit), réessaie dans une minute."
        );
      } finally {
        setLoading(false);
      }
    },
    [sortBy, order]
  );

  const loadMeta = useCallback(() => {
    fetchCatalogStatus().then(setCatalog).catch(() => {});
    fetchRadarStatus().then(setStatus).catch(() => {});
    fetchSettings()
      .then((s) => setDealThreshold(s.deal_score_threshold))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
    loadMeta();
    const interval = setInterval(() => {
      load(true);
      loadMeta();
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [load, loadMeta]);

  async function handleCheckNow() {
    setChecking(true);
    try {
      await triggerCheckNow();
    } finally {
      setTimeout(() => {
        if (!mounted.current) return;
        setChecking(false);
        load(true);
        loadMeta();
      }, 4000);
    }
  }

  async function runSearch(raw: string) {
    const q = raw.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchError(null);
    setSearchQuery(q);
    setSearchResults([]);
    setSearchProgress("Démarrage de la recherche…");
    searchAbort.current?.abort();
    const controller = new AbortController();
    searchAbort.current = controller;
    try {
      const results = await searchListings(q, setSearchProgress, controller.signal);
      if (mounted.current) setSearchResults(results);
    } catch (err) {
      if (!mounted.current || controller.signal.aborted) return;
      const detail = err instanceof Error ? err.message : String(err);
      setSearchError(`La recherche a échoué. [${detail}]`);
    } finally {
      if (mounted.current) {
        setSearching(false);
        setSearchProgress("");
        loadMeta();
      }
    }
  }

  // Lien « Lancer le radar » d'une fiche carte : /radar?q=… lance la
  // recherche à l'arrivée. L'adresse est nettoyée ensuite, pour qu'un simple
  // rechargement ne relance pas plusieurs minutes de collecte.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("q");
    if (!q) return;
    window.history.replaceState(null, "", "/radar");
    setSearchInput(q);
    runSearch(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearSearch() {
    setSearchQuery(null);
    setSearchResults([]);
    setSearchInput("");
    setSearchError(null);
  }

  // Une correction saisie sur une carte se répercute tout de suite dans
  // les listes, sans recharger — et une annonce masquée disparaît.
  const handleListingChanged = useCallback((updated: Listing) => {
    const replace = (list: Listing[]) =>
      updated.manual_status === "hidden"
        ? list.filter((l) => l.id !== updated.id)
        : list.map((l) => (l.id === updated.id ? updated : l));
    setListings(replace);
    setSearchResults(replace);
  }, []);

  // Vinted refuse le serveur : la recherche s'ouvre sur l'appareil, au lieu
  // d'une collecte de plusieurs minutes qui échouera.
  const blocked = status !== null && (!status.enabled || status.ok === false);

  const shown = useMemo(() => applyFilters(listings, filters), [listings, filters]);

  return (
    <>
      <PageHeader title="Recherche" sections={SEARCH_SECTIONS}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (blocked) window.open(vintedSearch(searchInput.trim()), "_blank", "noopener");
            else runSearch(searchInput);
          }}
          className="flex gap-2"
        >
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            placeholder="Chercher sur Vinted : OP05-119…"
            label="Chercher une carte sur Vinted"
          />
          <Button type="submit" tone="primary" disabled={searching || searchInput.trim().length < 2}>
            Chercher
          </Button>
        </form>
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">{status && <RadarNote status={status} />}</div>
          <Button onClick={handleCheckNow} disabled={checking} title="Chercher de nouvelles annonces sur Vinted maintenant">
            {checking ? "En chasse…" : blocked ? "Réessayer" : "Lancer"}
          </Button>
          <Link
            href="/settings"
            aria-label="Réglages du radar"
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:text-ink"
          >
            <Icon name="settings" />
          </Link>
        </div>

        {searchQuery ? (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg text-ink">« {searchQuery} »</h2>
              <Button onClick={clearSearch}>Retour au radar</Button>
            </div>

            {searchError && (
              <>
                <ErrorNote>{searchError}</ErrorNote>
                <a
                  href={vintedSearch(searchQuery)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 font-bold text-sea hover:underline"
                >
                  Chercher toi-même sur Vinted <Icon name="out" className="h-4 w-4" />
                </a>
              </>
            )}

            {searching && (
              <div role="status" className="rounded-lg border border-dashed border-line-strong px-4 py-10 text-center">
                <p className="font-bold text-ink">Recherche en direct sur Vinted</p>
                <p className="mt-1 text-sm text-ink-soft">
                  Compte 1 à 6 minutes la première fois. Tu peux laisser la page ouverte.
                </p>
                {searchProgress && <p className="mt-2 text-sm text-sea">{searchProgress}</p>}
              </div>
            )}

            {!searching && !searchError && searchResults.length === 0 && (
              <div className="rounded-lg border border-dashed border-line-strong px-4 py-10 text-center">
                <p className="font-bold text-ink">Aucune annonce trouvée.</p>
                <p className="mt-1 text-sm text-ink-soft">
                  {status?.ok === false ? "Vinted a refusé le radar cette fois-ci." : "Essaie le code de la carte, ou reviens plus tard."}
                </p>
                <a
                  href={vintedSearch(searchQuery)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex min-h-11 items-center gap-1.5 font-bold text-sea hover:underline"
                >
                  Voir sur Vinted <Icon name="out" className="h-4 w-4" />
                </a>
              </div>
            )}

            <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2">
              {searchResults.map((l) => (
                <ListingCard key={l.id} listing={l} onChanged={handleListingChanged} />
              ))}
            </div>
          </section>
        ) : (
          <>
            {blocked && <VintedRound />}
            {(!blocked || listings.length > 0) && (
              <>
                <StatStrip listings={listings} catalog={catalog} dealThreshold={dealThreshold} loading={loading} />
                <FilterChips value={filters} onChange={setFilters} />
                <ListingList
                  listings={shown}
                  total={listings.length}
                  loading={loading}
                  sortBy={sortBy}
                  order={order}
                  onSortChange={(f, o) => { setSortBy(f); setOrder(o); }}
                  onListingChanged={handleListingChanged}
                />
              </>
            )}
          </>
        )}

        <footer className="border-t border-line-strong pt-4 text-[13px] leading-relaxed text-ink-soft">
          Prix de référence : tendance Cardmarket, toutes langues occidentales. Les scores de qualité sont des
          estimations automatiques : regarde toujours l&apos;annonce et ses photos avant d&apos;acheter.
        </footer>
      </main>
    </>
  );
}
