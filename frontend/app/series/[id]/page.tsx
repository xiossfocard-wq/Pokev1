"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import CardSheet from "@/components/CardSheet";
import CardTile, { CountBadge, gridClass } from "@/components/CardTile";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import { toast } from "@/components/Toaster";
import { Button, Chips, ErrorNote, Select, Waking } from "@/components/ui";
import { createBinder, fetchSet, quickAdd, type CatalogCard, type SetDetail } from "@/lib/collection";
import { errorText, eur, eurShort } from "@/lib/format";

type View = "all" | "owned" | "missing";
type Sort = "number" | "price";

// Les prix d'une extension jamais ouverte arrivent en arrière-plan. On
// repasse les chercher, sans insister au-delà d'environ deux minutes.
const POLL_MS = 4000;
const MAX_POLLS = 30;

export default function SetPage() {
  const id = decodeURIComponent(useParams<{ id: string }>().id);
  const router = useRouter();
  const [set, setSet] = useState<SetDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>("number");
  const [quick, setQuick] = useState(false);
  const [open, setOpen] = useState<CatalogCard | null>(null);
  const polls = useRef(0);
  // Pendant une rafale d'ajouts, une réponse partie avant le dernier clic
  // ferait reculer les compteurs : on l'ignore.
  const pendingAdds = useRef(0);

  const load = useCallback(async () => {
    try {
      const fresh = await fetchSet(id);
      if (pendingAdds.current === 0) setSet(fresh);
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!set?.refreshing_prices || polls.current >= MAX_POLLS) return;
    const timer = setTimeout(() => {
      polls.current++;
      load();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [set, load]);

  const setOwned = (cardId: string, change: (owned: number) => number) =>
    setSet((s) => s && { ...s, cards: s.cards.map((c) => (c.id === cardId ? { ...c, owned: change(c.owned) } : c)) });

  async function add(card: CatalogCard, delta: 1 | -1) {
    pendingAdds.current++;
    setOwned(card.id, (owned) => Math.max(0, owned + delta));
    try {
      await quickAdd(card.id, delta);
    } catch (err) {
      setOwned(card.id, (owned) => Math.max(0, owned - delta));
      toast(errorText(err));
    } finally {
      pendingAdds.current--;
    }
  }

  const cards = useMemo(() => {
    const shown = (set?.cards ?? []).filter((c) => view === "all" || (view === "owned") === c.owned > 0);
    return sort === "price" ? [...shown].sort((a, b) => (b.price_eur ?? -1) - (a.price_eur ?? -1)) : shown;
  }, [set, view, sort]);

  const ownedCards = set?.cards.filter((c) => c.owned > 0) ?? [];
  const missingCost = (set?.cards ?? []).reduce((sum, c) => sum + (c.owned ? 0 : c.price_eur ?? 0), 0);
  const total = set?.cards.length ?? 0;

  async function makeBinder() {
    if (!set) return;
    try {
      const binder = await createBinder({
        name: set.name, color: "ember", kind: "set", set_id: set.id, include_secret: true, pockets: 9,
      });
      router.push(`/classeurs/${binder.id}`);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <>
      <PageHeader
        title={set?.name ?? "Extension"}
        back={{ href: "/series", label: "Toutes les séries" }}
        actions={
          <button
            type="button"
            aria-pressed={quick}
            disabled={!set}
            onClick={() => setQuick(!quick)}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors disabled:opacity-40 ${
              quick ? "bg-moss-500 text-ink-950" : "border border-ink-600 text-parchment-100 hover:border-moss-400"
            }`}
          >
            <Icon name={quick ? "check" : "bolt"} className="h-4 w-4" />
            {quick ? "Terminer" : "Ajout rapide"}
          </button>
        }
      >
        {quick ? (
          <p className="text-sm text-moss-400">Touche chaque carte que tu as. Un appui = un exemplaire, le « − » en retire un.</p>
        ) : (
          <Chips
            label="Afficher"
            value={view}
            onChange={setView}
            options={[
              { value: "all", label: "Toutes" },
              { value: "owned", label: "Possédées" },
              { value: "missing", label: "Manquantes" },
            ]}
          />
        )}
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!set && !error && <Waking />}

        {set && total > 0 && (
          <section className="space-y-2">
            <div className="tabular flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm text-ink-400">
              <span>
                <span className="font-display text-2xl text-parchment-100">{ownedCards.length}</span> / {total} cartes
              </span>
              {missingCost > 0 && <span>Pour la compléter : environ {eurShort(missingCost)}</span>}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-ink-700">
              <div className="h-full rounded-full bg-moss-400 transition-[width]" style={{ width: `${(100 * ownedCards.length) / total}%` }} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Button onClick={makeBinder}><Icon name="binder" className="h-4 w-4" /> En faire un classeur</Button>
              <div className="w-28">
                <Select
                  value={sort}
                  onChange={setSort}
                  label="Trier"
                  options={[
                    { value: "number", label: "Numéro" },
                    { value: "price", label: "Prix" },
                  ]}
                />
              </div>
              {set.refreshing_prices && <span role="status" className="text-xs text-ink-400">Prix en cours de mise à jour</span>}
            </div>
          </section>
        )}
        {set && total === 0 && (
          <p className="py-10 text-center text-sm text-ink-400">Les cartes de cette extension ne sont pas encore disponibles en français.</p>
        )}

        <div className={gridClass}>
          {cards.map((card) => (
            <div key={card.id} className="relative">
              <CardTile
                card={card}
                price={card.price_eur === null ? null : eurShort(card.price_eur)}
                dimmed={(quick || view === "all") && card.owned === 0 && ownedCards.length > 0}
                corner={
                  card.owned > 0 ? <CountBadge>{card.owned > 1 ? card.owned : <Icon name="check" className="h-4 w-4" />}</CountBadge>
                  : card.wished ? <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ember-500 text-ink-950"><Icon name="heart" className="h-3.5 w-3.5" /></span>
                  : null
                }
                onClick={() => (quick ? add(card, 1) : setOpen(card))}
              />
              {quick && card.owned > 0 && (
                <button
                  type="button"
                  aria-label={`Retirer un exemplaire de ${card.name}`}
                  onClick={() => add(card, -1)}
                  className="absolute right-0 top-0 flex h-11 w-11 items-start justify-end p-1"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink-950/90 text-parchment-100">
                    <Icon name="minus" className="h-4 w-4" />
                  </span>
                </button>
              )}
            </div>
          ))}
        </div>
        {set && total > 0 && cards.length === 0 && (
          <p className="py-10 text-center text-sm text-ink-400">
            {view === "owned" ? "Aucune carte de cette extension pour l'instant." : "Il ne t'en manque aucune. Bravo !"}
          </p>
        )}
      </main>

      {open && <CardSheet card={open} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}
