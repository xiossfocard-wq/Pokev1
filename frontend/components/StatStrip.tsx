"use client";

import type { Listing, CatalogStatus } from "@/lib/api";

interface StatStripProps {
  listings: Listing[];
  catalog: CatalogStatus | null;
  dealThreshold: number;
  loading: boolean;
}

function minutesSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso + "Z").getTime()) / 60000);
}

function formatAge(minutes: number): string {
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}

/**
 * Quatre chiffres qui disent l'état du radar avant même de lire une carte :
 * combien d'affaires dépassent le seuil, combien d'annonces sont suivies,
 * combien de cartes ont un prix de référence, et quand la dernière collecte a eu lieu.
 *
 * Le dernier est le plus important : l'hébergement gratuit endort le
 * serveur, et une collecte vieille de 13 heures change complètement la
 * lecture des scores. Un point vert qui respire signale une collecte de
 * moins de 30 minutes.
 */
export default function StatStrip({ listings, catalog, dealThreshold, loading }: StatStripProps) {
  const deals = listings.filter((l) => (l.deal_score ?? 0) >= dealThreshold).length;
  const reliable = listings.filter(
    (l) => l.price_match_confidence === "high" || l.price_match_confidence === "manual"
  ).length;

  const newest = listings.reduce<string | null>(
    (acc, l) => (acc === null || l.first_seen_at > acc ? l.first_seen_at : acc),
    null
  );
  const ageMinutes = newest ? minutesSince(newest) : null;
  const isFresh = ageMinutes !== null && ageMinutes < 30;

  const tiles = [
    {
      label: "Bonnes affaires",
      value: loading ? null : String(deals),
      hint: `score ≥ ${dealThreshold}`,
      tone: deals > 0 ? "text-good" : "text-ink",
      live: false,
    },
    {
      label: "Prix fiables",
      value: loading ? null : `${reliable}/${listings.length}`,
      hint: "identifiées précisément",
      tone: "text-ink",
      live: false,
    },
    {
      label: "Cartes cotées",
      value: catalog ? catalog.cards_priced.toLocaleString("fr-FR") : null,
      hint: "prix Cardmarket du jour",
      tone: "text-ink",
      live: false,
    },
    {
      label: "Dernière collecte",
      value: loading ? null : ageMinutes === null ? "—" : formatAge(ageMinutes),
      hint: isFresh ? "le radar est actif" : "se réveille à l'ouverture",
      tone: isFresh ? "text-good" : "text-ink",
      live: isFresh,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      {tiles.map((t) => (
        <div
          key={t.label}
          className="rounded-lg border border-line-strong bg-card px-3.5 py-3"
        >
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink-soft">
            {t.live && <span className="live-dot h-1.5 w-1.5 rounded-full bg-good" />}
            {t.label}
          </div>
          {t.value === null ? (
            <div className="skeleton mt-1.5 h-6 w-16" />
          ) : (
            <div className={`tabular mt-0.5 text-2xl font-extrabold leading-tight ${t.tone}`}>
              {t.value}
            </div>
          )}
          <div className="truncate text-[13px] text-ink-soft">{t.hint}</div>
        </div>
      ))}
    </div>
  );
}
