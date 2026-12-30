import { Predicate, Schema } from "effect";
import type { AgeOfMoneyReport, TimeFrameMode } from "./types.ts";
import {
  addDays,
  daysBetween,
  dayToInt,
  firstDay,
  intToDay,
  lastDay,
  monthOf,
  monthRange,
  today as todayOf,
} from "@reeve/contract/rules";
import type { AccountScope } from "@reeve/contract/catalog";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";
import { resolveTimeFrame, weekOf } from "./dates.ts";
import {
  allOf,
  inIds,
  readLines,
  reportFilters,
  scopeIds,
  sqlOf,
  transactionBounds,
} from "./lines.ts";
import type { Condition, ConditionsOp, Where } from "./lines.ts";
import { defined } from "../defined.ts";

export type Granularity = "daily" | "weekly" | "monthly";

export interface Flow {
  readonly date: string;
  readonly amount: number;
}

export interface Age {
  readonly date: string;
  readonly age: number;
}

const DatedAmount = rowReader(Schema.Struct({ date: Schema.Finite, amount: Schema.Finite }));

export const classifyFlows = <F extends Flow>(flows: readonly F[]) => ({
  income: flows.filter((flow) => flow.amount > 0),
  expenses: flows.filter((flow) => flow.amount <= 0),
});

export const calculateAgeOfMoney = (income: readonly Flow[], expenses: readonly Flow[]) => {
  const byDate = (a: Flow, b: Flow) => a.date.localeCompare(b.date);
  const lots = income.toSorted(byDate).map((flow) => ({ date: flow.date, left: flow.amount }));
  const ages: Age[] = [];
  let lot = 0;
  let insufficientData = false;

  for (const expense of expenses.toSorted(byDate)) {
    let left = Math.abs(expense.amount);
    let lastLot: string | null = null;

    while (left > 0 && lot < lots.length) {
      const current = defined(lots[lot]);

      if (current.left > 0) {
        const taken = Math.min(current.left, left);
        current.left -= taken;
        left -= taken;
        lastLot = current.date;
      }

      if (current.left <= 0) {
        lot += 1;
      }
    }

    if (left > 0) {
      insufficientData = true;
    }

    if (lastLot !== null) {
      ages.push({ date: expense.date, age: Math.max(0, daysBetween(lastLot, expense.date)) });
    }
  }

  return { ages, insufficientData };
};

export const calculateAverageAge = (ages: readonly Age[], count = 10): number | null => {
  if (ages.length === 0) {
    return null;
  }

  const last = ages.slice(-count);

  return Math.round(last.reduce((sum, each) => sum + each.age, 0) / last.length);
};

export const periodKey = (day: string, granularity: Granularity): string => {
  if (granularity === "daily") {
    return day;
  }

  if (granularity === "weekly") {
    return weekOf(day, 1);
  }

  return monthOf(day);
};

export const generatePeriods = (start: string, end: string, granularity: Granularity): string[] => {
  if (granularity === "monthly") {
    return monthRange(monthOf(start), monthOf(end));
  }

  const periods: string[] = [];
  const step = granularity === "daily" ? 1 : 7;

  for (let day = granularity === "daily" ? start : weekOf(start, 1); day <= end;) {
    periods.push(day);
    day = addDays(day, step);
  }

  return periods;
};

export const calculateGraphData = (
  ages: readonly Age[],
  startMonth: string,
  endMonth: string,
  granularity: Granularity = "monthly",
  today: string = todayOf(),
): { date: string; ageOfMoney: number }[] => {
  let end = lastDay(endMonth);

  if (granularity !== "monthly" && end > today) {
    end = today;
  }

  const byPeriod = Map.groupBy(ages, (each) => periodKey(each.date, granularity));
  const points: { date: string; ageOfMoney: number }[] = [];
  let latest: number[] = [];

  for (const period of generatePeriods(firstDay(startMonth), end, granularity)) {
    const ended = (byPeriod.get(period) ?? []).map((each) => each.age);
    latest = [...latest, ...ended].slice(-10);

    if (latest.length > 0) {
      points.push({
        date: period,
        ageOfMoney: Math.round(latest.reduce((sum, age) => sum + age, 0) / latest.length),
      });
    }
  }

  return points;
};

export const calculateTrend = (
  points: readonly { ageOfMoney: number }[],
): "up" | "down" | "stable" => {
  if (points.length < 2) {
    return "stable";
  }

  const diff = defined(points.at(-1)).ageOfMoney - defined(points.at(-2)).ageOfMoney;

  if (diff > 2) {
    return "up";
  }

  if (diff < -2) {
    return "down";
  }

  return "stable";
};

const INVERSE = new Map([
  ["is", "isNot"],
  ["isNot", "is"],
  ["oneOf", "notOneOf"],
  ["notOneOf", "oneOf"],
  ["onBudget", "offBudget"],
  ["offBudget", "onBudget"],
  ["contains", "doesNotContain"],
  ["doesNotContain", "contains"],
]);

