import { Schema, Predicate } from "effect";
import { Rule as RuleSchema, RuleStage as RuleStageSchema } from "@reeve/contract/catalog";
import { ruleCategory } from "@reeve/contract/rules";
import type {
  RuleAction,
  RuleCondition,
  RuleEntity,
  RuleStage,
  StoredAction,
  StoredCondition,
  StoredRule,
} from "./types.ts";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { invalid, newId, notFound } from "../book.ts";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { assert, RuleError } from "./rule-error.ts";
import { rankRules, Rule } from "./rule.ts";
import { defined } from "../defined.ts";
import type { ActionData, ConditionData, Stage } from "./rule.ts";
import type { ConditionOptions } from "./condition.ts";
import { idsIn, ruleValueOf } from "./value.ts";
import { nowMillis } from "../clock.ts";
import { changeRow } from "../db/change.ts";
import { findAccount, isBalance, isIncomeOrExpense, nameOf } from "../ledger/account-row.ts";

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

type RuleRow = typeof t.rules.$inferSelect;

const isStoredAction = (item: unknown): item is StoredAction =>
  Predicate.hasProperty(item, "op") && Predicate.isString(item.op);

const isStoredCondition = (item: unknown): item is StoredCondition =>
  isStoredAction(item) && Predicate.isString(item.field);

export interface RuleColumns extends Pick<StoredRule, "stage" | "conditionsOp"> {
  readonly id?: string;
  readonly conditions: unknown;
  readonly actions: unknown;
}

const isStage = Schema.is(RuleStageSchema);

const isJoin = Schema.is(RuleSchema.fields.conditionsOp);

const framed = <Row extends RuleColumns>(row: Row): Row => ({
  ...row,
  stage: isStage(row.stage) ? row.stage : "default",
  conditionsOp: isJoin(row.conditionsOp) ? row.conditionsOp : "and",
});

const storedConditions = ({ conditions }: RuleColumns): readonly StoredCondition[] => {
  assert(Array.isArray(conditions), "internal", "The rule's stored conditions are not a list");
  const items: readonly unknown[] = conditions;
  return items.map((item) => {
    const field = Predicate.hasProperty(item, "field") ? item.field : undefined;
    assert(isStoredCondition(item), "internal", `Invalid condition field: ${String(field)}`);
    return item;
  });
};

const storedActions = ({ actions }: RuleColumns): readonly StoredAction[] => {
  assert(Array.isArray(actions), "internal", "The rule's stored actions are not a list");
  const items: readonly unknown[] = actions;
  return items.map((item) => {
    const op = Predicate.hasProperty(item, "op") ? item.op : undefined;
    assert(isStoredAction(item), "internal", `Invalid action operation: ${String(op)}`);
    return item;
  });
};

const orProblem = <A>(read: () => A): A | RuleError => {
  try {
    return read();
  } catch (error) {
    if (Schema.is(RuleError)(error)) {
      return error;
    }
    throw error;
  }
};

const isProblem = Schema.is(RuleError);

type WholeRule = Required<RuleColumns>;

const storedRuleOf = (row: WholeRule): StoredRule => {
  assert(isStage(row.stage), "internal", `Invalid stage: ${JSON.stringify(row.stage)}`);
  assert(
    isJoin(row.conditionsOp),
    "internal",
    `Invalid join of conditions: ${JSON.stringify(row.conditionsOp)}`,
  );
  return {
    id: row.id,
    stage: row.stage,
    conditionsOp: row.conditionsOp,
    conditions: storedConditions(row),
    actions: storedActions(row),
  };
};

export const readRule = (row: WholeRule): StoredRule | null => {
  const read = orProblem(() => storedRuleOf(row));
  return isProblem(read) ? null : read;
};

export const readableItems = (row: WholeRule): StoredRule => ({
  ...framed(row),
  conditions: Array.isArray(row.conditions) ? row.conditions.filter(isStoredCondition) : [],
  actions: Array.isArray(row.actions) ? row.actions.filter(isStoredAction) : [],
});

const conditionOptions = ({ options }: StoredCondition): ConditionOptions => ({
  inflow: Predicate.hasProperty(options, "inflow") && options.inflow === true,
  outflow: Predicate.hasProperty(options, "outflow") && options.outflow === true,
});

