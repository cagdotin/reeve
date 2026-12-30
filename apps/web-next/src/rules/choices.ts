import { categoryLevels } from "@reeve/contract/rules";
import type { Choice } from "@reeve/ui-next/choice";
import type { NamedRecords } from "./names.ts";

export interface RuleChoices {
  readonly accounts: readonly Choice[];
  readonly categories: readonly Choice[];
  readonly groups: readonly Choice[];
  readonly payees: readonly Choice[];
}

const plainChoices = (records: readonly { readonly id: string; readonly name: string }[]) =>
  records.map(({ id, name }) => ({ value: id, label: name }));

export const categoryChoices = (groups: NamedRecords["groups"]): readonly Choice[] =>
  groups.flatMap((group) => {
    const levels = categoryLevels(group.categories);

    return group.categories.map(({ id, name }) => ({
      value: id,
      label: name,
      depth: levels.get(id) ?? 0,
      group: group.name,
    }));
  });

export const choicesOf = ({ accounts, groups, payees }: NamedRecords): RuleChoices => ({
  accounts: plainChoices(accounts),
  categories: categoryChoices(groups),
  groups: plainChoices(groups),
  payees: plainChoices(payees),
});

export const optionsFor = (field: string, choices: RuleChoices): readonly Choice[] =>
  new Map([
    ["account", choices.accounts],
    ["transfer_account", choices.accounts],
    ["category", choices.categories],
    ["category_group", choices.groups],
    ["payee", choices.payees],
  ]).get(field) ?? [];
