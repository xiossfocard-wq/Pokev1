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
          <h1 className="min-w-0 flex-1 truncate font-display text-[22px] leading-tight text-ink">{title}</h1>
          {actions}
        </div>
        {children}
      </div>
    </header>
  );
}
