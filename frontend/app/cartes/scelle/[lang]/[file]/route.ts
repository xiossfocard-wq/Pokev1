import { DAY, download, refuse, relay } from "../../../relay";

const SITES: Record<string, string> = {
  fr: "https://fr.onepiece-cardgame.com",
  en: "https://en.onepiece-cardgame.com",
};
const FILE = /^((?:op|eb|prb|st)\d{2}(?:-eb\d{2})?)\.webp$/;
const HEIGHT = 360;
const MAX_PAGES = 8;

const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Adresse de la photo. Elle change de forme d'une sortie à l'autre : on la lit
 * dans la liste des produits, où chaque titre finit par le code, « [OP-18] ».
 */
async function findPhoto(site: string, set: string) {
  const shelf = set.startsWith("st") ? "decks" : "boosters";
  for (let page = 1; page <= MAX_PAGES; page++) {
    // Gardée une journée : elle sert à toutes les extensions.
    const list = await download(`${site}/products/?subcategory=${shelf}&page=${page}`, { next: { revalidate: DAY } });
    if (!list.ok) throw new Error(`liste des produits : ${list.status}`);
    const products = (await list.text()).split('class="linkListColItem"').slice(1);
    if (products.length === 0) return null;
    for (const product of products) {
      const code = /class="linkListColTitle">[^<]*[[【]([^\]】<]+)[\]】]\s*</.exec(product)?.[1];
      const photo = /data-src="([^"]+)"/.exec(product)?.[1];
      if (code && photo && letters(code) === letters(set)) return new URL(photo, site);
    }
  }
  return null;
}

/** Photo du booster ou du deck d'une extension, sans les marges. */
export async function GET(_: Request, { params }: { params: { lang: string; file: string } }) {
  const site = Object.hasOwn(SITES, params.lang) ? SITES[params.lang] : undefined;
  const set = FILE.exec(params.file)?.[1];
  if (!site || !set) return refuse(404, DAY);
  try {
    const photo = await findPhoto(site, set);
    if (photo?.origin !== site) return refuse(404, DAY);
    return await relay(photo.href, (image) => image.trim().resize({ height: HEIGHT, withoutEnlargement: true }));
  } catch {
    return refuse(502, 60);
  }
}
