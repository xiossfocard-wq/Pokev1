"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import MiseAJourPrix from "@/components/MiseAJourPrix";
import VisuelCarte from "@/components/VisuelCarte";
import { fetchSets, type ResumeSet } from "@/lib/api";
import { formatEur } from "@/lib/format";

/**
 * Le catalogue rangé par set : chaque set One Piece avec son nombre de
 * cartes et ses prix ; un clic ouvre toutes ses cartes.
 */
export default function SetsPage() {
  const [sets, setSets] = useState<ResumeSet[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");

  const charger = useCallback(() => {
    fetchSets()
      .then(setSets)
      .catch((e) => setErreur(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(charger, [charger]);

  const q = recherche.trim().toLowerCase();
  const affiches = (sets ?? []).filter(
    (s) => !q || s.code.toLowerCase().includes(q) || (s.nom ?? "").toLowerCase().includes(q)
  );

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-ink-800 bg-ink-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href="/" className="font-display text-lg leading-none text-parchment-100">
            Radar
          </Link>
          <span className="text-ink-400">/</span>
          <span className="text-sm text-parchment-100">Sets</span>
          <div className="ml-auto flex gap-1.5">
            <Link
              href="/scanner"
              className="rounded-md border border-ember-500/50 bg-ember-500/10 px-2.5 py-1.5 text-xs text-ember-400 transition-colors hover:bg-ember-500/20"
            >
              📷 Scanner
            </Link>
            <Link
              href="/explorer"
              className="rounded-md border border-ink-700 px-2.5 py-1.5 text-xs text-parchment-100 transition-colors hover:border-ember-500"
            >
              Catalogue
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6">
        <h1 className="font-display text-2xl text-parchment-100">Les sets One Piece</h1>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-ink-400">
          Chaque set, avec toutes ses cartes et leur cote. Les prix français viennent d&apos;OPECards (relevé
          Cardmarket) ; tu peux les mettre à jour quand tu veux, tous ou set par set.
        </p>

        <div className="mt-4">
          <MiseAJourPrix onTermine={charger} />
        </div>

        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un set : OP14, Héritage…"
          aria-label="Chercher un set"
          className="mt-4 w-full max-w-xs rounded-md border border-ink-700 bg-ink-800/80 px-3 py-1.5 text-sm text-parchment-100 placeholder:text-ink-400 focus:border-ember-500 focus:outline-none"
        />

        {erreur && (
          <div className="mt-4 rounded-md border border-rust-500/40 bg-rust-500/10 px-3 py-2 text-xs text-rust-400">
            Impossible de charger les sets. [{erreur}]
          </div>
        )}
        {!sets && !erreur && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="skeleton aspect-[63/110]" />
            ))}
          </div>
        )}

        <ul className="mt-5 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4 lg:grid-cols-6">
          {affiches.map((s) => (
            <li key={s.code}>
              <Link
                href={`/sets/${s.code}`}
                className="group flex h-full flex-col overflow-hidden rounded-md border border-ink-700 bg-ink-900 transition-colors hover:border-ember-500/60"
              >
                <div className="relative aspect-[63/88] w-full bg-ink-950">
                  <VisuelCarte
                    src={s.image_url}
                    alt={s.code}
                    sizes="(max-width: 640px) 45vw, (max-width: 1024px) 25vw, 180px"
                    repli={() => (
                      <span className="flex h-full items-center justify-center font-display text-2xl text-ink-400">
                        {s.code}
                      </span>
                    )}
                  />
                  <span className="absolute left-1.5 top-1.5 rounded-sm bg-ink-950/85 px-1.5 py-0.5 font-mono text-[11px] text-parchment-100">
                    {s.code}
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-0.5 p-2.5">
                  <p className="line-clamp-2 text-xs font-medium text-parchment-100 group-hover:text-ember-400">
                    {s.nom ?? s.code}
                  </p>
                  <p className="text-[11px] text-ink-400">
                    {s.cartes} cartes · {s.chiffrees} avec un prix
                  </p>
                  {s.prix_min !== null && s.prix_max !== null && (
                    <p className="text-[11px] text-ink-400">
                      <span className="tabular font-mono text-parchment-100">{formatEur(s.prix_min)}</span> à{" "}
                      <span className="tabular font-mono text-parchment-100">{formatEur(s.prix_max)}</span>
                    </p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
