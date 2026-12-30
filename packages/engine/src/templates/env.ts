import { Schema } from "effect";
import { eq, isNotNull, sql } from "drizzle-orm";
import type { BudgetType } from "@reeve/contract";
import {
  currentMonth,
  dayToInt,
  intToDay,
  intToMonth,
  monthToInt,
  prevMonth,
  today,
} from "@reeve/contract/rules";
import type { MonthResult } from "@reeve/contract/rules";
import { readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { budgetRow, computeMonths } from "../budget/view.ts";
import { listCategories } from "../ledger/categories.ts";
import type { TemplateEnv } from "./context.ts";
import type {
  ScheduledTransaction,
  ScheduleStore,
  StoredSchedule,
  TransactionQuery,
} from "./schedule.ts";
import { rowReader } from "../db/rows.ts";
import * as t from "../db/schema.ts";
import { readableItems } from "../rules/store.ts";

const IN_BUDGET = `EXISTS (
  SELECT 1 FROM postings q JOIN accounts b ON b.id = q.account_id
  WHERE q.transaction_id = p.transaction_id AND b.on_budget = 1)`;

const CATEGORY_LINES = `
  SELECT p.transaction_id AS tid,
         CASE WHEN a.system IS NULL THEN p.account_id END AS category, -p.amount AS amount
  FROM postings p JOIN accounts a ON a.id = p.account_id
  WHERE a.type IN ('expense', 'income') AND ${IN_BUDGET}
  UNION ALL
  SELECT p.transaction_id, p.category_id, -p.amount
  FROM postings p JOIN accounts a ON a.id = p.account_id
  WHERE p.category_id IS NOT NULL AND a.on_budget = 0 AND ${IN_BUDGET}`;

const ScheduledRows = rowReader(
  Schema.Struct({
    date: Schema.Int,
    amount: Schema.Int,
    schedule: Schema.NullOr(Schema.String),
    category: Schema.NullOr(Schema.String),
  }),
);

const transactionsOf = (book: Book, query: TransactionQuery): ScheduledTransaction[] => {
  const where: string[] = [];
  const params: (string | number)[] = [];

  if (query.category !== undefined) {
    where.push("x.category = ?");
    params.push(query.category);
  }

  if (query.schedules !== undefined) {
    if (query.schedules.length === 0) {
      return [];
    }

    where.push(`t.schedule_id IN (${query.schedules.map(() => "?").join(", ")})`);
    params.push(...query.schedules);
  }

  if (query.unlinked === true) {
    where.push("t.schedule_id IS NULL");
  }

  if (query.after !== undefined) {
    where.push("t.date > ?");
    params.push(dayToInt(query.after));
  }

  if (query.from !== undefined) {
    where.push("t.date >= ?");
    params.push(dayToInt(query.from));
  }

  if (query.before !== undefined) {
    where.push("t.date < ?");
    params.push(dayToInt(query.before));
  }

  const statement = book.client.prepare(
    `SELECT t.date AS date, x.amount AS amount, t.schedule_id AS schedule, x.category AS category
       FROM (${CATEGORY_LINES}) x JOIN transactions t ON t.id = x.tid
       ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY t.date`,
  );

  return ScheduledRows.all(statement, ...params).map((row) => ({
    ...row,
    date: intToDay(row.date),
  }));
};

interface ScheduleRows {
  readonly schedule: typeof t.schedules.$inferSelect;
  readonly rule: typeof t.rules.$inferSelect;
}

const storedScheduleOf = ({ schedule, rule }: ScheduleRows): StoredSchedule => {
  const { id, name, completed, nextDate } = schedule;
  const { conditions, actions } = readableItems(rule);

  return {
    id,
    name,
    completed,
    nextDate: nextDate === null ? null : intToDay(nextDate),
    conditions,
    actions,
  };
};

export const bookSchedules = (book: Book): ScheduleStore => ({
  active: () =>
    book.db
      .select({ id: t.schedules.id, name: t.schedules.name })
      .from(t.schedules)
      .where(isNotNull(t.schedules.name))
      .orderBy(t.schedules.createdAt)
      .all(),
  find: (ref) => {
    const key = ref.scheduleId ?? ref.name;

    const named =
      ref.scheduleId === undefined || ref.scheduleId === ""
        ? sql`TRIM(${t.schedules.name}) = ${key}`
        : eq(t.schedules.id, ref.scheduleId);

    const row =
      key === undefined
        ? undefined
        : book.db
            .select({ schedule: t.schedules, rule: t.rules })
            .from(t.schedules)
            .innerJoin(t.rules, eq(t.rules.id, t.schedules.ruleId))
            .where(named)
            .limit(1)
            .get();

    return row === undefined ? undefined : storedScheduleOf(row);
  },
  transactions: (query) => transactionsOf(book, query),
});

const FirstMonth = rowReader(Schema.Struct({ month: Schema.NullOr(Schema.Int) }));

const CELLS = [
  ["budget-", "budgeted"],
  ["leftover-", "balance"],
  ["sum-amount-", "spent"],
] as const;

const averageStartMonth = (month: string, now: string) => {
  const previous = prevMonth(month);

  return previous >= now ? prevMonth(now) : previous;
};

export interface BookEnv extends TemplateEnv {
  readonly type: BudgetType;
  readonly goal: (month: string, category: string) => number | null;
  readonly invalidate: () => void;
}

export const bookEnv = (book: Book, month: string): BookEnv => {
  const settings = readSettings(book.db);
  const type = settings.budgetType;
  let computed: ReadonlyMap<string, MonthResult> | null = null;

  const monthResult = (at: string) => {
    computed ??= computeMonths(book, month).months;

    return computed.get(at);
  };

  const categoryIn = (at: string, id: string) =>
    monthResult(at)?.categories.find((row) => row.id === id);

  const value = (at: string, key: string): number => {
    const result = monthResult(at);

    if (result === undefined) {
      return 0;
    }

    const { summary } = result;

    if (key === "to-budget") {
      return summary.type === "envelope" ? summary.toBudget : 0;
    }

    if (key === "total-income") {
      return summary.income;
    }

    if (key === "total-saved") {
      return summary.type === "tracking" ? summary.budgetedSaved : 0;
    }

    for (const [prefix, cell] of CELLS) {
      if (!key.startsWith(prefix)) {
        continue;
      }

      const row = categoryIn(at, key.slice(prefix.length));

      return row === undefined ? 0 : row[cell];
    }

    return 0;
  };

  const categories = () =>
    listCategories(book).flatMap((group) =>
      group.categories.map((category) => ({
        id: category.id,
        name: category.name,
        isIncome: category.isIncome,
      })),
    );

  const firstActivityMonth = (category: string, endMonth: string): string | null => {
    const end = monthToInt(endMonth);

    const { month: first } = FirstMonth.one(
      book.client.prepare(
        `SELECT min(month) AS month FROM (
           SELECT month FROM budgets WHERE budget_type = ? AND category_id = ? AND month <= ?
           UNION ALL
           SELECT t.date / 100 FROM (${CATEGORY_LINES}) x JOIN transactions t ON t.id = x.tid
           WHERE x.category = ? AND t.date / 100 <= ?)`,
      ),
      type,
      category,
      end,
      category,
      end,
    );

    return first === null ? null : intToMonth(first);
  };

  const now = today();

  return {
    type,
    isTracking: type === "tracking",
    hideFraction: settings.hideFraction,
    today: now,
    value,
    carryover: (at, id) => categoryIn(at, id)?.carryover ?? false,
    categories,
    categoryAverage: (at, maxMonths, category) => {
      const first = averageStartMonth(at, currentMonth());
      const firstActivity = firstActivityMonth(category, first);
      const averaged: string[] = [];
      let previous = first;

      for (let i = 0; i < maxMonths; i += 1) {
        if (firstActivity !== null && previous < firstActivity) {
          break;
        }

        averaged.push(previous);
        previous = prevMonth(previous);
      }

      if (averaged.length === 0) {
        return 0;
      }

      const total = averaged.reduce((sum, at2) => sum + value(at2, `sum-amount-${category}`), 0);

      return Math.round(total / averaged.length);
    },
    schedules: bookSchedules(book),
    goal: (at, category) => budgetRow(book, type, at, category)?.goal ?? null,
    invalidate: () => {
      computed = null;
    },
  };
};
