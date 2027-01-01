"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import CardGrid, { CardFilters, QuickButton, SORTS, type CardSort, type CardView } from "@/components/CardGrid";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import Route from "@/components/Route";
import { setSections } from "@/components/Sections";
import { toast } from "@/components/Toaster";
import { Button, ErrorNote, Waking } from "@/components/ui";
import { createBinder, fetchBinders, fetchSet } from "@/lib/collection";
import { errorText, eurShort } from "@/lib/format";
import { useCards } from "@/lib/useCards";
import { among, useRemembered } from "@/lib/useRemembered";

export default function SetPage() {
  const id = decodeURIComponent(useParams<{ id: string }>().id);
  const router = useRouter();
  const { data: set, error, refresh, add, wish } = useCards(`set.${id}`, () => fetchSet(id));
  const [view, setView] = useRemembered<CardView>("set.view", "all", (last) => ["all", "owned", "missing"].includes(last));
  const [sort, setSort] = useRemembered<CardSort>("cards.sort", "number", among(SORTS));
  const [quick, setQuick] = useState(false);
  const [opening, setOpening] = useState(false);

  const cards = set?.cards ?? [];
  const total = cards.length;
  const owned = cards.filter((c) => c.owned > 0).length;
  const missingCost = cards.reduce((sum, c) => sum + (c.owned ? 0 : c.price_eur ?? 0), 0);

  /** Ouvre le classeur de cette extension, ou le crée. */
  async function openBinder() {
    if (!set) return;
    setOpening(true);
    try {
      const { binders } = await fetchBinders();
      const binder = binders.find((b) => b.kind === "set" && b.set_id === set.id) ?? await createBinder({
        name: set.name.slice(0, 128), color: "mer", kind: "set", set_id: set.id, include_versions: true,
        rule: null, rule_value: null, pockets: 9,
      });
      router.push(`/classeurs/${binder.id}`);
    } catch (err) {
      toast(errorText(err));
      setOpening(false);
    }
  }

  return (
    <>
      <PageHeader
        title={set?.code ?? set?.name ?? "Extension"}
        sections={set ? setSections(set) : undefined}
        back={{ href: "/series", label: "Toutes les extensions" }}
        actions={<QuickButton quick={quick} disabled={!set} onClick={() => setQuick(!quick)} />}
      >
        <CardFilters quick={quick} view={view} onView={setView} sort={sort} onSort={setSort} />
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!set && !error && <Waking />}

        {set && total > 0 && (
          <section className="space-y-2">
            <h2 className="font-display text-xl leading-tight text-ink">
              {set.code && <span className="text-ink-soft">{set.code} </span>}{set.name}
            </h2>
            <div className="tabular flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm text-ink-soft">
              <span>
                <span className="text-2xl font-extrabold text-ink">{owned}</span> / {total} cartes
              </span>
              {missingCost > 0 && <span>Pour la compléter : environ {eurShort(missingCost)}</span>}
            </div>
            <Route value={owned} max={total} label={`${owned} cartes sur ${total}`} />
            <Button onClick={openBinder} disabled={opening}>
              <Icon name="binder" className="h-5 w-5 text-sea" /> Voir en classeur
            </Button>
          </section>
        )}
        {set && total === 0 && (
          <p className="py-10 text-center text-sm text-ink-soft">Cette extension n&apos;a pas encore de carte au catalogue.</p>
        )}

        <CardGrid
          cards={cards}
          view={view}
          sort={sort}
          quick={quick}
          dim
          place={`set.${id}`}
          onAdd={add}
          onWish={wish}
          onChanged={refresh}
          empty={view === "owned" ? "Aucune carte de cette extension pour l'instant." : "Extension complète : trésor trouvé !"}
        />
      </main>
    </>
  );
}
