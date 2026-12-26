import type { Binder, BinderSuggestions, NewBinder, Rule } from "./collection";
import { coverFor } from "./binderColors";

export interface Choice {
  key: string;
  rule: Rule;
  value: string | null;
  label: string;
  count: number;
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Ce qu'un classeur automatique peut contenir, d'après ta collection. */
export function choicesFrom(s: BinderSuggestions): Choice[] {
  return [
    ...(s.rares ? [{ key: "rares", rule: "rares" as const, value: null, label: "Mes belles cartes", count: s.rares }] : []),
    ...s.colors.map((c) => ({ key: `color:${c.value}`, rule: "color" as const, value: c.value, label: `Cartes ${plurals[c.value] ?? c.value}`, count: c.count })),
    ...s.characters.map((c) => ({ key: `character:${c.value}`, rule: "character" as const, value: c.value, label: capital(c.value), count: c.count })),
  ];
}

const plurals: Record<string, string> = {
  rouge: "rouges", vert: "vertes", bleu: "bleues", violet: "violettes", noir: "noires", jaune: "jaunes",
};

export const newBinderFor = (choice: Choice): NewBinder => ({
  name: choice.label,
  color: choice.rule === "color" ? coverFor(choice.value!) : choice.rule === "rares" ? "jaune" : "mer",
  kind: "auto", set_id: null, include_versions: true, rule: choice.rule, rule_value: choice.value, pockets: 9,
});

export const exists = (binders: Binder[], choice: Choice) =>
  binders.some((b) => b.kind === "auto" && b.rule === choice.rule && b.rule_value === choice.value);
