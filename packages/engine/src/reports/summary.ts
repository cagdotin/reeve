import type { SummaryReport, TimeFrameMode } from "./types.ts";
import {
  currentMonth,
  daysBetween,
  daysInMonth,
  dayToInt,
  firstDay,
  intToDay,
  lastDay,
  monthOf,
  monthRange,
  today,
} from "@reeve/contract/rules";
import type { AccountScope } from "@reeve/contract/catalog";
import { Match, Schema } from "effect";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import { resolveTimeFrame } from "./dates.ts";
import { rowReader } from "../db/rows.ts";
import {
  allOf,
  readLines,
  sqlOf,
  transactionBounds,
  reportFilters,
  scopeWhere,
  whereOf,
} from "./lines.ts";
import type { Condition, ConditionsOp } from "./lines.ts";
import { defined } from "../defined.ts";

const Total = rowReader(Schema.Struct({ amount: Schema.NullOr(Schema.Finite) }));

const TotalAndCount = rowReader(
  Schema.Struct({ amount: Schema.NullOr(Schema.Finite), count: Schema.Finite }),
);

export type SummaryContent = "sum" | "avgPerMonth" | "avgPerYear" | "avgPerTransact" | "percentage";

export interface SummaryInput {
  readonly start?: string;
  readonly end?: string;
  readonly mode?: TimeFrameMode;
  readonly content?: SummaryContent;
  readonly conditions?: readonly Condition[];
  readonly conditionsOp?: ConditionsOp;
  readonly scope?: AccountScope;
  readonly divisorConditions?: readonly Condition[];
  readonly divisorConditionsOp?: ConditionsOp;
  readonly divisorAllTimeDateRange?: boolean;
}

export const summaryReport = (book: Book, input: SummaryInput): SummaryReport => {
  const { latest } = transactionBounds(book);

  const range = resolveTimeFrame(
    input.start,
    input.end,
    input.mode ?? "static",
    latest === null ? null : intToDay(latest),
  );

  const start = firstDay(monthOf(range.start));
  const end = monthOf(range.end) === currentMonth() ? today() : lastDay(monthOf(range.end));

  if (start > end) {
    return invalid("Start date must be before or equal to end date.");
  }

  const dates = sqlOf("l.date >= ? AND l.date <= ?", dayToInt(start), dayToInt(end));

  const { amount, count } = defined(
    readLines(
      book,
      TotalAndCount,
      "sum(l.amount) AS amount, count(*) AS count",
      allOf(dates, reportFilters(book, input)),
    )[0],
  );

  const sum = amount ?? 0;

  const result = (total: number, dividend: number, divisor: number): SummaryReport => ({
    start,
    end,
    total,
    dividend,
    divisor,
  });

  const perMonth = () => {
    if (count === 0) {
      return result(0, 0, 0);
    }

    const months = monthRange(monthOf(start), monthOf(end)).length;
    const divisor = months - 1 + Number(end.slice(8)) / daysInMonth(monthOf(end));

    return result(sum / divisor, sum, divisor);
  };

  const perYear = () => {
    if (count === 0) {
      return result(0, 0, 0);
    }

    const divisor = (daysBetween(start, end) + 1) / 365.25;

    return result(sum / divisor, sum, divisor);
  };

  const percentage = () => {
    const divisor =
      defined(
        readLines(
          book,
          Total,
          "sum(l.amount) AS amount",
          allOf(
            whereOf(input.divisorConditions, input.divisorConditionsOp),
            scopeWhere(book, input.scope),
            input.divisorAllTimeDateRange === true ? sqlOf("1") : dates,
          ),
        )[0],
      ).amount ?? 0;

    return result(divisor === 0 ? 0 : Math.round((sum / divisor) * 10_000) / 100, sum, divisor);
  };

  return Match.value(input.content ?? "sum").pipe(
    Match.when("sum", () => result(sum, sum, 0)),
    Match.when("avgPerTransact", () => result(count === 0 ? 0 : sum / count, sum, count)),
    Match.when("avgPerMonth", perMonth),
    Match.when("avgPerYear", perYear),
    Match.when("percentage", percentage),
    Match.exhaustive,
  );
};
