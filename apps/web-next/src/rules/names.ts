import type { Account, CategoryGroup, Payee } from "@reeve/contract";
import type { Names } from "./model.ts";

export interface NamedRecords {
  readonly accounts: readonly Account[];
  readonly groups: readonly CategoryGroup[];
  readonly payees: readonly Payee[];
}

const byId = (records: readonly { readonly id: string; readonly name: string }[]) =>
  new Map(records.map(({ id, name }) => [id, name]));

export const namesOf = ({ accounts, groups, payees }: NamedRecords): Names => ({
  accounts: byId(accounts),
  categories: byId(groups.flatMap(({ categories }) => categories)),
  groups: byId(groups),
  payees: byId(payees),
});
