"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import CardSheet from "@/components/CardSheet";
import CardTile, { CountBadge, gridClass } from "@/components/CardTile";
import PageHeader from "@/components/PageHeader";
import { toast } from "@/components/Toaster";
import { Button, Chips, EmptyState, ErrorNote, SearchInput, Select, Waking } from "@/components/ui";
import {
  cancelSale, exportCsv, fetchCollection, fetchSales, importCsv,
  type Card, type CollectionItem, type Sales,
} from "@/lib/collection";
import { errorText, eur, eurShort, fold, plural, signedEur } from "@/lib/format";
import { useCached } from "@/lib/useCached";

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
    a.card.set.name.localeCompare(b.card.set.name, "fr") ||
    a.card.local_id.localeCompare(b.card.local_id, "fr", { numeric: true }),
};

export default function CollectionPage() {
  const { data, stale, error, refresh } = useCached("collection", fetchCollection);
  const [view, setView] = useState<View>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Card | null>(null);
  const [sales, setSales] = useState<Sales | null>(null);
  const [report, setReport] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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
      .filter((i) => fold(`${i.card.name} ${i.card.set.name} ${i.card.set.code} ${i.card.local_id}`).includes(needle))
      .sort(COMPARE[sort]);
  }, [data, query, sort, view]);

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
      link.download = `collection-pokemon-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setFailure(errorText(err));
    }
  }

  async function load(chosen: File) {
    if (data?.items.length && !window.confirm("Les cartes du fichier vont s'ajouter à ta collection. Continuer ?")) return;
    setBusy(true);
    setFailure(null);
    try {
      const { added, errors } = await importCsv(await chosen.text());
      toast(`${plural(added, "carte ajoutée", "cartes ajoutées")}`);
      setReport(errors);
      refresh();
    } catch (err) {
      setFailure(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function copySaleList() {
    const lines = items.map((i) => {
      const price = i.asking_price_eur ?? i.unit_value_eur;
      const count = i.quantity > 1 ? `${i.quantity} × ` : "";
      return `${count}${i.card.name} ${i.card.local_id} (${i.card.set.name}, ${i.condition})${price === null ? "" : ` : ${eur(price)}`}`;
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
  const importButton = (
    <Button disabled={busy} onClick={() => file.current?.click()}>
      {busy ? "Import en cours…" : "Importer un CSV"}
    </Button>
  );

  return (
    <>
      <PageHeader title="Ma collection">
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
          accept=".csv,text/csv"
          hidden
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (chosen) load(chosen);
          }}
        />
        {(failure ?? error) && (
          <ErrorNote>
            {failure ?? error}
            {!failure && data && " Tu vois ta collection telle qu'à ta dernière visite."}
          </ErrorNote>
        )}
        {!data && !error && <Waking />}

        {summary && (
          <section aria-label="Valeur de la collection" className={`text-center ${stale ? "opacity-60" : ""}`}>
            <p className="text-sm text-ink-400">Valeur estimée</p>
            <p className="tabular font-display text-5xl text-parchment-100">{eur(summary.total_value_eur)}</p>
            <p className="tabular mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm text-ink-400">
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
            </p>
            {summary.unpriced_count > 0 && (
              <p className="mt-1 text-xs text-ink-400">
                {plural(summary.unpriced_count, "carte sans prix connu, non comptée", "cartes sans prix connu, non comptées")}
              </p>
            )}
          </section>
        )}

        {empty && (
          <EmptyState
            title="Ta collection commence ici"
            actions={
              <>
                <Link
                  href="/recherche"
                  className="inline-flex min-h-11 items-center rounded-full bg-ember-500 px-5 text-sm font-medium text-ink-950 hover:bg-ember-400"
                >
                  Ajouter une carte
                </Link>
                {importButton}
              </>
            }
          >
            Tape le numéro imprimé en bas d&apos;une carte, par exemple 199/165. Pour ranger tout un paquet,
            ouvre son extension dans <Link href="/series" className="text-ember-400 hover:underline">Séries</Link> et
            touche chaque carte que tu as.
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

        {report.length > 0 && (
          <div className="rounded-md border border-ember-500/40 bg-ember-500/10 p-3 text-sm">
            <p className="font-medium text-ember-400">{plural(report.length, "ligne ignorée", "lignes ignorées")}</p>
            <ul className="mt-1 max-h-40 space-y-0.5 overflow-y-auto text-xs text-parchment-100">
              {report.map((line) => <li key={line}>{line}</li>)}
            </ul>
          </div>
        )}

        {view === "sold" ? (
          <SalesList sales={sales} onCancelled={() => { loadSales(); refresh(); }} />
        ) : (
          <>
            {view === "sale" && items.length > 0 && (
              <Button onClick={copySaleList}>Copier la liste de vente</Button>
            )}
            <div className={gridClass}>
              {items.map((item) => {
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
            {data && data.items.length > 0 && items.length === 0 && (
              <p className="py-10 text-center text-sm text-ink-400">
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
          <footer className="space-y-3 border-t border-ink-800 pt-5">
            <div className="flex flex-wrap gap-2">
              <Button onClick={save}>Sauvegarder en CSV</Button>
              {importButton}
            </div>
            <p className="text-xs leading-relaxed text-ink-400">
              Valeurs estimées d&apos;après la tendance Cardmarket, toutes langues, ajustée selon l&apos;état.
              {!data.protected &&
                " Ta collection est ouverte à quiconque connaît l'adresse du serveur : définis ACCESS_CODE pour la protéger."}
            </p>
          </footer>
        )}
      </main>

      {open && <CardSheet card={open} onClose={() => setOpen(null)} onChanged={refresh} />}
    </>
  );
}

function Signed({ value }: { value: number }) {
  return (
    <span className={value > 0 ? "text-moss-400" : value < 0 ? "text-rust-400" : ""}>{signedEur(value)}</span>
  );
}

function SalesList({ sales, onCancelled }: { sales: Sales | null; onCancelled: () => void }) {
  if (!sales) return <Waking />;
  if (sales.sales.length === 0) {
    return <p className="py-10 text-center text-sm text-ink-400">Tes ventes conclues apparaîtront ici, avec ton bénéfice.</p>;
  }
  return (
    <section className="space-y-3">
      <p className="tabular text-sm text-ink-400">
        Encaissé <span className="font-semibold text-parchment-100">{eur(sales.revenue_eur)}</span> net de frais, bénéfice{" "}
        <Signed value={sales.profit_eur} />
        {sales.profit_unknown_count > 0 &&
          ` (hors ${plural(sales.profit_unknown_count, "vente", "ventes")} sans prix d'achat)`}
      </p>
      <ul className="divide-y divide-ink-800">
        {sales.sales.map((sale) => (
          <li key={sale.id} className="flex items-center gap-3 py-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-parchment-100">
                {sale.quantity > 1 && `${sale.quantity} × `}
                {sale.card.name} <span className="font-mono text-xs text-ink-400">{sale.card.local_id}</span>
              </span>
              <span className="block text-xs text-ink-400">
                {new Date(`${sale.sold_at}Z`).toLocaleDateString("fr-FR")}
                {sale.platform && `, ${sale.platform}`}
              </span>
            </span>
            <span className="tabular shrink-0 text-right">
              <span className="block font-semibold text-parchment-100">{eur(sale.unit_price_eur * sale.quantity)}</span>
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
              className="min-h-11 px-2 text-xs text-ink-400 hover:text-rust-400"
            >
              Annuler
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
