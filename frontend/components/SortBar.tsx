"use client";

import type { SortField, SortOrder } from "@/lib/api";

interface SortBarProps {
  sortBy: SortField;
  order: SortOrder;
  onChange: (sortBy: SortField, order: SortOrder) => void;
}

const FIELDS: { value: SortField; label: string }[] = [
  { value: "deal_score", label: "Score" },
  { value: "margin_net", label: "Marge" },
  { value: "price", label: "Prix" },
  { value: "first_seen_at", label: "Date" },
];

export default function SortBar({ sortBy, order, onChange }: SortBarProps) {
  return (
    <div className="flex items-center gap-1 text-sm">
      {FIELDS.map((f) => {
        const active = f.value === sortBy;
        return (
          <button
            key={f.value}
            onClick={() => onChange(f.value, active && order === "desc" ? "asc" : "desc")}
            className={`min-h-9 rounded-md px-2.5 transition-colors ${
              active
                ? "bg-sunk font-bold text-ink"
                : "text-ink-soft hover:text-ink"
            }`}
          >
            {f.label}
            {active ? (order === "desc" ? " ↓" : " ↑") : ""}
          </button>
        );
      })}
    </div>
  );
}
