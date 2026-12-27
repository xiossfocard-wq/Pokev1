/**
 * Où chercher les cartes dans l'image. Personne ne tient sa carte, ou sa
 * page, juste à la taille du cadre : tant que rien n'est lu, on essaie aussi
 * plus petit, plus grand ou décalé. Un point de départ par image de la
 * caméra ; sur une photo, tous à la suite.
 */
import { STRICT_SCORE, type PageOptions, type Start } from "./vision";

const CENTRE: Start = [1, 0, 0];
const CAMERA_CARD: Start[] = [
  CENTRE, [0.8, 0, 0], [1.22, 0, 0], [1, -0.15, 0], [1, 0.15, 0], [1, 0, -0.2], [1, 0, 0.2], [0.66, 0, 0],
];
const CAMERA_PAGE: Start[] = [
  CENTRE, [1, 0, 0.22], [1, 0, -0.22], [1, 0.18, 0], [1, -0.18, 0], [0.76, 0, 0],
];

const CROSS = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
const CORNERS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const far = ([scale, dx, dy]: Start) => Math.abs(Math.log(scale)) + Math.abs(dx) + Math.abs(dy);
/** Plus la carte est petite, plus elle peut être loin du centre. */
const cross = (scale: number, dx: number, dy: number, reach = 1): Start[] =>
  CROSS.map(([x, y]): Start => [scale, x * dx * reach, y * dy * reach]);

const PHOTO_CARD = [1, 1.2, 0.83, 0.69, 0.57, 0.48]
  .flatMap((scale) => cross(scale, 0.16, 0.22, Math.max(1, 0.8 / scale)))
  .sort((a, b) => far(a) - far(b));
const PHOTO_PAGE = [
  ...[1, 0.76, 1.2].flatMap((scale) => cross(scale, 0.18, 0.22)),
  ...CORNERS.map(([x, y]): Start => [1, x * 0.18, y * 0.22]),
].sort((a, b) => far(a) - far(b));

export interface Plan extends PageOptions {
  start: Start;
  /** Photo : il restera d'autres points de départ à essayer. */
  more: boolean;
}

const enough = ([scale, dx, dy]: Start) => (scale === 1 && !dx && !dy ? undefined : STRICT_SCORE);

/** Une photo, essai après essai. */
export function photoPlan(single: boolean, attempt: number): Plan {
  const starts = single ? PHOTO_CARD : PHOTO_PAGE;
  const start = starts[attempt];
  return { start, enough: enough(start), patience: attempt ? 3 : Infinity, more: attempt + 1 < starts.length };
}

/** La caméra, image après image. */
export class CameraAim {
  /** Images de suite sans rien lire. */
  private blank = 0;
  /** Dernier point de départ qui a marché. */
  private good = CENTRE;

  next(single: boolean): Plan {
    const starts = single ? CAMERA_CARD : CAMERA_PAGE, patience = 2;
    if (!starts.includes(this.good)) this.good = CENTRE;
    // Une image sur deux au dernier endroit qui a marché : on y revient vite.
    const others = starts.filter((start) => start !== this.good);
    const turn = this.blank >> 1;
    const start = this.blank % 2 ? others[turn % others.length] : this.good;
    return { start, enough: enough(start), from: turn * patience, patience, more: false };
  }

  saw(hit: boolean, start: Start): void {
    if (hit) this.good = start;
    this.blank = hit ? 0 : this.blank + 1;
  }
}
