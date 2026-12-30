import { Schema } from "effect";

export const ChoiceSchema = Schema.Struct({
  value: Schema.String,
  label: Schema.String,
  depth: Schema.optional(Schema.Finite),
  group: Schema.optional(Schema.String),
});

export type Choice = typeof ChoiceSchema.Type;

export interface ChoiceSection {
  readonly group: string;
  readonly items: readonly Choice[];
}

export const sectionsOf = (items: readonly Choice[]): readonly ChoiceSection[] =>
  [...Map.groupBy(items, (item) => item.group ?? "")].map(([group, members]) => ({
    group,
    items: members,
  }));

const INDENT_REM = 0.875;

export const indent = (depth: number | undefined) =>
  depth === undefined || depth === 0 ? {} : { paddingInlineStart: `${depth * INDENT_REM}rem` };

export const labelOf = (items: readonly Choice[], value: string | null) =>
  items.find((item) => item.value === value)?.label;

export const exactMatch = (items: readonly Choice[], text: string) => {
  const wanted = text.trim().toLowerCase();

  return wanted === "" ? undefined : items.find((item) => item.label.toLowerCase() === wanted);
};
