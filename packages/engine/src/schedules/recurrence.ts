// @effect-diagnostics globalDate:off -- date-fns, as Actual's rules and templates use it, works on local Date values.
import type { Recurrence } from "./types.ts";
import { addDays, today as currentDay } from "@reeve/contract/rules";
import * as d from "date-fns";
import { Predicate, Schema } from "effect";
import { Day, InvalidRequest } from "@reeve/contract";
import { Recurrence as RecurrenceSchema } from "@reeve/contract/catalog";
import { invalid } from "../book.ts";
import type { StoredCondition } from "../rules/types.ts";
import { Schedule as RSchedule } from "../rschedule.ts";

export type RecurConfig = Omit<Recurrence, "interval"> & { readonly interval?: number | undefined };

export type DateValue = string | RecurConfig;

export interface DateCondition {
  readonly op: string;
  readonly value: DateValue;
}

export const isRecurrence = (value: unknown): value is RecurConfig =>
  Predicate.hasProperty(value, "frequency");

export const isDateValue = (value: unknown): value is DateValue =>
  Predicate.isString(value) || isRecurrence(value);

const isDay = Schema.is(Day);

const isWholeRecurrence = Schema.is(RecurrenceSchema);

export const readableDate = (value: StoredCondition["value"]): string | Recurrence | null => {
  if (isDay(value)) {
    return value;
  }
  if (!Predicate.hasProperty(value, "frequency")) {
    return null;
  }
  const given = Object.entries(value).filter(([, part]) => Predicate.isNotNullish(part));
  const date = { interval: 1, ...Object.fromEntries(given) };
  if (!isWholeRecurrence(date)) {
    return null;
  }
  try {
    getNextDateFrom({ op: "is", value: date }, date.start);
    return date;
  } catch (error) {
    if (Schema.is(InvalidRequest)(error)) {
      return null;
    }
    throw error;
  }
};

const pad = (value: number, width = 2) => String(value).padStart(width, "0");

export const parseDay = (day: string): Date =>
  new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), 12);

