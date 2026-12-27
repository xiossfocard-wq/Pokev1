import type { RadarStatus } from "@/lib/api";
import { plural, when } from "@/lib/format";

/** Dernier passage du radar. Quand Vinted le refuse, on le dit : un écran vide
 *  laisserait croire qu'aucune carte n'est en vente. */
export default function RadarNote({ status }: { status: RadarStatus }) {
  if (status.enabled && status.ok !== false)
    return (
      <p className="text-[13px] text-ink-soft">
        {status.at === null
          ? "Le radar n'est pas encore passé sur Vinted."
          : `Dernier passage sur Vinted ${when(status.at)} : ${plural(status.seen, "annonce lue", "annonces lues")}, ${plural(status.added, "nouvelle")}.`}
      </p>
    );
  return (
    <div role="status" className="rounded-md border border-gold bg-sail px-3 py-2 text-[15px] text-ink">
      <p className="font-bold">
        {status.enabled ? status.message ?? "Le radar n'a pas pu lire Vinted." : "Le radar Vinted est coupé sur le serveur."}
      </p>
      <p className="text-[13px] text-ink-soft">
        {status.at && `Essai ${when(status.at)}. `}
        {status.ok_at ? `Dernier passage réussi ${when(status.ok_at)}. ` : ""}
        Pas d&apos;alerte automatique tant que Vinted refuse. Sur ton téléphone, les liens Vinted marchent.
      </p>
    </div>
  );
}
