import type { CrossoverReport, TimeFrameMode } from "./types.ts";
import {
  addMonths,
  dayToInt,
  firstDay,
  intToDay,
  lastDay,
  monthRange,
} from "@reeve/contract/rules";
import { differenceInMonths, parseISO } from "date-fns";
import { Match, Schema } from "effect";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";
import { categoryRows } from "./context.ts";
import { resolveTimeFrame } from "./dates.ts";
import { readLines, sqlOf, transactionBounds } from "./lines.ts";
import { defined } from "../defined.ts";
import { nowDate } from "../clock.ts";

const AccountId = rowReader(Schema.Struct({ id: Schema.String }));

const MonthAmount = rowReader(Schema.Struct({ month: Schema.Finite, amount: Schema.Finite }));

const Total = rowReader(Schema.Struct({ amount: Schema.Finite }));

export interface CrossoverInput {
  readonly start?: string;
  readonly end?: string;
  readonly mode?: TimeFrameMode;
  readonly expenseCategories?: readonly string[];
  readonly accounts?: readonly string[];
  readonly safeWithdrawalRate?: number;
  readonly estimatedReturn?: number | null;
  readonly expectedContribution?: number | null;
  readonly projectionType?: "hampel" | "median" | "mean";
  readonly expenseAdjustmentFactor?: number;
}

const median = (values: readonly number[]): number => {
  if (values.length === 0) {
    return 0;
  }

  const sorted = [...values].toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 0
    ? (defined(sorted[mid - 1]) + defined(sorted[mid])) / 2
    : defined(sorted[mid]);
};

const mean = (values: readonly number[]): number =>
  values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;

export const hampelMedian = (values: readonly number[]): number => {
  if (values.length <= 1) {
    return values[0] ?? 0;
  }

  const center = median(values);
  const mad = median(values.map((value) => Math.abs(value - center)));
  const spread = 1.4826 * mad * 3;

  return median(values.filter((value) => value >= center - spread && value <= center + spread));
};

type CrossoverPoint = CrossoverReport["points"][number];

const monthKey = (month: number) => `${String(month).slice(0, 4)}-${String(month).slice(4)}`;

const monthlyExpenses = (
  book: Book,
  categories: readonly string[],
  start: string,
  end: string,
): ReadonlyMap<string, number> => {
  if (categories.length === 0) {
    return new Map();
  }

  const rows = readLines(
    book,
    MonthAmount,
    "l.date / 100 AS month, sum(l.amount) AS amount",
    sqlOf(
      `l.category_id IN (${categories.map(() => "?").join(", ")}) AND l.date >= ? AND l.date <= ?`,
      ...categories,
      dayToInt(firstDay(start)),
      dayToInt(lastDay(end)),
    ),
    "GROUP BY 1",
  );

  return new Map(rows.map((row) => [monthKey(row.month), -row.amount]));
};

const monthlyBalances = (
  book: Book,
  accounts: readonly string[],
  months: readonly string[],
  start: string,
  end: string,
): number[] => {
  const placeholders = accounts.map(() => "?").join(", ");

  const starting = Total.one(
    book.client.prepare(
      `SELECT coalesce(sum(p.amount), 0) AS amount FROM postings p
           JOIN transactions t ON t.id = p.transaction_id
           WHERE p.account_id IN (${placeholders}) AND t.date <= ?`,
    ),
    ...accounts,
    dayToInt(lastDay(start)),
  ).amount;

  const deltas = new Map(
    MonthAmount.all(
      book.client.prepare(
        `SELECT t.date / 100 AS month, sum(p.amount) AS amount FROM postings p
           JOIN transactions t ON t.id = p.transaction_id
           WHERE p.account_id IN (${placeholders}) AND t.date > ? AND t.date <= ?
           GROUP BY 1`,
      ),
      ...accounts,
      dayToInt(lastDay(start)),
      dayToInt(lastDay(end)),
    ).map((row) => [monthKey(row.month), row.amount]),
  );

  let running = starting;

  return months.map((month) => (running += deltas.get(month) ?? 0));
};

const historicalReturnOf = (balances: readonly number[]): number | null => {
  if (balances.length < 2) {
    return null;
  }

  const first = balances.find((balance) => balance !== 0) ?? 0;
  const final = defined(balances.at(-1));

  if (first <= 0 || final <= 0) {
    return 0;
  }

  const cagr = (final / first) ** (1 / (balances.length - 1)) - 1;

  return Number.isFinite(cagr) ? cagr : 0;
};

