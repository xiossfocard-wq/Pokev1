/**
 * Copies locales des dernières réponses du serveur.
 *
 * Dans le cache du navigateur et non dans localStorage : une collection de
 * cinq mille cartes et ses classeurs dépassent les cinq mégaoctets permis.
 * Une copie est un confort : tout échec est ignoré.
 */
const CACHE = "berry-copies";
const READ_AT = "x-read-at";
const address = (key: string) => `/copies/${encodeURIComponent(key)}`;

/** `at` : heure de lecture sur le serveur, 0 pour une copie qui ne la connaît pas. */
export async function readCopy<T>(key: string): Promise<{ data: T; at: number } | null> {
  try {
    const copy = await (await caches.open(CACHE)).match(address(key));
    return copy ? { data: await copy.json(), at: Number(copy.headers.get(READ_AT)) } : null;
  } catch {
    return null;
  }
}

export async function writeCopy(key: string, value: unknown, at: number): Promise<void> {
  try {
    const copy = new Response(JSON.stringify(value), { headers: { [READ_AT]: String(at) } });
    await (await caches.open(CACHE)).put(address(key), copy);
  } catch {
    /* stockage plein ou bloqué */
  }
}
