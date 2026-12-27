/**
 * Reconnaissance d'une carte par son illustration, sans serveur.
 *
 * Chaque carte du catalogue est résumée par une empreinte : la moyenne des
 * couleurs sur une grille, puis l'écart de chaque case à ses voisines. Cet
 * écart ne dépend presque pas de l'éclairage, d'un reflet voisin ou de la
 * teinte de la photo. Il suffit de comparer l'empreinte de la photo à celles
 * du catalogue.
 *
 * La carte n'est jamais parfaitement cadrée. On essaie donc plusieurs cadrages
 * autour de celui qui est attendu, puis on ajuste les quatre coins.
 *
 * Aucune dépendance au navigateur : le même code fabrique le catalogue
 * d'empreintes (scripts/empreintes.mjs) et lit la caméra.
 */

/** Une image en mémoire, au format de ImageData (RVBA). */
export interface Pixels {
  data: Uint8ClampedArray | Uint8Array;
  width: number;
  height: number;
}

/** Coins : haut gauche, haut droit, bas droit, bas gauche. */
export type Quad = number[];

export const COLS = 12;
export const ROWS = 17;
export const CARD_RATIO = 63 / 88;

// Les images officielles portent « SAMPLE » en travers du milieu, pas les
// vraies cartes : ces lignes-là ne comptent pas. Restent un bloc en haut et
// un bloc en bas, dont les cases ne se comparent pas entre elles.
const BLOCKS: [number, number][] = [[0, 6], [10, 16]];
const KEPT = BLOCKS.flatMap(([first, last]) =>
  Array.from({ length: last - first + 1 }, (_, i) => first + i)
);
const CELLS = COLS * KEPT.length;
/** Longueur d'une empreinte. */
export const LENGTH = CELLS * 3;

const SAMPLES = 4; // points lus par case, dans chaque sens

// Voisines de chaque case, elle comprise, sans sortir de son bloc.
const NEIGHBOURS: number[][] = KEPT.flatMap((row, line) => {
  const [first, last] = BLOCKS.find(([a, b]) => row >= a && row <= b)!;
  return Array.from({ length: COLS }, (_, col) => {
    const cells: number[] = [];
    for (let y = Math.max(first, row - 1); y <= Math.min(last, row + 1); y++)
      for (let x = Math.max(0, col - 1); x <= Math.min(COLS - 1, col + 1); x++)
        cells.push((line + y - row) * COLS + x);
    return cells;
  });
});

/** Position, dans la carte (de 0 à 1), de chaque point lu. */
const POINTS = (() => {
  const points = new Float32Array(CELLS * SAMPLES * SAMPLES * 2);
  let at = 0;
  for (const row of KEPT)
    for (let col = 0; col < COLS; col++)
      for (let i = 0; i < SAMPLES; i++)
        for (let j = 0; j < SAMPLES; j++) {
          points[at++] = (col + (j + 0.5) / SAMPLES) / COLS;
          points[at++] = (row + (i + 0.5) / SAMPLES) / ROWS;
        }
  return points;
})();

const mean = new Float32Array(CELLS * 3);
const raw = new Float32Array(CELLS * 3);
const spread = new Float32Array(CELLS);

