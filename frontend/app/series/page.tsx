"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/PageHeader";
import { Chips, ErrorNote, SearchInput, Waking } from "@/components/ui";
import Route from "@/components/Route";
import { fetchSets, imageUrl, type CardSet } from "@/lib/collection";
import { fold } from "@/lib/format";
import { useCached } from "@/lib/useCached";

const FAMILIES: Record<CardSet["family"], string> = {
  booster: "Boosters", extra: "Boosters extra et premium", deck: "Decks", promo: "Promos",
};

export default function SeriesPage() {
  const { data, error } = useCached("sets", fetchSets);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"all" | "started">("all");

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

  const building = data && data.status.cards === 0;

  return (
    <>
      <PageHeader title="Extensions">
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
            <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
              {sets.map((set) => <SetRow key={set.id} set={set} />)}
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

function SetRow({ set }: { set: CardSet }) {
  const [broken, setBroken] = useState(false);
  return (
    <li>
      <Link
        href={`/series/${encodeURIComponent(set.id)}`}
        className="flex h-24 items-center gap-3 overflow-hidden rounded-lg border border-line-strong bg-card pr-3 transition-colors hover:border-sea"
      >
        <span className="relative h-full w-[72px] shrink-0 overflow-hidden border-r border-line-strong bg-sunk">
          {set.cover && !broken && (
            // La carte la plus chère de l'extension, cadrée sur l'illustration.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl(set.cover)} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover object-[50%_18%]" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2 text-[13px]">
            <span className="font-bold text-bad">{set.code ?? "Promo"}</span>
            {set.language === "en" && <span className="text-ink-soft">En anglais</span>}
          </span>
          <span className="line-clamp-2 font-bold leading-tight text-ink">{set.name}</span>
          {set.owned_count > 0 ? (
            <span className="mt-1.5 flex items-center gap-3">
              <span className="min-w-0 flex-1"><Route value={set.owned_count} max={set.count_total} label={`${set.owned_count} cartes sur ${set.count_total}`} /></span>
              <span className="tabular shrink-0 text-[13px] text-ink-soft" aria-hidden="true">{set.owned_count} / {set.count_total}</span>
            </span>
          ) : (
            <span className="tabular block text-[13px] text-ink-soft">{set.count_total} cartes</span>
          )}
        </span>
      </Link>
    </li>
  );
}
