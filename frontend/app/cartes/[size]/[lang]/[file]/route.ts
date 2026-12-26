import sharp from "sharp";

/**
 * Images des cartes, réduites depuis le site officiel.
 *
 * Le site officiel interdit l'affichage direct depuis une autre page, et ses
 * images pèsent 100 à 250 Ko pièce : une grille de soixante cartes en ferait
 * plus de dix mégaoctets. Une fois réduite, l'image reste un an dans le
 * cache de l'hébergeur : le site officiel n'est sollicité qu'une fois.
 */
const WIDTHS: Record<string, number> = { s: 260, l: 600 };
const SOURCES: Record<string, { base: string; extension: string }> = {
  fr: { base: "https://fr.onepiece-cardgame.com/images/cardlist/card/", extension: "webp" },
  en: { base: "https://en.onepiece-cardgame.com/images/cardlist/card/", extension: "png" },
};
// Liste fermée : ce relais ne doit pouvoir servir que des cartes.
const FILE = /^([A-Z]{1,4}\d{0,2}-\d{3}(?:_[pr]\d{1,2})?)\.webp$/;

const DAY = 86_400;

function refuse(status: number, seconds: number) {
  return new Response(null, { status, headers: { "Cache-Control": `public, max-age=${seconds}, s-maxage=${seconds}` } });
}

const download = (address: string) =>
  fetch(address, { cache: "no-store", signal: AbortSignal.timeout(4000) });

export async function GET(_: Request, { params }: { params: { size: string; lang: string; file: string } }) {
  const width = Object.hasOwn(WIDTHS, params.size) ? WIDTHS[params.size] : undefined;
  const source = Object.hasOwn(SOURCES, params.lang) ? SOURCES[params.lang] : undefined;
  const card = FILE.exec(params.file)?.[1];
  if (!width || !source || !card) return refuse(404, DAY);

  try {
    const address = `${source.base}${card}.${source.extension}`;
    // Une seconde chance : sur une grille entière, une requête se perd parfois.
    const upstream = await download(address).catch(() => download(address));
    if (upstream.status === 404) return refuse(404, DAY);
    if (!upstream.ok) return refuse(502, 60);
    const image = await sharp(Buffer.from(await upstream.arrayBuffer()))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    return new Response(new Uint8Array(image), {
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": `public, max-age=${30 * DAY}, s-maxage=${365 * DAY}, immutable`,
      },
    });
  } catch {
    return refuse(502, 60);
  }
}
