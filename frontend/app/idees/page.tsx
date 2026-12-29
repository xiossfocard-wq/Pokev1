"use client";

import { useEffect, useState } from "react";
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
import { applyMarks } from "@/lib/outbox";
import { useCached } from "@/lib/useCached";
import { useMarks } from "@/lib/useMarks";

const BUDGETS = ["5", "10", "20", "50", "100"].map((value) => ({ value, label: `${value} €` }));
const REMEMBERED = "berry.budget";

const month = (card: Idea) => {
  const trend = Math.round(card.trend_30d_percent ?? 0);
  return <span className={`tabular font-bold ${trend > 0 ? "text-good" : "text-bad"}`}>{trend > 0 ? "+" : "−"}{Math.abs(trend)} %</span>;
};

const TEXTS: Record<IdeaSection["key"], { title: string; intro: string; caption?: (card: Idea) => React.ReactNode }> = {
  mine: { title: "Pour ta collection", intro: "Les personnages que tu as le plus.", caption: (card) => `Tu en as déjà ${card.yours}` },
  famous: { title: "Grands personnages", intro: "Les plus présents du jeu, encore à ce prix." },
  falling: { title: "En baisse", intro: "Sous leur moyenne du mois.", caption: month },
  rising: { title: "En hausse", intro: "Au-dessus de leur moyenne du mois. Rien ne dit que ça dure.", caption: month },
};

/** De belles cartes à ajouter, dans un budget. Nouveau tirage chaque jour. */
export default function IdeasPage() {
  const [budget, setBudget] = useState("20");
  const { data, error, refresh, setData } = useCached(`ideas.${budget}`, () => fetchIdeas(budget), {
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

  useEffect(() => {
    try {
      const last = localStorage.getItem(REMEMBERED);
      if (last && BUDGETS.some((b) => b.value === last)) setBudget(last);
    } catch {
      /* stockage bloqué */
    }
  }, []);

  async function update() {
    setUpdating(true);
    try {
      const { changed } = await refreshPrices();
      await refresh();
      toast(changed > 0 ? plural(changed, "prix mis à jour", "prix mis à jour") : "Les prix sont déjà à jour");
    } catch (err) {
      toast(errorText(err));
    } finally {
      setUpdating(false);
    }
  }

  function choose(value: string) {
    setBudget(value);
    try {
      localStorage.setItem(REMEMBERED, value);
    } catch {
      /* stockage bloqué */
    }
  }

  return (
    <>
      <PageHeader title="Catalogue" sections={CATALOG_SECTIONS}>
        <Chips label="Prix par carte" value={budget} options={BUDGETS} onChange={choose} />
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
            {updating ? "Lecture…" : "Actualiser les prix"}
          </Button>
        </div>
        {data && (
          <p className="text-[15px] text-ink-soft">
            {data.sections.length > 0
              ? `De belles cartes que tu n'as pas, à ${budget} € ou moins. D'autres t'attendent demain.`
              : "Rien à ce prix aujourd'hui. Essaie plus haut."}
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
