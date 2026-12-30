import type { CategoryGroup } from "@reeve/contract";
import { categoryLevels } from "@reeve/contract/rules";
import type { Choice } from "@reeve/ui-next/choice";

export const TO_BUDGET = "to-budget";

export interface CategoryChoiceOptions {
  readonly groups: readonly CategoryGroup[];
  readonly toBudget?: boolean;
  readonly income?: boolean;
  readonly exclude?: string | undefined;
}

export const categoryOptions = (groups: readonly CategoryGroup[]): readonly Choice[] =>
  groups.flatMap((group) => {
    const levels = categoryLevels(group.categories);

    return group.categories.map(({ id, name }) => ({
      value: id,
      label: name,
      depth: levels.get(id) ?? 0,
      group: group.name,
    }));
  });

export const categoryChoices = ({
  exclude,
  groups,
  income = false,
  toBudget = false,
}: CategoryChoiceOptions): readonly Choice[] => [
  ...(toBudget ? [{ value: TO_BUDGET, label: "To Budget" }] : []),
  ...categoryOptions(groups.filter(({ isIncome }) => income || !isIncome)).filter(
    ({ value }) => value !== exclude,
  ),
];
