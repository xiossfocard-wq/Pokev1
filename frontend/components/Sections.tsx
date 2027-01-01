"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CardSet } from "@/lib/collection";

export interface Section { href: string; label: string }

export const SEARCH_SECTIONS: Section[] = [
  { href: "/recherche", label: "Mes recherches" },
  { href: "/verifier", label: "Vérifier" },
  { href: "/radar", label: "Radar" },
];
export const CATALOG_SECTIONS: Section[] = [
  { href: "/series", label: "Extensions" },
  { href: "/personnages", label: "Personnages" },
  { href: "/equipages", label: "Équipages" },
  { href: "/idees", label: "Idées" },
];

/** Une extension : ses cartes, puis le prix de ses boosters ou de son deck. */
export const setSections = ({ id, family }: Pick<CardSet, "id" | "family">): Section[] | undefined =>
  family === "promo" ? undefined : [
    { href: `/series/${id}`, label: "Cartes" },
    { href: `/series/${id}/scelle`, label: family === "deck" ? "Deck scellé" : "Boosters" },
  ];

/** Passe d'un écran à l'autre au sein d'un même onglet. Tient lieu de titre. */
export default function Sections({ sections, label }: { sections: Section[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="no-scrollbar min-w-0 flex-1 overflow-x-auto">
      <ul className="flex w-fit rounded-full border border-line-strong bg-card p-0.5">
        {sections.map(({ href, label }) => {
          const here = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={here ? "page" : undefined}
                className={`flex h-10 items-center whitespace-nowrap rounded-full px-2.5 text-[15px] transition-colors min-[380px]:px-3.5 ${
                  here ? "bg-sea font-bold text-sail" : "text-ink-soft hover:text-ink"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
