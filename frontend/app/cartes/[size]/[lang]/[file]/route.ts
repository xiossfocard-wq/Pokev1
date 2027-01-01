import { DAY, refuse, relay } from "../../../relay";

const WIDTHS: Record<string, number> = { s: 260, l: 600 };
const SOURCES: Record<string, { base: string; extension: string }> = {
  fr: { base: "https://fr.onepiece-cardgame.com/images/cardlist/card/", extension: "webp" },
  en: { base: "https://en.onepiece-cardgame.com/images/cardlist/card/", extension: "png" },
};
// Liste fermée : ce relais ne doit pouvoir servir que des cartes.
const FILE = /^([A-Z]{1,4}\d{0,2}-\d{3}(?:_[pr]\d{1,2})?)\.webp$/;

/** Image d'une carte, petite ou grande. */
export async function GET(_: Request, { params }: { params: { size: string; lang: string; file: string } }) {
  const width = Object.hasOwn(WIDTHS, params.size) ? WIDTHS[params.size] : undefined;
  const source = Object.hasOwn(SOURCES, params.lang) ? SOURCES[params.lang] : undefined;
  const card = FILE.exec(params.file)?.[1];
  if (!width || !source || !card) return refuse(404, DAY);
  try {
    return await relay(`${source.base}${card}.${source.extension}`, (image) => image.resize({ width, withoutEnlargement: true }));
  } catch {
    return refuse(502, 60);
  }
}
