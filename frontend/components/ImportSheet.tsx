"use client";

import { useEffect, useMemo, useState } from "react";
import {
  cardRef, importRows, previewImport, searchCatalog, VERSION_LABELS,
  type Card, type ImportRow,
} from "@/lib/collection";
import { errorText, eurShort, plural } from "@/lib/format";
import CardTile, { CardImage } from "./CardTile";
import { toast } from "./Toaster";
import { Button, Chips, ErrorNote, SearchInput, Sheet } from "./ui";

const PAGE = 25;

/** Texte du fichier, qu'il vienne d'un tableur récent ou d'un vieil Excel. */
async function readText(file: File) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

type Tab = "unknown" | "check" | "ok";

/**
 * Import d'un fichier venu d'une autre application. Rien n'est enregistré
 * avant la validation : on montre d'abord ce qui a été compris, et chaque
 * ligne douteuse se corrige ici.
 */
export default function ImportSheet({
  file,
  hasCards,
  onClose,
  onDone,
}: {
  file: File;
  /** La collection contient déjà des cartes : le fichier s'y ajoute. */
  hasCards: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [cards, setCards] = useState<Record<string, Card>>({});
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [tab, setTab] = useState<Tab>("ok");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    (async () => {
      if (/\.(xlsx?|ods|numbers)$/i.test(file.name)) {
        setError("Ce fichier est un classeur de tableur. Ouvre-le, puis enregistre-le au format CSV.");
        return;
      }
      try {
        const preview = await previewImport(await readText(file));
        if (!current) return;
        setRows(preview.rows);
        setCards(preview.cards);
        setTab((["unknown", "check", "ok"] as const).find((t) => preview.rows.some((r) => r.status === t)) ?? "ok");
      } catch (err) {
        if (current) setError(errorText(err));
      }
    })();
    return () => {
      current = false;
    };
  }, [file]);

  const byStatus = useMemo(() => {
    const groups: Record<Tab, ImportRow[]> = { unknown: [], check: [], ok: [] };
    for (const row of rows ?? []) groups[row.status].push(row);
    return groups;
  }, [rows]);

  const kept = (rows ?? []).filter((r) => r.card_id && !skipped.has(r.line));
  const count = kept.reduce((sum, r) => sum + r.quantity, 0);
  const value = kept.reduce((sum, r) => sum + r.quantity * (cards[r.card_id!]?.price_eur ?? 0), 0);
  const missing = byStatus.unknown.filter((r) => !r.card_id && !skipped.has(r.line)).length;
  const listed = byStatus[tab];

  function choose(line: number, card: Card) {
    setCards((known) => ({ ...known, [card.id]: card }));
    // La ligne reste dans son onglet : la voir disparaître sous le doigt
    // empêcherait de vérifier son choix.
    setRows((list) => list && list.map((r) => (r.line === line ? { ...r, card_id: card.id } : r)));
    setSkipped((lines) => new Set([...lines].filter((l) => l !== line)));
    setEditing(null);
  }

  const toggle = (line: number) =>
    setSkipped((lines) => {
      const next = new Set(lines);
      if (!next.delete(line)) next.add(line);
      return next;
    });

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await importRows(kept);
      toast(`${plural(count, "carte ajoutée", "cartes ajoutées")}`);
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Sheet title="Importer mes cartes" onClose={onClose}>
      <div className="space-y-4">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!rows && !error && <p role="status" className="py-10 text-center text-ink-soft">Lecture de {file.name}…</p>}

        {rows && (
          <>
            <Chips
              label="Lignes du fichier"
              value={tab}
              onChange={(next) => {
                setTab(next);
                setLimit(PAGE);
                setEditing(null);
              }}
              options={[
                { value: "ok", label: `Reconnues (${byStatus.ok.length})` },
                { value: "check", label: `À vérifier (${byStatus.check.length})` },
                { value: "unknown", label: `Introuvables (${byStatus.unknown.length})` },
              ]}
            />
            <p className="text-sm text-ink-soft">
              {tab === "unknown"
                ? "Cherche la bonne carte. Les lignes laissées vides ne seront pas ajoutées."
                : tab === "check"
                ? "Je propose la carte la plus probable. Touche « Changer » si ce n'est pas ta version."
                : "Code et version lus sans hésitation."}
            </p>
            <ul className="divide-y divide-line">
              {listed.slice(0, limit).map((row) => (
                <Row
                  key={row.line}
                  row={row}
                  card={row.card_id ? cards[row.card_id] : undefined}
                  options={row.options.map((id) => cards[id]).filter(Boolean)}
                  skipped={skipped.has(row.line)}
                  editing={editing === row.line}
                  onEdit={() => setEditing(editing === row.line ? null : row.line)}
                  onChoose={(card) => choose(row.line, card)}
                  onToggle={() => toggle(row.line)}
                />
              ))}
            </ul>
            {listed.length === 0 && (
              <p className="py-6 text-center text-ink-soft">
                {tab === "unknown" ? "Toutes les lignes ont été reconnues." : tab === "check" ? "Rien à vérifier." : "Aucune ligne reconnue d'office."}
              </p>
            )}
            {listed.length > limit && (
              <Button className="w-full" onClick={() => setLimit(limit + 4 * PAGE)}>
                Voir la suite ({(listed.length - limit).toLocaleString("fr-FR")})
              </Button>
            )}

            <div className="sticky -bottom-4 -mx-4 -mb-4 space-y-2 border-t border-line-strong bg-card px-4 py-3">
              <p className="tabular text-sm text-ink-soft">
                {value > 0 && `Environ ${eurShort(value)} au prix du marché. `}
                {missing > 0 && `${plural(missing, "ligne sera ignorée", "lignes seront ignorées")}. `}
                {hasCards && "Ces cartes s'ajoutent à celles que tu as déjà."}
              </p>
              <Button tone="primary" className="w-full" disabled={busy || count === 0} onClick={save}>
                {busy ? "Enregistrement…" : `Ajouter ${plural(count, "carte")}`}
              </Button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

function Row({ row, card, options, skipped, editing, onEdit, onChoose, onToggle }: {
  row: ImportRow;
  card?: Card;
  options: Card[];
  skipped: boolean;
  editing: boolean;
  onEdit: () => void;
  onChoose: (card: Card) => void;
  onToggle: () => void;
}) {
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <span className={`w-11 shrink-0 ${skipped ? "opacity-40 grayscale" : ""}`}>
          {card ? <CardImage card={card} /> : (
            <span className="flex aspect-[63/88] items-center justify-center rounded-[5%] border border-dashed border-line-strong text-ink-soft">?</span>
          )}
        </span>
        <span className={`min-w-0 flex-1 ${skipped ? "text-ink-soft line-through" : ""}`}>
          <span className="block truncate font-bold text-ink">
            {row.quantity > 1 && `${row.quantity} × `}
            {card?.name ?? row.label}
          </span>
          <span className="block truncate text-[13px] text-ink-soft">
            {card ? `${cardRef(card)}${card.price_eur === null ? "" : `, ${eurShort(card.price_eur)}`}` : `Ligne ${row.line}`}
          </span>
          {row.reason && <span className="block text-[13px] text-bad">{row.reason}</span>}
        </span>
        <span className="flex shrink-0 flex-col items-end">
          {!skipped && (
            <button type="button" aria-expanded={editing} onClick={onEdit} className="min-h-9 px-1 text-sm font-bold text-sea">
              {card ? "Changer" : "Chercher"}
            </button>
          )}
          {card && (
            <button type="button" onClick={onToggle} className="min-h-9 px-1 text-sm text-ink-soft">
              {skipped ? "Reprendre" : "Ignorer"}
            </button>
          )}
        </span>
      </div>
      {editing && !skipped && <Finder label={row.label} options={options} onChoose={onChoose} />}
    </li>
  );
}

/** Versions proposées, puis recherche libre dans tout le catalogue. */
function Finder({ label, options, onChoose }: { label: string; options: Card[]; onChoose: (card: Card) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Card[] | null>(null);
  const text = query.trim();

  useEffect(() => {
    if (text.length < 2) {
      setFound(null);
      return;
    }
    let current = true;
    const timer = setTimeout(() => {
      searchCatalog(text).then((list) => current && setFound(list)).catch(() => current && setFound([]));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text]);

  const shown = found ?? options;
  return (
    <div className="mt-3 space-y-3 rounded-md border border-line-strong bg-paper p-3">
      <SearchInput value={query} onChange={setQuery} placeholder="OP05-119, luffy manga…" label={`Chercher la carte de la ligne « ${label} »`} />
      <div className="grid max-h-72 grid-cols-4 gap-2 overflow-y-auto pt-1">
        {shown.map((card) => (
          <CardTile
            key={card.id}
            card={card}
            price={card.price_eur === null ? null : eurShort(card.price_eur)}
            caption={VERSION_LABELS[card.version] ? <span className="font-bold text-bad">{VERSION_LABELS[card.version]}</span> : card.code}
            onClick={() => onChoose(card)}
          />
        ))}
      </div>
      {shown.length === 0 && (
        <p className="text-sm text-ink-soft">{found ? "Aucune carte trouvée." : "Tape le code imprimé en bas de la carte."}</p>
      )}
    </div>
  );
}
