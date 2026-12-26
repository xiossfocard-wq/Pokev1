"use client";

import { useEffect, useState } from "react";

const EVENT = "pokeradar:toast";

/** Confirmation brève en bas d'écran, depuis n'importe quel composant. */
export function toast(message: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: message }));
}

export default function Toaster() {
  const [message, setMessage] = useState<{ text: string } | null>(null);

  useEffect(() => {
    const show = (event: Event) => setMessage({ text: (event as CustomEvent<string>).detail });
    window.addEventListener(EVENT, show);
    return () => window.removeEventListener(EVENT, show);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 3500);
    return () => clearTimeout(timer);
  }, [message]);

  // Popover : une fiche ouverte en <dialog> recouvre tout le reste de la
  // page, seul un autre élément de la « top layer » passe devant.
  return (
    <div
      role="status"
      ref={(node) => {
        if (!node || !("showPopover" in node)) return;
        if (node.matches(":popover-open")) node.hidePopover();
        if (message) node.showPopover();
      }}
      {...{ popover: "manual" }}
      className="fixed inset-x-0 bottom-20 top-auto m-auto w-fit max-w-[90vw] rounded-full border border-ink-600 bg-ink-800 px-4 py-2 text-sm text-parchment-100 shadow-xl md:bottom-6"
    >
      {message?.text}
    </div>
  );
}
