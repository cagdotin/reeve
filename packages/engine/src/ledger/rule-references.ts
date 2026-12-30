import { Predicate } from "effect";
import { eq } from "drizzle-orm";
import type { Db } from "../db/open.ts";
import * as t from "../db/schema.ts";

export interface RuleItem {
  readonly field?: string;
  readonly op?: string;
  readonly value?: unknown;
}

type RuleRow = typeof t.rules.$inferSelect;

export const namedInRule = (rule: RuleRow, field: string): ReadonlySet<string> =>
  new Set(
    [...(rule.conditions as RuleItem[]), ...(rule.actions as RuleItem[])]
      .filter((item) => item.field === field)
      .flatMap((item) => (Array.isArray(item.value) ? (item.value as unknown[]) : [item.value]))
      .filter((value): value is string => Predicate.isString(value)),
  );

export const moveInRules = (db: Db, field: string, from: ReadonlySet<string>, to: string) => {
  const swap = (value: unknown): unknown => {
    if (Predicate.isString(value) && from.has(value)) {
      return to;
    }

    if (Array.isArray(value)) {
      return [...new Set(value.map(swap))];
    }

    return value;
  };

  const fix = (items: unknown) =>
    (items as RuleItem[]).map((item) =>
      item.field === field ? { ...item, value: swap(item.value) } : item,
    );

  for (const rule of db.select().from(t.rules).all()) {
    if (![...namedInRule(rule, field)].some((id) => from.has(id))) {
      continue;
    }

    db.update(t.rules)
      .set({ conditions: fix(rule.conditions), actions: fix(rule.actions) })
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

  const without = (values: readonly unknown[]) =>
    values.filter((value) => !Predicate.isString(value) || !gone.has(value));

  for (const rule of db.select().from(t.rules).all()) {
    if (![...namedInRule(rule, field)].some((id) => gone.has(id))) {
      continue;
    }

    const conditions = (rule.conditions as RuleItem[]).map((item) =>
      item.field === field && Array.isArray(item.value)
        ? { ...item, value: without(item.value) }
        : item,
    );

    const actions = (rule.actions as RuleItem[]).filter(
      (item) => item.field !== field || !Predicate.isString(item.value) || !gone.has(item.value),
    );

    const hopeless = conditions.some(
      (item) =>
        item.field === field &&
        (Array.isArray(item.value)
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
