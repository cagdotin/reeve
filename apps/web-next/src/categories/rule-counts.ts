import type { CategoryGroup } from "@reeve/contract";
import type { Rule } from "@reeve/contract/catalog";

type RuleEntries = Pick<Rule, "actions" | "conditions">;

const named = (rule: RuleEntries, field: "category" | "category_group"): ReadonlySet<unknown> =>
  new Set(
    [...rule.conditions, ...rule.actions].flatMap((entry) => {
      if (!("field" in entry) || entry.field !== field || !("value" in entry)) {
        return [];
      }

      return [entry.value].flat();
    }),
  );

export const categoryRuleCount = (rules: readonly RuleEntries[], category: string): number =>
  rules.filter((rule) => named(rule, "category").has(category)).length;

export const groupRuleCount = (
  rules: readonly RuleEntries[],
  group: Pick<CategoryGroup, "categories" | "id">,
): number =>
  rules.filter((rule) => {
    const categories = named(rule, "category");

    return (
      named(rule, "category_group").has(group.id) ||
      group.categories.some(({ id }) => categories.has(id))
    );
  }).length;

export const rulesLine = (count: number): string => {
  if (count === 0) {
    return "No rules";
  }

  return count === 1 ? "1 rule" : `${count} rules`;
};
