"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CardImage } from "@/components/CardTile";
import Icon from "@/components/Icon";
import { toast } from "@/components/Toaster";
import { Button, Chips, ErrorNote, Field, inputClass, Select } from "@/components/ui";
import { cardRef, createBinder, fetchBinder, fetchBinders, type Binder } from "@/lib/collection";
import { errorText, eur, plural } from "@/lib/format";
import { likeliest, saveScan, type AddRule, type CardReader, type Lecture } from "@/lib/scanner";
import { useCached } from "@/lib/useCached";
import CardChooser from "./CardChooser";
import Viewfinder from "./Viewfinder";

type Size = "4" | "9" | "12";
const COLUMNS: Record<Size, number> = { "4": 2, "9": 3, "12": 4 };
const GRID: Record<Size, string> = { "4": "grid-cols-2", "9": "grid-cols-3", "12": "grid-cols-4" };
/** Au-dessus, une seule lecture suffit ; sinon la suivante doit confirmer. */
const CERTAIN = 0.75;
const NEW_BINDER = "nouveau";

interface Cell {
  id: string;
  lecture: Lecture | null;
}

/** Lit une page de classeur entière, puis la fait vérifier avant d'enregistrer. */
export default function PageScan({ reader, target }: {
  reader: CardReader;
  /** Classeur d'où l'on vient : la page lue y sera rangée. */
  target: { binder: Binder; page: number } | null;
}) {
  const { cards } = reader;
  const [size, setSize] = useState<Size>(`${target?.binder.pockets ?? 9}`);
  const [cells, setCells] = useState<(Cell | null)[]>(() => Array(Number(size)).fill(null));
  const [reviewing, setReviewing] = useState(false);
  const [choosing, setChoosing] = useState<number | null>(null);
  const hints = useRef(new Map<number, Lecture>());
  // Page enregistrée, encore sous la caméra : on attend qu'elle soit tournée.
  const [saved, setSaved] = useState<(string | null)[] | null>(null);
  const missed = useRef(0);

  const [rule, setRule] = useState<AddRule | null>(null);
  const [binderId, setBinderId] = useState(target ? `${target.binder.id}` : "");
  const [name, setName] = useState("");
  const [page, setPage] = useState(target?.page ?? 1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: shelf, refresh: refreshShelf } = useCached("binders", fetchBinders);
  const binders = (shelf?.binders ?? []).filter((b) => b.kind === "free" && b.pockets === Number(size));

  const layout = useMemo(
    () => ({ cols: COLUMNS[size], rows: Number(size) / COLUMNS[size], fill: 0.94 }),
    [size]
  );
  const todo = cells.flatMap((cell, pocket) => (cell ? [] : [pocket]));
  const seen = cells.flatMap((cell, pocket): [number, string][] => (cell ? [[pocket, cell.id]] : []));
  const read = cells.length - todo.length;

  function clear(next: Size = size) {
    hints.current.clear();
    setCells(Array(Number(next)).fill(null));
    setReviewing(false);
    setRule(null);
  }

  function onReading(pocket: number, lecture: Lecture | null, still: boolean) {
    if (saved && !still) {
      const old = saved[pocket];
      const same = old !== null && lecture?.cards.includes(old);
      if (same) missed.current = 0;
      // Une autre carte, ou plus rien de lisible pendant deux images.
      const turned = (lecture?.sure && !same) || (old !== null && !same && ++missed.current >= 2 * saved.filter(Boolean).length);
      if (!turned) return;
      setSaved(null);
    }
    if (!lecture?.sure || !cards) return;
    const before = hints.current.get(pocket);
    hints.current.set(pocket, lecture);
    if (!still && lecture.score < CERTAIN && !before?.cards.includes(lecture.cards[0])) return;
    setCells((list) => list.map((cell, i) => (i === pocket && !cell ? { id: likeliest(lecture, cards), lecture } : cell)));
  }

  // Page complète : on passe tout de suite à la vérification.
  const complete = !reviewing && read === cells.length;
  useEffect(() => {
    if (!complete) return;
    navigator.vibrate?.([40, 60, 40]);
    const timer = setTimeout(() => setReviewing(true), 500);
    return () => clearTimeout(timer);
  }, [complete]);

  async function chooseBinder(value: string) {
    setBinderId(value);
    setPage(1);
    if (!value || value === NEW_BINDER) return;
    try {
      // Première page blanche, après la dernière carte rangée.
      const { slots, pockets } = await fetchBinder(Number(value));
      const last = Math.max(-1, ...slots.map((slot) => slot.position));
      setPage(Math.floor((last + pockets) / pockets) + 1);
    } catch {
      /* la page se choisit à la main */
    }
  }

  const known = (cell: Cell | null) => (cell ? cards?.get(cell.id) : undefined);
  const list = cells.map(known);
  // Une page déjà saisie en partie : ne pas la compter deux fois.
  const adding: AddRule = rule ?? (list.some((card) => card && card.owned > 0) ? "missing" : "all");
  const value = list.reduce((sum, card) => sum + (card?.price_eur ?? 0), 0);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      let id = Number(binderId);
      if (binderId === NEW_BINDER) {
        const binder = await createBinder({
          name: name.trim() || "Mon classeur", color: "mer", kind: "free", set_id: null, include_versions: true,
          rule: null, rule_value: null, pockets: Number(size) as Binder["pockets"],
        });
        id = binder.id;
        await refreshShelf();
        setBinderId(`${id}`);
      }
      const { added, placed } = await saveScan(
        cells.map((cell) => cell?.id ?? null), adding, binderId ? { id, page } : null
      );
      toast([
        added > 0 ? plural(added, "carte ajoutée", "cartes ajoutées") : "Rien à ajouter",
        placed > 0 && `page ${page} rangée`,
      ].filter(Boolean).join(", "));
      setPage(page + 1);
      missed.current = 0;
      setSaved(cells.map((cell) => cell?.id ?? null));
      clear();
      reader.refresh().catch(() => {});
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (reviewing)
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <div>
          <h2 className="font-display text-xl text-ink">Vérifie la page</h2>
          <p className="tabular text-[15px] text-ink-soft">
            {plural(read, "carte")}, environ {eur(value)}. Touche une carte pour la corriger.
          </p>
        </div>

        <div className={`binder-page grid gap-2 ${GRID[size]}`}>
          {cells.map((cell, pocket) => {
            const card = known(cell);
            const doubt = (cell?.lecture?.cards.length ?? 0) > 1;
            return (
              <button
                key={pocket}
                type="button"
                onClick={() => setChoosing(pocket)}
                aria-label={`Case ${pocket + 1} : ${card ? `${card.name}, ${cardRef(card)}${doubt ? ", plusieurs versions possibles" : ""}` : "vide"}`}
                className={`pocket ${card ? "pocket-full" : ""}`}
              >
                {card ? (
                  <>
                    <CardImage card={card} />
                    <span className="absolute inset-x-1 bottom-1 z-10 truncate rounded-sm bg-sail px-1 text-center text-[11px] font-bold text-ink">
                      {cardRef(card)}
                    </span>
                    {doubt && (
                      <span className="absolute right-0 top-0 z-10 flex h-6 w-6 items-center justify-center rounded-full border-2 border-sail bg-gold-light text-sm font-extrabold text-ink">?</span>
                    )}
                  </>
                ) : (
                  <span className="flex h-full items-center justify-center text-sail/50"><Icon name="plus" /></span>
                )}
              </button>
            );
          })}
        </div>
        {cells.some((cell) => (cell?.lecture?.cards.length ?? 0) > 1) && (
          <p className="text-[13px] text-ink-soft">
            « ? » : plusieurs versions portent la même illustration. J&apos;ai pris la plus courante, touche-la pour changer.
          </p>
        )}

        <Field label="Ajouter à ma collection">
          <Select<AddRule>
            value={adding}
            onChange={setRule}
            options={[
              { value: "all", label: "Toutes ces cartes" },
              { value: "missing", label: "Seulement celles que je n'ai pas encore" },
              { value: "none", label: "Aucune, je les ai déjà saisies" },
            ]}
          />
        </Field>
        <Field label="Ranger dans">
          <Select
            value={binderId}
            onChange={chooseBinder}
            options={[
              { value: "", label: "Aucun classeur" },
              ...binders.map((b) => ({ value: `${b.id}`, label: b.name })),
              { value: NEW_BINDER, label: "Un nouveau classeur…" },
            ]}
          />
        </Field>
        {binderId === NEW_BINDER && (
          <Field label="Nom du classeur">
            <input value={name} maxLength={128} onChange={(e) => setName(e.target.value)} placeholder="Mon classeur" className={inputClass} />
          </Field>
        )}
        {binderId && (
          <Field label="Page du classeur" hint="Si cette page a déjà des cartes, celles-ci prennent leur place.">
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={400}
              value={page || ""}
              onChange={(e) => setPage(Number(e.target.value))}
              className={inputClass}
            />
          </Field>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <div className="sticky bottom-20 z-10 flex gap-2 bg-paper/95 py-2 md:bottom-0">
          <Button onClick={() => clear()} disabled={busy}>Recommencer</Button>
          <Button tone="primary" className="flex-1" onClick={save} disabled={busy || read === 0 || (binderId !== "" && page < 1)}>
            {busy ? "Enregistrement…" : "Enregistrer la page"}
          </Button>
        </div>

        {choosing !== null && cards && (
          <CardChooser
            title={`Case ${choosing + 1}`}
            cards={cards}
            alike={(cells[choosing]?.lecture ?? hints.current.get(choosing))?.cards ?? []}
            others={(cells[choosing]?.lecture ?? hints.current.get(choosing))?.others ?? []}
            onPick={(card) => {
              setCells((all) => all.map((cell, i) => (i === choosing ? { id: card.id, lecture: cell?.lecture ?? null } : cell)));
              setChoosing(null);
            }}
            onEmpty={() => {
              setCells((all) => all.map((cell, i) => (i === choosing ? null : cell)));
              setChoosing(null);
            }}
            onClose={() => setChoosing(null)}
          />
        )}
      </div>
    );

  return (
    <>
      <Viewfinder
        reader={reader}
        layout={layout}
        todo={todo}
        known={seen}
        mark={(pocket) => (cells[pocket] ? "found" : undefined)}
        onReading={onReading}
      >
        {saved ? "Page enregistrée. Tourne la page"
          : read === 0 ? "Cadre toute la page, bien droite"
          : `${read} ${read > 1 ? "cartes lues" : "carte lue"} sur ${cells.length}`}
      </Viewfinder>
      <div className="mx-auto max-w-lg space-y-3">
        <div className="flex gap-2">
          <Button onClick={() => clear()} disabled={read === 0}>Recommencer</Button>
          <Button tone="primary" className="flex-1" onClick={() => setReviewing(true)} disabled={read === 0}>
            {read === 0 ? "Aucune carte lue" : `Vérifier ${plural(read, "carte")}`}
          </Button>
        </div>
        {!target && (
          <Chips<Size>
            label="Cartes par page"
            value={size}
            onChange={(next) => {
              setSize(next);
              setBinderId("");
              setSaved(null);
              clear(next);
            }}
            options={[
              { value: "4", label: "4 par page" },
              { value: "9", label: "9 par page" },
              { value: "12", label: "12 par page" },
            ]}
          />
        )}
      </div>
    </>
  );
}
