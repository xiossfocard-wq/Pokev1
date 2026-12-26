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
      className="flex items-center gap-3 rounded-md border border-line bg-card p-2 transition-colors hover:border-sea"
    >
      {offer.photo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={offer.photo_url} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded object-cover" />
      ) : (
        <span className="h-14 w-10 shrink-0 rounded bg-sunk" />
      )}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm text-ink">{offer.title}</span>
        <span className="text-xs text-ink-soft">
          {offer.source === "vinted" ? "Vinted" : offer.source}, {offer.shipping_eur > 0 ? "port compris" : "hors port"}
        </span>
      </span>
      <span className={`tabular shrink-0 font-semibold ${good ? "text-good" : "text-ink"}`}>
        {eur(offer.total_eur)}
      </span>
    </a>
  );
}
