import type { BalanceForecastReport } from "@reeve/contract/catalog";
import { addMonths, currentMonth, firstDay, lastDay, monthOf, today } from "@reeve/contract/rules";
import { format, parseISO } from "date-fns";
import { Predicate } from "effect";
import { seriesColor } from "@reeve/ui/charts/theme";
import { frameOf } from "@reeve/contract/report-inputs";
import type { TimeFrame } from "@reeve/contract/report-inputs";
import type { MonthSpan } from "./frames.ts";
import { longMonth } from "./labels.ts";
import type { BalanceForecastMeta, ForecastLine } from "./settings.ts";

export const MAX_FORECAST_LINES = 4;

const DASHES = [undefined, "8 4", "3 3", "10 3 2 3"];

interface LineLook {
  readonly color: string;
  readonly dash: string | undefined;
}

export const lineLook = (index: number): LineLook => ({
  color: seriesColor(index % MAX_FORECAST_LINES),
  dash: DASHES[index % MAX_FORECAST_LINES],
});

const DAY_LENGTH = 10;

const isDay = (date: string) => date.length === DAY_LENGTH;

export const tickLabel = (date: string) => format(parseISO(date), isDay(date) ? "MMM d" : "MMM yy");

export const longDate = (date: string) =>
  format(parseISO(date), isDay(date) ? "MMM d, yyyy" : "MMMM yyyy");

export const pointDate = (date: string) => (isDay(date) ? date : longMonth(date));

type ForecastRow = BalanceForecastReport["chartData"][number];

export const datesOf = (rows: readonly ForecastRow[]): readonly string[] =>
  rows.map(({ date }) => String(date));

export const balancesOf = (rows: readonly ForecastRow[], dataKey: string) =>
  rows.map((row) => {
    const balance = row[dataKey];
    return Predicate.isNumber(balance) ? balance : null;
  });

export const isComparison = ({ lines }: Pick<BalanceForecastReport, "lines">) =>
  lines.length > 1 || lines[0]?.name !== "";

export const todaySlot = ({
  chartData,
  granularity,
}: Pick<BalanceForecastReport, "chartData" | "granularity">) =>
  datesOf(chartData).indexOf(granularity === "Daily" ? today() : currentMonth());

const FORECAST_MONTHS = 11;

export const forecastFrame = (): TimeFrame => ({
  start: currentMonth(),
  end: addMonths(currentMonth(), FORECAST_MONTHS),
  mode: "static",
});

export const heldFrame = (meta: BalanceForecastMeta): TimeFrame => {
  const { endDate, startDate, timeFrame } = meta;
  if (timeFrame !== undefined || startDate === undefined) {
    return frameOf(timeFrame, forecastFrame());
  }
  return { ...forecastFrame(), start: startDate, ...(endDate !== undefined && { end: endDate }) };
};

interface ForecastMode {
  readonly tracking: boolean;
  readonly series: readonly ForecastLine[] | null;
}

export const forecastMode = (meta: BalanceForecastMeta, isTrackingBook: boolean): ForecastMode => {
  const tracking = meta.source === "tracking-budget" && isTrackingBook;
  const { series = [] } = meta;
  return { tracking, series: tracking || series.length === 0 ? null : series };
};

export const savedForecast = (
  meta: BalanceForecastMeta,
  isTrackingBook: boolean,
): BalanceForecastMeta => {
  const timeFrame = heldFrame(meta);
  const series = (meta.series ?? []).map((line, index) => ({
    ...line,
    name: line.name.trim() === "" ? `Line ${index + 1}` : line.name.trim(),
  }));
  const [first] = series;
  const settings = {
    ...meta,
    conditions: meta.conditions ?? [],
    conditionsOp: meta.conditionsOp ?? "and",
    startDate: dayAt(timeFrame.start, "start"),
    endDate: dayAt(timeFrame.end, "end"),
    granularity: isTrackingBook ? "Monthly" : (meta.granularity ?? "Monthly"),
    yAxisBase: meta.yAxisBase ?? "Auto",
    source: meta.source ?? "schedules",
    timeFrame,
  } as const;
  if (first === undefined) {
    return settings;
  }
  const { accounts: _accounts, ...unscoped } = settings;
  return {
    ...unscoped,
    series,
    conditions: first.conditions,
    conditionsOp: first.conditionsOp,
    ...(first.accounts !== undefined && { accounts: first.accounts }),
  };
};

