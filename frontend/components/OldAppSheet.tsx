"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/Toaster";
import { Button, ErrorNote, Sheet } from "@/components/ui";
import { fetchLastImport, fetchOldApp, importOldApp, type OldApp, type OldAppImport } from "@/lib/account";
import { errorText, plural, when } from "@/lib/format";

const DOWN = "L'autre app ne répond pas. Ouvre-la une fois dans un onglet, attends qu'elle s'affiche, puis reviens ici.";

/** Cartes rangées là-bas depuis la dernière reprise. */
const newCopies = (data: OldApp, until: string | null) =>
  data.cartes.flatMap((card) => card.exemplaires ?? []).filter((copy) => !until || (copy.achetee_le ?? "") > until).length;

/** Reprend les cartes et la liste de l'autre app One Piece, sans rien y changer. */
export default function OldAppSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [data, setData] = useState<OldApp | null>(null);
  const [last, setLast] = useState<OldAppImport | null>(null);
  const [unknown, setUnknown] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    fetchLastImport().then((found) => current && setLast(found)).catch((err) => current && setError(errorText(err)));
    fetchOldApp().then((found) => current && setData(found)).catch(() => current && setError(DOWN));
    return () => {
      current = false;
    };
  }, []);

  async function save() {
    if (!data) return;
    setBusy(true);
    setError(null);
    try {
      const result = await importOldApp(data);
      const done = [
        result.added > 0 && plural(result.added, "carte ajoutée", "cartes ajoutées"),
        result.wished > 0 && plural(result.wished, "recherche reprise", "recherches reprises"),
      ].filter(Boolean).join(", ");
      toast(done || "Rien de nouveau à reprendre");
      if (result.unknown.length === 0) return onDone();
      setUnknown(result.unknown);
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  }

  const count = data && last ? newCopies(data, last.until) : 0;
  const again = last?.imported_at ? when(last.imported_at) : null;
  return (
    <Sheet title="Mon autre app One Piece" onClose={unknown ? onDone : onClose}>
      <div className="space-y-4 text-[15px] text-ink">
        {error && <ErrorNote>{error}</ErrorNote>}
        {unknown ? (
          <>
            <p>
              C&apos;est repris, sauf {plural(unknown.length, "carte que je n'ai pas reconnue", "cartes que je n'ai pas reconnues")} :
            </p>
            <ul className="list-disc space-y-1 pl-5 text-ink-soft">
              {unknown.map((name, i) => <li key={i}>{name}</li>)}
            </ul>
            <p className="text-ink-soft">Ajoute-les depuis « Recherche », par leur code.</p>
            <Button tone="primary" className="w-full" onClick={onDone}>Voir ma collection</Button>
          </>
        ) : !data || !last ? (
          !error && (
            <p role="status" className="py-8 text-center text-ink-soft">
              Lecture de l&apos;autre app… Son serveur peut mettre une minute à se réveiller.
            </p>
          )
        ) : count === 0 && (again || data.suivi.length === 0) ? (
          <p className="py-6 text-center text-ink-soft">
            {again ? `Tout a été repris ${again}. Rien de nouveau depuis.` : "L'autre app est vide : rien à reprendre."}
          </p>
        ) : (
          <>
            <p>
              J&apos;y trouve{" "}
              <b>{again ? plural(count, "nouvelle carte", "nouvelles cartes") : plural(count, "carte possédée", "cartes possédées")}</b>
              {again
                ? <> depuis la reprise faite {again}</>
                : data.suivi.length > 0 && <> et <b>{plural(data.suivi.length, "carte suivie", "cartes suivies")}</b></>}
              . {count > 1 || !again ? "Elles s'ajoutent" : "Elle s'ajoute"} ici ; rien ne change dans l&apos;autre app.
            </p>
            <Button tone="primary" className="w-full" disabled={busy} onClick={save}>
              {busy ? "Reprise en cours…" : again ? "Ajouter" : "Tout reprendre"}
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
