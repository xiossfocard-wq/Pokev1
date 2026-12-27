/**
 * Lecture des cartes hors de l'écran : comparer une photo à cinq mille cartes
 * prend un dixième de seconde ou plus, la caméra ne doit pas saccader.
 */
import { CameraAim, photoPlan } from "./aim";
import {
  CardIndex, describe, FORMAT, guides, LENGTH, pack, PACKED, readFile, readPage, shifted,
  type Pixels, type Reading,
} from "./vision";

/** Une carte du catalogue, vue du scanner. */
export interface Known {
  id: string;
  image: string;
  code: string;
}

/** Disposition des cartes dans l'image (une carte seule : 1 x 1). */
export interface Layout {
  cols: number;
  rows: number;
  /** Part de l'image occupée par le cadre. */
  fill: number;
}

/** Comme `Reading`, mais avec les identifiants des cartes. */
export type Lecture = Omit<Reading, "cards" | "others"> & { cards: string[]; others: string[] };

/** Ce qu'il y a à lire dans une image. */
export interface Task {
  image: Pixels;
  layout: Layout;
  /** Emplacements encore à lire. */
  todo: number[];
  /** Cartes déjà lues sur cette page : [emplacement, identifiant]. */
  known: [number, string][];
  /** Photo : numéro de l'essai au même cadrage. `null` pour la caméra. */
  attempt: number | null;
}

export type ToWorker =
  | { type: "load"; cards: Known[] }
  | ({ type: "read"; id: number } & Task);

export type FromWorker =
  | { type: "ready" }
  | { type: "failed" }
  | { type: "pocket"; id: number; pocket: number; lecture: Lecture | null }
  /** `more` : un autre essai sur la même photo peut encore donner quelque chose. */
  | { type: "done"; id: number; hit: boolean; more: boolean };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage(message: FromWorker): void;
};

let index: CardIndex | null = null;
/** Carte de chaque empreinte, dans l'ordre du catalogue d'empreintes. */
let cards: Known[] = [];
let file: Promise<Uint8Array> | null = null;

const download = async (address: string) => {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`${address} : HTTP ${answer.status}`);
  return answer;
};

async function load(list: Known[]) {
  file ??= download("/scan/empreintes.bin").then(async (answer) => new Uint8Array(await answer.arrayBuffer()));
  const { keys, packed } = readFile(await file);
  const place = new Map(keys.map((key, i) => [key, i]));
  const fresh = new CardIndex(list.length);
  const order: Known[] = [];
  const missing: Known[] = [];
  for (const card of list) {
    const at = place.get(card.image);
    if (at === undefined) {
      missing.push(card);
      continue;
    }
    fresh.add(packed, at * PACKED);
    order.push(card);
  }
  index = fresh;
  cards = order;
  scope.postMessage({ type: "ready" });
  await learn(missing, fresh, order);
}

const WIDTH = 130, HEIGHT = 182;

/** Cartes sorties après la dernière mise à jour du fichier d'empreintes :
 *  leur empreinte se calcule ici, une fois, depuis leur image. */
async function learn(missing: Known[], into: CardIndex, order: Known[]) {
  if (!missing.length) return;
  const saved = await caches.open(`berry-empreintes-${FORMAT}`).catch(() => null);
  const context = new OffscreenCanvas(WIDTH, HEIGHT).getContext("2d", { willReadFrequently: true });
  if (!context) return;

  async function compute(card: Known): Promise<Uint8Array> {
    const known = await saved?.match(`/scan/${card.image}`);
    if (known) return new Uint8Array(await known.arrayBuffer());
    const picture = await createImageBitmap(await (await download(`/cartes/s/${card.image}.webp`)).blob());
    // Coins arrondis transparents : gris neutre, comme dans le fichier.
    context!.fillStyle = "#888";
    context!.fillRect(0, 0, WIDTH, HEIGHT);
    context!.drawImage(picture, 0, 0, WIDTH, HEIGHT);
    const vector = new Float32Array(LENGTH), packed = new Uint8Array(PACKED);
    describe(context!.getImageData(0, 0, WIDTH, HEIGHT), [0, 0, WIDTH, 0, WIDTH, HEIGHT, 0, HEIGHT], vector);
    pack(vector, packed, 0);
    await saved?.put(`/scan/${card.image}`, new Response(packed)).catch(() => {});
    return packed;
  }

  const waiting = [...missing];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let card; (card = waiting.pop()); ) {
      const packed = await compute(card).catch(() => null);
      // Une liste plus récente est arrivée entre-temps : elle a tout repris.
      if (index !== into) return;
      if (!packed) continue;
      into.add(packed);
      order.push(card);
    }
  }));
}

const aim = new CameraAim();

function read({ id, image, layout: { cols, rows, fill }, todo, known, attempt }: Task & { id: number }) {
  const single = cols * rows === 1;
  const { start, more, ...options } = attempt === null ? aim.next(single) : photoPlan(single, attempt);
  let hit = false;
  if (index) {
    const frames = shifted(guides(cols, rows, image.width, image.height, fill), image, start);
    const landmarks = known
      .map(([pocket, card]): [number, number] => [pocket, cards.findIndex((other) => other.id === card)])
      .filter(([, at]) => at >= 0);
    const name = (at: number) => cards[at].id;
    hit = readPage(
      index, image, frames, todo, (at) => cards[at].code,
      (pocket, reading) => scope.postMessage({
        type: "pocket", id, pocket,
        lecture: reading && { ...reading, cards: reading.cards.map(name), others: reading.others.map(name) },
      }),
      { ...options, known: new Map(landmarks) }
    );
  }
  if (attempt === null) aim.saw(hit, start);
  scope.postMessage({ type: "done", id, hit, more: more && !hit });
}

scope.onmessage = ({ data }) => {
  if (data.type === "read") read(data);
  else load(data.cards).catch(() => {
    file = null;
    scope.postMessage({ type: "failed" });
  });
};
