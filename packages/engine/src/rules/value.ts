import { Predicate } from "effect";
import { assert } from "./rule-error.ts";

type RuleScalar = string | number | boolean | null | undefined;

export type RuleValue = RuleScalar | readonly RuleValue[] | RuleValueRecord;

export interface RuleValueRecord {
  readonly [key: string]: RuleValue;
}

export const isRuleValue = (value: unknown): value is RuleValue =>
  Predicate.isNullish(value) ||
  Predicate.isString(value) ||
  Predicate.isNumber(value) ||
  Predicate.isBoolean(value) ||
  (Array.isArray(value) && value.every(isRuleValue)) ||
  (Predicate.isObject(value) && Object.values(value).every(isRuleValue));

export const isList = (value: RuleValue): value is readonly RuleValue[] => Array.isArray(value);

export const idsIn = (value: RuleValue): string[] =>
  (isList(value) ? value : [value]).filter(Predicate.isString);

export const ruleValueOf = (item: { readonly value?: unknown }): RuleValue => {
  assert(isRuleValue(item.value), "internal", "A rule holds a value that is not JSON");
  return item.value;
};

export interface SplitError {
  readonly type: "SplitTransactionError";
  readonly version: 1;
  readonly difference: number;
}

export type Names = Readonly<Partial<Record<string, string | null>>>;

export interface RuleFields {
  readonly _account?: { readonly offbudget: number };
  readonly _names?: Names;
  readonly [field: string]: RuleField;
}

export interface RuleTransaction {
  id?: string;
  date?: string;
  account?: string;
  amount?: number;
  payee?: string | null | undefined;
  payee_name?: string | null;
  imported_payee?: string | null | undefined;
  counterparty_account?: string | null;
  notes?: string | null;
  category?: string | null;
  category_group?: string | null;
  cleared?: boolean | null;
  reconciled?: boolean | null;
  transfer?: boolean;
  transfer_account?: RuleValue;
  parent?: boolean;
  schedule?: string | null;
  balance?: number | undefined;
  tombstone?: number;
  is_parent?: boolean;
  is_child?: boolean;
  parent_id?: string | undefined;
  parent_amount?: number | undefined;
  parent_notes?: string;
  parent_imported_payee?: string;
  parent_payee?: string;
  parent_account?: string;
  error?: SplitError | null;
  subtransactions?: RuleTransaction[];
  _account?: { readonly offbudget: number };
  _account_name?: string;
  _category_name?: string;
  _names?: Names;
  _balanceOfPrefetched?: ReadonlyMap<string, number> | undefined;
  _ruleErrors?: string[];
  [field: string]: RuleField;
}

export type RuleField =
  | RuleValue
  | SplitError
  | Names
  | ReadonlyMap<string, number>
  | readonly RuleTransaction[];

export interface EntryTransaction extends RuleTransaction {
  date: string;
  account: string;
  amount: number;
}

export const isBlank = (value: RuleField): boolean =>
  value === undefined ||
  value === null ||
  value === "" ||
  value === false ||
  value === 0 ||
  Number.isNaN(value);

export const setField = (object: RuleTransaction, field: string, value: RuleValue) => {
  object[field] = value;
};
