import Link from "next/link";
import type { ReactNode } from "react";
import Icon from "./Icon";
import Sections, { type Section } from "./Sections";

/** En-tête collant commun : titre, retour éventuel, actions, puis filtres. */
export default function PageHeader({
  title,
  sections,
  back,
  actions,
  children,
}: {
  title: string;
  /** Écrans voisins : ils remplacent le titre, qui reste lu à voix haute. */
  sections?: Section[];
  back?: { href: string; label: string };
  actions?: ReactNode;
  children?: ReactNode;
}) {
  // Un nom long, à côté d'un bouton, tient sur deux lignes plus petites.
  const size = title.length > 15 && actions ? "line-clamp-2 text-[17px] sm:text-[22px]" : "truncate text-[22px]";
  return (
    <header className="sticky top-0 z-20 border-b border-line-strong bg-paper/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto max-w-6xl space-y-2.5 px-4 py-2.5">
        <div className="flex min-h-11 items-center gap-2">
          {back && (
            <Link
              href={back.href}
              aria-label={back.label}
              className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:text-ink"
            >
              <Icon name="left" />
            </Link>
          )}
          <h1 className={sections ? "sr-only" : `min-w-0 flex-1 font-display leading-tight text-ink ${size}`}>{title}</h1>
          {sections && <Sections sections={sections} label={title} />}
          {actions}
        </div>
        {children}
      </div>
    </header>
  );
}
