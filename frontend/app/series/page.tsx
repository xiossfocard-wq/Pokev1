"use client";

import { useMemo, useState } from "react";
import CoverRow, { rowsClass } from "@/components/CoverRow";
import PageHeader from "@/components/PageHeader";
import { payback, ProfitTag } from "@/components/Profit";
import { CATALOG_SECTIONS } from "@/components/Sections";
import { Chips, ErrorNote, SearchInput, SortButton, Waking } from "@/components/ui";
import { fetchSets, type CardSet } from "@/lib/collection";
import { fold } from "@/lib/format";
import { useCached } from "@/lib/useCached";
import { usePlace } from "@/lib/usePlace";
import { among, useRemembered } from "@/lib/useRemembered";

const FAMILIES: Record<CardSet["family"], string> = {
  booster: "Boosters", extra: "Boosters extra et premium", deck: "Decks", promo: "Promos",
};

type Sort = "recent" | "profit";
const SORTS: { value: Sort; label: string }[] = [
  { value: "recent", label: "Plus récentes" }, { value: "profit", label: "Plus rentables" },
];

export default function SeriesPage() {
  const { data, error } = useCached("sets", fetchSets);
  const [query, setQuery] = useState("");
  const [view, setView] = useRemembered<"all" | "started">("sets.view", "all", (last) => ["all", "started"].includes(last));
  const [sort, setSort] = useRemembered<Sort>("sets.sort", "recent", among(SORTS));

  const groups = useMemo(() => {
    const needle = fold(query);
    const found = new Map<string, CardSet[]>();
    for (const set of data?.sets ?? []) {
      if (view === "started" && set.owned_count === 0) continue;
      if (!fold(`${set.name} ${set.code}`).includes(needle)) continue;
      const family = FAMILIES[set.family];
      found.set(family, [...(found.get(family) ?? []), set]);
    }
    if (sort === "profit") found.forEach((sets) => sets.sort((a, b) => payback(b.profit) - payback(a.profit)));
    return [...found];
  }, [data, query, view, sort]);

  usePlace("sets", `${view}|${sort}|${query}`, groups.length);

  const building = data && data.status.cards === 0;

  return (
    <>
      <PageHeader title="Catalogue" sections={CATALOG_SECTIONS}>
        <SearchInput value={query} onChange={setQuery} placeholder="Nom ou code : OP09, ST21…" label="Chercher une extension" />
        <div className="flex items-center justify-between gap-2">
          <Chips
            label="Afficher"
            value={view}
            onChange={setView}
            options={[
              { value: "all", label: "Toutes" },
              { value: "started", label: "Commencées" },
            ]}
          />
          <SortButton value={sort} options={SORTS} onChange={setSort} />
        </div>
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
                      <span className="truncate text-ink-soft">
                        <span className="font-bold text-bad">{set.code ?? "Promo"}</span>
                        {set.language === "en" && " En anglais"}
                      </span>
                      {set.profit && <ProfitTag profit={set.profit} />}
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