const conditionData = (condition: StoredCondition): ConditionData => {
  const { op, field, value } = condition;
  if (field === "amount_inflow") {
    return { op, field: "amount", value, options: { inflow: true } };
  }
  if (field === "amount_outflow") {
    return { op, field: "amount", value, options: { outflow: true } };
  }
  return { op, field, value, options: conditionOptions(condition) };
};

interface ActionParts {
  readonly op: string;
  readonly field?: string;
  readonly value: unknown;
  readonly template?: string;
  readonly formula?: string;
  readonly splitIndex?: number;
}

const actionParts = (action: StoredAction): ActionParts => {
  const parts: Mutable<ActionParts> = { op: action.op, value: action.value };
  if (Predicate.isString(action.field)) {
    parts.field = action.field;
  }
  if (action.template !== undefined) {
    parts.template = String(action.template);
  }
  if (action.formula !== undefined) {
    parts.formula = String(action.formula);
  }
  if (Predicate.isNumber(action.splitIndex)) {
    parts.splitIndex = action.splitIndex;
  }
  return parts;
};

export const categorySetBy = (actions: readonly StoredAction[]): string | null =>
  ruleCategory(actions.map(actionParts));

const actionData = (action: StoredAction): ActionData => {
  const { op, field, value, ...options } = actionParts(action);
  if (op === "set") {
    assert(
      action.template === undefined || Predicate.isString(action.template),
      "invalid-template",
      "Invalid Handlebars template",
    );
    assert(field !== undefined, "internal", `Invalid field for action: ${String(action.field)}`);
    return { op, field, value, options };
  }

  if (op === "set-split-amount") {
    const { template: _template, ...split } = options;
    return Predicate.isString(action.method)
      ? { op, value, options: { ...split, method: action.method } }
      : { op, value, options: split };
  }
  return { op, value };
};

const toStage = (stage: string): Stage => {
  if (stage === "pre") {
    return "pre";
  }
  if (stage === "post") {
    return "post";
  }
  return null;
};

interface RuleDefinition {
  readonly id?: string;
  readonly stage: RuleStage;
  readonly conditionsOp: "and" | "or";
  readonly conditions: readonly RuleCondition[];
  readonly actions: readonly RuleAction[];
}

const makeRule = (rule: RuleColumns): Rule => {
  const data = {
    stage: toStage(rule.stage),
    conditionsOp: rule.conditionsOp,
    conditions: storedConditions(rule).map(conditionData),
    actions: storedActions(rule).map(actionData),
  };
  return new Rule(rule.id === undefined ? data : { ...data, id: rule.id });
};

export const validRule = (rule: RuleColumns): Rule => {
  try {
    return makeRule(rule);
  } catch (error) {
    if (Schema.is(RuleError)(error)) {
      return invalid(error.message);
    }
    throw error;
  }
};

export interface LoadedRule {
  readonly entity: StoredRule;
  readonly rule: Rule;
}

const loadRule = (row: WholeRule): LoadedRule | RuleError =>
  orProblem(() => {
    const entity = storedRuleOf(row);
    return { entity, rule: makeRule(entity) };
  });

const isShown = Schema.is(RuleSchema);

const NOT_SAID = "It holds something the rules of this reeve have no form for";

export const shownRule = (row: WholeRule): RuleEntity => {
  const loaded = loadRule(row);
  const { id, stage, conditionsOp } = framed(row);
  const { conditions, actions } = row;
  const shown = { id, stage, conditionsOp, conditions, actions };
  if (!isProblem(loaded) && isShown(shown)) {
    return shown;
  }
  const reason = isProblem(loaded) ? loaded.message : NOT_SAID;
  return {
    id,
    stage,
    conditionsOp,
    conditions: [],
    actions: [],
    unreadable: { reason, runs: !isProblem(loaded), conditions, actions },
  };
};

export const ruleProblem = (row: WholeRule): string | null => {
  const loaded = loadRule(row);
  return isProblem(loaded) ? loaded.message : null;
};

export const ruleRows = (db: Db): RuleRow[] =>
  db
    .select()
    .from(t.rules)
    .orderBy(asc(t.rules.createdAt), sql`rowid`)
    .all();

