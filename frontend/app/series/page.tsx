"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import { Chips, ErrorNote, SearchInput, Waking } from "@/components/ui";
import { fetchSets, type CardSet } from "@/lib/collection";
import { fold } from "@/lib/format";
import { useCached } from "@/lib/useCached";

export default function SeriesPage() {
  const { data, error } = useCached("sets", fetchSets);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"all" | "started">("all");

  const groups = useMemo(() => {
    const needle = fold(query);
    const found = new Map<string, CardSet[]>();
    for (const set of data?.sets ?? []) {
      if (view === "started" && set.owned_count === 0) continue;
      if (!fold(`${set.name} ${set.code} ${set.series_name}`).includes(needle)) continue;
      const bloc = set.series_name ?? "Autres";
      found.set(bloc, [...(found.get(bloc) ?? []), set]);
    }
    return [...found];
  }, [data, query, view]);

  const building = data && data.status.sets_synced < data.status.sets;

  return (
    <>
      <PageHeader title="Séries">
        <SearchInput value={query} onChange={setQuery} placeholder="Nom ou code : 151, PAF…" label="Chercher une extension" />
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
          <p className="rounded-md bg-ink-800 px-3 py-2 text-sm text-ink-400">
            Le catalogue se construit : {data.status.sets_synced} extensions prêtes sur {data.status.sets}.
            Reviens dans quelques minutes.
          </p>
        )}
        {groups.map(([bloc, sets]) => (
          <section key={bloc}>
            <h2 className="mb-2 text-sm font-semibold text-ink-400">{bloc}</h2>
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
              {sets.map((set) => <SetRow key={set.id} set={set} />)}
            </ul>
          </section>
        ))}
        {data && groups.length === 0 && !building && (
          <p className="py-10 text-center text-sm text-ink-400">
            {view === "started" && !query ? "Tu n'as encore de carte dans aucune extension." : "Aucune extension ne correspond."}
          </p>
        )}
      </main>
    </>
  );
}

function SetRow({ set }: { set: CardSet }) {
  const [broken, setBroken] = useState(false);
  const total = set.count_total || set.count_official;
  return (
    <li>
      <Link
        href={`/series/${encodeURIComponent(set.id)}`}
        className="flex h-20 items-center gap-3 rounded-lg bg-ink-800 px-3 transition-colors hover:bg-ink-700"
      >
        <span className="flex h-14 w-20 shrink-0 items-center justify-center">
          {set.logo_url && !broken ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={set.logo_url} alt="" loading="lazy" onError={() => setBroken(true)} className="max-h-14 max-w-20 object-contain" />
          ) : (
            <span className="font-mono text-sm text-ink-400">{set.code ?? set.id}</span>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-parchment-100">{set.name}</span>
          <span className="tabular mt-1.5 flex items-center gap-2 text-xs text-ink-400">
            {set.owned_count > 0 && (
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-ink-600">
                <span
                  className="block h-full rounded-full bg-moss-400"
                  style={{ width: `${Math.min(100, (100 * set.owned_count) / Math.max(1, total))}%` }}
                />
              </span>
            )}
            {set.owned_count > 0 ? `${set.owned_count} / ${total}` : `${total} cartes`}
          </span>
        </span>
        <span className="shrink-0 font-mono text-xs text-ink-400">{set.code}</span>
      </Link>
    </li>
  );
}
