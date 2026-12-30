import {
  addDays,
  addMonths,
  currentMonth,
  daysBetween,
  lastDay,
  monthOf,
  monthRange,
  today,
  weekday,
} from "@reeve/contract/rules";

export type Interval = "Daily" | "Weekly" | "Monthly" | "Quarterly" | "Yearly";

export type TimeFrameMode =
  | "sliding-window"
  | "static"
  | "full"
  | "lastMonth"
  | "lastYear"
  | "yearToDate"
  | "priorYearToDate"
  | "currentQuarter"
  | "previousQuarter";

export const weekOf = (day: string, firstDayOfWeek: number): string =>
  addDays(day, -((weekday(day) - firstDayOfWeek + 7) % 7));

export const quarterOf = (month: string): string => {
  const index = Math.floor((Number(month.slice(5, 7)) - 1) / 3) * 3 + 1;

  return `${month.slice(0, 4)}-${String(index).padStart(2, "0")}`;
};

export const dayRange = (start: string, end: string): string[] => {
  const days: string[] = [];

  for (let day = start; day <= end; day = addDays(day, 1)) {
    days.push(day);
  }

  return days;
};

const INTERVAL_KEY: Record<Interval, (day: string, firstDayOfWeek: number) => string> = {
  Daily: (day) => day,
  Weekly: weekOf,
  Monthly: (day) => monthOf(day),
  Quarterly: (day) => quarterOf(monthOf(day)),
  Yearly: (day) => day.slice(0, 4),
};

export const intervalKey = (day: string, interval: Interval, firstDayOfWeek: number): string =>
  INTERVAL_KEY[interval](day, firstDayOfWeek);

const weekRange = (start: string, end: string, firstDayOfWeek: number): string[] => {
  const weeks: string[] = [];
  const last = weekOf(end, firstDayOfWeek);

  for (let week = weekOf(start, firstDayOfWeek); week <= last; week = addDays(week, 7)) {
    weeks.push(week);
  }

  return weeks;
};

const quarterRange = (start: string, end: string): string[] => {
  const quarters: string[] = [];
  const last = quarterOf(monthOf(end));

  for (let quarter = quarterOf(monthOf(start)); quarter <= last; quarter = addMonths(quarter, 3)) {
    quarters.push(quarter);
  }

  return quarters;
};

const yearRange = (start: string, end: string): string[] => {
  const years: string[] = [];

  for (let year = Number(start.slice(0, 4)); year <= Number(end.slice(0, 4)); year += 1) {
    years.push(String(year));
  }

  return years;
};

const INTERVAL_RANGE: Record<
  Interval,
  (start: string, end: string, firstDayOfWeek: number) => string[]
> = {
  Daily: dayRange,
  Weekly: weekRange,
  Monthly: (start, end) => monthRange(monthOf(start), monthOf(end)),
  Quarterly: quarterRange,
  Yearly: yearRange,
};

export const intervalRange = (
  start: string,
  end: string,
  interval: Interval,
  firstDayOfWeek: number,
): string[] => INTERVAL_RANGE[interval](start, end, firstDayOfWeek);

export const keyStart = (key: string): string => {
  if (key.length === 4) {
    return `${key}-01-01`;
  }

  if (key.length === 7) {
    return `${key}-01`;
  }

  return key;
};

const monthsBetween = (from: string, to: string) =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(5, 7)) -
  Number(from.slice(5, 7));

const isDay = (value: string) => value.length === 10;

export interface DateSpan {
  readonly start: string;
  readonly end: string;
}

interface AskedFrame {
  readonly from: string;
  readonly to: string;
  readonly now: string;
  readonly latest: string | null;
}

const slidingWindow = ({ from, to, now }: AskedFrame): DateSpan => {
  if (isDay(from) && isDay(to)) {
    const day = today();

    return { start: addDays(day, -Math.max(daysBetween(from, to), 0)), end: day };
  }

  const offset = monthsBetween(monthOf(from), monthOf(to));

  if (from > to) {
    return { start: now, end: addMonths(now, offset) };
  }

  return { start: addMonths(now, -offset), end: now };
};

const yearBefore = (now: string) => Number(now.slice(0, 4)) - 1;