export const dayAt = (date: string, edge: "start" | "end") => {
  if (isDay(date)) {
    return date;
  }
  return edge === "start" ? firstDay(date) : lastDay(date);
};

export const monthly = (frame: TimeFrame): TimeFrame => ({
  ...frame,
  start: monthOf(frame.start),
  end: monthOf(frame.end),
});

interface ForecastPreset extends MonthSpan {
  readonly label: string;
}

export const forecastPresets = (latest: string): readonly ForecastPreset[] => {
  const now = currentMonth();
  return [
    { label: "Next 3 months", start: now, end: addMonths(now, 2) },
    { label: "Next 6 months", start: now, end: addMonths(now, 5) },
    { label: "Next year", start: now, end: addMonths(now, FORECAST_MONTHS) },
    { label: "All future", start: now, end: latest > now ? latest : now },
  ];
};

export const freeLineId = (series: readonly ForecastLine[]): string => {
  const taken = new Set(series.map(({ id }) => id));
  let number = series.length + 1;
  while (taken.has(`line-${number}`)) {
    number += 1;
  }
  return `line-${number}`;
};

export const firstLine = (meta: BalanceForecastMeta): ForecastLine => ({
  id: freeLineId([]),
  name: "Line 1",
  conditions: meta.conditions ?? [],
  conditionsOp: meta.conditionsOp ?? "and",
  ...(meta.accounts !== undefined && { accounts: meta.accounts }),
});

export const nextLine = (series: readonly ForecastLine[]): ForecastLine => ({
  id: freeLineId(series),
  name: `Line ${series.length + 1}`,
  conditions: [],
  conditionsOp: "and",
});

export const withAccounts = (line: ForecastLine, accounts: readonly string[]): ForecastLine => {
  const { accounts: _accounts, ...rest } = line;
  return accounts.length === 0 ? rest : { ...rest, accounts };
};

export interface ForecastWords {
  readonly comparison: boolean;
  readonly tracking: boolean;
  readonly filtered: boolean;
}

export const contentNote = (
  { scheduledOccurrences }: Pick<BalanceForecastReport, "scheduledOccurrences">,
  { comparison, tracking }: ForecastWords,
): string => {
  if (comparison) {
    return "Each line includes its own matching transactions and upcoming schedules. Lines are not added together.";
  }
  if (tracking) {
    return "Tracking budget forecast uses on-budget balance plus monthly budgeted income minus budgeted expenses.";
  }
  return scheduledOccurrences === 0
    ? "This range shows posted transactions only; no scheduled occurrences fall in it."
    : `${scheduledOccurrences} scheduled ${scheduledOccurrences === 1 ? "transaction" : "transactions"} included in this date range`;
};

export const basisNote = ({ comparison, filtered }: ForecastWords): string => {
  if (comparison) {
    return "Transaction filters show a running total of matches, not necessarily an account balance. Transfers between selected accounts offset each other when both sides match.";
  }
  return filtered
    ? "This forecast shows the running total of matching posted transactions, plus upcoming scheduled transactions in the future."
    : "This forecast shows your running balance from posted transactions, plus upcoming scheduled transactions in the future.";
};

export const CONTRIBUTORS_SHOWN = 5;

export interface Tally {
  readonly count: number;
  readonly amount: number;
}

export const tally = (rows: readonly Tally[]): Tally => ({
  count: rows.reduce((sum, { count }) => sum + count, 0),
  amount: rows.reduce((sum, { amount }) => sum + amount, 0),
});
