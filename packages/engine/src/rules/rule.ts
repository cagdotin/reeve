import { Predicate } from "effect";
import { Action } from "./action.ts";
import type { ActionOptions } from "./action.ts";
import { Condition } from "./condition.ts";
import type { ConditionOptions } from "./condition.ts";
import { isList, ruleValueOf, setField } from "./value.ts";
import type { RuleField, RuleTransaction, RuleValue, SplitError } from "./value.ts";
import { defined } from "../defined.ts";

export type { RuleTransaction } from "./value.ts";

const num = (field: RuleField): number => (Predicate.isNumber(field) ? field : 0);

const splitError = (total: number, parent: RuleTransaction): SplitError => ({
  type: "SplitTransactionError",
  version: 1,
  difference: num(parent.amount) - total,
});

const recalculateSplit = (
  parent: RuleTransaction,
  subtransactions: RuleTransaction[],
): RuleTransaction & { error: SplitError | null } => {
  let total = 0;

  for (const sub of subtransactions) {
    total += num(sub.amount);
  }

  const { error: _error, subtransactions: _subs, ...rest } = parent;

  return {
    ...rest,
    subtransactions,
    error: total === num(parent.amount) ? null : splitError(total, parent),
  };
};

const makeChild = (parent: RuleTransaction): RuleTransaction => {
  const child: RuleTransaction = {
    amount: 0,
    category: parent.category ?? null,
    payee: parent.payee ?? null,
    cleared: parent.cleared ?? null,
    reconciled: parent.reconciled ?? null,
    is_child: true,
    parent_id: parent.id,
    error: null,
  };

  setField(child, "account", parent.account);
  setField(child, "date", parent.date);

  return child;
};

const remainder = ([parent = {}, ...children]: RuleTransaction[]): number =>
  recalculateSplit(parent, children).error?.difference ?? 0;

const splitIndexOf = (action: Action) => action.options?.splitIndex ?? 0;

const lineIndexOf = (action: Action) => splitIndexOf(action) + 1;

const splitAmountActions = (actions: readonly Action[], method: ActionOptions["method"]) =>
  actions.filter((action) => action.op === "set-split-amount" && action.options?.method === method);

const execSplitActions = (
  actions: readonly Action[],
  transaction: RuleTransaction,
): RuleTransaction => {
  const { error: _error, subtransactions: _subs, ...parent } = transaction;

  const list: RuleTransaction[] = [
    {
      ...parent,
      is_parent: true,
      payee: null,
      error: num(parent.amount) === 0 ? null : splitError(0, parent),
    },
    makeChild(transaction),
  ];

  for (const action of actions) {
    const index = lineIndexOf(action);

    while (index >= list.length) {
      const previous = defined(list.at(-1));
      list.push({ ...makeChild(transaction), payee: previous.payee ?? transaction.payee });
    }

    const child = defined(list[index]);
    child.parent_amount = transaction.amount;
    child.parent_notes = transaction.notes ?? "";
    child.parent_imported_payee = transaction.imported_payee ?? "";
    child.parent_payee = transaction.payee ?? "";
    child.parent_account = transaction.account ?? "";
    child.balance = transaction.balance;
    child._balanceOfPrefetched = transaction._balanceOfPrefetched;
    action.exec(child);
  }

  const afterFixed = remainder(list);

  for (const action of splitAmountActions(actions, "fixed-percent")) {
    defined(list[lineIndexOf(action)]).amount = Math.round(
      (afterFixed * Number(action.value)) / 100,
    );
  }

  const remainderActions = splitAmountActions(actions, "remainder");
  const afterPercents = remainder(list);

  if (remainderActions.length > 0) {
    const each = Math.round(afterPercents / remainderActions.length);
    let last = -1;

    for (const action of remainderActions) {
      defined(list[lineIndexOf(action)]).amount = each;
      last = Math.max(last, lineIndexOf(action));
    }

    defined(list[last]).amount = each + remainder(list);
  }

  return recalculateSplit(defined(list[0]), list.slice(2));
};

export const execActions = (
  actions: readonly Action[],
  transaction: RuleTransaction,
): RuleTransaction => {
  const childActions = actions.filter((action) => splitIndexOf(action) !== 0);

  for (const action of actions) {
    if (splitIndexOf(action) === 0) {
      action.exec(transaction);
    }
  }

  if (!childActions.some((action) => splitIndexOf(action) > 0) || transaction.is_child === true) {
    return transaction;
  }

  return execSplitActions(childActions, transaction);
};

