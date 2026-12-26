import type { Offer } from "@/lib/collection";
import { eur } from "@/lib/format";

/** Annonce en ligne. Le lien vient d'un site tiers : http(s) uniquement. */
export default function OfferRow({ offer, ceiling }: { offer: Offer; ceiling?: number | null }) {
  const good = ceiling !== null && ceiling !== undefined && offer.total_eur <= ceiling;
  const url = /^https?:\/\//i.test(offer.url) ? offer.url : undefined;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-3 rounded-md border border-ink-700 bg-ink-800/60 p-2 transition-colors hover:border-ember-500/50"
    >
      {offer.photo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={offer.photo_url} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded object-cover" />
      ) : (
        <span className="h-14 w-10 shrink-0 rounded bg-ink-700" />
      )}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm text-parchment-100">{offer.title}</span>
        <span className="text-xs text-ink-400">
          {offer.source === "ebay" ? "eBay" : "Vinted"}, {offer.source === "ebay" || offer.shipping_eur > 0 ? "port compris" : "hors port"}
        </span>
      </span>
      <span className={`tabular shrink-0 font-semibold ${good ? "text-moss-400" : "text-parchment-100"}`}>
        {eur(offer.total_eur)}
      </span>
    </a>
  );
}
