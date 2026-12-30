import { Predicate } from "effect";

// @effect-diagnostics globalDate:off -- date-fns, as Actual's rules and templates use it, works on local Date values.
import * as d from "date-fns";
import { Schedule } from "../rschedule.ts";
import { nowDate } from "../clock.ts";

export const parseDate = (value: string | number | Date): Date => {
  if (Predicate.isNumber(value)) {
    return new Date(value);
  }

  if (value instanceof Date) {
    return value;
  }

  const [year, month, day] = value.split("-");

  if (day !== undefined) {
    return new Date(Number(year), Number(month) - 1, Number(day), 12);
  }

  if (month !== undefined) {
    return new Date(Number(year), Number(month) - 1, 1, 12);
  }

  return new Date(Number(year), 0, 1, 12);
};

export const formatDate = (value: string | number | Date, pattern: string): string =>
  d.format(parseDate(value), pattern);

export const dayFromDate = (value: string | Date): string => formatDate(value, "yyyy-MM-dd");

export const addDays = (day: string | number | Date, n: number): string =>
  dayFromDate(d.addDays(parseDate(day), n));

export const subDays = (day: string | number | Date, n: number): string =>
  dayFromDate(d.subDays(parseDate(day), n));

export const isAfter = (a: string, b: string): boolean => d.isAfter(parseDate(a), parseDate(b));

export const isBefore = (a: string, b: string): boolean => d.isBefore(parseDate(a), parseDate(b));

export const currentDay = (): string => d.format(nowDate(), "yyyy-MM-dd");

export type RecurSchedule = InstanceType<typeof Schedule>;

export interface Recurrence {
  readonly start: string;
  readonly frequency: "daily" | "weekly" | "monthly" | "yearly";
  readonly interval?: number;
  readonly patterns?: readonly { readonly type: string; readonly value: number }[];
  readonly skipWeekend?: boolean;
  readonly weekendSolveMode?: "before" | "after";
  readonly endMode?: "never" | "after_n_occurrences" | "on_date";
  readonly endOccurrences?: number;
  readonly endDate?: string;
}

export const isRecurrence = (value: unknown): value is Recurrence =>
  Predicate.hasProperty(value, "frequency") && Predicate.isNotNullish(value.frequency);

export const errorMessage = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

type RecurrenceRule = Extract<
  NonNullable<NonNullable<ConstructorParameters<typeof Schedule>[0]>["rrules"]>[number],
  { start: unknown }
>;

interface RecurrenceRuleOptions {
  start: Date;
  frequency: string;
  byHourOfDay: readonly number[];
  interval?: number;
  count?: number;
  end?: Date;
}

export const recurrenceRules = (
  config: Recurrence,
  weekdayOf: (type: string) => string,
): RecurrenceRule[] => {
  const base: RecurrenceRuleOptions = {
    start: parseDate(config.start),
    frequency: config.frequency.toUpperCase(),
    byHourOfDay: [12],
  };

  const interval = config.interval ?? 0;

  if (interval !== 0) {
    base.interval = interval;
  }

  if (config.endMode === "after_n_occurrences" && config.endOccurrences !== undefined) {
    base.count = config.endOccurrences;
  }

  if (config.endMode === "on_date" && config.endDate !== undefined) {
    base.end = parseDate(config.endDate);
  }

  const patterns = config.patterns ?? [];

  if (config.frequency !== "monthly" || patterns.length === 0) {
    return [base];
  }

  const byDayOfMonth: number[] = [];
  const byDayOfWeek: (readonly [string, number])[] = [];

  for (const { type, value } of patterns) {
    if (type === "day") {
      byDayOfMonth.push(value);
    } else {
      byDayOfWeek.push([weekdayOf(type), value]);
    }
  }

  const byDay = { ...base, byDayOfMonth };
  const byWeekday = { ...base, byDayOfWeek };

  if (byDayOfWeek.length === 0) {
    return [byDay];
  }

  return byDayOfMonth.length === 0 ? [byWeekday] : [byDay, byWeekday];
};

const WEEKDAYS = new Set(["SU", "MO", "TU", "WE", "TH", "FR", "SA"]);

const knownWeekday = (type: string): string => {
  if (!WEEKDAYS.has(type)) {
    throw new Error("Invalid recurring date config");
  }

  return type;
};

export const recurSchedule = (config: Recurrence): RecurSchedule =>
  new Schedule({ rrules: recurrenceRules(config, knownWeekday) });
