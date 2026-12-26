import Link from "next/link";
import type { ReactNode } from "react";
import Icon from "./Icon";

/** En-tête collant commun : titre, retour éventuel, actions, puis filtres. */
export default function PageHeader({
  title,
  back,
  actions,
  children,
}: {
  title: string;
  back?: { href: string; label: string };
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-ink-800 bg-ink-950/90 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="mx-auto max-w-6xl space-y-3 px-4 py-3">
        <div className="flex min-h-11 items-center gap-2">
          {back && (
            <Link
              href={back.href}
              aria-label={back.label}
              className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-400 hover:text-parchment-100"
            >
              <Icon name="left" />
            </Link>
          )}
          <h1 className="min-w-0 flex-1 truncate font-display text-2xl text-parchment-100">{title}</h1>
          {actions}
        </div>
        {children}
      </div>
    </header>
  );
}
