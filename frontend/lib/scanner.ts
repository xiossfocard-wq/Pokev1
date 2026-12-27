import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/components/Toaster";
import { apiFetch } from "./api";
import { quickAdd, send, type CatalogCard, type Version } from "./collection";
import { readCopy, writeCopy } from "./copies";
import { errorText } from "./format";
import type { FromWorker, Known, Layout, Lecture, Task, ToWorker } from "./scan.worker";

export type { Layout, Lecture };

/** Toutes les cartes en une réponse compacte : une ligne par carte. */
interface ScanList {
  columns: string[];
  cards: unknown[][];
  sets: Record<string, CatalogCard["set"]>;
}

/** Ce que le scanner ne sait pas : la fiche le complète quand on l'ouvre. */
const UNKNOWN = {
  character: null, category: null, colors: [], types: [], cost: null, power: null, rare: false,
  price_low_eur: null, avg30_eur: null, price_asia_eur: null, trend_30d_percent: null, product_id: null,
};

function unfold({ columns, cards, sets }: ScanList): Map<string, CatalogCard> {
  return new Map(cards.map((row) => {
    const { set_id, ...known } = Object.fromEntries(columns.map((column, i) => [column, row[i]])) as {
      id: string; image: string; code: string; name: string; version: Version; rarity: string | null;
      price_eur: number | null; set_id: string; owned: number; wished: boolean;
    };
    return [known.id, { ...UNKNOWN, ...known, set: sets[set_id] }];
  }));
}

const TIE = 0.04;
/** Parmi les versions de même illustration, la plus probable. Quand la photo ne
 *  tranche pas : la française avant l'anglaise, la normale avant les autres. */
export function likeliest(lecture: Lecture, cards: Map<string, CatalogCard>): string {
  const rank = (id: string) => {
    const card = cards.get(id);
    return (card?.set.language === "fr" ? 0 : 2) + (card?.version === "normale" ? 0 : 1);
  };
  return lecture.cards
    .filter((_, i) => lecture.scores[i] >= lecture.scores[0] - TIE)
    .sort((a, b) => rank(a) - rank(b))[0];
}

export type AddRule = "all" | "missing" | "none";
/** Enregistre des cartes lues ; avec un classeur, chacune dans sa pochette. */
export const saveScan = (
  cards: (string | null)[], add: AddRule, binder?: { id: number; page: number } | null
) =>
  send<{ added: number; placed: number }>("POST", "/api/scan", {
    cards, add, binder_id: binder?.id ?? null, page: binder?.page ?? 1,
  });

type OnPocket = (pocket: number, lecture: Lecture | null) => void;
/** `hit` : une carte au moins est bien là. `more` : la photo mérite un autre essai. */
type ReadResult = { hit: boolean; more: boolean };

const SETTLED_MS = 4000;

/** Le lecteur de cartes : le catalogue, de quoi lire une image et l'ajouter. */
export function useReader() {
  const [cards, setCards] = useState<Map<string, CatalogCard> | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [error, setError] = useState<string | null>(null);
  /** Quantités de la dernière visite, en attendant le serveur. */
  const [stale, setStale] = useState(true);
  const worker = useRef<Worker | null>(null);
  const images = useRef("");
  // Une image à la fois : la suivante n'est prise qu'une fois celle-ci lue.
  const current = useRef<{ id: number; onPocket: OnPocket; done: (result: ReadResult) => void } | null>(null);
  const count = useRef(0);
  // Un ajout après l'autre : deux à la fois créeraient deux lots.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const changes = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const use = useCallback((list: ScanList) => {
    if (!worker.current) return;
    const known = unfold(list);
    setCards(known);
    const wanted: Known[] = Array.from(known.values(), ({ id, image, code }) => ({ id, image: image!, code }));
    // Mêmes cartes que la copie : inutile de tout recharger.
    const now = wanted.map((card) => card.image).join();
    if (now === images.current) return;
    images.current = now;
    worker.current.postMessage({ type: "load", cards: wanted } satisfies ToWorker);
  }, []);

  /** Relit le catalogue et les quantités, une fois les ajouts enregistrés. */
  const refresh = useCallback(async () => {
    clearTimeout(timer.current);
    for (;;) {
      await queue.current;
      const before = changes.current;
      const fresh = await apiFetch<ScanList>("/api/catalog/scan");
      // Un ajout a eu lieu entre-temps : cette réponse l'ignore.
      if (before !== changes.current) continue;
      writeCopy("scan", fresh);
      use(fresh);
      return setStale(false);
    }
  }, [use]);

  useEffect(() => {
    let mounted = true;
    const reader = new Worker(new URL("./scan.worker.ts", import.meta.url));
    worker.current = reader;
    images.current = "";
    reader.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === "ready") setState("ready");
      else if (data.type === "failed") setState("failed");
      else if (data.id === current.current?.id) {
        if (data.type === "pocket") current.current.onPocket(data.pocket, data.lecture);
        else {
          const { done } = current.current;
          current.current = null;
          done(data);
        }
      }
    };
    (async () => {
      const copy = await readCopy<ScanList>("scan");
      if (copy && mounted) use(copy);
      await refresh().catch((err) => {
        if (!mounted || copy) return;
        setState("failed");
        setError(errorText(err));
      });
    })();
    return () => {
      mounted = false;
      reader.terminate();
      worker.current = null;
      // Des ajouts pas encore relus : la copie doit les connaître.
      if (timer.current) refresh().catch(() => {});
    };
  }, [refresh, use]);

  const read = useCallback(
    (task: Task, onPocket: OnPocket) =>
      new Promise<ReadResult>((done) => {
        const id = ++count.current;
        current.current = { id, onPocket, done };
        const message: ToWorker = { type: "read", id, ...task };
        worker.current?.postMessage(message, [task.image.data.buffer as ArrayBuffer]);
      }),
    []
  );

  /** Ajoute ou retire un exemplaire. Le compte change tout de suite ; faux si
   *  le serveur a refusé, le compte est alors remis. */
  const change = useCallback((id: string, delta: 1 | -1): Promise<boolean> => {
    const count = (by: number) => setCards((known) => {
      const card = known?.get(id);
      if (!known || !card) return known;
      const wished = card.wished && by < 0;
      return new Map(known).set(id, { ...card, owned: Math.max(0, card.owned + by), wished });
    });
    changes.current++;
    count(delta);
    const sent = queue.current.then(() => quickAdd(id, delta)).then(() => true, (err) => {
      count(-delta);
      toast(errorText(err));
      return false;
    });
    queue.current = sent;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      refresh().catch(() => {});
    }, SETTLED_MS);
    return sent;
  }, [refresh]);

  return { cards, state, error, stale, read, change, refresh };
}

export type CardReader = ReturnType<typeof useReader>;
