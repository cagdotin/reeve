// @effect-diagnostics asyncFunction:off -- Pi's members and hooks are promises.
import type { JsonValue } from "@earendil-works/pi-roam/v1";
import { CannotNameError } from "./cannot-name.ts";
import { isObject, money, oneLine } from "./named-things.ts";
import type { JsonObject, NamedThings } from "./named-things.ts";

const KIND_OF_FIELD = {
  account: "account",
  transfer_account: "account",
  category: "category",
  category_group: "category",
  payee: "payee",
} as const;

const OPS = new Map(
  Object.entries({
    is: "is",
    isNot: "is not",
    oneOf: "is one of",
    notOneOf: "is none of",
    contains: "contains",
    doesNotContain: "does not contain",
    matches: "matches",
    gt: "is over",
    gte: "is at least",
    lt: "is under",
    lte: "is at most",
    isapprox: "is about",
    isbetween: "is between",
    onBudget: "is on the budget",
    offBudget: "is off the budget",
    hasTags: "has the tags",
    hasAnyTag: "has any of the tags",
  }),
);

const ALONE = new Set(["onBudget", "offBudget"]);

const words = (field: string) => field.replaceAll("_", " ");

const isKindOf = (field: string): field is keyof typeof KIND_OF_FIELD => field in KIND_OF_FIELD;

const textOf = (value: JsonValue): string =>
  isObject(value)
    ? Object.entries(value)
        .map(([name, each]) => `${words(name)} ${textOf(each)}`)
        .join(", ")
    : oneLine(String(value));

const valueWords = async (
  field: string,
  value: JsonValue | undefined,
  things: NamedThings,
): Promise<string> => {
  if (value === undefined || value === null || value === "") {
    return "nothing";
  }
  if (Array.isArray(value)) {
    const each = await Promise.all(value.map(async (one) => await valueWords(field, one, things)));
    return each.join(", ");
  }
  if (field.startsWith("amount")) {
    return isObject(value)
      ? Object.values(value)
          .map((each) => money(each))
          .join(" and ")
      : money(value);
  }
  return isKindOf(field)
    ? JSON.stringify(await things.name(KIND_OF_FIELD[field], String(value)))
    : JSON.stringify(textOf(value));
};

const conditionWords = async (condition: JsonObject, things: NamedThings) => {
  const field = String(condition.field);
  const op = OPS.get(String(condition.op));
  if (op === undefined) {
    throw new CannotNameError(
      `a condition uses ${oneLine(String(condition.op))}, which has no words`,
    );
  }
  return ALONE.has(String(condition.op))
    ? `${words(field)} ${op}`
    : `${words(field)} ${op} ${await valueWords(field, condition.value, things)}`;
};

const onSplit = (index: JsonValue | undefined) =>
  index === undefined || index === null || index === 0 ? "" : ` on split ${String(index)}`;

const SPLIT_METHODS = new Map(
  Object.entries({
    "fixed-amount": "a fixed amount",
    "fixed-percent": "a percent",
    remainder: "what remains",
    formula: "a formula",
  }),
);

const actionWords = async (action: JsonObject, things: NamedThings): Promise<string> => {
  const { op, field, value, formula, template, splitIndex, method } = action;
  const computed = template ?? formula;
  switch (String(op)) {
    case "set": {
      const set = `set ${words(String(field))}${onSplit(splitIndex)} to`;
      return computed === undefined
        ? `${set} ${await valueWords(String(field), value, things)}`
        : `${set} what ${JSON.stringify(textOf(computed))} gives`;
    }
    case "set-split-amount": {
      const amount = method === "fixed-amount" ? money(value) : textOf(computed ?? value ?? "");
      return `give split ${String(splitIndex)} ${SPLIT_METHODS.get(String(method)) ?? textOf(method ?? "")} ${amount}`.trim();
    }
    case "delete-transaction": {
      return "DELETE the transaction";
    }
    case "link-schedule": {
      return "link it to its schedule";
    }
    case "prepend-notes": {
      return `put ${JSON.stringify(textOf(value ?? ""))} before its notes`;
    }
    case "append-notes": {
      return `put ${JSON.stringify(textOf(value ?? ""))} after its notes`;
    }
    default: {
      throw new CannotNameError(`an action ${oneLine(String(op))} has no words`);
    }
  }
};

const objects = (value: JsonValue | undefined) =>
  (Array.isArray(value) ? value : []).filter((each) => isObject(each));

export const conditionsInWords = async (
  conditions: JsonValue | undefined,
  op: JsonValue | undefined,
  things: NamedThings,
) => {
  const each = await Promise.all(
    objects(conditions).map(async (condition) => await conditionWords(condition, things)),
  );
  return each.length === 0
    ? "nothing, which never matches"
    : each.join(op === "or" ? " or " : " and ");
};

export const actionsInWords = async (actions: JsonValue | undefined, things: NamedThings) => {
  const each = await Promise.all(
    objects(actions).map(async (action) => await actionWords(action, things)),
  );
  return each.length === 0 ? "do nothing" : each.join(" and ");
};

export const ruleInWords = async (rule: JsonObject, things: NamedThings) => {
  if (rule.unreadable !== undefined) {
    return "a rule reeve cannot read";
  }
  const when = await conditionsInWords(rule.conditions, rule.conditionsOp, things);
  return `If ${when}: ${await actionsInWords(rule.actions, things)}`;
};