/** Empreinte de la carte dont les coins sont `quad`, écrite dans `out` (norme 1). */
export function describe(image: Pixels, quad: Quad, out: Float32Array): void {
  const { data, width, height } = image;
  // Transformation du carré unité vers les quatre coins (perspective comprise).
  const [x0, y0, x1, y1, x2, y2, x3, y3] = quad;
  const ax = x1 - x2, bx = x3 - x2, cx = x0 - x1 + x2 - x3;
  const ay = y1 - y2, by = y3 - y2, cy = y0 - y1 + y2 - y3;
  const det = ax * by - bx * ay || 1e-9;
  const g = (cx * by - bx * cy) / det, h = (ax * cy - cx * ay) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3;

  const perCell = SAMPLES * SAMPLES;
  let at = 0;
  for (let cell = 0; cell < CELLS; cell++) {
    let red = 0, green = 0, blue = 0;
    for (let k = 0; k < perCell; k++) {
      const u = POINTS[at++], v = POINTS[at++];
      const w = g * u + h * v + 1;
      let x = ((a * u + b * v + x0) / w + 0.5) | 0;
      let y = ((d * u + e * v + y0) / w + 0.5) | 0;
      x = x < 0 ? 0 : x >= width ? width - 1 : x;
      y = y < 0 ? 0 : y >= height ? height - 1 : y;
      const o = (y * width + x) * 4;
      red += data[o];
      green += data[o + 1];
      blue += data[o + 2];
    }
    raw[cell * 3] = red / perCell;
    raw[cell * 3 + 1] = green / perCell;
    raw[cell * 3 + 2] = blue / perCell;
  }

  let typical = 0;
  for (let cell = 0; cell < CELLS; cell++) {
    const near = NEIGHBOURS[cell], count = near.length;
    let r = 0, v = 0, bl = 0, squares = 0;
    for (let i = 0; i < count; i++) {
      const o = near[i] * 3, p = raw[o], q = raw[o + 1], s = raw[o + 2];
      r += p; v += q; bl += s;
      squares += p * p + q * q + s * s;
    }
    r /= count; v /= count; bl /= count;
    mean[cell * 3] = r;
    mean[cell * 3 + 1] = v;
    mean[cell * 3 + 2] = bl;
    spread[cell] = Math.sqrt(Math.max(0, squares / count - r * r - v * v - bl * bl) / 3);
    typical += spread[cell];
  }
  // Une zone unie n'a pas de contraste à montrer : on n'amplifie pas son bruit.
  const floor = (0.5 * typical) / CELLS + 1e-3;
  let norm = 0;
  for (let cell = 0; cell < CELLS; cell++) {
    const scale = 1 / (spread[cell] + floor);
    for (let c = cell * 3; c < cell * 3 + 3; c++) {
      const value = (raw[c] - mean[c]) * scale;
      out[c] = value;
      norm += value * value;
    }
  }
  norm = 1 / (Math.sqrt(norm) || 1);
  for (let i = 0; i < LENGTH; i++) out[i] *= norm;
}

/* ------------------------------------------------------------------ */
/* Catalogue d'empreintes                                              */
/* ------------------------------------------------------------------ */

/** À augmenter si le calcul d'une empreinte change : tout est alors à refaire. */
export const FORMAT = 1;

// Deux bits par valeur suffisent : le signe, et « petit » ou « grand ». Le
// catalogue entier tient ainsi dans 700 Ko, sans reconnaître moins bien.
const LARGE = 0.035;
export const PACKED = LENGTH / 4; // octets par carte

export function pack(vector: Float32Array, out: Uint8Array, at: number): void {
  for (let i = 0; i < LENGTH; i++) {
    const value = vector[i];
    const bits = (value > 0 ? 1 : 0) | (Math.abs(value) > LARGE ? 2 : 0);
    out[at + (i >> 2)] |= bits << ((i & 3) * 2);
  }
}

/**
 * Fichier d'empreintes : une ligne de JSON, { format, keys }, puis les
 * empreintes à la suite, dans le même ordre. Une clé est le nom de l'image
 * (« fr/OP09-119_p2 »).
 */
export function writeFile(keys: string[], packed: Uint8Array): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify({ format: FORMAT, keys }) + "\n");
  const file = new Uint8Array(head.length + packed.length);
  file.set(head);
  file.set(packed, head.length);
  return file;
}

export function readFile(file: Uint8Array): { keys: string[]; packed: Uint8Array } {
  const end = file.indexOf(10);
  const { format, keys } = JSON.parse(new TextDecoder().decode(file.subarray(0, end)));
  const packed = file.subarray(end + 1);
  if (format !== FORMAT || packed.length !== keys.length * PACKED) return { keys: [], packed: new Uint8Array() };
  return { keys, packed };
}

const WORDS = Math.ceil(LENGTH / 32);
const ONES = new Uint8Array(65536);
for (let i = 1; i < 65536; i++) ONES[i] = ONES[i >> 1] + (i & 1);

function signs(vector: Float32Array, out: Uint32Array): void {
  for (let word = 0; word < WORDS; word++) {
    let bits = 0;
    const from = word * 32, to = Math.min(LENGTH, from + 32);
    for (let i = from; i < to; i++) if (vector[i] > 0) bits |= 1 << (i - from);
    out[word] = bits;
  }
}

/** Garde dans `nearest`, pour chaque carte, le plus petit nombre de signes
 *  différents. Boucle à part : c'est elle qui fait la durée d'une lecture. */
