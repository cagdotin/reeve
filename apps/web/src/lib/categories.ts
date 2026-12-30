import type { CategoryGroup } from "@reeve/contract";
import { categoryLevels } from "@reeve/contract/rules";

export interface CategoryOption {
  readonly value: string;
  readonly label: string;
  readonly depth: number;
  readonly group: string;
}

export const categoryOptions = (groups: readonly CategoryGroup[]): CategoryOption[] =>
  groups.flatMap((group) => {
    const levels = categoryLevels(group.categories);

    return group.categories.map((category) => ({
      value: category.id,
      label: category.name,
      depth: levels.get(category.id) ?? 0,
      group: group.name,
    }));
  });

export const indentStyle = (depth: number | undefined, step = 0.875) =>
  depth ? { paddingInlineStart: `${depth * step}rem` } : undefined;

interface RuleEntries {
  readonly conditions: readonly object[];
  readonly actions: readonly object[];
}

const named = (rule: RuleEntries, field: "category" | "category_group") =>
  new Set(
    [...rule.conditions, ...rule.actions].flatMap((entry) => {
      if (!("field" in entry) || entry.field !== field || !("value" in entry)) {
        return [];
      }

      return Array.isArray(entry.value) ? (entry.value as readonly unknown[]) : [entry.value];
    }),
  );

export const ruleCounts = (rules: readonly RuleEntries[]): ReadonlyMap<unknown, number> => {
  const counts = new Map<unknown, number>();

  for (const rule of rules) {
    for (const id of named(rule, "category")) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }

  return counts;
};

export const groupRuleCount = (rules: readonly RuleEntries[], group: CategoryGroup) => {
  const members = new Set(group.categories.map((category) => category.id));

  return rules.filter(
    (rule) =>
      named(rule, "category_group").has(group.id) ||
      [...named(rule, "category")].some((id) => members.has(id as string)),
  ).length;
};
