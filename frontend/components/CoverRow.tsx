"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import Route from "@/components/Route";
import { imageUrl } from "@/lib/collection";

/** Ligne d'un rayon du catalogue : illustration, nom, avancement. */
export default function CoverRow({ href, cover, kicker, name, owned, total, note }: {
  href: string;
  cover: string | null;
  kicker?: ReactNode;
  name: string;
  owned: number;
  total: number;
  note?: ReactNode;
}) {
  const [broken, setBroken] = useState(false);
  return (
    <li>
      <Link
        href={href}
        className="flex h-24 items-center gap-3 overflow-hidden rounded-lg border border-line-strong bg-card pr-3 transition-colors hover:border-sea"
      >
        <span className="relative h-full w-[72px] shrink-0 overflow-hidden border-r border-line-strong bg-sunk">
          {cover && !broken && (
            // La carte la plus chère, cadrée sur l'illustration.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl(cover)} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover object-[50%_18%]" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          {kicker && <span className="flex items-baseline justify-between gap-2 text-[13px]">{kicker}</span>}
          <span className="line-clamp-2 font-bold leading-tight text-ink">{name}</span>
          {owned > 0 ? (
            <span className="mt-1.5 flex items-center gap-3">
              <span className="min-w-0 flex-1"><Route value={owned} max={total} label={`${owned} cartes sur ${total}`} /></span>
              <span className="tabular shrink-0 text-[13px] text-ink-soft" aria-hidden="true">{owned} / {total}</span>
            </span>
          ) : (
            <span className="tabular block text-[13px] text-ink-soft">{total} {total > 1 ? "cartes" : "carte"}</span>
          )}
          {note && <span className="tabular mt-0.5 block truncate text-[13px] text-ink-soft">{note}</span>}
        </span>
      </Link>
    </li>
  );
}

export const rowsClass = "grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3";
