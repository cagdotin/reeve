import { Predicate, Schema } from "effect";
import { eq } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";
import { changeRow } from "../db/change.ts";
import { readableItems, readRule } from "../rules/store.ts";
import type { StoredCondition } from "../rules/types.ts";

const isRecord = Schema.is(Schema.Record(Schema.String, Schema.Json));

type RuleRow = typeof t.rules.$inferSelect;

const isList = Schema.is(Schema.Array(Schema.Unknown));

export const namedInRule = (rule: RuleRow, field: string): ReadonlySet<string> => {
  const { conditions, actions } = readableItems(rule);
  return new Set(
    [...conditions, ...actions]
      .filter((item) => item.field === field)
      .flatMap((item) => (isList(item.value) ? item.value : [item.value]))
      .filter(Predicate.isString),
  );
};

export const moveInRules = (db: Db, field: string, from: ReadonlySet<string>, to: string) => {
  const swapOne = (value: StoredCondition["value"]) =>
    Predicate.isString(value) && from.has(value) ? to : value;
  const swap = (value: StoredCondition["value"]) =>
    isList(value) ? [...new Set(value.map(swapOne))] : swapOne(value);

  const fix = (items: RuleRow["conditions"]) =>
    isList(items)
      ? items.map((item) =>
          isRecord(item) && item.field === field && item.value !== undefined
            ? { ...item, value: swap(item.value) }
            : item,
        )
      : items;

  for (const rule of db.select().from(t.rules).all()) {
    if (![...namedInRule(rule, field)].some((id) => from.has(id))) {
      continue;
    }
    changeRow(db, t.rules, rule.id, {
      conditions: fix(rule.conditions),
      actions: fix(rule.actions),
    });
  }
};

export const dropFromRules = (db: Db, field: string, gone: ReadonlySet<string>) => {
  const scheduled = new Set(
    db
      .select({ ruleId: t.schedules.ruleId })
      .from(t.schedules)
      .all()
      .map((row) => row.ruleId),
  );
  const without = (values: readonly StoredCondition["value"][]) =>
    values.filter((value) => !Predicate.isString(value) || !gone.has(value));
  for (const rule of db.select().from(t.rules).all()) {
    const read = readRule(rule);
    if (read === null || ![...namedInRule(rule, field)].some((id) => gone.has(id))) {
      continue;
    }
    const conditions = read.conditions.map((item) =>
      item.field === field && isList(item.value) ? { ...item, value: without(item.value) } : item,
    );
    const actions = read.actions.filter(
      (item) => item.field !== field || !Predicate.isString(item.value) || !gone.has(item.value),
    );
    const hopeless = conditions.some(
      (item) =>
        item.field === field &&
        (isList(item.value)
          ? item.value.length === 0
          : Predicate.isString(item.value) && gone.has(item.value)),
    );

    if ((hopeless || actions.length === 0) && !scheduled.has(rule.id)) {
      db.delete(t.rules).where(eq(t.rules.id, rule.id)).run();
    } else {
      changeRow(db, t.rules, rule.id, {
        conditions: conditions.filter(
          (item) =>
            item.field !== field || !Predicate.isString(item.value) || !gone.has(item.value),
        ),
        actions,
      });
    }
  }
};
