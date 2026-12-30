import { Schema } from "effect";
import type { DiscoveredSchedule } from "./types.ts";
import { addDays, daysBetween, intToDay } from "@reeve/contract/rules";
import * as d from "date-fns";
import { readSettings } from "../book.ts";
import type { Book } from "../book.ts";
import { rowReader } from "../db/rows.ts";
import { accountsInScope } from "../ledger/account-scope.ts";
import type { AccountScope } from "../ledger/account-scope.ts";
import {
  dayOf,
  getRecurringDescription,
  getScheduleDates,
  getUpcomingDates,
  parseDay,
} from "./recurrence.ts";
import type { RecurConfig } from "./recurrence.ts";
import { defined } from "../defined.ts";

interface Line {
  readonly date: string;
  readonly amount: number;
  readonly payee: string | null;
  readonly account: string;
  readonly scheduled: boolean;
  readonly transfer: boolean;
}

interface Candidate {
  readonly rank: number;
  readonly amount: number;
  readonly account: string;
  readonly payee: string | null;
  readonly date: RecurConfig;
  readonly exactDate: boolean;
  readonly exactAmount: boolean;
}

const approxThreshold = (amount: number) => Math.round(Math.abs(amount) * 0.075);

const Lines = rowReader(
  Schema.Struct({
    date: Schema.Finite,
    amount: Schema.Finite,
    payee: Schema.NullOr(Schema.String),
    schedule: Schema.NullOr(Schema.String),
    transfer: Schema.Finite,
  }),
);

const Names = rowReader(Schema.Struct({ id: Schema.String, name: Schema.String }));

const linesOf = (book: Book, account: string): Line[] =>
  Lines.all(
    book.client.prepare(
      `SELECT t.date, p.amount, t.payee_id AS payee, t.schedule_id AS schedule,
           EXISTS (SELECT 1 FROM postings o JOIN accounts a ON a.id = o.account_id
                   WHERE o.transaction_id = t.id AND o.id != p.id
                     AND a.type IN ('asset', 'liability')) AS transfer
         FROM postings p JOIN transactions t ON t.id = p.transaction_id
         WHERE p.account_id = ?`,
    ),
    account,
  ).map((row) => ({
    date: intToDay(row.date),
    amount: row.amount,
    payee: row.payee,
    account,
    scheduled: row.schedule !== null,
    transfer: row.transfer === 1,
  }));

const takeDates = (config: RecurConfig) => getUpcomingDates(config, 3, config.start);

const near = (lines: readonly Line[], date: string) => {
  const low = addDays(date, -2);
  const high = addDays(date, 2);

  return lines.filter((line) => line.date >= low && line.date <= high);
};

const getRank = (day1: string, day2: string) => 1 / (Math.abs(daysBetween(day1, day2)) + 1);

const matchSchedules = (
  allOccurs: readonly { readonly date: string; readonly transactions: readonly Line[] }[],
  config: RecurConfig,
): Candidate[] => {
  const reversed = allOccurs.toReversed();
  const [baseOccur, ...occurs] = reversed;

  if (baseOccur === undefined) {
    return [];
  }

  const candidates: Candidate[] = [];

  for (const trans of baseOccur.transactions) {
    const threshold = approxThreshold(trans.amount);

    const matches = occurs.flatMap((occur) => {
      const matched = occur.transactions.find(
        (each) =>
          each.amount >= trans.amount - threshold && each.amount <= trans.amount + threshold,
      );

      return matched?.payee === trans.payee
        ? [{ trans: matched, rank: getRank(occur.date, matched.date) }]
        : [];
    });

    if (matches.length < occurs.length) {
      continue;
    }

    const rank = matches.reduce(
      (total, match) => total + match.rank,
      getRank(baseOccur.date, trans.date),
    );

    candidates.push({
      rank,
      amount: trans.amount,
      account: trans.account,
      payee: trans.payee,
      date: config,
      exactDate: rank === reversed.length,
      exactAmount: matches.every((match) => match.trans.amount === trans.amount),
    });
  }

  return candidates;
};

const schedulesForPattern = (
  lines: readonly Line[],
  baseStart: Date,
  numDays: number,
  configFrom: (start: Date) => RecurConfig | null,
): Candidate[] => {
  const unscheduled = lines.filter((line) => !line.scheduled && !line.transfer);
  const candidates: Candidate[] = [];

  for (let i = 0; i < numDays; i += 1) {
    const config = configFrom(d.addDays(baseStart, i));

    if (config === null) {
      continue;
    }

    const data = takeDates(config).map((date) => ({ date, transactions: near(unscheduled, date) }));
    candidates.push(...matchSchedules(data, config));
  }

  return candidates;
};

const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

const everyWeek = (start: Date): RecurConfig => ({ frequency: "weekly", start: dayOf(start) });

const everyOtherWeek = (start: Date): RecurConfig => ({
  frequency: "weekly",
  interval: 2,
  start: dayOf(start),
});

