import { useSyncExternalStore } from "react";
import { toast } from "@/components/Toaster";
import { ApiError, apiFetch } from "./api";
import type { CatalogCard, NewItem } from "./collection";

/**
 * Cartes cochées et coups de cœur, gardés sur l'appareil jusqu'à ce que le
 * serveur confirme les avoir enregistrés.
 *
 * L'hébergement gratuit s'endort : sa première réponse peut prendre une
 * minute, et une demande est perdue si l'app se ferme avant. Chaque appui est
 * donc écrit ici d'abord, puis renvoyé autant de fois qu'il le faut. Son
 * identifiant évite au serveur de le compter deux fois.
 */
export interface Mark {
  id: string;
  card_id: string;
  action: "add" | "remove" | "wish" | "unwish";
  /** Détails d'un ajout fait depuis la fiche. */
  item?: NewItem;
  max_price_eur?: number | null;
}
interface DoneMark extends Mark { done: number }

const PENDING = "berry.outbox";
const DONE = "berry.outbox.done";
const EVENT = "berry:outbox";
const BATCH = 50;
/** Gardés pour corriger les copies locales plus anciennes qu'eux. */
const MAX_DONE = 1000;
const TIMEOUT_MS = 100_000;
/** Taille au-delà de laquelle le navigateur refuse `keepalive`. */
const KEEPALIVE_MAX = 50_000;
/** Silence après lequel une rafale d'appuis est considérée finie. */
const QUIET_MS = 800;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Quand le stockage du navigateur est bloqué, la liste vit en mémoire. */
const memory = new Map<string, unknown[]>();

function read<T>(key: string): T[] {
  if (memory.has(key)) return memory.get(key) as T[];
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function write(key: string, list: unknown[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
    memory.delete(key);
  } catch {
    memory.set(key, list);
  }
}

let sending = false;
let failures = 0;
let size = BATCH;
/** Change à chaque appui et à chaque confirmation. */
let version = 0;
let touched = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let waiting: { id: string; done: (saved: boolean) => void }[] = [];
const announce = () => window.dispatchEvent(new Event(EVENT));

const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

/**
 * Garde un changement puis l'envoie. La promesse rend vrai une fois
 * enregistré, faux si le premier envoi a échoué : il reste alors gardé.
 */
export function save(mark: Omit<Mark, "id">): Promise<boolean> {
  const id = newId();
  write(PENDING, [...read<Mark>(PENDING), { id, ...mark }]);
  version++;
  touched = Date.now();
  const saved = new Promise<boolean>((done) => waiting.push({ id, done }));
  announce();
  flush();
  return saved;
}

function settle(ids: Set<string>, saved: boolean) {
  waiting.filter(({ id }) => ids.has(id)).forEach(({ done }) => done(saved));
  waiting = waiting.filter(({ id }) => !ids.has(id));
}

/** Envoie ce qui attend. Sans effet si un envoi est déjà en cours. */
export async function flush(): Promise<void> {
  const batch = read<Mark>(PENDING).slice(0, size);
  if (sending || batch.length === 0) return;
  clearTimeout(retry);
  sending = true;
  announce();
  const ids = new Set(batch.map((mark) => mark.id));
  let again: number | null = 0;
  try {
    const body = JSON.stringify({ marks: batch });
    const { unknown } = await apiFetch<{ unknown: string[] }>("/api/marks", {
      method: "POST", body, keepalive: body.length < KEEPALIVE_MAX, signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    failures = 0;
    size = BATCH;
    finish(batch, ids, unknown);
  } catch (err) {
    const status = err instanceof ApiError ? err.status : 0;
    if (status === 400 || status === 422) {
      // Un changement illisible ne doit pas retenir les autres.
      if (batch.length === 1) finish(batch, ids, [batch[0].card_id]);
      else size = 1;
    } else {
      failures++;
      settle(ids, false);
      // Code d'accès demandé : réessayer seul userait les essais permis.
      again = status === 401 ? null : Math.min(60_000, 3000 * 2 ** (failures - 1));
    }
  } finally {
    sending = false;
    announce();
  }
  if (again === 0) flush();
  else if (again !== null) retry = setTimeout(flush, again);
}

function finish(batch: Mark[], ids: Set<string>, unknown: string[]) {
  const done = Date.now();
  // Relu maintenant : d'autres appuis sont arrivés pendant l'envoi.
  write(DONE, [
    ...read<DoneMark>(DONE),
    ...batch.filter((mark) => !unknown.includes(mark.card_id)).map((mark) => ({ ...mark, done })),
  ].slice(-MAX_DONE));
  write(PENDING, read<Mark>(PENDING).filter((mark) => !ids.has(mark.id)));
  version++;
  settle(ids, true);
  if (unknown.length > 0) toast("Une carte n'a pas pu être enregistrée : elle n'est plus au catalogue");
}

/** À l'ouverture de l'app, au retour du réseau et au retour dans l'app. */
export function startOutbox(): () => void {
  const wake = () => {
    if (document.visibilityState === "visible") flush();
  };
  flush();
  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", wake);
  return () => {
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", wake);
  };
}

/** Lecture qui ne croise aucun changement : l'afficher ferait reculer l'écran. */
export async function settledRead<T>(fetcher: () => Promise<T>): Promise<{ fresh: T; at: number }> {
  for (;;) {
    while (sending || Date.now() - touched < QUIET_MS) await pause(100);
    const before = version;
    const at = Date.now();
    const fresh = await fetcher();
    if (before === version) return { fresh, at };
  }
}

/** Changements qu'une réponse lue à l'instant `at` ne connaît pas encore. */
export const unseenSince = (at: number): Mark[] =>
  [...read<DoneMark>(DONE).filter((mark) => mark.done > at), ...read<Mark>(PENDING)];

type State = Pick<CatalogCard, "owned" | "wished">;
export function applyMark<T extends State>(card: T, { action, item }: Pick<Mark, "action" | "item">): T {
  if (action === "add") return { ...card, owned: card.owned + (item?.quantity ?? 1), wished: false };
  if (action === "remove") return { ...card, owned: Math.max(0, card.owned - 1) };
  return { ...card, wished: action === "wish" };
}

export function applyMarks<T extends State & { id: string }>(cards: T[], marks: Mark[]): T[] {
  if (marks.length === 0) return cards;
  const byCard = new Map<string, Mark[]>();
  for (const mark of marks) byCard.set(mark.card_id, [...(byCard.get(mark.card_id) ?? []), mark]);
  return cards.map((card) => (byCard.get(card.id) ?? []).reduce<T>(applyMark, card));
}

/** Prévient une fois que tout est enregistré et la rafale finie. */
export function onSaved(callback: () => void): () => void {
  let seen = version;
  let timer: ReturnType<typeof setTimeout>;
  const check = () => {
    if (sending || version === seen || read(PENDING).length > 0) return;
    seen = version;
    clearTimeout(timer);
    timer = setTimeout(callback, QUIET_MS);
  };
  window.addEventListener(EVENT, check);
  return () => {
    clearTimeout(timer);
    window.removeEventListener(EVENT, check);
  };
}

const subscribe = (callback: () => void) => {
  window.addEventListener(EVENT, callback);
  return () => window.removeEventListener(EVENT, callback);
};
/** Nombre de changements en attente, et si le dernier envoi a échoué. */
export function useOutbox() {
  const [count, failed] = useSyncExternalStore(
    subscribe, () => `${read(PENDING).length}|${failures}`, () => "0|0"
  ).split("|").map(Number);
  return { count, failed: failed > 0 };
}
