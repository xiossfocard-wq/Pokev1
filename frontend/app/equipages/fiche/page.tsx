"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import GroupDetail from "@/components/GroupDetail";
import { fetchCrew } from "@/lib/collection";

function Crew() {
  const key = useSearchParams().get("cle") ?? "";
  return (
    <GroupDetail
      key={key}
      cacheKey={`crew.${key}`}
      title="Équipage"
      fetcher={() => fetchCrew(key)}
      back={{ href: "/equipages", label: "Tous les équipages" }}
    />
  );
}

export default function CrewPage() {
  return <Suspense><Crew /></Suspense>;
}