const TIME_FRAME: Record<TimeFrameMode, (asked: AskedFrame) => DateSpan> = {
  full: ({ from, now, latest }) => ({
    start: from,
    end: latest !== null && latest > now ? latest : now,
  }),
  "sliding-window": slidingWindow,
  lastMonth: ({ now }) => ({ start: addMonths(now, -1), end: addMonths(now, -1) }),
  lastYear: ({ now }) => ({ start: `${yearBefore(now)}-01`, end: `${yearBefore(now)}-12` }),
  yearToDate: ({ now }) => ({ start: `${now.slice(0, 4)}-01`, end: now }),
  priorYearToDate: ({ now }) => ({
    start: `${yearBefore(now)}-01`,
    end: `${yearBefore(now)}${today().slice(4)}`,
  }),
  currentQuarter: ({ now }) => ({ start: quarterOf(now), end: addMonths(quarterOf(now), 2) }),
  previousQuarter: ({ now }) => {
    const quarter = addMonths(quarterOf(now), -3);

    return { start: quarter, end: addMonths(quarter, 2) };
  },
  static: ({ from, to }) => ({ start: from, end: to }),
};

export const resolveTimeFrame = (
  start: string | undefined,
  end: string | undefined,
  mode: TimeFrameMode | undefined,
  latestTransaction?: string | null,
): DateSpan => {
  const now = currentMonth();

  const latest =
    latestTransaction !== undefined && latestTransaction !== null && latestTransaction !== ""
      ? monthOf(latestTransaction)
      : null;

  return TIME_FRAME[mode ?? "sliding-window"]({
    from: start ?? addMonths(now, -5),
    to: end ?? now,
    now,
    latest,
  });
};

export const startDay = (value: string): string => (isDay(value) ? value : `${value}-01`);

export const endDay = (value: string): string => (isDay(value) ? value : lastDay(value));

export const DATE_RANGES = [
  "This week",
  "Last week",
  "This month",
  "Last month",
  "Current quarter",
  "Previous quarter",
  "Last 30 days",
  "Last 3 months",
  "Last 6 months",
  "Last 12 months",
  "Year to date",
  "Last year",
  "Prior year to date",
  "All time",
] as const;

export type DateRange = (typeof DATE_RANGES)[number];

interface LiveMoment {
  readonly day: string;
  readonly month: string;
  readonly year: number;
  readonly latest: string;
  readonly firstDayOfWeek: number;
  readonly unfinished: 0 | 1;
}

interface LiveSpan extends DateSpan {
  readonly clamped: boolean;
}

const fromEarliest = (start: string, end: string): LiveSpan => ({ start, end, clamped: true });

const lastMonths = ({ month }: LiveMoment, offset: number, length: number): LiveSpan => {
  const start = `${addMonths(month, -offset)}-01`;

  return { start, end: lastDay(addMonths(monthOf(start), length)), clamped: false };
};

const lastWeeks = (
  { day, firstDayOfWeek }: LiveMoment,
  offset: number,
  length: number,
): LiveSpan => {
  const start = addDays(weekOf(day, firstDayOfWeek), -7 * offset);

  return { start, end: addDays(start, 7 * length + 6), clamped: false };
};

const LIVE_RANGE: Record<DateRange, (at: LiveMoment) => LiveSpan> = {
  "Year to date": ({ year, day }) => fromEarliest(`${year}-01-01`, day),
  "Last month": ({ month }) =>
    fromEarliest(`${addMonths(month, -1)}-01`, lastDay(addMonths(month, -1))),
  "Last year": ({ year }) => fromEarliest(`${year - 1}-01-01`, `${year - 1}-12-31`),
  "Prior year to date": ({ year, day }) =>
    fromEarliest(`${year - 1}-01-01`, `${year - 1}${day.slice(4)}`),
  "Current quarter": ({ month }) =>
    fromEarliest(`${quarterOf(month)}-01`, lastDay(addMonths(quarterOf(month), 2))),
  "Previous quarter": ({ month }) => {
    const quarter = addMonths(quarterOf(month), -3);

    return fromEarliest(`${quarter}-01`, lastDay(addMonths(quarter, 2)));
  },
  "Last 30 days": ({ day }) => fromEarliest(addDays(day, -29), day),
  "All time": ({ latest }) => fromEarliest("", latest),
  "This week": (at) => lastWeeks(at, 0, 0),
  "Last week": (at) => lastWeeks(at, 1, 1 - at.unfinished),
  "This month": (at) => lastMonths(at, 0, 0),
  "Last 3 months": (at) => lastMonths(at, 3, 3 - at.unfinished),
  "Last 6 months": (at) => lastMonths(at, 6, 6 - at.unfinished),
  "Last 12 months": (at) => lastMonths(at, 12, 12 - at.unfinished),
};

export const liveRange = (
  range: DateRange,
  earliest: string,
  latest: string,
  includeCurrentInterval: boolean,
  firstDayOfWeek: number,
): DateSpan => {
  const month = currentMonth();

  const { start, end, clamped } = LIVE_RANGE[range]({
    day: today(),
    month,
    year: Number(month.slice(0, 4)),
    latest,
    firstDayOfWeek,
    unfinished: includeCurrentInterval ? 0 : 1,
  });

  return { start: clamped && start < earliest ? earliest : start, end };
};
