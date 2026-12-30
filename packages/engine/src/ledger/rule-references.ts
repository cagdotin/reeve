import { Predicate, Schema } from "effect";
import { eq } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";

const RuleItems = Schema.Array(Schema.Record(Schema.String, Schema.Json));

export const ruleItems = Schema.decodeUnknownSync(RuleItems);

const isList = Schema.is(Schema.Array(Schema.Json));

type RuleItem = (typeof RuleItems.Type)[number];

type RuleRow = typeof t.rules.$inferSelect;

export const namedInRule = (rule: RuleRow, field: string): ReadonlySet<string> =>
  new Set(
    [...ruleItems(rule.conditions), ...ruleItems(rule.actions)]
      .filter((item) => item.field === field)
      .flatMap((item) => (isList(item.value) ? item.value : [item.value]))
      .filter(Predicate.isString),
  );

export const moveInRules = (db: Db, field: string, from: ReadonlySet<string>, to: string) => {
  const swap = (value: Schema.Json): Schema.Json => {
    if (Predicate.isString(value) && from.has(value)) {
      return to;
    }

    if (isList(value)) {
      return [...new Set(value.map(swap))];
    }

    return value;
  };

  const fix = (items: readonly RuleItem[]) =>
    items.map((item) =>
      item.field === field && item.value !== undefined
        ? { ...item, value: swap(item.value) }
        : item,
    );

  for (const rule of db.select().from(t.rules).all()) {
    if (![...namedInRule(rule, field)].some((id) => from.has(id))) {
      continue;
    }

    db.update(t.rules)
      .set({ conditions: fix(ruleItems(rule.conditions)), actions: fix(ruleItems(rule.actions)) })
      .where(eq(t.rules.id, rule.id))
      .run();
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

  const without = (values: readonly Schema.Json[]) =>
    values.filter((value) => !Predicate.isString(value) || !gone.has(value));

  for (const rule of db.select().from(t.rules).all()) {
    if (![...namedInRule(rule, field)].some((id) => gone.has(id))) {
      continue;
    }

    const conditions = ruleItems(rule.conditions).map((item) =>
      item.field === field && isList(item.value) ? { ...item, value: without(item.value) } : item,
    );

    const actions = ruleItems(rule.actions).filter(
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
      db.update(t.rules)
        .set({
          conditions: conditions.filter(
            (item) =>
              item.field !== field || !Predicate.isString(item.value) || !gone.has(item.value),
          ),
          actions,
        })
        .where(eq(t.rules.id, rule.id))
        .run();
    }
  }
};
