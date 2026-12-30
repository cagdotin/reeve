import { unreachable } from "../../lib/present.ts";
import type {
  Rule,
  RuleAction,
  RuleCondition,
  RuleField,
  RuleOp,
  RuleSetField,
} from "@reeve/contract/catalog";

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

export const opsFor = (field: RuleField): readonly RuleOp[] => {
  const kind = kindOf(field);

  switch (kind) {
    case "id": {
      return field === "account"
        ? ["is", "isNot", "oneOf", "notOneOf", "onBudget", "offBudget"]
        : ["is", "isNot", "oneOf", "notOneOf"];
    }

    case "text": {
      return field === "notes"
        ? [
            "is",
            "isNot",
            "contains",
            "doesNotContain",
            "matches",
            "oneOf",
            "notOneOf",
            "hasTags",
            "hasAnyTag",
          ]
        : ["is", "isNot", "contains", "doesNotContain", "matches", "oneOf", "notOneOf"];
    }

    case "amount": {
      return ["is", "isapprox", "isbetween", "gt", "gte", "lt", "lte"];
    }

    case "date": {
      return ["is", "isapprox", "gt", "gte", "lt", "lte"];
    }

    case "boolean": {
      return ["is"];
    }

    default: {
      return unreachable(kind);
    }
  }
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

export const emptyValue = (kind: FieldKind, op: RuleOp): unknown => {
  const arity = valueArity(op);

  if (arity === "none") {
    return null;
  }

  if (arity === "many") {
    return [];
  }

  if (arity === "range") {
    return { num1: 0, num2: 0 };
  }

  if (kind === "amount") {
    return 0;
  }

  if (kind === "boolean") {
    return true;
  }

  if (kind === "id") {
    return null;
  }

  return "";
};

export const newCondition = (): RuleCondition => ({ field: "payee", op: "is", value: null });

export const newAction = (): RuleAction => ({ op: "set", field: "category", value: null });

export interface Names {
  readonly accounts: ReadonlyMap<string, string>;
  readonly categories: ReadonlyMap<string, string>;
  readonly groups: ReadonlyMap<string, string>;
  readonly payees: ReadonlyMap<string, string>;
}

const namesFor = (field: string, names: Names) => {
  if (field === "account" || field === "transfer_account") {
    return names.accounts;
  }

  if (field === "category") {
    return names.categories;
  }

  if (field === "category_group") {
    return names.groups;
  }

  if (field === "payee") {
    return names.payees;
  }

  return;
};

export const describeValue = (
  field: string,
  value: unknown,
  names: Names,
  format: (amount: number) => string,
): string => {
  if (value === null || value === undefined) {
    return "nothing";
  }

  if (Array.isArray(value)) {
    return value.map((each) => describeValue(field, each, names, format)).join(", ");
  }

  const kind = kindOf(field);

  if (typeof value === "object" && "num1" in value && "num2" in value) {
    return `${describeValue(field, value.num1, names, format)} and ${describeValue(field, value.num2, names, format)}`;
  }

  if (typeof value === "object" && "frequency" in value) {
    return String(value.frequency);
  }

  if (kind === "amount" && typeof value === "number") {
    return format(value);
  }

  if (kind === "id" && typeof value === "string") {
    return namesFor(field, names)?.get(value) ?? "(deleted)";
  }

  return String(value);
};

export const describeCondition = (
  condition: RuleCondition,
  names: Names,
  format: (amount: number) => string,
) => {
  const arity = valueArity(condition.op);

  return `${fieldLabel(condition.field)} ${OP_LABELS[condition.op]}${
    arity === "none" ? "" : ` ${describeValue(condition.field, condition.value, names, format)}`
  }`;
};

export const describeAction = (
  action: RuleAction,
  names: Names,
  format: (amount: number) => string,
) => {
  switch (action.op) {
    case "set": {
      if (action.template === undefined) {
        if (action.formula === undefined) {
          return `Set ${fieldLabel(action.field).toLowerCase()} to ${describeValue(action.field, action.value, names, format)}`;
        }

        return `Set ${fieldLabel(action.field).toLowerCase()} to ${action.formula}`;
      }

      return `Set ${fieldLabel(action.field).toLowerCase()} to template ${action.template}`;
    }

    case "set-split-amount": {
      return `Split ${action.splitIndex}: ${action.method.replace("-", " ")}${action.value === undefined ? "" : ` ${action.value}`}`;
    }

    case "link-schedule": {
      return "Link to a schedule";
    }

    case "prepend-notes": {
      return `Prepend to notes "${action.value}"`;
    }

    case "append-notes": {
      return `Append to notes "${action.value}"`;
    }

    case "delete-transaction": {
      return "Delete the transaction";
    }

    default: {
      return unreachable(action);
    }
  }
};

export const idsNamed = (rule: Rule, field: "account" | "category" | "payee"): Set<string> => {
  const values = [
    ...rule.conditions.filter((each) => each.field === field).map((each) => each.value),
    ...rule.actions.flatMap((each) =>
      each.op === "set" && each.field === field ? [each.value] : [],
    ),
  ];

  return new Set(
    values
      .flatMap((value) => (Array.isArray(value) ? value : [value]))
      .filter((value): value is string => typeof value === "string"),
  );
};
