"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon, { type IconName } from "./Icon";

const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/collection", label: "Collection", icon: "cards" },
  { href: "/series", label: "Séries", icon: "sets" },
  { href: "/classeurs", label: "Classeurs", icon: "binder" },
  { href: "/recherche", label: "Recherche", icon: "search" },
  { href: "/", label: "Radar", icon: "radar" },
];

/** Barre du bas au pouce sur téléphone, colonne à gauche sur ordinateur. */
export default function AppNav() {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-ink-700 bg-ink-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:inset-x-auto md:inset-y-0 md:left-0 md:w-[88px] md:border-r md:border-t-0 md:pb-0"
    >
      <ul className="mx-auto flex max-w-lg md:h-full md:flex-col md:gap-1 md:px-2 md:py-4">
        {TABS.map((tab) => {
          const active = isActive(tab.href);
          return (
            <li key={tab.href} className="flex-1 md:flex-none">
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-lg py-2 text-[11px] font-medium transition-colors md:py-2.5 ${
                  active ? "text-ember-400" : "text-ink-400 hover:text-parchment-100"
                }`}
              >
                <span
                  className={`rounded-full px-4 py-1 transition-colors ${active ? "bg-ember-500/20" : ""}`}
                >
                  <Icon name={tab.icon} />
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
