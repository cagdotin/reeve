import {
  addMonths,
  currentMonth,
  firstDay,
  intToDay,
  lastDay,
  monthOf,
} from "@reeve/contract/rules";
import type { AccountScope } from "@reeve/contract/catalog";
import { invalid } from "../book.ts";
import type { Book } from "../book.ts";
import { forecastBalances } from "../schedules/forecast.ts";
import type { ForecastFilters } from "../schedules/forecast.ts";
import { dayRange, resolveTimeFrame } from "./dates.ts";
import type { TimeFrameMode } from "./dates.ts";
import { scopeIds, transactionBounds } from "./lines.ts";
import type { Condition } from "./lines.ts";
import { defined } from "../defined.ts";

export type Granularity = "Daily" | "Monthly";

export interface ChartDataPoint {
  readonly date: string;
  readonly balance: number;
}

export interface ForecastTransactionLike {
  readonly amount: number;
  readonly payee: string | null;
  readonly scheduleId: string;
  readonly scheduleName: string;
  readonly occurrenceDate?: string | undefined;
  readonly isTransfer?: boolean | undefined;
  readonly isAccountless?: boolean | undefined;
}

export interface ForecastDataPointLike {
  readonly date: string;
  readonly balance: number;
  readonly accountId: string;
  readonly accountName: string;
  readonly transactions: readonly ForecastTransactionLike[];
  readonly recordedAmount?: number | undefined;
}

export interface ForecastLike {
  readonly dataPoints: readonly ForecastDataPointLike[];
  readonly lowestBalance?: unknown;
  readonly forecastStartDate: string;
  readonly forecastEndDate: string;
}

export interface ForecastSeries {
  readonly id: string;
  readonly name: string;
  readonly accounts?: readonly string[] | undefined;
  readonly conditions: readonly Condition[];
  readonly conditionsOp: "and" | "or";
}

export const MAX_FORECAST_SERIES = 4;

const isMonth = (value: string) => /^\d{4}-\d{2}$/u.test(value);

export const getForecastRange = (start: string, end: string, granularity: Granularity) => ({
  startDate: granularity === "Daily" && !isMonth(start) ? start : firstDay(monthOf(start)),
  endDate: granularity === "Daily" && !isMonth(end) ? end : lastDay(monthOf(end)),
});

const combinedBalanceBy = (forecast: ForecastLike, keyOf: (date: string) => string) => {
  const byKeyAndAccount = new Map<string, Map<string, number>>();

  for (const point of forecast.dataPoints) {
    const key = keyOf(point.date);
    const accounts = byKeyAndAccount.get(key) ?? new Map<string, number>();
    accounts.set(point.accountId, point.balance);
    byKeyAndAccount.set(key, accounts);
  }

  return new Map(
    [...byKeyAndAccount].map(([key, accounts]) => [
      key,
      [...accounts.values()].reduce((sum, balance) => sum + balance, 0),
    ]),
  );
};

export const buildBalanceForecastChartData = ({
  forecastData,
  start,
  end,
  granularity,
}: {
  forecastData: ForecastLike | null;
  start: string;
  end: string;
  granularity: Granularity;
}): ChartDataPoint[] => {
  if (forecastData === null || forecastData.dataPoints.length === 0) {
    return [];
  }

  if (granularity === "Daily") {
    const combined = combinedBalanceBy(forecastData, (date) => date);
    const { startDate, endDate } = getForecastRange(start, end, granularity);

    const prior = [...combined.keys()]
      .filter((date) => date < startDate)
      .toSorted()
      .at(-1);

    let running = prior === undefined ? 0 : defined(combined.get(prior));

    return dayRange(startDate, endDate).map((date) => {
      running = combined.get(date) ?? running;

      return { date, balance: running };
    });
  }

  const combined = combinedBalanceBy(forecastData, (date) => date.slice(0, 7));
  const result: ChartDataPoint[] = [];
  let running = 0;
  const endMonth = monthOf(end);

  for (let month = monthOf(start); month <= endMonth; month = addMonths(month, 1)) {
    running = combined.get(month) ?? running;
    result.push({ date: month, balance: running });
  }

  return result;
};

