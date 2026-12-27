/**
 * Copies locales des dernières réponses du serveur.
 *
 * Dans le cache du navigateur et non dans localStorage : une collection de
 * cinq mille cartes et ses classeurs dépassent les cinq mégaoctets permis.
 * Une copie est un confort : tout échec est ignoré.
 */
const CACHE = "berry-copies";
const address = (key: string) => `/copies/${encodeURIComponent(key)}`;

export async function readCopy<T>(key: string): Promise<T | null> {
  try {
    const copy = await (await caches.open(CACHE)).match(address(key));
    return copy ? await copy.json() : null;
  } catch {
    return null;
  }
}

export async function writeCopy(key: string, value: unknown): Promise<void> {
  try {
    await (await caches.open(CACHE)).put(address(key), new Response(JSON.stringify(value)));
  } catch {
    /* stockage plein ou bloqué */
  }
}