export const loadRules = (db: Db): LoadedRule[] =>
  ruleRows(db).flatMap((row) => {
    const loaded = loadRule(row);
    return isProblem(loaded) ? [] : [loaded];
  });

export const rankedRules = (db: Db): LoadedRule[] => {
  const loaded = new Map(loadRules(db).map((each) => [each.rule, each]));
  return rankRules(loaded.keys()).map((rule) => defined(loaded.get(rule)));
};

export const getRuleRow = (db: Db, id: string): RuleRow =>
  db.select().from(t.rules).where(eq(t.rules.id, id)).get() ?? notFound("rule", id);

const ID_OPS = new Set(["is", "isNot", "oneOf", "notOneOf"]);

const EXISTS = new Map<string, (db: Db, id: string) => boolean>(
  Object.entries({
    account: (db, id) => isBalance(findAccount(db, id)),
    category: (db, id) => isIncomeOrExpense(findAccount(db, id)),
    category_group: (db, id) =>
      db.select().from(t.categoryGroups).where(eq(t.categoryGroups.id, id)).get() !== undefined,
    payee: (db, id) => nameOf(db, t.payees, id) !== null,
  }),
);

type RuleItems = Pick<StoredRule, "conditions" | "actions">;

export const namedValues = (rule: RuleItems) => [
  ...rule.conditions.filter((each) => ID_OPS.has(each.op)),
  ...rule.actions.flatMap(({ op, field, value, template, formula }) =>
    op === "set" && Predicate.isString(field) && template === undefined && formula === undefined
      ? [{ field, value }]
      : [],
  ),
];

const namedIds = (rule: RuleItems) =>
  namedValues(rule).flatMap((each) =>
    idsIn(ruleValueOf(each)).flatMap((id) => (id === "" ? [] : [{ field: each.field, id }])),
  );

export const refuseMissingNames = (db: Db, rule: RuleItems, kept?: RuleItems) => {
  const known = new Set(kept === undefined ? [] : namedIds(kept).map((each) => each.id));
  for (const { field, id } of namedIds(rule)) {
    const exists = EXISTS.get(field);
    if (exists?.(db, id) === false && !known.has(id)) {
      notFound(field.replace("_", " "), id);
    }
  }
};

export const storedRule = (db: Db, id: string): StoredRule => readableItems(getRuleRow(db, id));

type NewRule = Pick<StoredRule, "stage" | "conditionsOp" | "conditions" | "actions"> & {
  readonly id?: string;
};

export const addRule = (db: Db, rule: NewRule): string => {
  const id = rule.id ?? newId();
  db.insert(t.rules)
    .values({
      id,
      stage: rule.stage,
      conditionsOp: rule.conditionsOp,
      conditions: [...rule.conditions],
      actions: [...rule.actions],
      createdAt: nowMillis(),
    })
    .run();
  return id;
};

export const insertRule = (db: Db, rule: RuleDefinition): RuleEntity => {
  validRule(rule);
  return shownRule(getRuleRow(db, addRule(db, rule)));
};

export const updateRule = (db: Db, id: string, change: Partial<RuleColumns>): RuleEntity => {
  const next = { ...framed(getRuleRow(db, id)), ...change, id };
  validRule(next);
  changeRow(db, t.rules, id, {
    stage: next.stage,
    conditionsOp: next.conditionsOp,
    conditions: next.conditions,
    actions: next.actions,
  });
  return shownRule(getRuleRow(db, id));
};

export const deleteRules = (db: Db, ids: readonly string[]) => {
  for (const id of ids) {
    getRuleRow(db, id);
  }
  const linked = new Set(
    ids.length === 0
      ? []
      : db
          .select({ ruleId: t.schedules.ruleId })
          .from(t.schedules)
          .where(inArray(t.schedules.ruleId, [...ids]))
          .all()
          .map((row) => row.ruleId),
  );
  const deleted = ids.filter((id) => !linked.has(id));
  if (deleted.length > 0) {
    db.delete(t.rules).where(inArray(t.rules.id, deleted)).run();
  }
  return { deleted, kept: ids.filter((id) => linked.has(id)) };
};
