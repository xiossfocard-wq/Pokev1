const KEY = "berry.ideas.seen";

/** Cartes déjà montrées aujourd'hui, par fourchette de prix. Le serveur change
 *  de tirage à minuit UTC : la liste repart de zéro en même temps. */
type Seen = { day: string; bands: Record<string, string[]> };

const today = () => new Date().toISOString().slice(0, 10);
let memory: Seen | null = null;

function read(): Seen {
  try {
    memory = JSON.parse(localStorage.getItem(KEY) ?? "null") ?? memory;
  } catch {
    /* stockage bloqué : la mémoire suffit jusqu'à la fermeture */
  }
  return memory?.day === today() && memory.bands ? memory : { day: today(), bands: {} };
}

export const seenIdeas = (band: string): string[] => read().bands[band] ?? [];

export function setSeenIdeas(band: string, ids: string[]) {
  const known = read();
  memory = { ...known, bands: { ...known.bands, [band]: [...new Set(ids)] } };
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* stockage bloqué */
  }
}
