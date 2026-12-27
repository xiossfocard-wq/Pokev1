"use client";

import { useEffect } from "react";
import { renewPush } from "@/lib/push";

/** Copies de la première version de l'app, remplacées par lib/copies.ts. */
const OLD_COPIES = "berry.cache.";

/** Au premier affichage : l'app hors connexion et les alertes. */
export default function Bootstrap() {
  useEffect(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith(OLD_COPIES)) localStorage.removeItem(key);
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").then(renewPush).catch(() => {});
  }, []);
  return null;
}
