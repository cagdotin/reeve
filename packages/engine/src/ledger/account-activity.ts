import { addDays, addMonths, dayToInt, intToDay, lastDay, monthRange } from "@reeve/contract/rules";
import type { catalog } from "@reeve/contract/catalog";
import { sql } from "drizzle-orm";
import type { Book } from "../book.ts";
import { accountsInScope } from "./account-scope.ts";
import { currentDay } from "../rules/dates.ts";
import { forecastBalances } from "../schedules/forecast.ts";
import { listScheduledTransactions } from "../schedules/schedules.ts";
import { defined } from "../defined.ts";
import { inList } from "./sql.ts";

type AccountActivity = (typeof catalog)["account_activity"]["success"]["Type"];

const STALE_DAYS = 30;

const LISTED = 6;

const PROJECTED_MONTHS = 2;

const MAX_MONTHS = 240;

const MAX_FUTURE_MONTHS = 12;

const UNCATEGORIZED_ROW = sql`t.id IN (
  SELECT q.transaction_id FROM postings q JOIN accounts c ON c.id = q.account_id
  WHERE c.system = 'uncategorized')`;

const OPENING_ROW = sql`t.id IN (
  SELECT e.transaction_id FROM postings e JOIN accounts x ON x.id = e.account_id
  WHERE x.type = 'equity')`;

const monthOfInt = (value: number) => {
  const text = String(value);

  return `${text.slice(0, 4)}-${text.slice(4, 6)}`;
};

interface Input {
  readonly account?: string;
  readonly onBudget?: boolean;
  readonly uncategorized?: boolean;
  readonly months?: number;
  readonly month?: string;
}

const scopeOf = (book: Book, input: Input): string[] =>
  accountsInScope(book, input.uncategorized === true ? { ...input, onBudget: true } : input);

interface Moved {
  readonly change: number;
  readonly opening: number;
  readonly count: number;
}

const movedByMonth = (book: Book, scope: readonly string[], uncategorized: boolean) =>
  new Map(
    book.db
      .all<Moved & { month: number }>(
        sql`SELECT t.date / 100 AS month, sum(p.amount) AS change, count(*) AS count,
             sum(CASE WHEN ${OPENING_ROW} THEN p.amount ELSE 0 END) AS opening
           FROM postings p JOIN transactions t ON t.id = p.transaction_id
           WHERE p.account_id IN (${inList(scope)})
             ${uncategorized ? sql`AND ${UNCATEGORIZED_ROW}` : sql``}
           GROUP BY t.date / 100`,
      )
      .map((row): [string, Moved] => [monthOfInt(row.month), row]),
  );

interface Leg {
  readonly month: string;
  readonly category: string;
  readonly categoryName: string;
  readonly categoryType: string;
  readonly payee: string | null;
  readonly payeeName: string | null;
  readonly in: number;
  readonly out: number;
  readonly count: number;
}

const categoryLegs = (book: Book, scope: readonly string[], uncategorized: boolean): Leg[] => {
  const list = inList(scope);

  const rows = book.db.all<Omit<Leg, "month"> & { month: number }>(
    sql`WITH balances AS (
         SELECT p.transaction_id AS tx,
           sum(CASE WHEN a.type IN ('expense', 'income') THEN p.amount ELSE 0 END) AS net,
           sum(CASE WHEN a.type IN ('asset', 'liability') THEN min(p.amount, 0) ELSE 0 END) AS credit,
           sum(CASE WHEN a.type IN ('asset', 'liability') THEN max(p.amount, 0) ELSE 0 END) AS debit,
           sum(CASE WHEN p.account_id IN (${list}) THEN min(p.amount, 0) ELSE 0 END) AS scope_credit,
           sum(CASE WHEN p.account_id IN (${list}) THEN max(p.amount, 0) ELSE 0 END) AS scope_debit
         FROM postings p JOIN accounts a ON a.id = p.account_id
         GROUP BY p.transaction_id
         HAVING scope_credit <> 0 OR scope_debit <> 0
       ),
       shares AS (
         SELECT tx,
           CASE WHEN net >= 0 AND credit <> 0 THEN scope_credit * 1.0 / credit
                WHEN debit <> 0 THEN scope_debit * 1.0 / debit
                WHEN credit <> 0 THEN scope_credit * 1.0 / credit
                ELSE 0 END AS share
         FROM balances
       )
       SELECT t.date / 100 AS month, q.account_id AS category, c.name AS categoryName,
         c.type AS categoryType, t.payee_id AS payee, pe.name AS payeeName, count(*) AS count,
         round(sum(max(q.amount, 0) * b.share)) AS out,
         round(sum(max(-q.amount, 0) * b.share)) AS "in"
       FROM shares b
       JOIN transactions t ON t.id = b.tx
       JOIN postings q ON q.transaction_id = b.tx
       JOIN accounts c ON c.id = q.account_id AND c.type IN ('expense', 'income')
       LEFT JOIN payees pe ON pe.id = t.payee_id
       ${uncategorized ? sql`WHERE c.system = 'uncategorized'` : sql``}
       GROUP BY t.date / 100, q.account_id, t.payee_id`,
  );

  return rows.map((row) => ({ ...row, month: monthOfInt(row.month) }));
};

