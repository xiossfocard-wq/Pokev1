"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import GroupDetail from "@/components/GroupDetail";
import { fetchCharacter } from "@/lib/collection";

// Le nom est dans la requête et non dans le chemin : certains contiennent une
// barre oblique ou une esperluette.
function Character() {
  const name = useSearchParams().get("nom") ?? "";
  return (
    <GroupDetail
      key={name}
      cacheKey={`character.${name}`}
      title={name}
      fetcher={() => fetchCharacter(name)}
      character={name}
      back={{ href: "/personnages", label: "Tous les personnages" }}
    />
  );
}

export default function CharacterPage() {
  return <Suspense><Character /></Suspense>;
}
