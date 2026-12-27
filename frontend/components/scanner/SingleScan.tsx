"use client";

import { useRef, useState } from "react";
import CardSheet from "@/components/CardSheet";
import { CardImage, CountBadge } from "@/components/CardTile";
import Icon from "@/components/Icon";
import { Button } from "@/components/ui";
import { cardRef, VERSION_LABELS, type CatalogCard } from "@/lib/collection";
import { eur, plural } from "@/lib/format";
import { likeliest, type CardReader, type Lecture } from "@/lib/scanner";
import CardChooser from "./CardChooser";
import Viewfinder from "./Viewfinder";

const LAYOUT = { cols: 1, rows: 1, fill: 0.8 };
/** En dessous, il n'y a plus de carte devant la caméra. */
const GONE = 0.55;
const FRAMES = { sure: 2, gone: 3 };
/** Vignettes montrées sous la carte. */
const STRIP = 30;

interface Seen {
  id: string;
  lecture: Lecture;
  /** Exemplaires ajoutés depuis l'ouverture du scanner. */
  added: number;
}

export default function SingleScan({ reader }: { reader: CardReader }) {
  const { cards } = reader;
  // La carte affichée est la première de la liste.
  const [seen, setSeen] = useState<Seen[]>([]);
  const [auto, setAuto] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [open, setOpen] = useState<CatalogCard | null>(null);
  const track = useRef({ shown: [] as string[], last: [] as string[], count: 0, gone: 0 });

  const count = (id: string, delta: number) =>
    setSeen((list) => list.map((s) => (s.id === id ? { ...s, added: Math.max(0, s.added + delta) } : s)));
  async function change(id: string, delta: 1 | -1) {
    count(id, delta);
    if (!(await reader.change(id, delta))) count(id, -delta);
  }

  const front = (id: string, lecture: Lecture) =>
    setSeen((list) => [
      { id, lecture, added: list.find((s) => s.id === id)?.added ?? 0 },
      ...list.filter((s) => s.id !== id),
    ]);

  function onReading(_: number, lecture: Lecture | null, still: boolean) {
    const t = track.current;
    if (!lecture || lecture.score < GONE) {
      t.count = 0;
      // Carte retirée : la même, remise ensuite, sera un autre exemplaire.
      if (++t.gone >= FRAMES.gone) t.shown = [];
      return;
    }
    if (!lecture.sure || !cards) return;
    t.gone = 0;
    t.count = t.last.includes(lecture.cards[0]) ? t.count + 1 : 1;
    t.last = lecture.cards;
    if (t.count < (still ? 1 : FRAMES.sure) || t.shown.includes(lecture.cards[0])) return;
    t.shown = lecture.cards;
    navigator.vibrate?.(40);
    const id = likeliest(lecture, cards);
    front(id, lecture);
    if (auto) change(id, 1);
  }

  /** Autre version, ou autre carte : un ajout déjà fait suit la correction. */
  function correct(id: string) {
    const [now] = seen;
    setChoosing(false);
    if (!now || id === now.id) return;
    track.current.shown = [...track.current.shown, id];
    front(id, now.lecture);
    if (now.added > 0) {
      change(now.id, -1);
      change(id, 1);
    } else {
      setSeen((list) => list.filter((s) => s.id !== now.id));
    }
  }

  const [now] = seen;
  const card = now && cards?.get(now.id);
  const added = seen.reduce((sum, s) => sum + s.added, 0);
  const value = seen.reduce((sum, s) => sum + s.added * (cards?.get(s.id)?.price_eur ?? 0), 0);

  return (
    // La carte lue doit tenir sous le viseur, sans défiler.
    <div className="space-y-3 [--viewfinder:clamp(240px,calc(100dvh-390px),56dvh)] md:flex md:items-start md:justify-center md:gap-6 md:space-y-0 md:[--viewfinder:70dvh]">
      <Viewfinder
        reader={reader}
        layout={LAYOUT}
        zoom={1.35}
        todo={[0]}
        paused={open !== null || choosing}
        mark={() => (card && track.current.shown.length ? "found" : undefined)}
        onReading={onReading}
      >
        Une carte dans le cadre, à plat, sans reflet
      </Viewfinder>

      <div className="mx-auto max-w-lg space-y-3 md:mx-0 md:w-96">
        {card && now && (
          <section aria-live="polite" className="space-y-3 rounded-lg border border-line-strong bg-card p-3">
            <div className="flex gap-3">
              <button type="button" onClick={() => setOpen(card)} aria-label={`Fiche de ${card.name}`} className="w-[72px] shrink-0">
                {/* Sans clé, l'image de la carte précédente resterait le temps du chargement. */}
                <CardImage key={card.id} card={card} />
              </button>
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-bold leading-tight text-ink">{card.name}</h2>
                <p className="truncate text-[13px] text-ink-soft">{cardRef(card)}</p>
                <p className="truncate text-[13px] text-ink-soft">{card.set.name}</p>
                <p className="tabular mt-1 text-2xl font-extrabold leading-none text-ink">{eur(card.price_eur)}</p>
                {card.wished && <p className="mt-1 text-[13px] font-bold text-sea">Tu la cherches</p>}
              </div>
              <div className="shrink-0 self-center text-center">
                {card.owned > 0 ? (
                  <>
                    <div className="flex items-center">
                      <Step icon="minus" label="Retirer un exemplaire" onClick={() => change(card.id, -1)} />
                      <span className="tabular min-w-7 text-xl font-extrabold text-ink">{card.owned}</span>
                      <Step icon="plus" label="Ajouter un exemplaire" onClick={() => change(card.id, 1)} />
                    </div>
                    <p className="text-[13px] text-good">{reader.stale ? "à ta dernière visite" : "dans ta collection"}</p>
                  </>
                ) : (
                  <Button tone="primary" onClick={() => change(card.id, 1)}>Ajouter</Button>
                )}
              </div>
            </div>

            {now.lecture.cards.length > 1 && now.lecture.cards.includes(now.id) && (
              <div>
                <p className="mb-1.5 text-[13px] font-bold text-ink-soft">Même illustration, plusieurs versions. La tienne :</p>
                <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
                  {now.lecture.cards.flatMap((id) => cards?.get(id) ?? []).map((version) => (
                    <button
                      key={version.id}
                      type="button"
                      aria-pressed={version.id === now.id}
                      onClick={() => correct(version.id)}
                      className={`min-h-11 max-w-[190px] shrink-0 rounded-md border px-2.5 py-1 text-left text-[13px] leading-tight ${
                        version.id === now.id ? "border-sea bg-sea text-sail" : "border-line-strong bg-paper text-ink"
                      }`}
                    >
                      <span className="block truncate font-bold">
                        {VERSION_LABELS[version.version] ?? "Normale"}{version.set.language === "en" ? ", anglais" : ""}
                      </span>
                      <span className="tabular block truncate opacity-80">{version.set.code ?? version.set.name}, {eur(version.price_eur)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => setOpen(card)}>Voir la fiche</Button>
              <Button onClick={() => setChoosing(true)}>Ce n&apos;est pas elle</Button>
            </div>
          </section>
        )}

        <label className="flex min-h-11 items-center justify-between gap-3 text-[15px] text-ink">
          <span>
            <span className="font-bold">Ajout automatique</span>
            <span className="block text-[13px] leading-tight text-ink-soft">Chaque carte reconnue entre dans ta collection</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
            className="h-6 w-6 shrink-0 accent-[#23633A]"
          />
        </label>

        {seen.length > 1 && cards && (
          <section>
            <p className="tabular mb-1.5 text-[13px] text-ink-soft">
              {added > 0 ? `${plural(added, "carte ajoutée", "cartes ajoutées")}, ${eur(value)}` : "Déjà vues"}
            </p>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pt-1.5">
              {seen.slice(1, STRIP).map((s) => {
                const old = cards.get(s.id);
                return old && (
                  <button key={s.id} type="button" onClick={() => front(s.id, s.lecture)} aria-label={`Revoir ${old.name}`} className="relative w-14 shrink-0">
                    <CardImage card={old} />
                    {s.added > 0 && <span className="absolute -left-1 -top-1.5"><CountBadge>{s.added}</CountBadge></span>}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {choosing && now && cards && (
        <CardChooser
          title="Quelle carte est-ce ?"
          cards={cards}
          alike={now.lecture.cards}
          others={now.lecture.others}
          onPick={(picked) => correct(picked.id)}
          onClose={() => setChoosing(false)}
        />
      )}
      {open && <CardSheet card={open} onClose={() => setOpen(null)} onChanged={() => reader.refresh().catch(() => {})} />}
    </div>
  );
}

function Step({ icon, label, onClick }: { icon: "minus" | "plus"; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center rounded-full text-sea hover:bg-sunk"
    >
      <Icon name={icon} />
    </button>
  );
}