const projectCrossover = (from: {
  readonly lastMonth: string;
  readonly lastBalance: number;
  readonly contribution: number;
  readonly monthlyReturn: number | null;
  readonly monthlySwr: number;
  readonly expense: number;
  readonly factor: number;
}) => {
  const { contribution, monthlyReturn, expense } = from;
  const adjusted = Math.round(expense * from.factor);
  const points: CrossoverPoint[] = [];
  let projected = from.lastBalance;
  let month = from.lastMonth;

  for (let i = 1; i <= 600; i += 1) {
    month = addMonths(month, 1);
    projected += contribution;

    if (monthlyReturn !== null) {
      projected *= 1 + monthlyReturn;
    }

    const point = {
      month,
      investmentIncome: Math.round(projected * from.monthlySwr),
      expenses: Math.round(expense),
      nestEgg: Math.round(projected),
      adjustedExpenses: adjusted,
      isProjection: true,
    };

    points.push(point);

    if (point.investmentIncome >= adjusted) {
      return { points, crossover: point };
    }
  }

  return { points, crossover: undefined };
};

const yearsUntil = (month: string): number => {
  const months = differenceInMonths(parseISO(`${month}-01T00:00:00`), nowDate());

  return months > 0 ? months / 12 : 0;
};

const ownAccounts = (book: Book): string[] =>
  AccountId.all(
    book.client.prepare("SELECT id FROM accounts WHERE type IN ('asset', 'liability')"),
  ).map((row) => row.id);

const expenseCategories = (book: Book): string[] =>
  categoryRows(book).flatMap((category) => (category.is_income === 0 ? [category.id] : []));

const monthlyReturnOf = (yearly: number | null | undefined, historical: number | null) =>
  yearly === undefined || yearly === null ? historical : (1 + yearly) ** (1 / 12) - 1;

const nestEggFor = (monthlyIncome: number | null, monthlySwr: number) =>
  monthlyIncome === null ? null : Math.round(monthlyIncome / monthlySwr);

export const crossoverReport = (book: Book, input: CrossoverInput): CrossoverReport => {
  const { latest } = transactionBounds(book);

  const { start, end } = resolveTimeFrame(
    input.start,
    input.end,
    input.mode ?? "static",
    latest === null ? null : intToDay(latest),
  );

  const swr = input.safeWithdrawalRate ?? 0.04;

  const accounts = input.accounts ?? ownAccounts(book);
  const categories = input.expenseCategories ?? expenseCategories(book);

  const empty: CrossoverReport = {
    start,
    end,
    points: [],
    crossoverMonth: null,
    lastKnownBalance: 0,
    lastKnownMonthlyIncome: 0,
    lastKnownMonthlyExpenses: 0,
    historicalReturn: null,
    yearsToRetire: null,
    targetMonthlyIncome: null,
    targetNestEgg: null,
  };

  if (accounts.length === 0) {
    return empty;
  }

  const months = monthRange(start, end);
  const expenses = monthlyExpenses(book, categories, start, end);
  const balances = monthlyBalances(book, accounts, months, start, end);

  const monthlySwr = swr / 12;

  const points = months.map((month, i): CrossoverPoint => ({
    month,
    investmentIncome: Math.round(defined(balances[i]) * monthlySwr),
    expenses: expenses.get(month) ?? 0,
    nestEgg: defined(balances[i]),
    isProjection: false,
  }));

  const lastBalance = balances.at(-1) ?? 0;
  const lastExpense = expenses.get(months.at(-1) ?? "") ?? 0;

  const historicalMonthly = historicalReturnOf(balances);

  const monthlyReturn = monthlyReturnOf(input.estimatedReturn, historicalMonthly);

  const contribution = input.expectedContribution ?? 0;
  const factor = input.expenseAdjustmentFactor ?? 1;
  const history = months.map((month) => expenses.get(month) ?? 0);

  const flatExpense = Match.value(input.projectionType ?? "hampel").pipe(
    Match.when("median", () => median(history)),
    Match.when("mean", () => mean(history)),
    Match.when("hampel", () => hampelMedian(history)),
    Match.exhaustive,
  );

  const lastMonth = months.at(-1);

  const projection =
    lastMonth === undefined
      ? { points: [], crossover: undefined }
      : projectCrossover({
          lastMonth,
          lastBalance,
          contribution,
          monthlyReturn,
          monthlySwr,
          expense: Math.max(0, flatExpense),
          factor,
        });

  const point = projection.crossover;
  const targetMonthlyIncome = point?.adjustedExpenses ?? null;

  return {
    start,
    end,
    points: [...points, ...projection.points],
    crossoverMonth: point?.month ?? null,
    lastKnownBalance: lastBalance,
    lastKnownMonthlyIncome: Math.round(lastBalance * monthlySwr),
    lastKnownMonthlyExpenses: lastExpense,
    historicalReturn: historicalMonthly === null ? null : (1 + historicalMonthly) ** 12 - 1,
    yearsToRetire: point === undefined ? null : yearsUntil(point.month),
    targetMonthlyIncome,
    targetNestEgg: nestEggFor(targetMonthlyIncome, monthlySwr),
  };
};
