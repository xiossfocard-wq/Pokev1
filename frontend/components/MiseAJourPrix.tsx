"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchEtatDesPrix, mettreAJourLesPrix, type EtatDesPrix } from "@/lib/api";

/**
 * « Mettre à jour les prix » : tous les sets, ou un seul (`set`). La mise à
 * jour tourne sur le serveur ; on suit son avancement toutes les quelques
 * secondes, et `onTermine` recharge la page quand elle est finie.
 */

function quand(iso: string | null): string {
  if (!iso) return "jamais";
  const date = new Date(iso.endsWith("Z") ? iso : `${iso}Z`);
  return date.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

export default function MiseAJourPrix({ set, onTermine }: { set?: string; onTermine?: () => void }) {
  const [etat, setEtat] = useState<EtatDesPrix | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [demande, setDemande] = useState(false);
  const enCoursAvant = useRef(false);

  const lire = useCallback(() => {
    fetchEtatDesPrix()
      .then((e) => {
        setEtat(e);
        // Fin d'une mise à jour suivie ici : la page recharge ses prix.
        if (enCoursAvant.current && !e.en_cours) onTermine?.();
        enCoursAvant.current = e.en_cours;
      })
      .catch(() => {});
  }, [onTermine]);

  useEffect(() => {
    lire();
    const minuterie = setInterval(lire, 4000);
    return () => clearInterval(minuterie);
  }, [lire]);

  async function lancer() {
    setErreur(null);
    setDemande(true);
    try {
      const r = await mettreAJourLesPrix(set);
      if (r.deja_en_cours) setErreur("Une mise à jour est déjà en cours.");
      enCoursAvant.current = true;
      lire();
    } catch (e) {
      setErreur(e instanceof Error ? e.message.replace(/^Erreur API \d+ sur \S+ — /, "") : String(e));
    } finally {
      setDemande(false);
    }
  }

  const p = etat?.progression;
  const enCours = etat?.en_cours ?? false;
  const part = p && p.total ? Math.round((p.faites / p.total) * 100) : 0;

  return (
    <div className="rounded-md border border-ink-700 bg-ink-900/70 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button
          type="button"
          onClick={lancer}
          disabled={enCours || demande}
          className="rounded-md border border-ember-500/50 bg-ember-500/10 px-3 py-1.5 text-xs font-medium text-ember-400 transition-colors hover:bg-ember-500/20 disabled:opacity-50"
        >
          {enCours ? "Mise à jour en cours…" : set ? `Mettre à jour les prix de ${set}` : "Mettre à jour tous les prix"}
        </button>
        <span className="text-[11px] text-ink-400">
          Derniers prix relevés : {quand(etat?.prix_mis_a_jour_le ?? null)}
        </span>
      </div>

      {enCours && p && (
        <div className="mt-2">
          <p className="text-[11px] text-ink-400">
            {p.etape === "noms" ? "Noms des cartes" : "Prix"}
            {p.total ? ` · ${p.faites} / ${p.total}` : ""}
            {p.serie ? ` · ${p.serie}` : ""}
          </p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-ink-700" role="progressbar" aria-valuenow={part}>
            <div className="h-full rounded-full bg-ember-500/80 transition-all" style={{ width: `${part}%` }} />
          </div>
          {!set && (
            <p className="mt-1 text-[11px] text-ink-400">
              Tous les sets : compte plusieurs dizaines de minutes. Le site reste utilisable pendant ce temps.
            </p>
          )}
        </div>
      )}

      {!enCours && p?.etape === "echec" && (
        <p className="mt-2 text-[11px] text-rust-400">La dernière mise à jour a échoué : {p.erreur}</p>
      )}
      {erreur && <p className="mt-2 text-[11px] text-rust-400">{erreur}</p>}
    </div>
  );
}
