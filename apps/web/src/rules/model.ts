import type {
  RuleAction,
  RuleCondition,
  RuleField,
  RuleOp,
  RuleSetField,
  RuleStage,
} from "@reeve/contract/catalog";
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

const TEXT_OPS: readonly RuleOp[] = [
  "is",
  "isNot",
  "contains",
  "doesNotContain",
  "matches",
  "oneOf",
  "notOneOf",
];

const KIND_OPS: Readonly<Record<FieldKind, readonly RuleOp[]>> = {
  id: ["is", "isNot", "oneOf", "notOneOf"],
  text: TEXT_OPS,
  amount: ["is", "isapprox", "isbetween", "gt", "gte", "lt", "lte"],
  date: ["is", "isapprox", "gt", "gte", "lt", "lte"],
  boolean: ["is"],
};

const FIELD_OPS: ReadonlyMap<RuleField, readonly RuleOp[]> = new Map([
  ["account", ["onBudget", "offBudget"]],
  ["notes", ["hasTags", "hasAnyTag"]],
]);

export const opsFor = (field: RuleField): readonly RuleOp[] => [
  ...KIND_OPS[kindOf(field)],
  ...(FIELD_OPS.get(field) ?? []),
];

const EMPTY_SINGLE: Readonly<Record<FieldKind, Schema.Json>> = {
  id: null,
  text: "",
  amount: 0,
  date: "",
  boolean: true,
};

export const emptyValue = (kind: FieldKind, op: RuleOp): Schema.Json =>
  ({
    none: null,
    many: [],
    range: { num1: 0, num2: 0 },
    one: EMPTY_SINGLE[kind],
  })[valueArity(op)];

export const newCondition = (): RuleCondition => ({ field: "payee", op: "is", value: null });

export const newAction = (): RuleAction => ({ op: "set", field: "category", value: null });

export const STAGES: readonly {
  readonly value: RuleStage;
  readonly label: string;
  readonly about: string;
}[] = [
  { value: "pre", label: "Pre", about: "Runs first, to clean up payees" },
  { value: "default", label: "Default", about: "Runs next, where most rules belong" },
  { value: "post", label: "Post", about: "Runs last, and has the last word" },
];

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

export const isList = Schema.is(Schema.Array(Schema.Json));

export const isRange = Schema.is(Schema.Struct({ num1: Schema.Finite, num2: Schema.Finite }));

export const isRecurring = Schema.is(Schema.Struct({ frequency: Schema.String }));

export const isAmount = Schema.is(Schema.Finite);

export const isText = Schema.is(Schema.String);

const isRuleValue = Schema.is(Schema.Json);

const NAME_TEXT_OPS: ReadonlySet<RuleOp> = new Set(["contains", "doesNotContain", "matches"]);

export const describeValue = (
  field: string,
  value: RuleValue,
  names: Names,
  format: (amount: number) => string,
  op?: RuleOp,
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
  const looksInNames = op !== undefined && NAME_TEXT_OPS.has(op);
  return kind === "id" && isText(value) && !looksInNames
    ? (namesFor(field, names)?.get(value) ?? "(deleted)")
    : String(value);
};

export const ruleValue = (held: { readonly value?: unknown }): RuleValue =>
  isRuleValue(held.value) ? held.value : undefined;
