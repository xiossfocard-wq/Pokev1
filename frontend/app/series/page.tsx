"use client";

import { useMemo, useState } from "react";
import CoverRow, { rowsClass } from "@/components/CoverRow";
import PageHeader from "@/components/PageHeader";
import { CATALOG_SECTIONS } from "@/components/Sections";
import { Chips, ErrorNote, SearchInput, Waking } from "@/components/ui";
import { fetchSets, type CardSet } from "@/lib/collection";
import { fold } from "@/lib/format";
import { useCached } from "@/lib/useCached";
import { usePlace } from "@/lib/usePlace";
import { useRemembered } from "@/lib/useRemembered";

const FAMILIES: Record<CardSet["family"], string> = {
  booster: "Boosters", extra: "Boosters extra et premium", deck: "Decks", promo: "Promos",
};

export default function SeriesPage() {
  const { data, error } = useCached("sets", fetchSets);
  const [query, setQuery] = useState("");
  const [view, setView] = useRemembered<"all" | "started">("sets.view", "all", (last) => ["all", "started"].includes(last));

  const groups = useMemo(() => {
    const needle = fold(query);
    const found = new Map<string, CardSet[]>();
    for (const set of data?.sets ?? []) {
      if (view === "started" && set.owned_count === 0) continue;
      if (!fold(`${set.name} ${set.code}`).includes(needle)) continue;
      const family = FAMILIES[set.family];
      found.set(family, [...(found.get(family) ?? []), set]);
    }
    return [...found];
  }, [data, query, view]);

  usePlace("sets", `${view}|${query}`, groups.length);

  const building = data && data.status.cards === 0;

  return (
    <>
      <PageHeader title="Catalogue" sections={CATALOG_SECTIONS}>
        <SearchInput value={query} onChange={setQuery} placeholder="Nom ou code : OP09, ST21…" label="Chercher une extension" />
        <Chips
          label="Afficher"
          value={view}
          onChange={setView}
          options={[
            { value: "all", label: "Toutes" },
            { value: "started", label: "Commencées" },
          ]}
        />
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-7 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!data && !error && <Waking />}
        {building && (
          <p className="rounded-md bg-card px-3 py-2 text-sm text-ink-soft">
            Le catalogue se télécharge pour la première fois. Reviens dans une minute.
          </p>
        )}
        {groups.map(([bloc, sets]) => (
          <section key={bloc}>
            <h2 className="mb-2 font-display text-lg text-ink">{bloc}</h2>
            <ul className={rowsClass}>
              {sets.map((set) => (
                <CoverRow
                  key={set.id}
                  href={`/series/${encodeURIComponent(set.id)}`}
                  cover={set.cover}
                  kicker={
                    <>
                      <span className="font-bold text-bad">{set.code ?? "Promo"}</span>
                      {set.language === "en" && <span className="text-ink-soft">En anglais</span>}
                    </>
                  }
                  name={set.name}
                  owned={set.owned_count}
                  total={set.count_total}
                />
              ))}
            </ul>
          </section>
        ))}
        {data && groups.length === 0 && !building && (
          <p className="py-10 text-center text-sm text-ink-soft">
            {view === "started" && !query ? "Tu n'as encore de carte dans aucune extension." : "Aucune extension ne correspond."}
          </p>
        )}
      </main>
    </>
  );
}
