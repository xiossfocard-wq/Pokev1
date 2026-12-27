"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import CardSheet from "@/components/CardSheet";
import CardTile, { CardImage, CountBadge, gridClass } from "@/components/CardTile";
import Icon from "@/components/Icon";
import ImportSheet from "@/components/ImportSheet";
import OldAppSheet from "@/components/OldAppSheet";
import PageHeader from "@/components/PageHeader";
import { toast } from "@/components/Toaster";
import ValueChart from "@/components/ValueChart";
import { Button, Chips, EmptyState, ErrorNote, SearchInput, Select, Waking } from "@/components/ui";
import {
  cancelSale, cardRef, exportCsv, fetchCollection, fetchSales, searchText,
  type Card, type Collection, type CollectionItem, type Sales,
} from "@/lib/collection";
import { errorText, eur, eurShort, fold, plural, signedEur } from "@/lib/format";
import { useCached } from "@/lib/useCached";
import { among, useRemembered } from "@/lib/useRemembered";
import { useWindow } from "@/lib/useWindow";

type View = "all" | "sale" | "doubles" | "sold";
type Sort = "recent" | "value" | "name" | "set";

const SORTS: { value: Sort; label: string }[] = [
  { value: "recent", label: "Récentes" },
  { value: "value", label: "Valeur" },
  { value: "name", label: "Nom" },
  { value: "set", label: "Extension" },
];

const COMPARE: Record<Sort, (a: CollectionItem, b: CollectionItem) => number> = {
  recent: (a, b) => b.created_at.localeCompare(a.created_at),
  value: (a, b) => (b.unit_value_eur ?? 0) - (a.unit_value_eur ?? 0),
  name: (a, b) => a.card.name.localeCompare(b.card.name, "fr"),
  set: (a, b) =>
    a.card.set.position - b.card.set.position || a.card.code.localeCompare(b.card.code) || a.card.id.localeCompare(b.card.id),
};

