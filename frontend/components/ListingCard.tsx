"use client";

import { useState } from "react";
import Image from "next/image";
import type { Listing } from "@/lib/api";
import { cardmarketSearch } from "@/lib/collection";
import DealScoreBadge from "./DealScoreBadge";
import CorrectionPanel from "./CorrectionPanel";

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso + "Z").getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}

function formatEur(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

/** Les versions les plus recherchées ressortent, le reste se fait discret. */
const TOP_TIER = /Manga|SP|Wanted|Treasure/;

const CONDITION_STYLES: Record<string, string> = {
  NM: "bg-good-light text-good",
  LP: "bg-sunk text-sea",
  MP: "bg-bad-light text-bad",
  HP: "bg-bad-light text-bad",
  DMG: "bg-bad-light text-bad",
};

/**
 * Langage visuel de la fiabilité, lisible d'un coup d'œil sur toute la
 * liste : un point plein = prix sûr, demi = probable, creux = incertain.
 * La couleur seule ne suffit pas (daltonisme) : la forme porte aussi
 * l'information.
 */
const CONFIDENCE: Record<string, { label: string; dot: string; text: string }> = {
  manual: { label: "Prix corrigé par toi", dot: "bg-sea ring-2 ring-sea", text: "text-sea" },
  high: { label: "Prix fiable", dot: "bg-good", text: "text-good" },
  medium: { label: "Prix probable", dot: "bg-sea ring-1 ring-sea", text: "text-sea" },
  low: { label: "Prix incertain", dot: "bg-transparent ring-1 ring-bad", text: "text-bad" },
};

export default function ListingCard({
  listing,
  onChanged,
}: {
  listing: Listing;
  onChanged?: (updated: Listing) => void;
}) {
  // Sur mobile il n'y a pas de survol : un bouton toujours visible ouvre le
  // panneau. Sur ordinateur, le survol suffit et le bouton reste discret.
  const [panelOpen, setPanelOpen] = useState(false);
  const photo = listing.photo_urls?.[0];
  const detail = listing.price_detail;
  const confidence = listing.price_match_confidence;
  const meta = confidence ? CONFIDENCE[confidence] : null;
  const uncertain = detail?.uncertain === true;
  const marginPositive = (listing.margin_net ?? 0) > 0;
  const reviewed = listing.manual_reviewed_at !== null;
  const hasNoPrice = listing.reference_price === null;
  // L'URL vient de donnees collectees sur des sites tiers : on ne rend un
  // lien que si le schema est http(s), jamais javascript: ni data:.
  const safeUrl = /^https?:\/\//i.test(listing.url) ? listing.url : undefined;

  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(
    `one piece ${detail?.matched_code ?? listing.title} prix`
  )}`;
  const cardmarketUrl = cardmarketSearch(detail?.matched_code ?? listing.title);

  return (
    <article className="group relative overflow-hidden rounded-lg border border-line-strong bg-card transition-colors hover:border-sea hover:bg-card">
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-disabled={safeUrl ? undefined : true}
        className="flex gap-3 p-3"
      >
        <div className="relative h-24 w-[68px] shrink-0 overflow-hidden rounded-md bg-sunk ring-1 ring-line-strong">
          {photo ? (
            <Image src={photo} alt={`Photo de l'annonce : ${listing.title}`} fill sizes="68px" className="object-cover" unoptimized />
          ) : (
            <div className="flex h-full items-center justify-center px-1 text-center text-xs text-ink-soft">
              pas de photo
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[15px] font-bold leading-snug text-ink group-hover:text-sea">
            {listing.title}
          </p>

          <div className="mt-1.5 flex flex-wrap gap-1">
            {listing.condition_tier && (
              <span
                className={`rounded px-1.5 py-0.5 text-xs font-bold ${CONDITION_STYLES[listing.condition_tier] ?? "bg-sunk text-ink-soft"}`}
                title="État déduit du texte de l'annonce"
              >
                {listing.condition_tier}
              </span>
            )}
            {listing.rarity_tier && (
              <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${TOP_TIER.test(listing.rarity_tier) ? "bg-bad text-sail" : "bg-sunk text-ink"}`}>
                {listing.rarity_tier}
              </span>
            )}
            {reviewed && (
              <span
                className="rounded bg-sunk px-1.5 py-0.5 text-xs font-bold text-sea"
                title="Tu as corrigé cette annonce à la main — l'automatique ne revient plus dessus."
              >
                Corrigé par toi
              </span>
            )}
          </div>

          <div className="tabular mt-2 flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="text-xl font-extrabold leading-none text-ink">
              {formatEur(listing.price)}
            </span>
            {listing.shipping_price > 0 && (
              <span className="text-ink-soft">+{formatEur(listing.shipping_price)} port</span>
            )}
            {listing.margin_net !== null && (
              <span
                className={`rounded px-1.5 py-0.5 text-[13px] font-semibold ${
                  uncertain
                    ? "bg-sunk text-ink-soft line-through decoration-line-strong"
                    : marginPositive
                    ? "bg-good-light text-good"
                    : "bg-bad-light text-bad"
                }`}
                title={uncertain ? "Marge calculée sur un prix incertain — elle ne compte pas dans le score." : undefined}
              >
                {marginPositive ? "+" : ""}
                {formatEur(listing.margin_net)}
              </span>
            )}
          </div>

          {hasNoPrice ? (
            <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-ink-soft">
              <span className="inline-block h-2 w-2 rounded-full ring-1 ring-line-strong" />
              Prix marché introuvable
            </p>
          ) : (
            <div className="mt-1.5 text-[13px]">
              <p className="flex items-center gap-x-1.5">
                {meta && <span className={`inline-block h-2 w-2 rounded-full ${meta.dot}`} />}
                <span className="text-ink-soft">marché</span>
                <span className="tabular font-semibold text-ink">
                  {formatEur(listing.reference_price)}
                </span>
              </p>
              {meta && (
                <p className={meta.text} title={detail?.reason ?? undefined}>
                  {meta.label}
                  {detail?.matched_card && confidence !== "manual" ? ` · ${detail.matched_card} ${detail.matched_code ?? ""}` : ""}
                </p>
              )}
            </div>
          )}

          {detail?.warning && (
            <p className="mt-1.5 rounded-md border border-bad bg-bad-light px-2 py-1 text-[13px] leading-snug text-bad">
              ⚠ {detail.warning}
            </p>
          )}

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 text-[13px] text-ink-soft">
            {listing.quality_vision_score !== null ? (
              <span title="Estimation depuis les photos — pas un grading professionnel">
                photo ~{Math.round(listing.quality_vision_score)}/100
              </span>
            ) : listing.quality_text_score !== null ? (
              <span title="Estimation depuis le texte de l'annonce uniquement">
                texte ~{Math.round(listing.quality_text_score)}/100
              </span>
            ) : null}
            {listing.seller_reliability_score !== null && (
              <span>vendeur {Math.round(listing.seller_reliability_score)}/100</span>
            )}
            <span>{timeAgo(listing.first_seen_at)}</span>
          </div>
        </div>

        <DealScoreBadge score={listing.deal_score} />
      </a>

      {/* Sur mobile, pas de survol : une barre ouvre le panneau. Sur
          ordinateur elle est masquée et le survol fait le travail. */}
      <button
        type="button"
        onClick={() => setPanelOpen((o) => !o)}
        aria-expanded={panelOpen}
        className="flex w-full items-center justify-center gap-1.5 border-t border-line min-h-10 text-sm font-bold text-sea md:hidden"
      >
        {panelOpen ? "Fermer" : "Détail & corriger"}
        <span aria-hidden="true">{panelOpen ? "⌃" : "⌄"}</span>
      </button>

      <div className={panelOpen ? "block" : "hidden md:group-focus-within:block md:group-hover:block"}>
        <CorrectionPanel
          listing={listing}
          cardmarketUrl={cardmarketUrl}
          searchUrl={searchUrl}
          onChanged={onChanged}
        />
      </div>
    </article>
  );
}
