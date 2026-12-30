import type { RuleField, RuleOp, RuleSetField } from "@reeve/contract/catalog";
import { Schema } from "effect";

export type FieldKind = "id" | "text" | "amount" | "date" | "boolean";

export const CONDITION_FIELDS: readonly {
  readonly field: RuleField;
  readonly label: string;
  readonly kind: FieldKind;
}[] = [
  { field: "payee", label: "Payee", kind: "id" },
  { field: "imported_payee", label: "Imported payee", kind: "text" },
  { field: "counterparty_account", label: "Counterparty account", kind: "text" },
  { field: "account", label: "Account", kind: "id" },
  { field: "category", label: "Category", kind: "id" },
  { field: "category_group", label: "Category group", kind: "id" },
  { field: "notes", label: "Notes", kind: "text" },
  { field: "date", label: "Date", kind: "date" },
  { field: "amount", label: "Amount", kind: "amount" },
  { field: "amount_inflow", label: "Amount (inflow)", kind: "amount" },
  { field: "amount_outflow", label: "Amount (outflow)", kind: "amount" },
  { field: "cleared", label: "Cleared", kind: "boolean" },
  { field: "reconciled", label: "Reconciled", kind: "boolean" },
  { field: "transfer", label: "Is a transfer", kind: "boolean" },
];

export const SET_FIELDS: readonly {
  readonly field: RuleSetField;
  readonly label: string;
  readonly kind: FieldKind;
}[] = [
  { field: "category", label: "Category", kind: "id" },
  { field: "payee", label: "Payee", kind: "id" },
  { field: "payee_name", label: "Payee name", kind: "text" },
  { field: "notes", label: "Notes", kind: "text" },
  { field: "account", label: "Account", kind: "id" },
  { field: "date", label: "Date", kind: "date" },
  { field: "amount", label: "Amount", kind: "amount" },
  { field: "cleared", label: "Cleared", kind: "boolean" },
  { field: "imported_payee", label: "Imported payee", kind: "text" },
  { field: "transfer_account", label: "Transfer to", kind: "id" },
];

export const OP_LABELS: Record<RuleOp, string> = {
  is: "is",
  isNot: "is not",
  oneOf: "is one of",
  notOneOf: "is not one of",
  contains: "contains",
  doesNotContain: "does not contain",
  matches: "matches",
  gt: "is greater than",
  gte: "is greater than or equal to",
  lt: "is less than",
  lte: "is less than or equal to",
  isapprox: "is approximately",
  isbetween: "is between",
  onBudget: "is on budget",
  offBudget: "is off budget",
  hasTags: "has tags",
  hasAnyTag: "has any tag",
};

export const kindOf = (field: string): FieldKind =>
  CONDITION_FIELDS.find((each) => each.field === field)?.kind ??
  SET_FIELDS.find((each) => each.field === field)?.kind ??
  "text";

export const fieldLabel = (field: string) =>
  CONDITION_FIELDS.find((each) => each.field === field)?.label ??
  SET_FIELDS.find((each) => each.field === field)?.label ??
  field;

export const valueArity = (op: RuleOp): "one" | "many" | "none" | "range" => {
  if (op === "oneOf" || op === "notOneOf") {
    return "many";
  }

  if (op === "onBudget" || op === "offBudget" || op === "hasAnyTag") {
    return "none";
  }

  if (op === "isbetween") {
    return "range";
  }

  return "one";
};

export interface Names {
  readonly accounts: ReadonlyMap<string, string>;
  readonly categories: ReadonlyMap<string, string>;
  readonly groups: ReadonlyMap<string, string>;
  readonly payees: ReadonlyMap<string, string>;
}

const namesFor = (field: string, names: Names): ReadonlyMap<string, string> | undefined =>
  new Map([
    ["account", names.accounts],
    ["transfer_account", names.accounts],
    ["category", names.categories],
    ["category_group", names.groups],
    ["payee", names.payees],
  ]).get(field);

export type RuleValue = Schema.Json | undefined;

const isList = Schema.is(Schema.Array(Schema.Json));

const isRange = Schema.is(Schema.Struct({ num1: Schema.Finite, num2: Schema.Finite }));

const isRecurring = Schema.is(Schema.Struct({ frequency: Schema.String }));

const isAmount = Schema.is(Schema.Finite);

const isText = Schema.is(Schema.String);

const isRuleValue = Schema.is(Schema.Json);

export const describeValue = (
  field: string,
  value: RuleValue,
  names: Names,
  format: (amount: number) => string,
): string => {
  if (value === null || value === undefined) {
    return "nothing";
  }

  if (isList(value)) {
    return value.map((each) => describeValue(field, each, names, format)).join(", ");
  }

  if (isRange(value)) {
    return `${describeValue(field, value.num1, names, format)} and ${describeValue(field, value.num2, names, format)}`;
  }

  if (isRecurring(value)) {
    return value.frequency;
  }

  const kind = kindOf(field);

  if (kind === "amount" && isAmount(value)) {
    return format(value);
  }

  return kind === "id" && isText(value)
    ? (namesFor(field, names)?.get(value) ?? "(deleted)")
    : String(value);
};

export const ruleValue = (held: { readonly value?: unknown }): RuleValue =>
  isRuleValue(held.value) ? held.value : undefined;
