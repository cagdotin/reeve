import { Predicate } from "effect";
import * as d from "date-fns";
import { months, parse } from "./months.ts";
import { Schedule } from "../rschedule.ts";
import { nowDate } from "../clock.ts";
import { recurrenceRules } from "../rules/dates.ts";
import type { Recurrence } from "../rules/dates.ts";

type RSchedule = InstanceType<typeof Schedule>;

export type { Recurrence } from "../rules/dates.ts";

export interface DateCondition {
  readonly op: string;
  readonly value: string | Recurrence;
}

const weekdayOf = (type: string) => type.slice(0, 2).toUpperCase();

const cache = new WeakMap<Recurrence, RSchedule>();

const scheduleOf = (config: Recurrence): RSchedule => {
  const cached = cache.get(config);

  if (cached !== undefined) {
    return cached;
  }

  const schedule = new Schedule({
    rrules: recurrenceRules(config, weekdayOf),
    data: { skipWeekend: config.skipWeekend, weekendSolve: config.weekendSolveMode },
  });

  cache.set(config, schedule);

  return schedule;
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

const datesOf = (occurrences: readonly unknown[]): Date[] =>
  occurrences.map((occurrence) => {
    if (Predicate.hasProperty(occurrence, "date") && Predicate.isDate(occurrence.date)) {
      return occurrence.date;
    }

    throw new TypeError("An occurrence of the recurrence has no date");
  });

export const getNextDate = (
  condition: DateCondition,
  start: Date = parse(months.dayFromDate(nowDate())),
  noSkipWeekend = false,
): string | null => {
  if (!isRecurrence(condition.value)) {
    return condition.value;
  }

  const config = condition.value;
  const schedule = scheduleOf(config);
  const from: Date = d.startOfDay(start);
  const upcoming = datesOf(schedule.occurrences({ start: from, take: 1 }).toArray());

  const [first] =
    upcoming.length > 0
      ? upcoming
      : datesOf(schedule.occurrences({ reverse: true, take: 1 }).toArray());

  if (first === undefined) {
    return null;
  }

  let date = first;

  if (config.skipWeekend === true && !noSkipWeekend) {
    date = getDateWithSkippedWeekend(date, config.weekendSolveMode);
  }

  return months.dayFromDate(date);
};

const WEEKEND_SHIFT_PAD_DAYS = 3;

export const getOccurrencesBetween = (
  condition: DateCondition,
  startDay: string,
  endDay: string,
): string[] => {
  if (!isRecurrence(condition.value)) {
    const single = Predicate.isString(condition.value) ? condition.value : null;

    return single !== null && single >= startDay && single < endDay ? [single] : [];
  }

  const config = condition.value;

  const start: Date = d.startOfDay(parse(months.addDays(startDay, -WEEKEND_SHIFT_PAD_DAYS)));
  const end: Date = d.startOfDay(parse(months.addDays(endDay, WEEKEND_SHIFT_PAD_DAYS)));
  const raw = datesOf(scheduleOf(config).occurrences({ start, end }).toArray());

  const days =
    config.skipWeekend === true
      ? raw.map((date) =>
          months.dayFromDate(getDateWithSkippedWeekend(date, config.weekendSolveMode)),
        )
      : raw.map((date) => months.dayFromDate(date));

  return days.filter((day) => day >= startDay && day < endDay);
};