export const countForecastScheduledOccurrences = ({
  forecastData,
  start,
  end,
  granularity,
}: {
  forecastData: ForecastLike | null | undefined;
  start: string;
  end: string;
  granularity: Granularity;
}): number => {
  if (forecastData === null || forecastData === undefined || forecastData.dataPoints.length === 0) {
    return 0;
  }

  const { startDate, endDate } = getForecastRange(start, end, granularity);
  const keys = new Set<string>();

  for (const point of forecastData.dataPoints) {
    if (point.date < startDate || point.date > endDate) {
      continue;
    }

    for (const transaction of point.transactions) {
      keys.add(`${transaction.occurrenceDate ?? point.date}:${transaction.scheduleId}`);
    }
  }

  return keys.size;
};

export const getZeroCrossingGradientOffset = (
  chartData: readonly ChartDataPoint[],
): number | null => {
  if (chartData.length === 0) {
    return null;
  }

  const balances = chartData.map((point) => point.balance);
  const min = Math.min(...balances);
  const max = Math.max(...balances);

  if (min >= 0 || max <= 0) {
    return null;
  }

  return (max / (max - min)) * 100;
};

export const getLowestChartDataPoint = (
  chartData: readonly ChartDataPoint[],
): ChartDataPoint | undefined => {
  let [lowest] = chartData;

  for (const point of chartData) {
    if (lowest === undefined || point.balance < lowest.balance) {
      lowest = point;
    }
  }

  return lowest;
};

export interface ForecastChartLine {
  readonly id: string;
  readonly name: string;
  readonly dataKey: string;
  readonly points: ChartDataPoint[];
  readonly endingPoint: ChartDataPoint | undefined;
  readonly lowestPoint: ChartDataPoint | undefined;
}

export const buildForecastSeriesChart = ({
  forecasts,
  series,
  start,
  end,
  granularity,
}: {
  forecasts: readonly { id: string; forecast: ForecastLike }[] | undefined;
  series?: readonly Pick<ForecastSeries, "id" | "name">[] | undefined;
  start: string;
  end: string;
  granularity: Granularity;
}) => {
  const lines: ForecastChartLine[] = (forecasts ?? []).map(({ id, forecast }, index) => {
    const points = buildBalanceForecastChartData({
      forecastData: forecast,
      start,
      end,
      granularity,
    });

    return {
      id,
      name: series?.find((line) => line.id === id)?.name ?? "",
      dataKey: index === 0 ? "balance" : `series${index}`,
      points,
      endingPoint: points.at(-1),
      lowestPoint: getLowestChartDataPoint(points),
    };
  });

  type Row = Record<string, string | number> & { date: string };

  const byDate = new Map<string, Row>();

  for (const line of lines) {
    for (const point of line.points) {
      const row: Row = byDate.get(point.date) ?? { date: point.date };
      row[line.dataKey] = point.balance;
      byDate.set(point.date, row);
    }
  }

  return {
    lines,
    chartData: [...byDate.values()].toSorted((a, b) => a.date.localeCompare(b.date)),
    balances: lines.flatMap((line) => line.points.map((point) => point.balance)),
  };
};

export interface ForecastContributor {
  scheduleId: string;
  scheduleName: string;
  amount: number;
  count: number;
  isTransfer: boolean;
  isAccountless: boolean;
}

export interface ForecastContributors {
  readonly openingBalance: number;
  readonly endingBalance: number;
  readonly recordedNet: number;
  readonly scheduledNet: number;
  readonly inflows: ForecastContributor[];
  readonly outflows: ForecastContributor[];
  readonly internalTransferCount: number;
}

type ContributorParts = Omit<ForecastContributor, "count">;

const contributed = (parts: ContributorParts): ForecastContributor => ({
  scheduleId: parts.scheduleId,
  scheduleName: parts.scheduleName,
  amount: parts.amount,
  count: 1,
  isTransfer: parts.isTransfer,
  isAccountless: parts.isAccountless,
});