const rankBy = (
  legs: readonly Leg[],
  idOf: (leg: Leg) => string | null,
  nameOf: (leg: Leg) => string | null,
  inPeriod: (month: string) => boolean,
  inPrevious: (month: string) => boolean,
) => {
  const ranks = new Map<
    string,
    { id: string; name: string; amount: number; previous: number; count: number }
  >();

  for (const leg of legs) {
    const id = idOf(leg);
    const here = inPeriod(leg.month);

    if (id === null || (!here && !inPrevious(leg.month))) {
      continue;
    }

    const rank = ranks.get(id) ?? {
      id,
      name: nameOf(leg) ?? "",
      amount: 0,
      previous: 0,
      count: 0,
    };

    if (here) {
      rank.amount += leg.out - leg.in;
      rank.count += leg.count;
    } else {
      rank.previous += leg.out - leg.in;
    }

    ranks.set(id, rank);
  }

  return [...ranks.values()];
};

const tidiness = (
  book: Book,
  scope: readonly string[],
  schedulable: readonly string[],
  today: string,
) => {
  const staleBy = dayToInt(addDays(today, -(STALE_DAYS + 1)));

  const row = defined(
    book.db.get<{
      oldUncleared: number;
      toReconcile: number;
      lastReconciled: number | null;
      uncategorized: number;
    }>(
      sql`SELECT
         coalesce(sum(p.cleared = 0 AND p.reconciled = 0 AND t.date <= ${staleBy}), 0) AS oldUncleared,
         coalesce(sum(p.cleared = 1 AND p.reconciled = 0), 0) AS toReconcile,
         max(CASE WHEN p.reconciled = 1 THEN t.date END) AS lastReconciled,
         coalesce(sum(a.on_budget = 1 AND ${UNCATEGORIZED_ROW}), 0) AS uncategorized
       FROM postings p
       JOIN transactions t ON t.id = p.transaction_id
       JOIN accounts a ON a.id = p.account_id
       WHERE p.account_id IN (${inList(scope)})`,
    ),
  );

  const scheduled = listScheduledTransactions(book, {}).filter(
    (each) => each.accountId !== null && schedulable.includes(each.accountId),
  );

  return {
    uncategorized: row.uncategorized,
    oldUncleared: row.oldUncleared,
    toReconcile: row.toReconcile,
    lastReconciled: row.lastReconciled === null ? null : intToDay(row.lastReconciled),
    missedSchedules: new Set(
      scheduled
        .filter((each) => each.status === "missed" && !each.forceUpcoming)
        .map((each) => each.scheduleId),
    ).size,
  };
};

