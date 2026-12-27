import { toast } from "@/components/Toaster";
import type { CatalogCard } from "./collection";
import { applyMark, save, type Mark } from "./outbox";

export type Marks = Pick<CatalogCard, "owned" | "wished">;

/**
 * Marquer des cartes comme possédées ou favorites depuis une grille : l'écran
 * change sous le doigt, lib/outbox.ts se charge de l'enregistrement.
 */
export function useMarks(change: (id: string, next: (known: Marks) => Marks) => void) {
  function mark(card: CatalogCard, action: Mark["action"]) {
    change(card.id, (known) => applyMark(known, { action }));
    save({ card_id: card.id, action });
  }

  return {
    /** Une carte trouvée n'est plus cherchée : le serveur l'enlève des favoris. */
    add: (card: CatalogCard, delta: 1 | -1) => mark(card, delta > 0 ? "add" : "remove"),
    wish: (card: CatalogCard, wished: boolean) => {
      mark(card, wished ? "wish" : "unwish");
      toast(wished ? `Favorite, ajoutée à tes recherches : ${card.name}` : `Retirée de tes recherches : ${card.name}`);
    },
  };
}
