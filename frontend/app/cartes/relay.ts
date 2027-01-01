import sharp, { type Sharp } from "sharp";

/**
 * Images du site officiel, réduites.
 *
 * Le site officiel interdit l'affichage direct depuis une autre page, et ses
 * images pèsent 100 à 250 Ko pièce : une grille de soixante cartes en ferait
 * plus de dix mégaoctets. Une fois réduite, l'image reste un an dans le
 * cache de l'hébergeur : le site officiel n'est sollicité qu'une fois.
 */
export const DAY = 86_400;

export function refuse(status: number, seconds: number) {
  return new Response(null, { status, headers: { "Cache-Control": `public, max-age=${seconds}, s-maxage=${seconds}` } });
}

/** Avec une seconde chance : sur une grille entière, une requête se perd parfois. */
export function download(address: string, keep: RequestInit = { cache: "no-store" }) {
  const attempt = () => fetch(address, { ...keep, signal: AbortSignal.timeout(4000) });
  return attempt().catch(attempt);
}

export async function relay(address: string, reduce: (image: Sharp) => Sharp) {
  const upstream = await download(address);
  if (upstream.status === 404) return refuse(404, DAY);
  if (!upstream.ok) return refuse(502, 60);
  const image = await reduce(sharp(Buffer.from(await upstream.arrayBuffer()))).webp({ quality: 78 }).toBuffer();
  return new Response(new Uint8Array(image), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": `public, max-age=${30 * DAY}, s-maxage=${365 * DAY}, immutable`,
    },
  });
}