const TRANSFER_ON_BUDGET = "(SELECT on_budget FROM accounts WHERE id = l.transfer_account)";

const transferAccountSql = ({ op, value }: Omit<Condition, "field">): Where | null => {
  const id = "l.transfer_account";

  switch (op) {
    case "is": {
      return sqlOf(`${id} = ?`, String(value));
    }

    case "isNot": {
      return sqlOf(`${id} IS NOT ?`, String(value));
    }

    case "oneOf": {
      if (!Array.isArray(value)) {
        return null;
      }

      if (value.length === 0) {
        return sqlOf("0");
      }

      return sqlOf(`${id} IN (${value.map(() => "?").join(", ")})`, ...value.map(String));
    }

    case "notOneOf": {
      if (!Array.isArray(value)) {
        return null;
      }

      if (value.length === 0) {
        return sqlOf(`${id} IS NOT NULL`);
      }

      return sqlOf(`${id} NOT IN (${value.map(() => "?").join(", ")})`, ...value.map(String));
    }

    case "onBudget": {
      return sqlOf(`${TRANSFER_ON_BUDGET} = 1`);
    }

    case "offBudget": {
      return sqlOf(`${TRANSFER_ON_BUDGET} = 0`);
    }

    case "contains": {
      return Predicate.isString(value)
        ? sqlOf("lower(l.transfer_name) LIKE ?", `%${value.toLowerCase()}%`)
        : null;
    }

    case "doesNotContain": {
      return Predicate.isString(value)
        ? sqlOf("lower(l.transfer_name) NOT LIKE ?", `%${value.toLowerCase()}%`)
        : null;
    }

    default: {
      return null;
    }
  }
};

export const transferInclusion = (
  conditions: readonly Condition[],
  op: ConditionsOp = "and",
): Where => {
  const base = `(l.transfer_account IS NULL OR ${TRANSFER_ON_BUDGET} = 0)`;
  const accounts = conditions.filter((condition) => condition.field === "account");

  if (accounts.length === 0) {
    return sqlOf(base);
  }

  const negations: Where[] = [];

  for (const condition of accounts) {
    const inverse = INVERSE.get(condition.op);

    const clause =
      inverse === undefined ? null : transferAccountSql({ op: inverse, value: condition.value });

    if (clause === null) {
      return sqlOf(base);
    }

    negations.push(clause);
  }

  const outside = negations.map((each) => `(${each.sql})`).join(op === "and" ? " OR " : " AND ");

  return {
    sql: `(${base} OR (${TRANSFER_ON_BUDGET} = 1 AND (${outside})))`,
    params: negations.flatMap((each) => each.params),
  };
};

export interface AgeOfMoneyInput {
  readonly start?: string;
  readonly end?: string;
  readonly mode?: TimeFrameMode;
  readonly granularity?: Granularity;
  readonly conditions?: readonly Condition[];
  readonly conditionsOp?: ConditionsOp;
  readonly scope?: AccountScope;
}

const scopedTransfers = (book: Book, input: AgeOfMoneyInput): Where => {
  const inclusion = transferInclusion(input.conditions ?? [], input.conditionsOp);
  const ids = scopeIds(book, input.scope);

  if (ids === undefined) {
    return inclusion;
  }

  const outside = inIds("l.transfer_account", ids);

  return {
    sql: `(${inclusion.sql} OR (${TRANSFER_ON_BUDGET} = 1 AND NOT ${outside.sql}))`,
    params: [...inclusion.params, ...outside.params],
  };
};

export const ageOfMoneyReport = (book: Book, input: AgeOfMoneyInput): AgeOfMoneyReport => {
  const granularity = input.granularity ?? "monthly";
  const { latest } = transactionBounds(book);

  const range = resolveTimeFrame(
    input.start,
    input.end,
    input.mode ?? "static",
    latest === null ? null : intToDay(latest),
  );

  const start = monthOf(range.start);
  const end = monthOf(range.end);
  const day = todayOf();
  const fixedEnd = lastDay(end) > day ? day : lastDay(end);

  const flows = readLines(
    book,
    DatedAmount,
    "l.date, l.amount",
    allOf(
      reportFilters(book, input),
      sqlOf("l.date <= ? AND l.on_budget = 1 AND l.amount != 0", dayToInt(fixedEnd)),
      scopedTransfers(book, input),
    ),
    `ORDER BY l.date, (l.category_id IS NULL AND l.category_income = 1),
       (SELECT created_at FROM transactions WHERE id = l.tid) DESC, l.tid`,
  ).map((row) => ({ date: intToDay(row.date), amount: row.amount }));

  const { income, expenses } = classifyFlows(flows);
  const { ages, insufficientData } = calculateAgeOfMoney(income, expenses);
  const shown = ages.filter((each) => each.date >= firstDay(start));
  const points = calculateGraphData(shown, start, end, granularity, day);

  return {
    start: firstDay(start),
    end: lastDay(end),
    granularity,
    points,
    currentAge: calculateAverageAge(shown, 10),
    trend: calculateTrend(points),
    insufficientData,
  };
};
