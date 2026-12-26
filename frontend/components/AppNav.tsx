"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icon";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/collection", label: "Collection", icon: "cards" },
  { href: "/classeurs", label: "Classeurs", icon: "binder" },
  { href: "/recherche", label: "Recherche", icon: "search" },
  { href: "/series", label: "Extensions", icon: "sets" },
  { href: "/", label: "Radar", icon: "radar" },
];

/** Barre du bas au pouce sur téléphone, colonne à gauche sur ordinateur. */
export default function AppNav() {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-gold bg-sea-deep pb-[env(safe-area-inset-bottom)] md:inset-x-auto md:inset-y-0 md:left-0 md:w-[96px] md:border-r-2 md:border-t-0 md:pb-0"
    >
      <ul className="mx-auto flex max-w-lg md:h-full md:flex-col md:gap-1 md:px-2 md:py-4">
        {TABS.map((tab) => {
          const active = isActive(tab.href);
          return (
            <li key={tab.href} className="min-w-0 flex-1 md:flex-none">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 rounded-md py-2 text-xs font-bold transition-colors md:py-3 ${
                  active ? "text-gold-light md:bg-sea" : "text-sail/75 hover:text-sail"
                }`}
              >
                <Icon name={tab.icon} className="h-6 w-6" />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
