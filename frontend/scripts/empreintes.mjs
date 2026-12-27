/**
 * Catalogue d'empreintes du scanner : public/scan/empreintes.bin
 *
 *   node scripts/empreintes.mjs <site> <backend> [dossier d'images]
 *
 * À relancer de temps en temps après la sortie d'une extension. Ce n'est
 * jamais urgent : en attendant, le téléphone calcule lui-même les empreintes
 * des cartes qui manquent au fichier. Seules les nouvelles cartes sont
 * téléchargées. Demande Node 22.18 ou plus récent (il lit le TypeScript).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { describe, FORMAT, LENGTH, pack, PACKED, readFile, writeFile } from "../lib/vision.ts";

const [site, backend, folder] = process.argv.slice(2);
if (!site || !backend) {
  console.error("Usage : node scripts/empreintes.mjs https://<site> https://<backend> [dossier d'images]");
  process.exit(1);
}
const OUTPUT = new URL("../public/scan/empreintes.bin", import.meta.url);
const WIDTH = 130, HEIGHT = 182;

const headers = process.env.ACCESS_CODE ? { "X-Access-Code": encodeURIComponent(process.env.ACCESS_CODE) } : {};
const list = await fetch(`${backend}/api/catalog/scan`, { headers });
if (!list.ok) throw new Error(`Liste des cartes : HTTP ${list.status}`);
const { columns, cards } = await list.json();
const keys = cards.map((card) => card[columns.indexOf("image")]).sort();

const known = new Map();
if (existsSync(OUTPUT)) {
  const old = readFile(new Uint8Array(readFileSync(OUTPUT)));
  old.keys.forEach((key, i) => known.set(key, old.packed.slice(i * PACKED, (i + 1) * PACKED)));
}

async function image(key) {
  const local = folder && `${folder}/${key.replace("/", "_")}.webp`;
  if (local && existsSync(local)) return readFileSync(local);
  const answer = await fetch(`${site}/cartes/s/${key}.webp`);
  return answer.ok ? Buffer.from(await answer.arrayBuffer()) : null;
}

async function compute(key) {
  const source = await image(key);
  if (!source) return null;
  // Coins arrondis transparents : gris neutre, comme sur le téléphone.
  const data = await sharp(source).resize(WIDTH, HEIGHT, { fit: "fill" }).flatten({ background: "#888" })
    .ensureAlpha().raw().toBuffer();
  const vector = new Float32Array(LENGTH), packed = new Uint8Array(PACKED);
  describe({ data, width: WIDTH, height: HEIGHT }, [0, 0, WIDTH, 0, WIDTH, HEIGHT, 0, HEIGHT], vector);
  pack(vector, packed, 0);
  return packed;
}

const missing = keys.filter((key) => !known.has(key));
let failed = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let key; (key = missing.pop()); ) {
    const packed = await compute(key).catch(() => null);
    if (packed) known.set(key, packed);
    else failed++;
  }
}));

const kept = keys.filter((key) => known.has(key));
const all = new Uint8Array(kept.length * PACKED);
kept.forEach((key, i) => all.set(known.get(key), i * PACKED));
writeFileSync(OUTPUT, writeFile(kept, all));
console.log(`${kept.length} empreintes (format ${FORMAT}), ${failed} image(s) introuvable(s).`);