const lastDayOfMonth = (start: Date): RecurConfig => ({
  frequency: "monthly",
  patterns: [{ type: "day", value: -1 }],
  start: dayOf(start),
});

const sameDayOfMonth = (start: Date): RecurConfig | null =>
  d.getDate(start) > 28 ? null : { start: dayOf(start), frequency: "monthly" };

const weekdaysOfMonth =
  (places: readonly number[]) =>
  (start: Date): RecurConfig => {
    const type = defined(WEEKDAYS[d.getDay(start)]);

    return {
      start: dayOf(start),
      frequency: "monthly",
      patterns: places.map((value) => ({ type, value })),
    };
  };

const patternsFor = (lines: readonly Line[], latest: string): Candidate[] => {
  const latestDate = parseDay(latest);

  return [
    ...schedulesForPattern(lines, d.subWeeks(latestDate, 4), 14, everyWeek),
    ...schedulesForPattern(lines, d.subWeeks(latestDate, 7), 14, everyOtherWeek),
    ...schedulesForPattern(lines, d.subMonths(latestDate, 4), 62, sameDayOfMonth),
    ...schedulesForPattern(lines, d.subMonths(latestDate, 3), 1, lastDayOfMonth),
    ...schedulesForPattern(lines, d.subMonths(latestDate, 4), 1, lastDayOfMonth),
    ...schedulesForPattern(lines, d.subWeeks(latestDate, 8), 14, weekdaysOfMonth([1, 3])),
    ...schedulesForPattern(lines, d.subWeeks(latestDate, 8), 14, weekdaysOfMonth([2, 4])),
  ];
};

const MAX_START_STEPS = 600;

const previousStart = ({ start, frequency, interval }: RecurConfig): Date => {
  const day = parseDay(start);
  const periods = interval === undefined || interval === 0 ? 1 : interval;

  if (frequency === "weekly") {
    return d.subWeeks(day, periods);
  }

  return frequency === "monthly" ? d.subMonths(day, periods) : d.subYears(day, periods);
};

const findStartDate = (lines: readonly Line[], candidate: Candidate): RecurConfig => {
  let current = candidate.date;
  const threshold = approxThreshold(candidate.amount);

  for (let step = 0; step < MAX_START_STEPS; step += 1) {
    const previous: RecurConfig = { ...current, start: dayOf(previousStart(current)) };
    const [first] = getScheduleDates(previous, { start: previous.start, count: 1 });

    if (first === undefined) {
      break;
    }

    const matches = lines.some(
      (line) =>
        line.payee === candidate.payee &&
        (candidate.exactAmount
          ? line.amount === candidate.amount
          : Math.abs(line.amount - candidate.amount) <= threshold) &&
        (candidate.exactDate
          ? line.date === first
          : line.date >= addDays(first, -2) && line.date <= addDays(first, 2)),
    );

    if (!matches) {
      break;
    }

    current = previous;
  }

  return current;
};

export const findSchedules = (book: Book, scope: AccountScope = {}): DiscoveredSchedule[] => {
  const inScope = new Set(accountsInScope(book, scope));

  const accounts = Names.all(
    book.client.prepare(
      `SELECT id, name FROM accounts WHERE type IN ('asset', 'liability') AND closed = 0
         ORDER BY sort_order`,
    ),
  ).filter((row) => inScope.has(row.id));

  const payeeNames = new Map(
    Names.all(book.client.prepare("SELECT id, name FROM payees")).map((row) => [row.id, row.name]),
  );

  const accountNames = new Map(accounts.map((row) => [row.id, row.name]));
  const linesByAccount = new Map<string, Line[]>();
  const all: Candidate[] = [];

  for (const account of accounts) {
    const lines = linesOf(book, account.id);
    linesByAccount.set(account.id, lines);

    const latest = lines
      .map((line) => line.date)
      .toSorted()
      .at(-1);

    if (latest !== undefined) {
      all.push(...patternsFor(lines, latest));
    }
  }

  const byPayee = new Map<string | null, Candidate[]>();

  for (const candidate of all) {
    const group = byPayee.get(candidate.payee);

    if (group === undefined) {
      byPayee.set(candidate.payee, [candidate]);
    } else {
      group.push(candidate);
    }
  }

  const { dateFormat } = readSettings(book.db);

  return [...byPayee.values()].map((group) => {
    const winner = defined(group.toSorted((a, b) => b.rank - a.rank)[0]);
    const date = findStartDate(linesByAccount.get(winner.account) ?? [], winner);
    const recurrence = { ...date, interval: date.interval ?? 1 };

    return {
      accountId: winner.account,
      account: accountNames.get(winner.account) ?? "",
      payeeId: winner.payee,
      payee: winner.payee === null ? null : (payeeNames.get(winner.payee) ?? null),
      amount: winner.amount,
      amountOp: winner.exactAmount ? "is" : "isapprox",
      date: recurrence,
      dateOp: winner.exactDate ? "is" : "isapprox",
      description: getRecurringDescription(recurrence, dateFormat),
    };
  });
};