function closest(all: Uint32Array, word: Uint32Array, nearest: Uint16Array): void {
  for (let card = 0, o = 0; card < nearest.length; card++) {
    let different = 0;
    for (let k = 0; k < WORDS; k++, o++) {
      const bits = word[k] ^ all[o];
      different += ONES[bits & 65535] + ONES[bits >>> 16];
    }
    if (different < nearest[card]) nearest[card] = different;
  }
}

export interface Match {
  /** Rang de la carte dans le catalogue d'empreintes. */
  card: number;
  /** Ressemblance, de 0 (rien à voir) à 1 (identique). */
  score: number;
  /** Coins retrouvés dans l'image. */
  quad: Quad;
}

/** Cadrages essayés autour du cadre attendu, en fractions de la largeur. */
interface Search {
  dx: number[];
  dy: number[];
  scale: number[];
  angle: number[];
}

export const NEAR: Search = {
  dx: [-0.06, 0, 0.06],
  dy: [-0.1, -0.05, 0, 0.05, 0.1],
  scale: [0.88, 0.97, 1.07],
  angle: [-0.08, 0, 0.08],
};

/** Le cadre `guide`, décalé, agrandi et tourné (perspective conservée). */
export function moved(guide: Quad, dx: number, dy: number, scale: number, angle: number): Quad {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = guide;
  const cos = Math.cos(angle) * scale, sin = Math.sin(angle) * scale;
  const out: Quad = [];
  // En unités de largeur de carte, centrées.
  const tall = 1 / CARD_RATIO / 2;
  for (const [cx, cy] of [[-0.5, -tall], [0.5, -tall], [0.5, tall], [-0.5, tall]]) {
    const u = cx * cos - cy * sin + dx + 0.5;
    const v = (cx * sin + cy * cos + dy) * CARD_RATIO + 0.5;
    // Interpolation entre les quatre coins : largement assez juste pour un départ.
    out.push(
      (x0 * (1 - u) + x1 * u) * (1 - v) + (x3 * (1 - u) + x2 * u) * v,
      (y0 * (1 - u) + y1 * u) * (1 - v) + (y3 * (1 - u) + y2 * u) * v
    );
  }
  return out;
}

/** Tous les cadrages de `search` autour de `guide`. */
function around(guide: Quad, search: Search): Quad[] {
  return search.scale.flatMap((scale) => search.angle.flatMap((angle) =>
    search.dx.flatMap((dx) => search.dy.map((dy) => moved(guide, dx, dy, scale, angle)))
  ));
}

const SHORTLIST = 60; // cartes gardées après le premier tri
const REFINED = 6; // cartes dont on ajuste les coins