const projectionOf = (
  book: Book,
  scope: readonly string[],
  today: string,
  balanceAt: (month: string) => number,
): AccountActivity["projection"] => {
  const thisMonth = today.slice(0, 7);
  const end = addMonths(thisMonth, PROJECTED_MONTHS);
  const scheduled = new Map<string, number>();

  for (const point of forecastBalances(book, {
    accounts: scope,
    from: today,
    to: lastDay(end),
  }).dataPoints) {
    for (const each of point.transactions) {
      const month = point.date.slice(0, 7);
      scheduled.set(month, (scheduled.get(month) ?? 0) + each.amount);
    }
  }

  if (scheduled.size === 0) {
    return [];
  }

  let added = scheduled.get(thisMonth) ?? 0;

  return monthRange(thisMonth, end).map((month, index) => {
    if (index === 0) {
      return { month, balance: balanceAt(month), scheduled: 0 };
    }

    const step = (scheduled.get(month) ?? 0) + (index === 1 ? added : 0);

    if (index > 1) {
      added += step;
    } else {
      added = step;
    }

    return { month, balance: balanceAt(month) + added, scheduled: step };
  });
};

const schedulableOf = (book: Book, scope: readonly string[], input: Input) =>
  input.account !== undefined || scope.length === 0
    ? scope
    : book.db
        .all<{ id: string }>(
          sql`SELECT id FROM accounts WHERE closed = 0 AND id IN (${inList(scope)})`,
        )
        .map((row) => row.id);

type MonthTotals = Pick<
  AccountActivity["months"][number],
  "in" | "out" | "transfers" | "opening" | "count"
>;

const sumOf = (rows: readonly MonthTotals[]) => {
  const sum = { in: 0, out: 0, transfers: 0, opening: 0, count: 0 };

  for (const each of rows) {
    sum.in += each.in;
    sum.out += each.out;
    sum.transfers += each.transfers;
    sum.opening += each.opening;
    sum.count += each.count;
  }

  return sum;
};

const inOutByMonth = (legs: readonly Leg[]) => {
  const inOut = new Map<string, { in: number; out: number }>();

  for (const leg of legs) {
    const totals = inOut.get(leg.month) ?? { in: 0, out: 0 };
    totals.in += leg.in;
    totals.out += leg.out;
    inOut.set(leg.month, totals);
  }

  return inOut;
};

const lastChartedMonth = (recorded: readonly string[], thisMonth: string) => {
  const lastRecorded = recorded.at(-1) ?? thisMonth;

  if (lastRecorded <= thisMonth) {
    return thisMonth;
  }

  const lastChartable = addMonths(thisMonth, MAX_FUTURE_MONTHS);

  return lastRecorded <= lastChartable ? lastRecorded : lastChartable;
};

const firstChartedMonth = (
  earliest: string,
  lastMonth: string,
  thisMonth: string,
  months: number | undefined,
) => {
  const wanted =
    months === undefined ? addMonths(lastMonth, 1 - MAX_MONTHS) : addMonths(thisMonth, 1 - months);

  const first = wanted >= earliest ? wanted : earliest;

  return first > thisMonth ? thisMonth : first;
};

const monthsOf = (input: Input, recorded: readonly string[], thisMonth: string) => {
  const [earliest] = recorded;

  if (earliest === undefined) {
    return { chart: [], period: input.month === undefined ? [] : [input.month] };
  }

  const lastMonth = lastChartedMonth(recorded, thisMonth);
  const start = firstChartedMonth(earliest, lastMonth, thisMonth, input.months);

  const chart = [...monthRange(start, lastMonth), ...recorded.filter((each) => each > lastMonth)];

  if (input.month !== undefined) {
    return { chart, period: [input.month] };
  }

  return { chart, period: input.uncategorized === true ? chart : monthRange(start, thisMonth) };
};

const previousMonthsOf = (
  input: Input,
  earliest: string | null,
  period: readonly string[],
): string[] | null => {
  const [first] = period;

  if (first === undefined || earliest === null) {
    return null;
  }

  if (input.month === undefined && input.months === undefined) {
    return null;
  }

  const months = period.map((_, index) => addMonths(first, index - period.length));

  return earliest <= defined(months[0]) ? months : null;
};

const uncategorizedAccount = (book: Book) =>
  book.db.get<{ id: string }>(sql`SELECT id FROM accounts WHERE system = 'uncategorized'`)?.id ??
  null;

const NO_ATTENTION: AccountActivity["attention"] = {
  uncategorized: 0,
  oldUncleared: 0,
  toReconcile: 0,
  lastReconciled: null,
  missedSchedules: 0,
};

