"use client";

import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import PageScan from "@/components/scanner/PageScan";
import SingleScan from "@/components/scanner/SingleScan";
import { ErrorNote, Waking } from "@/components/ui";
import { fetchBinder, type Binder } from "@/lib/collection";
import { errorText } from "@/lib/format";
import { useReader } from "@/lib/scanner";

type Mode = "card" | "page";

export default function ScannerPage() {
  const reader = useReader();
  const [mode, setMode] = useState<Mode>("card");
  // Venu d'un classeur (?classeur=3&page=4) : la page lue y sera rangée.
  const [wanted, setWanted] = useState<{ id: number; page: number } | null>(null);
  const [binder, setBinder] = useState<Binder | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.get("mode") === "page") setMode("page");
    const id = Number(query.get("classeur"));
    if (!id) return;
    setMode("page");
    setWanted({ id, page: Math.max(1, Number(query.get("page")) || 1) });
    fetchBinder(id).then(setBinder).catch((err) => setError(errorText(err)));
  }, []);

  const waiting = wanted && !binder && !error;
  return (
    <>
      <PageHeader
        title={binder ? `Vers « ${binder.name} »` : "Scanner"}
        back={wanted ? { href: `/classeurs/${wanted.id}?page=${wanted.page}`, label: "Retour au classeur" } : undefined}
        actions={!wanted && (
          <div role="group" aria-label="Que veux-tu lire ?" className="flex rounded-full border border-line-strong bg-card p-0.5">
            {([["card", "Une carte"], ["page", "Une page"]] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={`h-10 rounded-full px-3.5 text-sm ${mode === value ? "bg-sea font-bold text-sail" : "text-ink-soft"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      />
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-3 md:py-6">
        {error && <ErrorNote>{error}</ErrorNote>}
        {reader.state === "failed" && reader.error && <ErrorNote>{reader.error}</ErrorNote>}
        {waiting ? <Waking />
          : mode === "card" ? <SingleScan reader={reader} />
          : <PageScan reader={reader} target={binder && wanted ? { binder, page: wanted.page } : null} />}
      </main>
    </>
  );
}