export class CardIndex {
  count = 0;
  private capacity: number;
  private signs: Uint32Array;
  private values: Int8Array;
  private norms: Float32Array;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.signs = new Uint32Array(capacity * WORDS);
    this.values = new Int8Array(capacity * LENGTH);
    this.norms = new Float32Array(capacity);
  }

  /** Ajoute une empreinte rangée par `pack` et rend son rang. */
  add(packed: Uint8Array, at = 0): number {
    if (this.count === this.capacity) throw new Error("Catalogue d'empreintes plein.");
    const card = this.count++;
    let squares = 0;
    for (let i = 0; i < LENGTH; i++) {
      const bits = (packed[at + (i >> 2)] >> ((i & 3) * 2)) & 3;
      const value = (bits & 2 ? 3 : 1) * (bits & 1 ? 1 : -1);
      this.values[card * LENGTH + i] = value;
      squares += value * value;
      if (bits & 1) this.signs[card * WORDS + (i >> 5)] |= 1 << (i & 31);
    }
    this.norms[card] = 1 / Math.sqrt(squares);
    return card;
  }

  /** Ressemblance entre une carte du catalogue et une empreinte. */
  score(card: number, vector: Float32Array): number {
    const { values } = this;
    let total = 0;
    for (let i = 0, o = card * LENGTH; i < LENGTH; i++, o++) total += values[o] * vector[i];
    return total * this.norms[card];
  }

  /** Ressemblance entre deux cartes du catalogue. */
  likeness(a: number, b: number): number {
    const { values } = this;
    let total = 0;
    for (let i = 0, p = a * LENGTH, q = b * LENGTH; i < LENGTH; i++) total += values[p + i] * values[q + i];
    return total * this.norms[a] * this.norms[b];
  }

  /**
   * Cherche la carte placée à peu près dans `guide`. Rend les plus
   * ressemblantes, la meilleure d'abord.
   */
  find(image: Pixels, guide: Quad, search: Search = NEAR): Match[] {
    const { count } = this;
    if (!count) return [];
    const quads = around(guide, search);

    // 1. Tri rapide : nombre de signes différents, sur tout le catalogue.
    const vectors = quads.map((quad) => {
      const vector = new Float32Array(LENGTH);
      describe(image, quad, vector);
      return vector;
    });
    const nearest = new Uint16Array(count).fill(65535);
    const word = new Uint32Array(WORDS);
    for (const vector of vectors) {
      signs(vector, word);
      closest(this.signs, word, nearest);
    }

    // 2. Comparaison complète des mieux placées, sur tous les cadrages.
    const matches = smallest(nearest, SHORTLIST).map((card): Match => {
      let score = -1, best = 0;
      vectors.forEach((vector, i) => {
        const value = this.score(card, vector);
        if (value > score) { score = value; best = i; }
      });
      return { card, score, quad: quads[best] };
    });
    matches.sort((a, b) => b.score - a.score);

    // 3. Coins ajustés pour les toutes premières. Le cadrage trouvé sert
    //    aussi à recomparer les autres : c'est la même photo.
    const vector = new Float32Array(LENGTH);
    for (const match of matches.slice(0, REFINED)) {
      this.refine(image, match);
      describe(image, match.quad, vector);
      for (const other of matches) {
        const score = this.score(other.card, vector);
        if (score > other.score) { other.score = score; other.quad = match.quad; }
      }
    }
    return matches.sort((a, b) => b.score - a.score);
  }

  /** Retrouve dans l'image une carte déjà reconnue : elle seule est comparée. */
  locate(image: Pixels, guide: Quad, card: number): Match {
    const vector = new Float32Array(LENGTH);
    const best: Match = { card, score: -1, quad: guide };
    for (const quad of around(guide, NEAR)) {
      describe(image, quad, vector);
      const score = this.score(card, vector);
      if (score > best.score) { best.score = score; best.quad = quad; }
    }
    this.refine(image, best);
    return best;
  }

  /** Déplace les coins tant que la ressemblance augmente. */
  refine(image: Pixels, match: Match): void {
    const vector = new Float32Array(LENGTH);
    const width = Math.hypot(match.quad[2] - match.quad[0], match.quad[3] - match.quad[1]);
    for (const step of [0.03, 0.015, 0.008]) {
      for (const move of MOVES) {
        for (const way of [step * width, -step * width]) {
          let gained = false;
          for (;;) {
            const quad = match.quad.map((value, i) => value + move[i] * way);
            describe(image, quad, vector);
            const score = this.score(match.card, vector);
            if (score <= match.score + 1e-4) break;
            match.quad = quad;
            match.score = score;
            gained = true;
          }
          if (gained) break;
        }
      }
    }
  }
}

// Déplacer, agrandir, tourner, puis bouger chaque coin.
const MOVES: number[][] = [
  [1, 0, 1, 0, 1, 0, 1, 0],
  [0, 1, 0, 1, 0, 1, 0, 1],
  [-0.5, -0.7, 0.5, -0.7, 0.5, 0.7, -0.5, 0.7],
  [0.7, -0.5, 0.7, 0.5, -0.7, 0.5, -0.7, -0.5],
  ...Array.from({ length: 8 }, (_, i) => Array.from({ length: 8 }, (_, j) => (i === j ? 1 : 0))),
];

/** Rangs des `wanted` plus petites valeurs (à égalité près). */
function smallest(values: Uint16Array, wanted: number): number[] {
  const histogram = new Uint32Array(LENGTH + 1);
  for (let i = 0; i < values.length; i++) histogram[values[i]]++;
  let limit = 0;
  for (let total = 0; limit <= LENGTH; limit++) {
    total += histogram[limit];
    if (total >= wanted) break;
  }
  const out: number[] = [];
  for (let i = 0; i < values.length && out.length < wanted * 2; i++) if (values[i] <= limit) out.push(i);
  return out;
}

/* ------------------------------------------------------------------ */
/* Page de classeur                                                    */
/* ------------------------------------------------------------------ */