export const accountActivity = (book: Book, input: Input): AccountActivity => {
  const today = currentDay();
  const thisMonth = today.slice(0, 7);
  const uncategorized = input.uncategorized === true;

  const uncategorizedId = uncategorizedAccount(book);
  const scope = scopeOf(book, input);

  const moved =
    scope.length === 0 ? new Map<string, Moved>() : movedByMonth(book, scope, uncategorized);

  const legs = scope.length === 0 ? [] : categoryLegs(book, scope, uncategorized);
  const recorded = [...moved.keys()].toSorted();
  const earliest = recorded[0] ?? null;

  const inOut = inOutByMonth(legs);

  const totalsOf = (month: string) => {
    const { change = 0, opening = 0, count = 0 } = moved.get(month) ?? {};
    const money = inOut.get(month) ?? { in: 0, out: 0 };

    return {
      in: money.in,
      out: money.out,
      transfers: uncategorized ? 0 : change - money.in + money.out - opening,
      opening: uncategorized ? 0 : opening,
      count,
    };
  };

  const balanceAt = (month: string) =>
    recorded
      .filter((each) => each <= month)
      .reduce((total, each) => total + defined(moved.get(each)).change, 0);

  const { chart, period: periodMonths } = monthsOf(input, recorded, thisMonth);
  const period = new Set(periodMonths);
  const [firstOfPeriod] = periodMonths;
  const previousMonths = previousMonthsOf(input, earliest, periodMonths);
  const previous = new Set(previousMonths);
  const inPeriod = (month: string) => period.has(month);
  const inPrevious = (month: string) => previous.has(month);

  const top = (ranks: readonly AccountActivity["categories"][number][]) =>
    (uncategorized
      ? ranks.filter((rank) => rank.count > 0).toSorted((a, b) => b.count - a.count)
      : ranks.filter((rank) => rank.amount > 0).toSorted((a, b) => b.amount - a.amount)
    ).slice(0, LISTED);

  const spending = legs.filter((leg) => leg.categoryType === "expense");
  const schedulable = schedulableOf(book, scope, input);

  return {
    uncategorizedId,
    earliest,
    months: chart.map((month) => ({
      month,
      balance: uncategorized ? null : balanceAt(month),
      ...totalsOf(month),
    })),
    period: {
      from: firstOfPeriod ?? null,
      to: periodMonths.at(-1) ?? null,
      ...sumOf(periodMonths.map(totalsOf)),
      previous: previousMonths === null ? null : sumOf(previousMonths.map(totalsOf)),
    },
    categories: top(
      rankBy(
        spending,
        (leg) => leg.category,
        (leg) => leg.categoryName,
        inPeriod,
        inPrevious,
      ),
    ),
    payees: top(
      rankBy(
        spending,
        (leg) => leg.payee,
        (leg) => leg.payeeName,
        inPeriod,
        inPrevious,
      ),
    ),
    accounts:
      uncategorized && firstOfPeriod !== undefined
        ? waitingByAccount(book, scope, periodMonths)
        : [],
    projection:
      uncategorized || schedulable.length === 0
        ? []
        : projectionOf(book, schedulable, today, balanceAt),
    attention: scope.length === 0 ? NO_ATTENTION : tidiness(book, scope, schedulable, today),
  };
};

const waitingByAccount = (
  book: Book,
  scope: readonly string[],
  months: readonly string[],
): AccountActivity["accounts"] => {
  const rows = book.db.all<{ id: string; name: string; count: number; amount: number }>(
    sql`SELECT a.id, a.name, count(*) AS count, sum(-p.amount) AS amount
       FROM postings p
       JOIN transactions t ON t.id = p.transaction_id
       JOIN accounts a ON a.id = p.account_id
       WHERE p.account_id IN (${inList(scope)})
         AND t.date >= ${dayToInt(`${defined(months[0])}-01`)}
         AND t.date <= ${dayToInt(lastDay(defined(months.at(-1))))}
         AND ${UNCATEGORIZED_ROW}
       GROUP BY a.id ORDER BY count(*) DESC, a.name LIMIT ${LISTED}`,
  );

  return rows.map((row) => ({ ...row, previous: 0 }));
};
