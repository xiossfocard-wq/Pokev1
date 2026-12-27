"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import BinderForm from "@/components/BinderForm";
import CardPicker from "@/components/CardPicker";
import CardSheet from "@/components/CardSheet";
import { CardImage } from "@/components/CardTile";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import { toast } from "@/components/Toaster";
import { Button, ErrorNote, Field, Select, Sheet, Waking } from "@/components/ui";
import { choicesFrom, type Choice } from "@/lib/binderChoices";
import { binderHex } from "@/lib/binderColors";
import {
  clearPocket, deleteBinder, fetchBinder, fetchSuggestions, fillBinder, moveCard, placeCard, updateBinder,
  type FillOrder, type OwnedCopy, type Pocket,
} from "@/lib/collection";
import { errorText, eur, plural } from "@/lib/format";
import { useCached } from "@/lib/useCached";
import { readPlace, writePlace } from "@/lib/usePlace";

const COLUMNS = { 4: "grid-cols-2", 9: "grid-cols-3", 12: "grid-cols-4" };

const FILL_ORDERS: { value: FillOrder; label: string }[] = [
  { value: "set", label: "Par extension puis numéro" },
  { value: "value", label: "De la plus chère à la moins chère" },
  { value: "name", label: "Par nom" },
];

export default function BinderPage() {
  const id = Number(useParams<{ id: string }>().id);
  const router = useRouter();
  const { data: binder, error, refresh } = useCached(`binder.${id}`, () => fetchBinder(id));

  const [picking, setPicking] = useState<number | null>(null);
  const [open, setOpen] = useState<Pocket | null>(null);
  const [moving, setMoving] = useState<Pocket | null>(null);
  const [panel, setPanel] = useState<"settings" | "fill" | null>(null);
  const [order, setOrder] = useState<FillOrder>("set");
  const [choices, setChoices] = useState<Choice[]>([]);
  const [choiceKey, setChoiceKey] = useState("");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const slots = useMemo(() => new Map((binder?.slots ?? []).map((s) => [s.position, s])), [binder]);
  const size = binder?.pockets ?? 9;
  const last = Math.max(-1, ...slots.keys());
  // Un classeur libre garde toujours une page blanche à la fin.
  const pages = binder && binder.kind !== "free" ? Math.max(1, Math.ceil((last + 1) / size)) : Math.floor((last + size) / size) + 1;

  /** Largeur d'un cran : une page sur téléphone, une demi-vue sur ordinateur. */
  const step = () => scroller.current?.querySelector<HTMLElement>("[data-page]")?.offsetWidth ?? 1;
  const goTo = (target: number) =>
    scroller.current?.scrollTo({ left: Math.max(0, Math.min(pages - 1, target)) * step(), behavior: "smooth" });

  // Lien « page 4, case 2 » d'une fiche carte : on ouvre à la bonne page.
  const landed = useRef(false);
  useEffect(() => {
    if (!binder || landed.current || !scroller.current) return;
    landed.current = true;
    const wanted = Number(new URLSearchParams(window.location.search).get("page"));
    const left = wanted || (readPlace(`binder.${id}`)?.y ?? 0) + 1;
    if (left > 1) scroller.current.scrollTo({ left: (left - 1) * step(), behavior: "instant" });
  }, [binder]);

  useEffect(() => {
    if (landed.current) writePlace(`binder.${id}`, { key: "page", y: page, count: 0 });
  }, [id, page]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") setMoving(null);
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        scroller.current?.scrollBy({ left: (e.key === "ArrowRight" ? 1 : -1) * step(), behavior: "smooth" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function run(action: () => Promise<unknown>, message?: string): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      await refresh();
      if (message) toast(message);
      return true;
    } catch (err) {
      toast(errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function pick(copy: OwnedCopy) {
    const position = picking!;
    const placed = await run(() => placeCard(id, position, copy.card.id));
    if (placed) {
      let next = position + 1;
      while (slots.has(next)) next++;
      setPicking(next);
      // Le classeur suit derrière le panneau quand la page est pleine.
      goTo(Math.floor(next / size));
    }
    return placed;
  }

  function touch(position: number) {
    const slot = slots.get(position);
    if (moving) {
      const from = moving.position;
      setMoving(null);
      if (from !== position) run(() => moveCard(id, from, position));
    } else if (slot) {
      setOpen(slot);
    } else if (binder?.kind === "free") {
      setPicking(position);
    }
  }

  function openFill() {
    setPanel("fill");
    fetchSuggestions().then((s) => setChoices(choicesFrom(s))).catch(() => setChoices([]));
  }

  const where = (position: number) => `Page ${Math.floor(position / size) + 1}, case ${(position % size) + 1}`;

  return (
    <>
      <PageHeader
        title={binder?.name ?? "Classeur"}
        back={{ href: "/classeurs", label: "Tous les classeurs" }}
        actions={
          binder && (
            <>
              {binder.kind === "free" && (
                <Link
                  href={`/scanner?classeur=${id}&page=${page + 1}`}
                  aria-label={`Scanner la page ${page + 1}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:text-ink"
                >
                  <Icon name="camera" />
                </Link>
              )}
              <button
                type="button"
                aria-label="Réglages du classeur"
                onClick={() => setPanel("settings")}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink-soft hover:text-ink"
              >
                <Icon name="settings" />
              </button>
            </>
          )
        }
      />

      <main className="mx-auto max-w-5xl space-y-3 px-4 py-4">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!binder && !error && <Waking />}

        {binder && (
          <>
            {moving ? (
              <div className="flex min-h-9 items-center justify-between gap-3 text-sm">
                <span className="text-sea" role="status">Touche la pochette où mettre {moving.card.name}.</span>
                <button type="button" onClick={() => setMoving(null)} className="min-h-9 px-2 text-ink-soft hover:text-ink">
                  Annuler
                </button>
              </div>
            ) : (
              <p className="tabular flex min-h-9 flex-wrap items-center justify-between gap-x-4 text-sm text-ink-soft">
                <span>
                  {binder.kind === "set"
                    ? `${binder.filled_count} / ${binder.total_count} cartes`
                    : plural(binder.filled_count, "carte")}
                  {binder.value_eur > 0 && `, ${eur(binder.value_eur)}`}
                </span>
                {binder.kind === "auto" && <span>Se remplit tout seul</span>}
                {binder.kind === "free" && binder.unfiled_count > 0 && (
                  <button type="button" onClick={openFill} className="-my-1 min-h-11 font-bold text-sea hover:underline">
                    Ranger mes cartes ({binder.unfiled_count})
                  </button>
                )}
                {binder.kind === "set" && binder.set_id && (
                  <Link href={`/series/${encodeURIComponent(binder.set_id)}`} className="py-1 text-sea hover:underline">
                    Ajouter des cartes
                  </Link>
                )}
              </p>
            )}

            <div className="rounded-lg p-2 shadow-xl" style={{ background: binderHex(binder.color) }}>
              <div
                ref={scroller}
                onScroll={(e) => setPage(Math.round(e.currentTarget.scrollLeft / step()))}
                className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
              >
                {Array.from({ length: pages }, (_, index) => (
                  <section
                    key={index}
                    data-page
                    aria-label={`Page ${index + 1}`}
                    className="w-full shrink-0 snap-start px-0.5 md:w-1/2"
                  >
                    <div className={`binder-page grid gap-2 ${COLUMNS[size]}`}>
                      {Array.from({ length: size }, (_, cell) => {
                        const position = index * size + cell;
                        return (
                          <PocketButton
                            key={position}
                            slot={slots.get(position)}
                            label={where(position)}
                            free={binder.kind === "free"}
                            selected={moving?.position === position}
                            onClick={() => touch(position)}
                          />
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-center gap-2">
              <PageButton label="Page précédente" icon="left" disabled={page <= 0} onClick={() => goTo(page - 1)} />
              <label className="tabular flex items-center gap-2 text-sm text-ink-soft">
                Page
                <select
                  value={Math.min(page, pages - 1)}
                  onChange={(e) => goTo(Number(e.target.value))}
                  className="h-11 rounded-md border border-line-strong bg-card px-2 text-base text-ink sm:text-sm"
                >
                  {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i + 1}</option>)}
                </select>
                sur {pages}
              </label>
              <PageButton label="Page suivante" icon="right" disabled={page >= pages - 1} onClick={() => goTo(page + 1)} />
            </div>
          </>
        )}
      </main>

      {picking !== null && <CardPicker title={where(picking)} onPick={pick} onClose={() => setPicking(null)} />}

      {open && (
        <CardSheet card={open.card} onClose={() => setOpen(null)} onChanged={refresh}>
          {binder?.kind === "free" && (
            <div className="space-y-2">
              {!open.owned && (
                <p className="text-sm text-ink-soft">Tu n&apos;as plus cette carte : sa pochette l&apos;attend.</p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => { setMoving(open); setOpen(null); }}>Déplacer</Button>
                <Button
                  disabled={busy}
                  onClick={async () => {
                    if (await run(() => clearPocket(id, open.position), "Sortie du classeur")) setOpen(null);
                  }}
                >
                  Sortir du classeur
                </Button>
              </div>
            </div>
          )}
        </CardSheet>
      )}

      {panel === "fill" && binder && (
        <Sheet title="Ranger mes cartes" onClose={() => setPanel(null)}>
          <div className="space-y-4">
            <p className="text-sm text-ink-soft">
              {plural(binder.unfiled_count, "carte n'est", "cartes ne sont")} dans aucun classeur. Je peux les glisser
              d&apos;un coup dans les pochettes libres de celui-ci.
            </p>
            <Field label="Quelles cartes">
              <Select
                value={choiceKey}
                onChange={setChoiceKey}
                options={[{ value: "", label: "Toutes les cartes à ranger" }, ...choices.map((c) => ({ value: c.key, label: c.label }))]}
              />
            </Field>
            <Field label="Dans quel ordre">
              <Select value={order} options={FILL_ORDERS} onChange={setOrder} />
            </Field>
            <Button
              tone="primary"
              className="w-full"
              disabled={busy}
              onClick={async () => {
                const choice = choices.find((c) => c.key === choiceKey);
                if (await run(() => fillBinder(id, order, choice?.rule ?? null, choice?.value ?? null), "Cartes rangées")) setPanel(null);
              }}
            >
              Ranger ici
            </Button>
          </div>
        </Sheet>
      )}

      {panel === "settings" && binder && (
        <BinderForm
          binder={binder}
          onClose={() => setPanel(null)}
          onDelete={async () => {
            if (!window.confirm(`Supprimer le classeur « ${binder.name} » ? Tes cartes restent dans ta collection.`)) return;
            await deleteBinder(id);
            router.push("/classeurs");
          }}
          onSubmit={async ({ name, color, pockets, include_versions }) => {
            await updateBinder(id, { name, color, pockets, include_versions });
            await refresh();
            setPanel(null);
          }}
        />
      )}
    </>
  );
}

function PageButton({ label, icon, disabled, onClick }: {
  label: string; icon: "left" | "right"; disabled: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center rounded-full text-ink hover:bg-card disabled:opacity-25"
    >
      <Icon name={icon} />
    </button>
  );
}

function PocketButton({ slot, label, free, selected, onClick }: {
  slot?: Pocket; label: string; free: boolean; selected: boolean; onClick: () => void;
}) {
  if (!slot && !free) return <span className="pocket" aria-hidden="true" />;
  const state = !slot ? "vide" : slot.owned ? slot.card.name : `${slot.card.name}, manquante`;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label} : ${state}`}
      className={`pocket ${slot?.owned ? "pocket-full" : ""} ${selected ? "ring-2 ring-gold-light" : ""}`}
    >
      {slot ? (
        <>
          <span className={`block ${slot.owned ? "" : "opacity-25 grayscale"}`}><CardImage card={slot.card} /></span>
          {slot.copies > 1 && (
            <span className="tabular absolute bottom-1 right-1 z-10 rounded-sm bg-sail px-1 text-xs font-bold text-ink">× {slot.copies}</span>
          )}
          {!slot.owned && (
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="rounded bg-sail px-1.5 py-0.5 text-[11px] font-bold text-ink">{slot.card.code}</span>
            </span>
          )}
        </>
      ) : (
        <span className="flex h-full items-center justify-center text-sail/40"><Icon name="plus" /></span>
      )}
    </button>
  );
}