/** Pas d'une page de classeur, en largeurs de carte (pochette de 68 x 93 mm). */
const PITCH_X = 68 / 63;
const PITCH_Y = 93 / 63;

/**
 * Cadres attendus pour `cols` x `rows` cartes, centrés dans une image. Une
 * carte seule est le cas 1 x 1. `fill` : part de l'image occupée.
 */
export function guides(cols: number, rows: number, width: number, height: number, fill: number): Quad[] {
  const tall = 1 / CARD_RATIO;
  const totalX = (cols - 1) * PITCH_X + 1, totalY = (rows - 1) * PITCH_Y + tall;
  const card = Math.min((width * fill) / totalX, (height * fill) / totalY);
  const left = (width - totalX * card) / 2, top = (height - totalY * card) / 2;
  return Array.from({ length: cols * rows }, (_, i) => {
    const x = left + (i % cols) * PITCH_X * card, y = top + Math.floor(i / cols) * PITCH_Y * card;
    return [x, y, x + card, y, x + card, y + tall * card, x, y + tall * card];
  });
}

/** Point de départ d'une lecture : grossissement du cadre attendu, puis
 *  décalage en largeurs de carte. */
export type Start = readonly [scale: number, dx: number, dy: number];

/** Les cadres d'une image, agrandis et décalés tous ensemble. */
export function shifted(frames: Quad[], { width, height }: Pixels, [scale, dx, dy]: Start): Quad[] {
  const card = frames[0][2] - frames[0][0];
  return frames.map((quad) => quad.map((value, i) =>
    i % 2 ? height / 2 + (value - height / 2) * scale + dy * card : width / 2 + (value - width / 2) * scale + dx * card
  ));
}

/**
 * Transformation (perspective comprise) qui envoie au mieux `from` sur `to`.
 * Une seule carte connue ne dit presque rien de la perspective de la page
 * entière : dans le doute, on reste près d'un simple décalage.
 */
export function fit(from: Quad[], to: Quad[], caution = 0): (quad: Quad) => Quad {
  // Moindres carrés : 8 inconnues, deux équations par coin.
  const a = Array.from({ length: 8 }, () => new Float64Array(9));
  const equation = (row: number[], value: number) => {
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) a[i][j] += row[i] * row[j];
      a[i][8] += row[i] * value;
    }
  };
  // Coordonnées ramenées autour de 1 : le calcul reste précis.
  const unit = Math.max(1, ...from.flat(), ...to.flat());
  from.forEach((quad, k) => {
    for (let i = 0; i < 8; i += 2) {
      const x = quad[i] / unit, y = quad[i + 1] / unit, u = to[k][i] / unit, v = to[k][i + 1] / unit;
      equation([x, y, 1, 0, 0, 0, -x * u, -y * u], u);
      equation([0, 0, 0, x, y, 1, -x * v, -y * v], v);
    }
  });
  [1, 0, 0, 0, 1, 0, 0, 0].forEach((still, i) => {
    const weight = i === 2 || i === 5 ? 1e-9 : caution + 1e-9;
    a[i][i] += weight;
    a[i][8] += weight * still;
  });
  for (let i = 0; i < 8; i++) {
    let pivot = i;
    for (let j = i + 1; j < 8; j++) if (Math.abs(a[j][i]) > Math.abs(a[pivot][i])) pivot = j;
    [a[i], a[pivot]] = [a[pivot], a[i]];
    for (let j = 0; j < 8; j++) {
      if (j === i) continue;
      const ratio = a[j][i] / a[i][i];
      for (let k = i; k < 9; k++) a[j][k] -= ratio * a[i][k];
    }
  }
  const h = a.map((row, i) => row[8] / row[i]);
  return (quad) => {
    const out: Quad = [];
    for (let i = 0; i < 8; i += 2) {
      const x = quad[i] / unit, y = quad[i + 1] / unit, w = h[6] * x + h[7] * y + 1;
      out.push(((h[0] * x + h[1] * y + h[2]) / w) * unit, ((h[3] * x + h[4] * y + h[5]) / w) * unit);
    }
    return out;
  };
}

/* ------------------------------------------------------------------ */
/* Décision                                                            */
/* ------------------------------------------------------------------ */

