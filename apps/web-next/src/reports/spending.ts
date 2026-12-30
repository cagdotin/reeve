import type { SpendingReport } from "@reeve/contract/catalog";
import { currentMonth, today } from "@reeve/contract/rules";
import { shortMonth } from "./labels.ts";
import type { SpendingMeta } from "./settings.ts";

export type SpendingMode = NonNullable<SpendingMeta["mode"]>;

export type AverageRange = NonNullable<SpendingMeta["averageRange"]>;

export const comparisonLabel = (mode: SpendingMode, { compareTo }: SpendingReport): string =>
  ({ budget: "Budgeted", average: "Average", "single-month": shortMonth(compareTo) })[mode];

const LAST_COMPARED = 28;

export const comparisonDay = ({ compare }: Pick<SpendingReport, "compare">): number =>
  compare === currentMonth()
    ? Math.min(Number(today().slice(8, 10)), LAST_COMPARED)
    : LAST_COMPARED;

export interface SpendingDay {
  readonly day: string;
  readonly compare: number | null;
  readonly other: number | null;
}

const spent = (amount: number | null) => (amount === null ? null : -amount);

export const spendingDays = (
  { days }: Pick<SpendingReport, "days">,
  mode: SpendingMode,
): readonly SpendingDay[] =>
  days.map((each) => ({
    day: each.day,
    compare: spent(each.compare),
    other: spent(
      { budget: each.budget, average: each.average, "single-month": each.compareTo }[mode],
    ),
  }));

export interface SpendingFigures {
  readonly compare: number;
  readonly other: number;
  readonly difference: number;
}

export const spendingFigures = (report: SpendingReport, mode: SpendingMode): SpendingFigures => {
  const reached = spendingDays(report, mode)[comparisonDay(report) - 1];
  const compare = reached?.compare ?? 0;
  const other = reached?.other ?? 0;

  return { compare, other, difference: compare - other };
};

export const AVERAGES: readonly {
  readonly value: string;
  readonly label: string;
  readonly range: AverageRange;
}[] = [
  { value: "3", label: "Last 3 months", range: { mode: "last-n-months", months: 3 } },
  { value: "6", label: "Last 6 months", range: { mode: "last-n-months", months: 6 } },
  { value: "12", label: "Last 12 months", range: { mode: "last-n-months", months: 12 } },
  { value: "year-to-date", label: "Year to date", range: { mode: "year-to-date" } },
  { value: "all-time", label: "All time", range: { mode: "all-time" } },
];

export const averageKey = (range: AverageRange | undefined): string => {
  if (range === undefined) {
    return "3";
  }

  return range.mode === "last-n-months" ? String(range.months) : range.mode;
};