const join = (into: ForecastContributor, parts: ContributorParts) => {
  into.amount += parts.amount;
  into.isTransfer ||= parts.isTransfer;
  into.isAccountless ||= parts.isAccountless;
};

const occurrencesOf = (points: readonly ForecastDataPointLike[]) => {
  const occurrences = new Map<string, ForecastContributor>();

  for (const point of points) {
    for (const transaction of point.transactions) {
      const key = JSON.stringify([
        transaction.scheduleId,
        transaction.occurrenceDate ?? point.date,
      ]);

      const parts = {
        scheduleId: transaction.scheduleId,
        scheduleName: transaction.scheduleName,
        amount: transaction.amount,
        isTransfer: transaction.isTransfer ?? false,
        isAccountless: transaction.isAccountless ?? false,
      };

      const occurrence = occurrences.get(key);

      if (occurrence === undefined) {
        occurrences.set(key, contributed(parts));
      } else {
        join(occurrence, parts);
      }
    }
  }

  return [...occurrences.values()];
};

const bySchedule = (occurrences: readonly ForecastContributor[]) => {
  const groups = new Map<string, ForecastContributor>();

  for (const occurrence of occurrences) {
    if (occurrence.amount === 0) {
      continue;
    }

    const key = JSON.stringify([occurrence.scheduleId, occurrence.amount > 0]);
    const group = groups.get(key);

    if (group === undefined) {
      groups.set(key, contributed(occurrence));
    } else {
      join(group, occurrence);
      group.count += 1;
    }
  }

  return [...groups.values()].toSorted(
    (a, b) =>
      Math.abs(b.amount) - Math.abs(a.amount) ||
      a.scheduleName.localeCompare(b.scheduleName) ||
      a.scheduleId.localeCompare(b.scheduleId),
  );
};

const balanceBefore = (point: ForecastDataPointLike) =>
  point.balance -
  (point.recordedAmount ?? 0) -
  point.transactions.reduce((sum, transaction) => sum + transaction.amount, 0);

const edgeBalances = (points: readonly ForecastDataPointLike[]) => {
  const opening = new Map<string, ForecastDataPointLike>();
  const ending = new Map<string, ForecastDataPointLike>();

  for (const point of points) {
    const first = opening.get(point.accountId);

    if (first === undefined || point.date < first.date) {
      opening.set(point.accountId, point);
    }

    const last = ending.get(point.accountId);

    if (last === undefined || point.date > last.date) {
      ending.set(point.accountId, point);
    }
  }

  return {
    openingBalance: [...opening.values()].reduce((sum, point) => sum + balanceBefore(point), 0),
    endingBalance: [...ending.values()].reduce((sum, point) => sum + point.balance, 0),
  };
};

export const summarizeForecastContributors = (
  dataPoints: readonly ForecastDataPointLike[],
  startDate: string,
  endDate: string,
): ForecastContributors | null => {
  const points = dataPoints.filter((point) => point.date >= startDate && point.date <= endDate);

  if (points.length === 0 || points.some((point) => point.recordedAmount === undefined)) {
    return null;
  }

  const occurrences = occurrencesOf(points);
  const contributors = bySchedule(occurrences);
  const { openingBalance, endingBalance } = edgeBalances(points);

  return {
    openingBalance,
    endingBalance,
    recordedNet: points.reduce((sum, point) => sum + (point.recordedAmount ?? 0), 0),
    scheduledNet: contributors.reduce((sum, contributor) => sum + contributor.amount, 0),
    inflows: contributors.filter((contributor) => contributor.amount > 0),
    outflows: contributors.filter((contributor) => contributor.amount < 0),
    internalTransferCount: occurrences.filter(
      (occurrence) => occurrence.amount === 0 && occurrence.isTransfer,
    ).length,
  };
};

type ForecastSource = "schedules" | "tracking-budget";