/** Au-dessus, deux cartes de même code ont la même illustration ou presque. */
const ALIKE = 0.76;
// Réglés sur des photos simulées, de faciles à très difficiles : au-dessus de
// ces deux seuils, une erreur sur huit cents cartes. Un fond quelconque passe
// parfois pour une carte (1 sur 150) : l'écran demande deux lectures d'accord.
const SURE_SCORE = 0.65;
const SURE_LEAD = 0.07;
/** Hors du cadre attendu, on essaie beaucoup de cadrages : il faut plus de preuves. */
export const STRICT_SCORE = 0.7;

export interface Reading {
  /** Cartes possibles, la plus probable d'abord : même illustration, ou presque. */
  cards: number[];
  /** Ressemblance de chacune, dans le même ordre. */
  scores: number[];
  score: number;
  /** Avance sur la première carte d'illustration différente. */
  lead: number;
  sure: boolean;
  quad: Quad;
  /** Les autres pistes, à proposer si la lecture est fausse. */
  others: number[];
}

/** Interprète le résultat d'une recherche. `code` rend le code imprimé. */
export function read(
  index: CardIndex, matches: Match[], code: (card: number) => string, enough = SURE_SCORE
): Reading | null {
  const top = matches[0];
  if (!top) return null;
  const alike = (match: Match) =>
    code(match.card) === code(top.card) && index.likeness(match.card, top.card) >= ALIKE;
  const same = matches.filter(alike), others = matches.filter((match) => !alike(match));
  const lead = top.score - (others[0]?.score ?? 0);
  return {
    cards: same.map((match) => match.card),
    scores: same.map((match) => match.score),
    score: top.score,
    lead,
    sure: top.score >= enough && lead >= SURE_LEAD,
    quad: top.quad,
    others: others.slice(0, 8).map((match) => match.card),
  };
}

const CAUTION = 0.01;
const TIGHT: Search = { dx: [-0.04, 0, 0.04], dy: [-0.05, 0, 0.05], scale: [0.96, 1.03], angle: [-0.03, 0.03] };

export interface PageOptions {
  /** Cartes déjà lues, par pochette : elles servent de repères. */
  known?: Map<number, number>;
  /** Première pochette essayée, en partant du milieu de la page. */
  from?: number;
  /** Pochettes sans carte avant d'abandonner, si aucune n'a rien donné. */
  patience?: number;
  /** Ressemblance exigée pour se dire sûr. */
  enough?: number;
}

const LANDMARKS = 3;

/**
 * Lit les cartes d'une page. `todo` : pochettes à chercher. Chaque lecture
 * est rendue à `onReading` dès qu'elle est connue. Les cartes reconnues
 * donnent la position exacte de la page, donc celle des pochettes difficiles.
 * Rend vrai si au moins une carte, nouvelle ou déjà lue, est bien là.
 */
export function readPage(
  index: CardIndex, image: Pixels, frames: Quad[], todo: number[], code: (card: number) => string,
  onReading: (pocket: number, reading: Reading | null) => void,
  { known = new Map(), from = 0, patience = Infinity, enough }: PageOptions = {}
): boolean {
  const middle = (frames.length - 1) / 2;
  const inwards = (pockets: number[]) => [...pockets].sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  const found = new Map<number, Quad>();
  const place = (pocket: number) => {
    const pockets = Array.from(found.keys());
    if (!pockets.length) return frames[pocket];
    return fit(pockets.map((p) => frames[p]), pockets.map((p) => found.get(p)!), CAUTION)(frames[pocket]);
  };
  for (const pocket of inwards(Array.from(known.keys())).slice(0, LANDMARKS)) {
    const { score, quad } = index.locate(image, place(pocket), known.get(pocket)!);
    if (score >= SURE_SCORE) found.set(pocket, quad);
  }

  const order = inwards(todo);
  order.push(...order.splice(0, from % (order.length || 1)));
  const weak: number[] = [];
  for (const pocket of order) {
    if (!found.size && weak.length >= patience) break;
    const reading = read(index, index.find(image, place(pocket), NEAR), code, enough);
    if (reading?.sure) found.set(pocket, reading.quad);
    else if (frames.length > 1) weak.push(pocket);
    onReading(pocket, reading);
  }
  if (!found.size) return false;
  for (const pocket of weak) {
    const reading = read(index, index.find(image, place(pocket), TIGHT), code, enough);
    if (reading?.sure) onReading(pocket, reading);
  }
  return true;
}
