import type { Account, CategoryGroup, Payee, RegisterRow } from "@reeve/contract";
import type { Choice } from "@reeve/ui-next/choice";
import { categoryOptions } from "#categories/options";

export const SPLIT = "split";

export const SPLIT_LABEL = "Split transaction";

const CATEGORY = "c:";

const TRANSFER = "t:";

const heldChoices = (row: RegisterRow | null): readonly Choice[] => {
  if (row === null) {
    return [];
  }

  const { counterpart, splits } = row;

  return [
    ...(counterpart.kind === "other"
      ? [{ value: `${CATEGORY}${counterpart.id}`, label: counterpart.name }]
      : []),
    ...splits.flatMap(({ accountId, kind, name }) =>
      kind === "other" ? [{ value: `${CATEGORY}${accountId}`, label: name }] : [],
    ),
  ];
};

export interface CounterpartSources {
  readonly row: RegisterRow | null;
  readonly groups: readonly CategoryGroup[];
  readonly accounts: readonly Account[];
  readonly owner: string | undefined;
}

export const lineChoices = ({
  accounts,
  groups,
  owner,
  row,
}: CounterpartSources): readonly Choice[] => [
  ...heldChoices(row),
  ...categoryOptions(groups).map((choice) => ({
    ...choice,
    value: `${CATEGORY}${choice.value}`,
  })),
  ...accounts.flatMap(({ closed, id, name }) =>
    closed || id === owner
      ? []
      : [{ value: `${TRANSFER}${id}`, label: `Transfer: ${name}`, group: "Transfer to/from" }],
  ),
];

export const counterpartChoices = (sources: CounterpartSources): readonly Choice[] => [
  { value: SPLIT, label: SPLIT_LABEL },
  ...lineChoices(sources),
];

export const accountChoices = (accounts: readonly Account[]): readonly Choice[] =>
  accounts.flatMap(({ closed, id, name }) => (closed ? [] : [{ value: id, label: name }]));

export const payeeChoices = (payees: readonly Payee[]): readonly Choice[] =>
  payees
    .toSorted((a, b) => Number(b.favorite) - Number(a.favorite))
    .map(({ id, name }) => ({ value: id, label: name }));

export const categoryIn = (value: string | undefined): string | null =>
  value?.startsWith(CATEGORY) === true ? value.slice(CATEGORY.length) : null;

export const transferIn = (value: string | undefined): string | null =>
  value?.startsWith(TRANSFER) === true ? value.slice(TRANSFER.length) : null;
