"use client";

import { useRef, useState } from "react";
import CardSheet from "@/components/CardSheet";
import CardMarks from "@/components/CardMarks";
import CardTile from "@/components/CardTile";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import { CATALOG_SECTIONS } from "@/components/Sections";
import { toast } from "@/components/Toaster";
import { Button, Chips, ErrorNote, Waking } from "@/components/ui";
import { fetchIdeas, refreshPrices, type Card, type Idea, type IdeaSection } from "@/lib/collection";
import { errorText, eurShort, plural, when } from "@/lib/format";
import { seenIdeas, setSeenIdeas } from "@/lib/ideasSeen";
import { applyMarks } from "@/lib/outbox";
import { useCached } from "@/lib/useCached";
import { useMarks } from "@/lib/useMarks";
import { among, useRemembered } from "@/lib/useRemembered";

/** Fourchettes de prix : la borne basse est comprise, la haute ne l'est pas. */
const BANDS: { value: string; label: string; low: number; high: number | null }[] = [
  { value: "0-5", label: "Moins de 5 €", low: 0, high: 5 },
  { value: "5-10", label: "5 à 10 €", low: 5, high: 10 },
  { value: "10-20", label: "10 à 20 €", low: 10, high: 20 },
  { value: "20-50", label: "20 à 50 €", low: 20, high: 50 },
  { value: "50-100", label: "50 à 100 €", low: 50, high: 100 },
  { value: "100", label: "Plus de 100 €", low: 100, high: null },
];

const month = (card: Idea) => {
  const trend = Math.round(card.trend_30d_percent ?? 0);
  return <span className={`tabular font-bold ${trend > 0 ? "text-good" : "text-bad"}`}>{trend > 0 ? "+" : "−"}{Math.abs(trend)} %</span>;
};

const TEXTS: Record<IdeaSection["key"], { title: string; intro: string; caption?: (card: Idea) => React.ReactNode }> = {
  mine: { title: "Pour ta collection", intro: "Les personnages que tu as le plus.", caption: (card) => `Tu en as déjà ${card.yours}` },
  famous: { title: "Grands personnages", intro: "Les plus présents du jeu, à ce prix." },
  falling: { title: "En baisse", intro: "Sous leur moyenne du mois.", caption: month },
  rising: { title: "En hausse", intro: "Au-dessus de leur moyenne du mois. Rien ne dit que ça dure.", caption: month },
  more: { title: "Autres trouvailles", intro: "Des personnages moins courants." },
};

/** De belles cartes à ajouter, dans une fourchette de prix. Nouveau tirage chaque jour,
 *  ou à chaque appui sur « Actualiser ». */
export default function IdeasPage() {
  const [band, setBand] = useRemembered<string>("ideas.band", "10-20", among(BANDS));
  const { low, high, label } = BANDS.find((b) => b.value === band)!;
  const shown = useRef(band);
  shown.current = band;
  const restarted = useRef(false);

  async function draw() {
    const ideas = await fetchIdeas(low, high, seenIdeas(band));
    restarted.current = !!ideas.restarted;
    if (ideas.restarted) setSeenIdeas(band, []);
    return ideas;
  }

  const { data, error, refresh, setData } = useCached(`ideas.${band}`, draw, {
    // Pas de nouveau tirage après un appui : la carte marquée disparaîtrait
    // avant qu'on puisse se raviser.
    follow: false,
    dress: (known, marks) => ({ ...known, sections: known.sections.map((s) => ({ ...s, cards: applyMarks(s.cards, marks) })) }),
  });
  const [updating, setUpdating] = useState(false);
  const [open, setOpen] = useState<Card | null>(null);
  const { add, wish } = useMarks((id, next) =>
    setData((known) => known && {
      ...known,
      sections: known.sections.map((s) => ({ ...s, cards: s.cards.map((c) => (c.id === id ? { ...c, ...next(c) } : c)) })),
    })
  );

  async function update() {
    setUpdating(true);
    const ids = data?.sections.flatMap((s) => s.cards.map((c) => c.id)) ?? [];
    let prices = "";
    try {
      const { changed } = await refreshPrices();
      if (changed > 0) prices = plural(changed, "prix mis à jour", "prix mis à jour");
    } catch (err) {
      // Les prix attendront : de nouvelles cartes restent possibles.
      prices = errorText(err);
    }
    // Une autre fourchette choisie entre-temps se charge déjà toute seule.
    if (shown.current === band) {
      setSeenIdeas(band, [...seenIdeas(band), ...ids]);
      if (await refresh()) {
        const cards = restarted.current ? "Tu as tout vu à ce prix, on recommence" : "Nouvelles cartes";
        toast([cards, prices].filter(Boolean).join(". "));
      } else if (prices) toast(prices);
    }
    setUpdating(false);
  }

  return (
    <>
      <PageHeader title="Catalogue" sections={CATALOG_SECTIONS}>
        <Chips label="Prix par carte" value={band} options={BANDS} onChange={setBand} />
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!data && !error && <Waking />}
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-ink-soft">
            {data?.prices_at ? `Prix Cardmarket lus ${when(data.prices_at)}` : "Prix Cardmarket"}
          </p>
          <Button onClick={update} disabled={updating} className="shrink-0 px-3">
            <Icon name="refresh" className={`h-5 w-5 text-sea ${updating ? "animate-spin" : ""}`} />
            {updating ? "Recherche…" : "Actualiser"}
          </Button>
        </div>
        {data && (
          <p className="text-[15px] text-ink-soft">
            {data.sections.length > 0
              ? `De belles cartes que tu n'as pas : ${label.toLowerCase()}. Actualise pour en découvrir d'autres.`
              : "Rien à ce prix. Essaie une autre fourchette."}
          </p>
        )}
        {data?.sections.map(({ key, cards }) => {
          const { title, intro, caption } = TEXTS[key];
          return (
            <section key={key} aria-label={title} className="space-y-2.5">
              <div>
                <h2 className="font-display text-lg text-ink">{title}</h2>
                <p className="text-[13px] text-ink-soft">{intro}</p>
              </div>
              <ul className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1 pt-1 lg:mx-0 lg:grid lg:grid-cols-9 lg:overflow-visible lg:px-0">
                {cards.map((card) => (
                  <li key={card.id} className="w-28 shrink-0 lg:w-auto">
                    <CardTile card={card} price={eurShort(card.price_eur ?? 0)} caption={caption?.(card)} onClick={() => setOpen(card)} />
                    <CardMarks card={card} onAdd={add} onWish={wish} onOpen={() => setOpen(card)} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </main>

      {open && <CardSheet card={open} onClose={() => setOpen(null)} onChanged={refresh} />}
    </>
  );
}
