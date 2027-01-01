import type { CategoryGroup } from "@reeve/contract";
import { Schema } from "effect";

const STARTERS = [
  {
    group: "Home",
    names: ["Rent or mortgage", "Electricity and heating", "Internet and phone", "Insurance"],
  },
  { group: "Every day", names: ["Groceries", "Eating out", "Transport", "Health"] },
  { group: "Now and then", names: ["Clothes", "Gifts", "Travel", "Subscriptions", "Repairs"] },
] as const;

export const StarterPickSchema = Schema.Struct({
  group: Schema.String,
  groupId: Schema.NullOr(Schema.String),
  names: Schema.Array(Schema.String),
});

type StarterPick = typeof StarterPickSchema.Type;

const isSame = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

export const offeredCategories = (
  groups: readonly Pick<CategoryGroup, "categories" | "id" | "name">[],
): readonly StarterPick[] => {
  const taken = groups.flatMap(({ categories }) => categories.map(({ name }) => name));
  return STARTERS.flatMap((starter) => {
    const names = starter.names.filter((name) => !taken.some((used) => isSame(used, name)));
    const groupId = groups.find(({ name }) => isSame(name, starter.group))?.id ?? null;
    return names.length === 0 ? [] : [{ group: starter.group, groupId, names }];
  });
};

export const pickedCategories = (
  offered: readonly StarterPick[],
  ticked: readonly string[],
): readonly StarterPick[] =>
  offered.flatMap((pick) => {
    const names = pick.names.filter((name) => ticked.includes(name));
    return names.length === 0 ? [] : [{ ...pick, names }];
  });
