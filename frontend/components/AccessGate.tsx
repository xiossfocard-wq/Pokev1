"use client";

import { useEffect, useState } from "react";
import { ACCESS_REQUIRED_EVENT, hasAccessCode, saveAccessCode } from "@/lib/api";
import { Button, ErrorNote, Field, inputClass, Sheet } from "./ui";

/** Demande le code d'accès quand le serveur le réclame (ACCESS_CODE). */
export default function AccessGate() {
  const [open, setOpen] = useState(false);
  const [refused, setRefused] = useState(false);
  const [code, setCode] = useState("");

  useEffect(() => {
    const show = () => {
      setRefused(hasAccessCode());
      setOpen(true);
    };
    window.addEventListener(ACCESS_REQUIRED_EVENT, show);
    return () => window.removeEventListener(ACCESS_REQUIRED_EVENT, show);
  }, []);

  if (!open) return null;
  return (
    <Sheet title="Code d'accès" onClose={() => setOpen(false)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveAccessCode(code);
          window.location.reload();
        }}
        className="space-y-4"
      >
        {refused && <ErrorNote>Code refusé. Vérifie les majuscules et les accents.</ErrorNote>}
        <Field label="Code" hint="Celui défini dans ACCESS_CODE sur le serveur. Retenu sur cet appareil.">
          <input
            type="password"
            autoComplete="current-password"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={inputClass}
            data-autofocus
          />
        </Field>
        <Button type="submit" tone="primary" disabled={!code} className="w-full">
          Ouvrir ma collection
        </Button>
      </form>
    </Sheet>
  );
}
