"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import CardDetailPanel from "@/components/CardDetailPanel";
import MiseAJourPrix from "@/components/MiseAJourPrix";
import VisuelCarte from "@/components/VisuelCarte";
import { fetchSet, type DetailSet } from "@/lib/api";
import { formatEur } from "@/lib/format";

/**
 * Toutes les cartes d'un set, de la première à la dernière, avec leur cote.
 * Classées par numéro ou par prix ; filtre de langue ; un clic ouvre la fiche.
 */

type Tri = "numero" | "prix";
type Langue = "toutes" | "fr" | "en";

export default function SetPage() {
  const { code } = useParams<{ code: string }>();
  const [set, setSet] = useState<DetailSet | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [tri, setTri] = useState<Tri>("numero");
  const [langue, setLangue] = useState<Langue>("toutes");
  const [recherche, setRecherche] = useState("");
  const [carteOuverte, setCarteOuverte] = useState<number | null>(null);

  const charger = useCallback(() => {
    fetchSet(code)
      .then(setSet)
      .catch((e) => setErreur(e instanceof Error ? e.message : String(e)));
  }, [code]);
  useEffect(charger, [charger]);

  const cartes = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    const liste = (set?.liste ?? []).filter(
      (c) =>
        (langue === "toutes" || c.language === langue) &&
        (!q || c.display_name.toLowerCase().includes(q) || (c.card_code ?? "").toLowerCase().includes(q))
    );
    return tri === "prix" ? [...liste].sort((a, b) => (b.price_eur ?? -1) - (a.price_eur ?? -1)) : liste;
  }, [set, tri, langue, recherche]);

  const puce = (actif: boolean) =>
    `rounded-full border px-2.5 py-1 text-xs transition-colors ${
      actif
        ? "border-ember-500/60 bg-ember-500/15 text-ember-400"
        : "border-ink-700 text-ink-400 hover:border-ink-600 hover:text-parchment-100"
    }`;

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-ink-800 bg-ink-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href="/" className="font-display text-lg leading-none text-parchment-100">
            Radar
          </Link>
          <span className="text-ink-400">/</span>
          <Link href="/sets" className="text-sm text-ink-400 hover:text-parchment-100">
            Sets
          </Link>
          <span className="text-ink-400">/</span>
          <span className="font-mono text-sm text-parchment-100">{code.toUpperCase()}</span>
          <div className="ml-auto flex gap-1.5">
            <Link
              href="/scanner"
              className="rounded-md border border-ember-500/50 bg-ember-500/10 px-2.5 py-1.5 text-xs text-ember-400 transition-colors hover:bg-ember-500/20"
            >
              📷 Scanner
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-16 pt-6">
        {erreur && (
          <div className="rounded-md border border-rust-500/40 bg-rust-500/10 px-3 py-2 text-xs text-rust-400">
            Impossible de charger ce set. [{erreur}]
          </div>
        )}
        {!set && !erreur && <div className="skeleton h-28" />}

        {set && (
          <>
            <p className="font-mono text-xs text-amber-200">{set.code}</p>
            <h1 className="font-display text-2xl text-parchment-100">{set.nom ?? set.code}</h1>
            <p className="mt-1 text-xs text-ink-400">
              {set.cartes} cartes · {set.chiffrees} avec un prix
              {set.prix_min !== null && set.prix_max !== null && (
                <>
                  {" "}
                  · de <span className="tabular font-mono text-parchment-100">{formatEur(set.prix_min)}</span> à{" "}
                  <span className="tabular font-mono text-parchment-100">{formatEur(set.prix_max)}</span>
                </>
              )}
            </p>

            <div className="mt-4">
              {set.mise_a_jour_possible ? (
                <MiseAJourPrix set={set.code} onTermine={charger} />
              ) : (
                <p className="text-[11px] text-ink-400">
                  La source de prix ne publie pas ce set en français : ses prix se mettent à jour avec les autres
                  sources, quand elles le couvrent.
                </p>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
              <input
                type="search"
                value={recherche}
                onChange={(e) => setRecherche(e.target.value)}
                placeholder="Nom ou numéro…"
                aria-label="Chercher une carte du set"
                className="w-full max-w-[14rem] rounded-md border border-ink-700 bg-ink-800/80 px-3 py-1.5 text-sm text-parchment-100 placeholder:text-ink-400 focus:border-ember-500 focus:outline-none"
              />
              <div className="flex items-center gap-1.5" role="group" aria-label="Classer">
                <button type="button" aria-pressed={tri === "numero"} onClick={() => setTri("numero")} className={puce(tri === "numero")}>
                  Par numéro
                </button>
                <button type="button" aria-pressed={tri === "prix"} onClick={() => setTri("prix")} className={puce(tri === "prix")}>
                  Les plus chères
                </button>
              </div>
              <div className="flex items-center gap-1.5" role="group" aria-label="Langue">
                {(["toutes", "fr", "en"] as Langue[]).map((l) => (
                  <button key={l} type="button" aria-pressed={langue === l} onClick={() => setLangue(l)} className={puce(langue === l)}>
                    {l === "toutes" ? "Toutes langues" : l === "fr" ? "Français" : "Anglais"}
                  </button>
                ))}
              </div>
            </div>

            <ul className="mt-4 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4 lg:grid-cols-6">
              {cartes.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setCarteOuverte(c.id)}
                    className="flex h-full w-full flex-col overflow-hidden rounded-md border border-ink-700 bg-ink-900 text-left transition-colors hover:border-ember-500/60"
                  >
                    <div className="relative aspect-[63/88] w-full bg-ink-950">
                      <VisuelCarte
                        src={c.image_url}
                        alt={c.display_name}
                        sizes="(max-width: 640px) 45vw, (max-width: 1024px) 25vw, 180px"
                        repli={() => (
                          <span className="flex h-full items-center justify-center p-2 text-center text-[10px] text-ink-400">
                            {c.display_name}
                          </span>
                        )}
                      />
                    </div>
                    <div className="flex flex-1 flex-col gap-0.5 p-2">
                      <div className="flex items-baseline justify-between gap-1">
                        <span className="font-mono text-[10px] text-ink-400">{c.card_code}</span>
                        <span className="tabular font-mono text-sm text-parchment-100">
                          {c.price_eur ? formatEur(c.price_eur) : "—"}
                        </span>
                      </div>
                      <p className="truncate text-xs text-parchment-100">{c.display_name}</p>
                      <p className="text-[10px] capitalize text-ink-400">
                        {c.version} · {c.language === "fr" ? "FR" : c.language === "en" ? "EN" : "?"}
                        {c.rarity ? ` · ${c.rarity.replace(/\s*\(.*\)$/, "")}` : ""}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
            {cartes.length === 0 && <p className="mt-4 text-sm text-ink-400">Aucune carte ne correspond.</p>}
          </>
        )}
      </main>

      {carteOuverte !== null && <CardDetailPanel cardId={carteOuverte} onClose={() => setCarteOuverte(null)} />}
    </>
  );
}
