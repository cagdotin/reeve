import { Predicate } from "effect";
import * as d from "date-fns";
import { Schedule } from "../rschedule.ts";
import { nextOccurrence, occurrencesIn } from "../schedules/recurrence.ts";
import type { Recurring } from "../schedules/recurrence.ts";
import { recurrenceRules } from "../rules/dates.ts";
import type { Recurrence } from "../rules/dates.ts";

export type { Recurrence } from "../rules/dates.ts";

export interface DateCondition {
  readonly op: string;
  readonly value: string | Recurrence;
}

const weekdayOf = (type: string) => type.slice(0, 2).toUpperCase();

const cache = new WeakMap<Recurrence, Recurring>();

const recurring = (config: Recurrence): Recurring => {
  const cached = cache.get(config);
  if (cached !== undefined) {
    return cached;
  }
  const made: Recurring = {
    schedule: new Schedule({ rrules: recurrenceRules(config, weekdayOf) }),
    offWeekend: (date) =>
      config.skipWeekend === true ? getDateWithSkippedWeekend(date, config.weekendSolveMode) : date,
  };
  cache.set(config, made);
  return made;
};

export const isRecurrence = (value: unknown): value is Recurrence =>
  Predicate.hasProperty(value, "frequency");

export const getDateWithSkippedWeekend = (date: Date, solveMode: string | undefined): Date => {
  if (!d.isWeekend(date)) {
    return date;
  }
  if (solveMode === "after") {
    return d.nextMonday(date);
  }
  if (solveMode === "before") {
    return d.previousFriday(date);
  }
  throw new Error("Unknown weekend solve mode, this should not happen!");
};

export const getNextDate = (
  { value }: DateCondition,
  start: Date,
  noSkipWeekend = false,
): string | null =>
  isRecurrence(value)
    ? nextOccurrence(recurring(value), d.startOfDay(start), noSkipWeekend)
    : value;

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
