"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import Icon from "./Icon";

const BUTTONS = {
  primary: "bg-ember-500 text-ink-950 hover:bg-ember-400",
  secondary: "border border-ink-600 text-parchment-100 hover:border-ember-500",
  danger: "border border-rust-500/50 text-rust-400 hover:bg-rust-500/10",
};

export function Button({
  tone = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof BUTTONS }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium transition-colors disabled:opacity-40 ${BUTTONS[tone]} ${className}`}
    />
  );
}

export const inputClass =
  "h-11 w-full min-w-0 rounded-md border border-ink-600 bg-ink-900 px-3 text-base text-parchment-100 placeholder:text-ink-400 focus:border-ember-500 focus:outline-none sm:text-sm";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-ink-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-400">{hint}</span>}
    </label>
  );
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <select
      value={value}
      aria-label={label}
      onChange={(e) => onChange(e.target.value as T)}
      className={inputClass}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Choix exclusif en pastilles, défilable au doigt s'il déborde. */
export function Chips<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`h-9 shrink-0 rounded-full border px-3.5 text-sm transition-colors ${
            o.value === value
              ? "border-ember-500 bg-ember-500 font-medium text-ink-950"
              : "border-ink-600 text-ink-400 hover:text-parchment-100"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder,
  label,
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-3 h-5 w-5 text-ink-400" />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        className={`${inputClass} rounded-full pl-11`}
      />
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-md border border-rust-500/40 bg-rust-500/10 px-3 py-2 text-sm text-rust-400">
      {children}
    </p>
  );
}

export function EmptyState({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto max-w-sm py-14 text-center">
      <h2 className="font-display text-xl text-parchment-100">{title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-ink-400">{children}</p>
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

/** Première visite, serveur endormi : on explique l'attente. */
export function Waking() {
  return (
    <div className="py-14 text-center" role="status">
      <span className="live-dot mx-auto block h-2.5 w-2.5 rounded-full bg-moss-400" />
      <p className="mt-4 text-sm text-ink-400">Chargement. Le serveur peut mettre une minute à se réveiller.</p>
    </div>
  );
}

/** Panneau modal : depuis le bas sur téléphone, centré sur ordinateur. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // Sans cela, le navigateur place le focus sur « Fermer ».
    (dialog?.querySelector<HTMLElement>("[data-autofocus]") ?? dialog)?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = "";
    };
  }, []);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="sheet"
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="flex items-center gap-3 border-b border-ink-700 py-2 pl-4 pr-2">
          <h2 className="min-w-0 flex-1 truncate font-display text-lg text-parchment-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink-400 hover:text-parchment-100"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </dialog>
  );
}