export interface BalanceForecastInput extends ForecastFilters {
  readonly start?: string | undefined;
  readonly end?: string | undefined;
  readonly mode?: TimeFrameMode | undefined;
  readonly granularity?: Granularity | undefined;
  readonly accounts?: readonly string[] | undefined;
  readonly source?: ForecastSource | undefined;
  readonly series?: readonly ForecastSeries[] | undefined;
  readonly scope?: AccountScope | undefined;
}

interface ForecastRequest {
  readonly id: string;
  readonly name: string;
  readonly accounts: readonly string[] | undefined;
  readonly conditions: readonly Condition[] | undefined;
  readonly conditionsOp: "and" | "or" | undefined;
  readonly includeAccountless: boolean;
}

const trackingRequest: ForecastRequest = {
  id: "balance",
  name: "",
  accounts: undefined,
  conditions: undefined,
  conditionsOp: undefined,
  includeAccountless: false,
};

const scheduleRequests = (
  input: BalanceForecastInput,
  series: readonly ForecastSeries[],
  scoped: readonly string[] | undefined,
): ForecastRequest[] => {
  const within = (accounts: readonly string[] | undefined) =>
    scoped === undefined ? accounts : (accounts ?? scoped).filter((id) => scoped.includes(id));

  const lines = series.length === 0 ? [{ ...input, id: "balance", name: "" }] : series;

  return lines.map((line) => ({
    id: line.id,
    name: line.name,
    accounts: within(line.accounts),
    conditions: line.conditions,
    conditionsOp: line.conditionsOp,
    includeAccountless: line.accounts === undefined && scoped === undefined,
  }));
};

export const balanceForecastReport = (book: Book, input: BalanceForecastInput) => {
  const now = currentMonth();
  const { latest } = transactionBounds(book);

  const { start, end } = resolveTimeFrame(
    input.start ?? now,
    input.end ?? addMonths(now, 11),
    input.mode ?? "static",
    latest === null ? null : intToDay(latest),
  );

  const tracking = input.source === "tracking-budget";
  const granularity: Granularity = tracking ? "Monthly" : (input.granularity ?? "Monthly");
  const from = firstDay(monthOf(start));
  const to = lastDay(monthOf(end));
  const scoped = scopeIds(book, input.scope);

  if (tracking && scoped !== undefined) {
    return invalid(
      "The tracking budget's forecast is budget-wide and cannot follow an account scope.",
    );
  }

  const series = tracking ? [] : (input.series ?? []).slice(0, MAX_FORECAST_SERIES);
  const requests = tracking ? [trackingRequest] : scheduleRequests(input, series, scoped);
  const source: ForecastSource = tracking ? "tracking-budget" : "schedules";

  const forecasts = requests.map(({ id, name: _name, accounts, ...filters }) => {
    const asked = { ...filters, from, to, source };

    return {
      id,
      forecast: forecastBalances(book, accounts === undefined ? asked : { ...asked, accounts }),
    };
  });

  const chart = buildForecastSeriesChart({
    forecasts,
    series: requests.map((request, index) => ({
      id: request.id,
      name: request.name.trim() || `Line ${index + 1}`,
    })),
    start,
    end,
    granularity,
  });

  const main = defined(forecasts[0]).forecast;
  const points = chart.lines[0]?.points ?? [];
  const range = getForecastRange(start, end, granularity);

  return {
    start,
    end,
    granularity,
    source,
    lines: chart.lines.map((line) => ({
      id: line.id,
      name: series.length === 0 ? "" : line.name,
      dataKey: line.dataKey,
      points: line.points,
      endingPoint: line.endingPoint ?? null,
      lowestPoint: line.lowestPoint ?? null,
    })),
    chartData: chart.chartData,
    zeroCrossingOffset: getZeroCrossingGradientOffset(points),
    hasNegativeBalance: chart.balances.some((balance) => balance < 0),
    scheduledOccurrences: countForecastScheduledOccurrences({
      forecastData: main,
      start,
      end,
      granularity,
    }),
    contributors:
      tracking || series.length > 0
        ? null
        : summarizeForecastContributors(main.dataPoints, range.startDate, range.endDate),
    forecastStartDate: main.forecastStartDate,
    forecastEndDate: main.forecastEndDate,
  };
};