export interface ConditionData {
  readonly op: string;
  readonly field: string;
  readonly value: unknown;
  readonly options?: ConditionOptions | null;
}

export interface ActionData {
  readonly op: string;
  readonly field?: string | null;
  readonly value?: unknown;
  readonly options?: ActionOptions | null;
}

export type Stage = "pre" | "post" | null;

export class Rule {
  readonly id: string | undefined;
  readonly stage: Stage;
  readonly conditionsOp: "and" | "or";
  readonly conditions: Condition[];
  readonly actions: Action[];

  constructor(data: {
    readonly id?: string;
    readonly stage?: Stage;
    readonly conditionsOp: "and" | "or";
    readonly conditions: readonly ConditionData[];
    readonly actions: readonly ActionData[];
  }) {
    this.id = data.id;
    this.stage = data.stage ?? null;
    this.conditionsOp = data.conditionsOp;
    this.conditions = data.conditions.map(
      (each) => new Condition(each.op, each.field, ruleValueOf(each), each.options),
    );
    this.actions = data.actions.map(
      (each) => new Action(each.op, each.field ?? null, ruleValueOf(each), each.options),
    );
  }

  evalConditions(object: RuleTransaction): boolean {
    if (this.conditions.length === 0) {
      return false;
    }

    return this.conditionsOp === "or"
      ? this.conditions.some((condition) => condition.eval(object))
      : this.conditions.every((condition) => condition.eval(object));
  }

  execActions(object: RuleTransaction): RuleTransaction {
    const result = execActions(this.actions, { ...object });
    const changes: RuleTransaction = {};

    for (const key of Object.keys(result)) {
      if (result[key] !== object[key]) {
        changes[key] = result[key];
      }
    }

    return changes;
  }

  exec(object: RuleTransaction): RuleTransaction | null {
    return this.evalConditions(object) ? this.execActions(object) : null;
  }

  apply(object: RuleTransaction): RuleTransaction {
    return { ...object, ...this.exec(object) };
  }

  getId(): string | undefined {
    return this.id;
  }
}

const OP_SCORES = new Map([
  ["is", 10],
  ["isNot", 10],
  ["oneOf", 9],
  ["notOneOf", 9],
  ["isapprox", 5],
  ["isbetween", 5],
  ["gt", 1],
  ["gte", 1],
  ["lt", 1],
  ["lte", 1],
]);

const EXACT = new Set(["is", "isNot", "isapprox", "oneOf", "notOneOf"]);

const score = (rule: Rule): number => {
  let total = 0;

  for (const { op } of rule.conditions) {
    total += OP_SCORES.get(op) ?? 0;
  }

  return rule.conditions.every((condition) => EXACT.has(condition.op)) ? total * 2 : total;
};

const rankStage = (rules: Rule[]): Rule[] => {
  const scores = new Map(rules.map((rule) => [rule, score(rule)]));

  return [...rules].toSorted((a, b) => defined(scores.get(a)) - defined(scores.get(b)));
};

export const rankRules = (rules: Iterable<Rule>): Rule[] => {
  const all = [...rules];

  return [
    ...rankStage(all.filter((rule) => rule.stage === "pre")),
    ...rankStage(all.filter((rule) => rule.stage !== "pre" && rule.stage !== "post")),
    ...rankStage(all.filter((rule) => rule.stage === "post")),
  ];
};

const namedIds = function* namedIds(rule: Rule, field: string): Generator<RuleValue> {
  for (const condition of rule.conditions) {
    if (condition.type !== "id" || condition.field !== field) {
      continue;
    }

    if (condition.op === "is" || condition.op === "isNot") {
      yield condition.value;
    } else if (
      (condition.op === "oneOf" || condition.op === "notOneOf") &&
      isList(condition.value)
    ) {
      yield* condition.value;
    }
  }

  for (const action of rule.actions) {
    if (action.type === "id" && action.field === field && action.op === "set") {
      yield action.value;
    }
  }
};

export const iterateIds = (
  rules: readonly Rule[],
  fieldName: string,
  func: (rule: Rule, id: RuleValue) => boolean | undefined,
) => {
  for (const rule of rules) {
    for (const id of namedIds(rule, fieldName)) {
      if (func(rule, id) === true) {
        break;
      }
    }
  }
};
