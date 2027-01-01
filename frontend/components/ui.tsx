"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import Icon from "./Icon";

const BUTTONS = {
  primary: "bg-sea text-sail hover:bg-sea-light",
  secondary: "border border-line-strong bg-card text-ink hover:border-sea hover:text-sea",
  danger: "border border-bad/50 bg-card text-bad hover:bg-bad-light",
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
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-[15px] font-bold transition-colors disabled:opacity-40 ${BUTTONS[tone]} ${className}`}
    />
  );
}

/** Ouvre une boutique dans un autre onglet. */
export function ShopLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-line-strong bg-card px-3 text-[15px] font-bold text-ink hover:border-sea hover:text-sea"
    >
      {children} <Icon name="out" className="h-4 w-4 text-sea" />
    </a>
  );
}

export const inputClass =
  "h-11 w-full min-w-0 rounded-md border border-line-strong bg-card px-3 text-base text-ink placeholder:text-ink-soft focus:border-sea focus:outline-none focus:ring-1 focus:ring-sea";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[13px] font-bold text-ink-soft">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-soft">{hint}</span>}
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

/** Tri réduit à une icône : la vraie liste, invisible, est posée dessus. */
export function SortButton<T extends string>({ value, options, onChange }: {
  value: T;
  /** Le premier est le tri d'origine. */
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const custom = value !== options[0].value;
  return (
    <span
      className={`relative flex h-9 w-11 shrink-0 items-center justify-center rounded-full border focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-sea ${
        custom ? "border-sea bg-sea text-sail" : "border-line-strong bg-card text-ink"
      }`}
    >
      <Icon name="sort" className="h-4 w-4" />
      <select
        value={value}
        aria-label="Trier"
        title={options.find((o) => o.value === value)?.label}
        onChange={(e) => onChange(e.target.value as T)}
        className="absolute inset-0 -my-1 cursor-pointer text-base opacity-0"
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </span>
  );
}

/** Oui ou non, avec son explication. */
export function Switch({ checked, onChange, label, hint, disabled }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <label className={`flex min-h-11 items-center justify-between gap-4 text-[15px] text-ink ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <span className="min-w-0">
        <span className="font-bold">{label}</span>
        {hint && <span className="block text-[13px] leading-snug text-ink-soft">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="switch"
      />
    </label>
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
              ? "border-sea bg-sea font-bold text-sail"
              : "border-line-strong bg-card text-ink-soft hover:text-ink"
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
      <Icon name="search" className="pointer-events-none absolute left-3.5 top-3 h-5 w-5 text-ink-soft" />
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
    <p role="alert" className="rounded-md border border-bad/40 bg-bad-light px-3 py-2 text-[15px] font-medium text-bad">
      {children}
    </p>
  );
}

export function EmptyState({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mx-auto max-w-sm py-14 text-center">
      <h2 className="font-display text-xl text-ink">{title}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{children}</p>
      {actions && <div className="mt-5 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

/** Première visite, serveur endormi : on explique l'attente si elle dure. */
export function Waking() {
  return (
    <div className="waking py-14 text-center" role="status">
      <span className="live-dot mx-auto block h-2.5 w-2.5 rounded-full bg-good" />
      <p className="mt-4 text-[15px] text-ink-soft">Chargement. Le serveur peut mettre une minute à se réveiller.</p>
    </div>
  );
}

/** Bloc titré d'un écran de réglages. */
export function Section({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line-strong bg-card p-4">
      <h2 className="font-display text-lg text-ink">{title}</h2>
      {intro && <p className="mt-0.5 text-[15px] leading-relaxed text-ink-soft">{intro}</p>}
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </section>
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
        <div className="flex items-center gap-3 border-b border-line py-2 pl-4 pr-2">
          <h2 className="min-w-0 flex-1 truncate font-display text-lg text-ink">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-11 w-11 items-center justify-center rounded-full text-ink-soft hover:text-ink"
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
