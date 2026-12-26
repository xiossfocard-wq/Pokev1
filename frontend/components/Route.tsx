/** Avancement dessiné comme une route au trésor : la croix est au bout. */
export default function Route({ value, max, label }: { value: number; max: number; label: string }) {
  const done = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <span role="img" aria-label={label} className="flex items-center gap-1.5">
      <span className="block min-w-0 flex-1">
        <span className="route block" />
        <span className="route-done block transition-[width]" style={{ width: `${100 * done}%` }} />
      </span>
      <svg viewBox="0 0 12 12" className={`h-3 w-3 shrink-0 ${done === 1 ? "text-bad" : "text-line-strong"}`} aria-hidden="true">
        <path d="m2 2 8 8M10 2l-8 8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </span>
  );
}
