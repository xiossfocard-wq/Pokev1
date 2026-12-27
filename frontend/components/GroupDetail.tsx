"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import CardGrid, { CardFilters, QuickButton, type CardSort, type CardView } from "@/components/CardGrid";
import CardSheet from "@/components/CardSheet";
import { CardImage } from "@/components/CardTile";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import Route from "@/components/Route";
import { toast } from "@/components/Toaster";
import { Button, Chips, ErrorNote, Sheet, Waking } from "@/components/ui";
import { exists, newBinderFor, type Choice } from "@/lib/binderChoices";
import {
  addWishes, cardRef, createBinder, fetchBinders, type CatalogCard, type GroupDetail as Detail,
} from "@/lib/collection";
import { errorText, eurShort, plural } from "@/lib/format";
import { useCards } from "@/lib/useCards";

/** Écart à la moyenne sur 30 jours au-delà duquel on en parle, en %. */
const MOVE = 15;
/** Sous ce prix, une variation ne veut rien dire. */
const MOVE_FROM_EUR = 3;
/** Nombre de recherches que le serveur accepte d'un coup. */
const MAX_WISHES = 200;

/** Toutes les cartes d'un personnage ou d'un équipage. */
export default function GroupDetail({ cacheKey, title, fetcher, character, back }: {
  cacheKey: string;
  /** En attendant la réponse. */
  title: string;
  fetcher: () => Promise<Detail>;
  /** Personnage seulement : il a son classeur automatique. */
  character?: string;
  back: { href: string; label: string };
}) {
  const router = useRouter();
  const { data, error, refresh, add, wish } = useCards(cacheKey, fetcher);
  const [view, setView] = useState<CardView>("all");
  const [sort, setSort] = useState<CardSort>("number");
  const [quick, setQuick] = useState(false);
  const [open, setOpen] = useState<CatalogCard | null>(null);
  const [hunting, setHunting] = useState(false);
  const [opening, setOpening] = useState(false);

  const cards = data?.cards ?? [];
  const owned = cards.filter((c) => c.owned > 0).length;
  const rares = cards.filter((c) => c.rare);
  const raresOwned = rares.filter((c) => c.owned > 0).length;
  const wanted = rares.filter((c) => c.owned === 0 && !c.wished && c.price_eur !== null);
  const tips = useMemo(() => tipsFor(data?.cards ?? []), [data]);

  async function openBinder() {
    if (!character) return;
    const choice: Choice = { key: "", rule: "character", value: character, label: character, count: owned };
    setOpening(true);
    try {
      const { binders } = await fetchBinders();
      const known = binders.find((b) => exists([b], choice));
      router.push(`/classeurs/${(known ?? await createBinder(newBinderFor(choice))).id}`);
    } catch (err) {
      toast(errorText(err));
      setOpening(false);
    }
  }

  return (
    <>
      <PageHeader
        title={data?.name ?? title}
        back={back}
        actions={<QuickButton quick={quick} disabled={!data} onClick={() => setQuick(!quick)} />}
      >
        <CardFilters quick={quick} view={view} onView={setView} sort={sort} onSort={setSort} rares={rares.length > 0} />
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!data && !error && <Waking />}

        {data && !quick && (
          <section className="space-y-3">
            <div className="grid grid-cols-2 gap-x-5 sm:gap-x-10">
              <Progress label={cards.length > 1 ? "cartes" : "carte"} value={owned} max={cards.length} />
              {rares.length > 0 && <Progress label={rares.length > 1 ? "belles cartes" : "belle carte"} value={raresOwned} max={rares.length} />}
            </div>
            <div className="flex flex-wrap gap-2">
              {wanted.length > 0 && (
                <Button className="px-3" onClick={() => setHunting(true)}>
                  <Icon name="heart" className="h-4 w-4 text-sea" /> Chercher ses belles cartes
                </Button>
              )}
              {character && owned > 0 && (
                <Button className="px-3" onClick={openBinder} disabled={opening}>
                  <Icon name="binder" className="h-4 w-4 text-sea" /> Classeur
                </Button>
              )}
            </div>
          </section>
        )}

        {tips.length > 0 && !quick && view === "all" && (
          <section aria-label="À regarder">
            <ul className="no-scrollbar -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
              {tips.map(({ title, text, card }) => (
                <li key={card.id} className="w-64 shrink-0 md:w-auto md:min-w-0 md:flex-1">
                  <button
                    type="button"
                    onClick={() => setOpen(card)}
                    className="flex h-full w-full gap-3 rounded-lg border border-line-strong bg-card p-2.5 text-left transition-colors hover:border-sea"
                  >
                    <span className="w-14 shrink-0"><CardImage card={card} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-bold leading-tight text-bad">{title}</span>
                      <span className="tabular block text-xl font-extrabold leading-tight text-ink">{eurShort(card.price_eur ?? 0)}</span>
                      <span className="block truncate text-[13px] text-ink">{cardRef(card)}</span>
                      <span className="block text-[13px] leading-snug text-ink-soft">{text}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <CardGrid
          cards={cards}
          view={view}
          sort={sort}
          quick={quick}
          dim={quick}
          onAdd={add}
          onWish={wish}
          onChanged={refresh}
          empty={
            view === "owned" ? "Tu n'as encore aucune de ces cartes."
            : view === "missing" ? "Tu les as toutes : trésor trouvé !"
            : "Aucune belle carte au catalogue pour l'instant."
          }
        />
      </main>

      {open && <CardSheet card={open} onClose={() => setOpen(null)} onChanged={refresh} />}
      {hunting && (
        <HuntSheet
          cards={wanted}
          onClose={() => setHunting(false)}
          onDone={() => {
            setHunting(false);
            refresh();
          }}
        />
      )}
    </>
  );
}

function Progress({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="space-y-1">
      <p className="tabular text-sm text-ink-soft">
        <span className="text-2xl font-extrabold text-ink">{value}</span> / {max} {label}
      </p>
      <Route value={value} max={max} label={`${value} ${label} sur ${max}`} />
    </div>
  );
}

interface Tip { title: string; text: string; card: CatalogCard }

/** Belles cartes qui méritent un coup d'œil, chacune une seule fois. */
function tipsFor(cards: CatalogCard[]): Tip[] {
  const missing = cards.filter((c) => c.rare && c.owned === 0 && c.price_eur !== null);
  if (missing.length < 3) return [];
  const price = (c: CatalogCard) => c.price_eur ?? 0;
  const trend = (c: CatalogCard) => c.trend_30d_percent ?? 0;
  const moving = missing.filter((c) => price(c) >= MOVE_FROM_EUR && Math.abs(trend(c)) >= MOVE);
  const month = (c: CatalogCard) => `${trend(c) > 0 ? "+" : "−"}${Math.abs(trend(c)).toLocaleString("fr-FR")} % face à sa moyenne du mois`;

  const candidates: [string, CatalogCard[], (c: CatalogCard) => string][] = [
    ["La moins chère", [...missing].sort((a, b) => price(a) - price(b)), () => "Pour commencer ses belles cartes"],
    ["En baisse", moving.filter((c) => trend(c) < 0).sort((a, b) => trend(a) - trend(b)), month],
    ["En hausse", moving.filter((c) => trend(c) > 0).sort((a, b) => trend(b) - trend(a)), month],
    ["Le graal", [...missing].sort((a, b) => price(b) - price(a)), () => "La plus chère de celles qui te manquent"],
  ];
  const tips: Tip[] = [];
  for (const [title, list, text] of candidates) {
    const card = list.find((c) => !tips.some((tip) => tip.card.id === c.id));
    if (card) tips.push({ title, text: text(card), card });
  }
  return tips;
}

const BUDGETS = ["5", "10", "20", "50", "100"];

/** Met d'un coup en recherche les belles cartes qui tiennent dans un budget. */
function HuntSheet({ cards, onClose, onDone }: { cards: CatalogCard[]; onClose: () => void; onDone: () => void }) {
  const under = (budget: string) => cards.filter((c) => (c.price_eur ?? 0) <= Number(budget));
  // Le plus petit budget qui donne déjà un peu de choix.
  const [budget, setBudget] = useState(() => BUDGETS.find((b) => under(b).length >= 5) ?? BUDGETS[BUDGETS.length - 1]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = under(budget).sort((a, b) => (a.price_eur ?? 0) - (b.price_eur ?? 0)).slice(0, MAX_WISHES);
  const total = chosen.reduce((sum, c) => sum + (c.price_eur ?? 0), 0);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const { added } = await addWishes(chosen.map((c) => c.id));
      toast(plural(added, "recherche lancée", "recherches lancées"));
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Sheet title="Chercher ses belles cartes" onClose={onClose}>
      <div className="space-y-4">
        {error && <ErrorNote>{error}</ErrorNote>}
        <p className="text-[15px] text-ink-soft">Celles qui te manquent, une par une, à ce prix ou moins :</p>
        <Chips label="Prix par carte" value={budget} onChange={setBudget} options={BUDGETS.map((b) => ({ value: b, label: `${b} €` }))} />
        {chosen.length > 0 ? (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {chosen.map((card) => (
              <span key={card.id} className="w-20 shrink-0 text-center">
                <CardImage card={card} />
                <span className="tabular mt-1 block text-[13px] font-bold text-ink">{eurShort(card.price_eur ?? 0)}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-ink-soft">Aucune à ce prix. Essaie plus haut.</p>
        )}
        <p className="text-sm text-ink-soft">
          Chacune est cherchée sur Vinted au prix du marché, à tour de rôle : une par passage du radar. Tu peux changer
          son prix maximum sur sa fiche.
        </p>
        <Button tone="primary" className="w-full" disabled={busy || chosen.length === 0} onClick={save}>
          {busy ? "Un instant…" : `Chercher ${plural(chosen.length, "carte")}${total > 0 ? `, ${eurShort(total)} en tout` : ""}`}
        </Button>
      </div>
    </Sheet>
  );
}
