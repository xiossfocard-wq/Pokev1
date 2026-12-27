"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icon";
import { CATALOG_SECTIONS, SEARCH_SECTIONS, type Section } from "./Sections";

const TABS: { href: string; label: string; icon: IconName; sections?: Section[] }[] = [
  { href: "/collection", label: "Collection", icon: "cards" },
  { href: "/classeurs", label: "Classeurs", icon: "binder" },
  { href: "/scanner", label: "Scanner", icon: "camera" },
  { href: "/recherche", label: "Recherche", icon: "search", sections: SEARCH_SECTIONS },
  { href: "/series", label: "Catalogue", icon: "sets", sections: CATALOG_SECTIONS },
];

/** Barre du bas au pouce sur téléphone, colonne à gauche sur ordinateur. */
export default function AppNav() {
  const pathname = usePathname();
  const inside = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-gold bg-sea-deep pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:inset-y-0 md:left-0 md:w-[96px] md:border-r-2 md:border-t-0 md:pb-0"
    >
      <ul className="mx-auto flex max-w-lg md:h-full md:flex-col md:gap-1 md:px-2 md:py-4">
        {TABS.map(({ href, label, icon, sections }) => {
          const active = [href, ...(sections ?? []).map((section) => section.href)].some(inside);
          return (
            <li key={href} className="min-w-0 flex-1 md:flex-none">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 rounded-md py-2 text-xs font-bold transition-colors md:py-3 ${
                  active ? "text-gold-light md:bg-sea" : "text-sail/75 hover:text-sail"
                }`}
              >
                {href === "/scanner" ? (
                  // Le geste le plus fréquent : sous le pouce, au milieu.
                  <span className="-mt-6 flex h-[52px] w-[52px] items-center justify-center rounded-full border-2 border-sea-deep bg-gold-light text-ink shadow-[0_0_0_2px_#A8741A] md:mt-0">
                    <Icon name={icon} className="h-7 w-7" />
                  </span>
                ) : (
                  <Icon name={icon} className="h-6 w-6" />
                )}
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
