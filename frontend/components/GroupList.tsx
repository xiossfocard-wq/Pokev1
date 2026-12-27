"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import CoverRow, { rowsClass } from "@/components/CoverRow";
import PageHeader from "@/components/PageHeader";
import { CATALOG_SECTIONS } from "@/components/Sections";
import { ErrorNote, SearchInput, Select, Waking } from "@/components/ui";
import { characterUrl, fetchGroups, type Group } from "@/lib/collection";
import { eurShort, fold, plural } from "@/lib/format";
import { useCached } from "@/lib/useCached";
import { among, useRemembered } from "@/lib/useRemembered";
import { useWindow } from "@/lib/useWindow";

type Sort = "mine" | "size" | "cheap" | "name";

const SORTS: { value: Sort; label: string }[] = [
  { value: "mine", label: "Les miens" },
  { value: "size", label: "Plus de cartes" },
  { value: "cheap", label: "À petit prix" },
  { value: "name", label: "Par nom" },
];

// Le serveur les donne du plus présent au moins présent : c'est l'ordre de
// repli de chaque tri.
const COMPARE: Record<Sort, (a: Group, b: Group) => number> = {
  mine: (a, b) => b.owned - a.owned,
  size: (a, b) => b.cards - a.cards,
  cheap: (a, b) => b.rares_cheap - a.rares_cheap,
  name: (a, b) => a.name.localeCompare(b.name, "fr"),
};

const TEXTS = {
  characters: { title: "Personnages", search: "Luffy, Zoro, Nami…", label: "Chercher un personnage", none: "Aucun personnage ne correspond." },
  crews: { title: "Équipages", search: "Marine, Barbe Blanche…", label: "Chercher un équipage", none: "Aucun équipage ne correspond." },
};

export default function GroupList({ kind }: { kind: "characters" | "crews" }) {
  const { data, error } = useCached("explore", fetchGroups);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useRemembered<Sort>("groups.sort", "mine", among(SORTS));
  const text = TEXTS[kind];

  const groups = useMemo(() => {
    const words = fold(query).split(" ");
    return (data?.[kind] ?? [])
      .filter((group) => words.every((word) => fold(group.name).includes(word)))
      .sort(COMPARE[sort]);
  }, [data, kind, query, sort]);
  const { shown, sentinel } = useWindow(groups, `${sort}|${query}`, kind);

  return (
    <>
      <PageHeader title="Catalogue" sections={CATALOG_SECTIONS}>
        <div className="flex gap-2">
          <SearchInput value={query} onChange={setQuery} placeholder={text.search} label={text.label} />
          <div className="w-36 shrink-0"><Select value={sort} options={SORTS} onChange={setSort} label="Trier" /></div>
        </div>
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-4 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!data && !error && <Waking />}
        {sort === "cheap" && groups.length > 0 && (
          <p className="text-[15px] text-ink-soft">
            Pour commencer sans te ruiner : ceux qui ont le plus de belles cartes à 20 € ou moins parmi celles qui te
            manquent.
          </p>
        )}
        <ul className={rowsClass}>
          {shown.map((group) => (
            <CoverRow
              key={group.key ?? group.name}
              href={group.key ? `/equipages/fiche?cle=${encodeURIComponent(group.key)}` : characterUrl(group.name)}
              cover={group.cover}
              name={group.name}
              owned={group.owned}
              total={group.cards}
              note={
                sort === "cheap" && group.rares_cheap > 0
                  ? plural(group.rares_cheap, "belle carte à 20 € ou moins", "belles cartes à 20 € ou moins")
                  : group.rare_from_eur !== null
                  ? `Belles cartes dès ${eurShort(group.rare_from_eur)}`
                  : group.rares > 0 && group.rares === group.rares_owned && "Toutes ses belles cartes"
              }
            />
          ))}
        </ul>
        <div ref={sentinel} />
        {data && groups.length === 0 && (
          <p className="py-10 text-center text-[15px] text-ink-soft">
            {text.none}{" "}
            {query.trim().length >= 2 && (
              <Link href={`/recherche?q=${encodeURIComponent(query.trim())}`} className="font-bold text-sea hover:underline">
                Chercher « {query.trim()} » parmi les cartes
              </Link>
            )}
          </p>
        )}
      </main>
    </>
  );
}
