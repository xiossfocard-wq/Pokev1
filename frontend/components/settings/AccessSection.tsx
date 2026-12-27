"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/Toaster";
import { Button, ErrorNote, Field, inputClass, Section } from "@/components/ui";
import { changeAccess, fetchAccess, MIN_CODE_LENGTH, type AccessManager } from "@/lib/account";
import { errorText } from "@/lib/format";

/** Code d'accès : le choisir, le changer, le retirer. */
export default function AccessSection() {
  const [manager, setManager] = useState<AccessManager | undefined>();
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAccess().then(setManager).catch((err) => setError(errorText(err)));
  }, []);

  async function change(next: string | null) {
    setBusy(true);
    setError(null);
    try {
      setManager(await changeAccess(next));
      setEditing(false);
      setCode("");
      toast(next === null ? "Code retiré" : "Code enregistré");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const intro = {
    server: "Ta collection est protégée par la variable ACCESS_CODE du serveur. C'est là-bas qu'elle se change.",
    app: "Ta collection est protégée. Le code est demandé une seule fois sur chaque appareil.",
    open: "Ta collection est ouverte : quiconque connaît l'adresse du site peut la lire et la modifier. Un code la réserve à toi.",
  };

  return (
    <Section title="Code d'accès" intro={manager === undefined ? undefined : intro[manager ?? "open"]}>
      {error && <ErrorNote>{error}</ErrorNote>}
      {(manager === null || editing) && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            change(code.trim());
          }}
        >
          <Field
            label={manager === null ? "Choisis un code" : "Nouveau code"}
            hint={`${MIN_CODE_LENGTH} caractères au moins. Note-le : en cas d'oubli, seule la variable ACCESS_CODE du serveur le remplace.`}
          >
            <input
              value={code}
              maxLength={128}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className={inputClass}
            />
          </Field>
          <div className="flex gap-2">
            {editing && <Button onClick={() => setEditing(false)} disabled={busy}>Annuler</Button>}
            <Button type="submit" tone="primary" className="flex-1" disabled={busy || code.trim().length < MIN_CODE_LENGTH}>
              {busy ? "Enregistrement…" : "Protéger ma collection"}
            </Button>
          </div>
        </form>
      )}
      {manager === "app" && !editing && (
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setEditing(true)} disabled={busy}>Changer le code</Button>
          <Button
            tone="danger"
            disabled={busy}
            onClick={() => window.confirm("Retirer le code ? Ta collection redeviendra ouverte à quiconque connaît l'adresse.") && change(null)}
          >
            Retirer
          </Button>
        </div>
      )}
    </Section>
  );
}