export default function CollectionPage() {
  const { data, stale, error, refresh } = useCached("collection", fetchCollection);
  const [view, setView] = useRemembered<View>("collection.view", "all", (last) => ["all", "sale", "doubles"].includes(last));
  const [sort, setSort] = useRemembered<Sort>("collection.sort", "recent", among(SORTS));
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Card | null>(null);
  const [sales, setSales] = useState<Sales | null>(null);
  const [importing, setImporting] = useState<File | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const items = useMemo(() => {
    // Un double, c'est la même carte en plusieurs exemplaires, même s'ils
    // sont d'états ou de versions différents.
    const copies = new Map<string, number>();
    for (const i of data?.items ?? []) copies.set(i.card.id, (copies.get(i.card.id) ?? 0) + i.quantity);
    const needle = fold(query);
    return (data?.items ?? [])
      .filter((i) => view !== "sale" || i.for_sale)
      .filter((i) => view !== "doubles" || (copies.get(i.card.id) ?? 0) > 1)
      .filter((i) => needle.split(" ").every((word) => fold(searchText(i.card)).includes(word)))
      .sort(COMPARE[sort]);
  }, [data, query, sort, view]);
  const { shown, sentinel } = useWindow(items, `${view}|${sort}|${query}`, "collection");

  const loadSales = () => fetchSales().then(setSales).catch((err) => setFailure(errorText(err)));

  function changeView(next: View) {
    setView(next);
    if (next === "sold") loadSales();
  }

  async function save() {
    try {
      const url = URL.createObjectURL(await exportCsv());
      const link = document.createElement("a");
      link.href = url;
      link.download = `collection-one-piece-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFailure(errorText(err));
    }
  }

  async function copySaleList() {
    const lines = items.map((i) => {
      const price = i.asking_price_eur ?? i.unit_value_eur;
      const count = i.quantity > 1 ? `${i.quantity} × ` : "";
      return `${count}${i.card.name} ${cardRef(i.card)} (${i.condition}, ${i.language.toUpperCase()})${price === null ? "" : ` : ${eur(price)}`}`;
    });
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast("Liste copiée, prête à coller");
    } catch {
      toast("Copie refusée par le navigateur");
    }
  }

  const summary = data?.summary;
  const empty = data !== null && data.items.length === 0 && view !== "sold";
  const importButtons = (
    <>
      <Button onClick={() => file.current?.click()}>Importer un fichier</Button>
      <Button onClick={() => setRecovering(true)}>Reprendre mon autre app</Button>
    </>
  );

  return (
    <>
      <PageHeader
        title="Ma collection"
        actions={
          <Link
            href="/settings"
            aria-label="Réglages"
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:text-ink"
          >
            <Icon name="settings" />
          </Link>
        }
      >
        {data && data.items.length > 0 && (
          <div className="flex gap-2">
            <SearchInput value={query} onChange={setQuery} placeholder="Dans mes cartes" label="Chercher dans ma collection" />
            <div className="w-36 shrink-0">
              <Select value={sort} options={SORTS} onChange={setSort} label="Trier" />
            </div>
          </div>
        )}
      </PageHeader>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        <input
          ref={file}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.xls,text/csv,text/plain"
          hidden
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (chosen) setImporting(chosen);
          }}
        />
        {(failure ?? error) && <ErrorNote>{failure ?? error}</ErrorNote>}
        {!data && !error && <Waking />}

        {data && data.items.length > 0 && (
          <div className={`grid gap-4 lg:grid-cols-2 ${stale && !error ? "opacity-60" : ""}`}>
            <Bounty data={data} onOpen={setOpen} />
            <div className="flex flex-col gap-4">
              <section className="rounded-lg border border-line-strong bg-card p-4">
                {data.history.length > 1 ? (
                  <ValueChart points={data.history} />
                ) : (
                  <p className="text-[15px] text-ink-soft">
                    La valeur du jour est notée. La courbe apparaîtra ici dès demain.
                  </p>
                )}
              </section>
              {data.movers.length > 0 && <Movers data={data} onOpen={setOpen} />}
            </div>
          </div>
        )}

        {empty && (
          <EmptyState
            title="Ton équipage est vide"
            actions={
              <>
                <Link
                  href="/scanner"
                  className="inline-flex min-h-11 items-center gap-2 rounded-md bg-sea px-4 text-[15px] font-bold text-sail hover:bg-sea-light"
                >
                  <Icon name="camera" /> Scanner mes cartes
                </Link>
                {importButtons}
              </>
            }
          >
            Le plus rapide : scanner une page de classeur entière. Tu peux aussi importer le fichier CSV d&apos;une autre
            application, reprendre ton autre app One Piece, ou{" "}
            <Link href="/recherche" className="font-bold text-sea hover:underline">chercher une carte par son code</Link>.
          </EmptyState>
        )}

        {data && !empty && (
          <Chips
            label="Afficher"
            value={view}
            onChange={changeView}
            options={[
              { value: "all", label: "Tout" },
              { value: "sale", label: summary?.for_sale_count ? `À vendre (${summary.for_sale_count})` : "À vendre" },
              { value: "doubles", label: "Doubles" },
              { value: "sold", label: "Vendues" },
            ]}
          />
        )}

        {view === "sold" ? (
          <SalesList sales={sales} onCancelled={() => { loadSales(); refresh(); }} />
        ) : (
          <>
            {view === "sale" && items.length > 0 && (
              <Button onClick={copySaleList}>Copier la liste de vente</Button>
            )}
            <div className={gridClass}>
              {shown.map((item) => {
                const value = view === "sale" ? item.asking_price_eur ?? item.unit_value_eur : item.unit_value_eur;
                return (
                  <CardTile
                    key={item.id}
                    card={item.card}
                    price={value === null ? null : eurShort(value)}
                    corner={item.quantity > 1 && <CountBadge>{item.quantity}</CountBadge>}
                    onClick={() => setOpen(item.card)}
                  />
                );
              })}
            </div>
            <div ref={sentinel} />
            {data && data.items.length > 0 && items.length === 0 && (
              <p className="py-10 text-center text-sm text-ink-soft">
                {query
                  ? "Aucune de tes cartes ne correspond."
                  : view === "sale"
                  ? "Rien à vendre. Ouvre une carte et touche « Vendre » pour préparer son annonce."
                  : "Aucun double pour l'instant."}
              </p>
            )}
          </>
        )}

        {data && data.items.length > 0 && (
          <footer className="space-y-3 border-t border-line pt-5">
            <div className="flex flex-wrap gap-2">
              <Button onClick={save}>Sauvegarder en CSV</Button>
              {importButtons}
            </div>
            <p className="text-xs leading-relaxed text-ink-soft">
              Valeurs estimées d&apos;après la tendance Cardmarket, toutes langues occidentales, ajustée selon l&apos;état.
              {!data.protected && (
                <>
                  {" "}Ta collection est ouverte à quiconque connaît l&apos;adresse du site :{" "}
                  <Link href="/settings" className="font-bold text-sea hover:underline">choisis un code d&apos;accès</Link>.
                </>
              )}
            </p>
          </footer>
        )}
      </main>

      {importing && (
        <ImportSheet
          file={importing}
          hasCards={Boolean(data?.items.length)}
          onClose={() => setImporting(null)}
          onDone={() => {
            setImporting(null);
            refresh();
          }}
        />
      )}
      {recovering && (
        <OldAppSheet
          onClose={() => setRecovering(false)}
          onDone={() => {
            setRecovering(false);
            refresh();
          }}
        />
      )}
      {open && <CardSheet card={open} onClose={() => setOpen(null)} onChanged={refresh} />}
    </>
  );
}

/** Avis de recherche : tes plus belles pièces, et la prime totale. */
function Bounty({ data, onOpen }: { data: Collection; onOpen: (card: Card) => void }) {
  const { summary } = data;
  const best = useMemo(() => {
    const byCard = new Map<string, CollectionItem>();
    for (const item of data.items) {
      const known = byCard.get(item.card.id);
      if (!known || (item.unit_value_eur ?? 0) > (known.unit_value_eur ?? 0)) byCard.set(item.card.id, item);
    }
    return [...byCard.values()].sort(COMPARE.value).slice(0, 3);
  }, [data]);

  return (
    <section aria-label="Valeur de la collection" className="poster text-center">
      <p aria-hidden="true" className="font-display text-[44px] leading-[1.15] tracking-[0.12em] text-[#3b230d] sm:text-[56px]">WANTED</p>
      <div className="poster-frame mx-auto grid max-w-md grid-cols-3 gap-2 p-2">
        {best.map((item) => (
          <button key={item.card.id} type="button" onClick={() => onOpen(item.card)} className="block transition-transform hover:-translate-y-0.5">
            <CardImage card={item.card} />
          </button>
        ))}
      </div>
      <p className="mt-2.5 text-[15px] font-bold text-[#5a3a17]">Valeur de ma collection</p>
      <p className="tabular text-[44px] font-extrabold leading-none text-[#3b230d]">{eur(summary.total_value_eur)}</p>
      <p className="tabular mt-2 flex flex-wrap justify-center gap-x-4 gap-y-0.5 pb-1 text-[15px] text-ink-soft">
        <span>{plural(summary.cards_count, "carte")}</span>
        {summary.trend_30d_eur !== null && (
          <span title="Écart entre le prix actuel et la moyenne des 30 derniers jours">
            <Signed value={summary.trend_30d_eur} /> sur 30 jours
          </span>
        )}
        {summary.gain_eur !== null && (
          <span title="Uniquement les cartes dont tu as noté le prix d'achat">
            <Signed value={summary.gain_eur} /> sur tes achats
          </span>
        )}
        {summary.unpriced_count > 0 && <span>{plural(summary.unpriced_count, "carte")} sans cote</span>}
      </p>
    </section>
  );
}

/** Cartes dont le prix s'écarte nettement de sa moyenne sur 30 jours. */
function Movers({ data, onOpen }: { data: Collection; onOpen: (card: Card) => void }) {
  const cards = new Map(data.items.map((i) => [i.card.id, i.card]));
  return (
    <section className="flex-1 rounded-lg border border-line-strong bg-card p-4">
      <h2 className="font-bold text-ink">Ça bouge depuis 30 jours</h2>
      <ul className="mt-1 divide-y divide-line">
        {data.movers.slice(0, 5).map((mover) => {
          const card = cards.get(mover.card_id);
          return card && (
            <li key={mover.card_id}>
              <button type="button" onClick={() => onOpen(card)} className="flex w-full items-center gap-3 py-2 text-left">
                <span className="w-8 shrink-0"><CardImage card={card} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{card.name}</span>
                  <span className="block truncate text-[13px] text-ink-soft">{cardRef(card)}</span>
                </span>
                <span className="tabular shrink-0 text-right">
                  <span className="block font-bold"><Signed value={mover.change_eur} /></span>
                  <span className="block text-[13px] text-ink-soft">{eur(mover.to_eur)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Signed({ value }: { value: number }) {
  return (
    <span className={value > 0 ? "text-good" : value < 0 ? "text-bad" : ""}>{signedEur(value)}</span>
  );
}

function SalesList({ sales, onCancelled }: { sales: Sales | null; onCancelled: () => void }) {
  if (!sales) return <Waking />;
  if (sales.sales.length === 0) {
    return <p className="py-10 text-center text-sm text-ink-soft">Tes ventes conclues apparaîtront ici, avec ton bénéfice.</p>;
  }
  return (
    <section className="space-y-3">
      <p className="tabular text-sm text-ink-soft">
        Encaissé <span className="font-bold text-ink">{eur(sales.revenue_eur)}</span> net de frais, bénéfice{" "}
        <Signed value={sales.profit_eur} />
        {sales.profit_unknown_count > 0 &&
          ` (hors ${plural(sales.profit_unknown_count, "vente", "ventes")} sans prix d'achat)`}
      </p>
      <ul className="divide-y divide-line">
        {sales.sales.map((sale) => (
          <li key={sale.id} className="flex items-center gap-3 py-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-ink">
                {sale.quantity > 1 && `${sale.quantity} × `}
                {sale.card.name} <span className="text-xs text-ink-soft">{cardRef(sale.card)}</span>
              </span>
              <span className="block text-xs text-ink-soft">
                {new Date(`${sale.sold_at}Z`).toLocaleDateString("fr-FR")}
                {sale.platform && `, ${sale.platform}`}
              </span>
            </span>
            <span className="tabular shrink-0 text-right">
              <span className="block font-bold text-ink">{eur(sale.unit_price_eur * sale.quantity)}</span>
              {sale.profit_eur !== null && <span className="block text-xs"><Signed value={sale.profit_eur} /></span>}
            </span>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm("Annuler cette vente ? La carte reviendra dans ta collection.")) return;
                try {
                  await cancelSale(sale.id);
                  toast("Vente annulée");
                  onCancelled();
                } catch (err) {
                  toast(errorText(err));
                }
              }}
              className="min-h-11 px-2 text-xs text-ink-soft hover:text-bad"
            >
              Annuler
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