export const dayOf = (date: Date): string =>
  `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const midnight = (day: string) => d.startOfDay(parseDay(day));

const FREQUENCIES = {
  daily: "DAILY",
  weekly: "WEEKLY",
  monthly: "MONTHLY",
  yearly: "YEARLY",
} as const;

type Pattern = NonNullable<RecurConfig["patterns"]>[number];

type Weekday = Exclude<Pattern["type"], "day">;

interface RecurrenceRule {
  start: Date;
  frequency: (typeof FREQUENCIES)[RecurConfig["frequency"]];
  byHourOfDay: readonly number[];
  interval?: number;
  count?: number;
  end?: Date;
  byDayOfMonth?: readonly number[];
  byDayOfWeek?: readonly (readonly [Weekday, number])[];
}

type DayPattern = Pattern & { readonly type: "day" };

type WeekdayPattern = Pattern & { readonly type: Weekday };

const isDayPattern = (pattern: Pattern): pattern is DayPattern => pattern.type === "day";

const isWeekdayPattern = (pattern: Pattern): pattern is WeekdayPattern => pattern.type !== "day";

const baseRule = (config: RecurConfig): RecurrenceRule => {
  const base: RecurrenceRule = {
    start: parseDay(config.start),
    frequency: FREQUENCIES[config.frequency],
    byHourOfDay: [12],
  };
  if (config.interval !== undefined && config.interval !== 0) {
    base.interval = config.interval;
  }
  if (config.endMode === "after_n_occurrences" && config.endOccurrences !== undefined) {
    base.count = config.endOccurrences;
  }
  if (config.endMode === "on_date" && config.endDate !== undefined) {
    base.end = parseDay(config.endDate);
  }
  return base;
};

export const recurrenceRules = (config: RecurConfig): RecurrenceRule[] => {
  const base = baseRule(config);
  const patterns = config.patterns ?? [];
  if (config.frequency !== "monthly" || patterns.length === 0) {
    return [base];
  }
  const rules: RecurrenceRule[] = [];
  const days = patterns.filter(isDayPattern);
  const weekdays = patterns.filter(isWeekdayPattern);
  if (days.length > 0) {
    rules.push({ ...base, byDayOfMonth: days.map((pattern) => pattern.value) });
  }
  if (weekdays.length > 0) {
    rules.push({ ...base, byDayOfWeek: weekdays.map(({ type, value }) => [type, value] as const) });
  }
  return rules;
};

type RecurrenceSchedule = InstanceType<typeof RSchedule>;

const orInvalid = <A>(read: () => A): A => {
  try {
    return read();
  } catch (error) {
    return invalid(`Invalid recurrence: ${error instanceof Error ? error.message : String(error)}`);
  }
};

const datesOf = (
  schedule: RecurrenceSchedule,
  range: NonNullable<Parameters<RecurrenceSchedule["occurrences"]>[0]>,
): Date[] =>
  orInvalid(() =>
    schedule
      .occurrences(range)
      .toArray()
      .map(({ date }: { readonly date: object }) =>
        Predicate.isDate(date) ? date : invalid("Invalid recurrence: an occurrence has no date"),
      ),
  );

export interface Recurring {
  readonly schedule: RecurrenceSchedule;
  readonly offWeekend: (date: Date) => Date;
}

const recurring = (config: RecurConfig): Recurring => ({
  schedule: orInvalid(() => new RSchedule({ rrules: recurrenceRules(config) })),
  offWeekend: (date) =>
    config.skipWeekend === true
      ? getDateWithSkippedWeekend(date, config.weekendSolveMode ?? "after")
      : date,
});

export const getDateWithSkippedWeekend = (date: Date, solveMode: "before" | "after"): Date => {
  if (d.isWeekend(date)) {
    if (solveMode === "after") {
      return d.nextMonday(date);
    }
    return d.previousFriday(date);
  }
  return date;
};

export const nextOccurrence = (
  { schedule, offWeekend }: Recurring,
  start: Date,
  noSkipWeekend: boolean,
): string | null => {
  const [upcoming] = datesOf(schedule, { start, take: 1 });
  const first = upcoming ?? datesOf(schedule, { reverse: true, take: 1 })[0];
  if (first === undefined) {
    return null;
  }
  return dayOf(noSkipWeekend ? first : offWeekend(first));
};

const WEEKEND_SHIFT_PAD_DAYS = 3;

export const occurrencesIn = (
  { schedule, offWeekend }: Recurring,
  startDay: string,
  endDay: string,
): string[] =>
  datesOf(schedule, {
    start: midnight(addDays(startDay, -WEEKEND_SHIFT_PAD_DAYS)),
    end: midnight(addDays(endDay, WEEKEND_SHIFT_PAD_DAYS)),
  })
    .map((date) => dayOf(offWeekend(date)))
    .filter((day) => day >= startDay && day < endDay);

export const getNextDate = (
  cond: DateCondition,
  start: string = currentDay(),
  noSkipWeekend = false,
): string | null =>
  isRecurrence(cond.value)
    ? nextOccurrence(recurring(cond.value), midnight(start), noSkipWeekend)
    : cond.value;

const MAX_ADVANCE_ATTEMPTS = 7;

export const getNextDateAfter = (cond: DateCondition, afterDate: string): string | null => {
  let start = addDays(afterDate, -1);
  for (let attempt = 0; attempt < MAX_ADVANCE_ATTEMPTS; attempt += 1) {
    const occurrence = getNextDate(cond, start, true);
    if (occurrence === null || occurrence < start) {
      return null;
    }
    const nextDate = getNextDate(cond, start);
    if (nextDate !== null && nextDate > afterDate) {
      return nextDate;
    }
    start = addDays(occurrence, 1);
  }
  return null;
};

export const getNextDateFrom = (cond: DateCondition, today: string): string | null => {
  const nextDate = getNextDate(cond, today);
  const movedOntoToday = getNextDateAfter(cond, addDays(today, -1));
  return movedOntoToday !== null && (nextDate === null || movedOntoToday < nextDate)
    ? movedOntoToday
    : nextDate;
};

export const getOccurrencesBetween = (
  { value }: DateCondition,
  startDay: string,
  endDay: string,
): string[] => {
  if (isRecurrence(value)) {
    return occurrencesIn(recurring(value), startDay, endDay);
  }
  return value >= startDay && value < endDay ? [value] : [];
};

export const getScheduleDates = (
  date: DateValue,
  options: { readonly start: string; readonly end?: string; readonly count?: number },
): string[] => {
  const { start, end, count } = options;
  if (count === 0) {
    return [];
  }
  if (Predicate.isString(date)) {
    return date >= start && (end === undefined || date <= end) ? [date] : [];
  }
  const isOpenEnded = date.endMode === undefined || date.endMode === "never";
  if (end === undefined && count === undefined && isOpenEnded) {
    invalid("An open-ended recurrence needs an `end` date or a `count` to be expanded");
  }
  if (date.skipWeekend === true && date.weekendSolveMode === undefined) {
    invalid("`weekendSolveMode` is required when `skipWeekend` is set");
  }
  const cond = { op: "is", value: date };
  const dates: string[] = [];
  let next = getNextDateAfter(cond, addDays(start, -1));
  while (next !== null) {
    if (end !== undefined && next > end) {
      break;
    }
    dates.push(next);
    if (count !== undefined && dates.length >= count) {
      break;
    }
    next = getNextDateAfter(cond, next);
  }
  return dates;
};

export const getUpcomingDates = (
  config: RecurConfig,
  count: number,
  today: string = currentDay(),
): string[] => {
  const rec = recurring(config);
  return datesOf(rec.schedule, { start: midnight(today), take: count }).map((date) =>
    dayOf(rec.offWeekend(date)),
  );
};

const DAY_NAMES = {
  SU: "Sunday",
  MO: "Monday",
  TU: "Tuesday",
  WE: "Wednesday",
  TH: "Thursday",
  FR: "Friday",
  SA: "Saturday",
} as const;

const ordinal = (value: number) => d.format(new Date(2020, 0, value, 12), "do");

const endModeSuffix = (config: RecurConfig, dateFormat: string) => {
  if (config.endMode === "after_n_occurrences") {
    return config.endOccurrences === 1 ? ", once" : `, ${config.endOccurrences} times`;
  }
  return config.endMode === "on_date" && config.endDate !== undefined
    ? `, until ${d.format(parseDay(config.endDate), dateFormat)}`
    : "";
};

const weekendSuffix = ({ skipWeekend, weekendSolveMode }: RecurConfig) => {
  if (skipWeekend !== true || weekendSolveMode === undefined) {
    return "";
  }
  return weekendSolveMode === "after" ? " (after weekend)" : " (before weekend)";
};

const weekdaysBeforeDays = (a: Pattern, b: Pattern) =>
  Number(a.type === "day") - Number(b.type === "day");

const placeOf = (value: number) => (value === -1 ? "last" : ordinal(value));

const patternText = (pattern: Pattern) => {
  if (isWeekdayPattern(pattern)) {
    return `${placeOf(pattern.value)} ${DAY_NAMES[pattern.type]}`;
  }
  return pattern.value === -1 ? "last day" : ordinal(pattern.value);
};

const listText = (parts: readonly string[]) =>
  parts.length > 2 ? `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}` : parts.join(" and ");

const patternsText = (patterns: readonly Pattern[]) => {
  const lasts = patterns.filter((pattern) => pattern.value === -1);
  const others = patterns
    .filter((pattern) => pattern.value !== -1)
    .toSorted((a, b) => weekdaysBeforeDays(a, b) || a.value - b.value);
  const sorted = [...others, ...lasts];
  const [first] = sorted;
  if (
    first !== undefined &&
    isWeekdayPattern(first) &&
    sorted.every((pattern) => pattern.type === first.type)
  ) {
    return `${listText(sorted.map((pattern) => placeOf(pattern.value)))} ${DAY_NAMES[first.type]}`;
  }
  return listText(sorted.map(patternText));
};

const everyText = (config: RecurConfig) => {
  const interval = config.interval === undefined || config.interval === 0 ? 1 : config.interval;
  const start = parseDay(config.start);
  const every = (unit: string) => (interval === 1 ? `Every ${unit}` : `Every ${interval} ${unit}s`);
  switch (config.frequency) {
    case "daily": {
      return every("day");
    }
    case "weekly": {
      return `${every("week")} on ${d.format(start, "EEEE")}`;
    }
    case "monthly": {
      const patterns = config.patterns ?? [];
      return `${every("month")} on the ${
        patterns.length === 0 ? d.format(start, "do") : patternsText(patterns)
      }`;
    }
    case "yearly": {
      return `${every("year")} on ${d.format(start, "LLL do")}`;
    }
    default: {
      return null;
    }
  }
};

export const getRecurringDescription = (config: RecurConfig, dateFormat: string): string => {
  const every = everyText(config);
  return every === null
    ? "Recurring error"
    : `${every}${endModeSuffix(config, dateFormat)}${weekendSuffix(config)}`.trim();
};
