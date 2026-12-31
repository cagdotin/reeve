import { Predicate, Schema } from "effect";
import { isList, ruleValueOf } from "../rules/value.ts";
import type { RuleValue, RuleValueRecord } from "../rules/value.ts";
import type { StoredAction, StoredCondition } from "../rules/types.ts";
import type { ScheduleAmount, ScheduleStatus } from "./types.ts";
import { addDays, daysBetween, lastDay, monthOf, today as currentDay } from "@reeve/contract/rules";
import { addMonths } from "date-fns";
import { dayOf, getOccurrencesBetween, isRecurrence, parseDay } from "./recurrence.ts";
import type { DateValue } from "./recurrence.ts";

export const DEFAULT_UPCOMING_SCHEDULE_DAYS = "7";

export const isUpcomingLength = (value: string): boolean =>
  value === "oneMonth" ||
  value === "currentMonth" ||
  /^\d+(?:-(?:day|week|month|year))?$/u.test(value);

const firstOfMonthPlus = (day: string, months: number) =>
  `${dayOf(addMonths(parseDay(`${monthOf(day)}-01`), months)).slice(0, 7)}-01`;

const wholeNumber = (text: string) => Number(/^\s*[+-]?\d+/u.exec(text)?.[0] ?? Number.NaN);

const daysInUnits = (length: string, today: string): number => {
  const [count = "", unit = ""] = length.split("-");
  const value = Math.max(1, wholeNumber(count));
  const daysToMonth = (months: number) =>
    daysBetween(`${monthOf(today)}-01`, firstOfMonthPlus(today, months)) + 1;
  switch (unit) {
    case "day": {
      return value;
    }
    case "week": {
      return value * 7;
    }
    case "month": {
      return daysToMonth(value);
    }
    case "year": {
      return daysToMonth(value * 12);
    }
    default: {
      return 7;
    }
  }
};

export const getUpcomingDays = (
  upcomingLength: string = DEFAULT_UPCOMING_SCHEDULE_DAYS,
  today: string = currentDay(),
): number => {
  if (upcomingLength === "currentMonth") {
    return Number(lastDay(monthOf(today)).slice(8)) - Number(today.slice(8));
  }
  if (upcomingLength === "oneMonth") {
    return daysBetween(`${monthOf(today)}-01`, firstOfMonthPlus(today, 1));
  }
  return upcomingLength.includes("-")
    ? daysInUnits(upcomingLength, today)
    : wholeNumber(upcomingLength);
};

export const getStatus = (
  nextDate: string | null,
  completed: boolean,
  hasTrans: boolean,
  upcomingLength: string = DEFAULT_UPCOMING_SCHEDULE_DAYS,
  today: string = currentDay(),
): ScheduleStatus => {
  if (completed) {
    return "completed";
  }
  if (hasTrans) {
    return "paid";
  }
  if (nextDate === null) {
    return "scheduled";
  }
  if (nextDate === today) {
    return "due";
  }
  if (nextDate > today && nextDate <= addDays(today, getUpcomingDays(upcomingLength, today))) {
    return "upcoming";
  }
  if (nextDate < today) {
    return "missed";
  }
  return "scheduled";
};

interface ScheduleOccurrenceMatchInput {
  readonly postsTransaction?: boolean;
  readonly conditions?: readonly { readonly field: string; readonly op: string }[];
}

export const getScheduleOccurrenceMatchStartDate = (
  schedule: ScheduleOccurrenceMatchInput,
  occurrenceDate: string,
): string => {
  const dateCond = schedule.conditions?.find((cond) => cond.field === "date");
  if (dateCond?.op === "is" || schedule.postsTransaction === true) {
    return occurrenceDate;
  }
  return addDays(occurrenceDate, -2);
};

export const isScheduleOccurrencePosted = (
  schedule: ScheduleOccurrenceMatchInput,
  occurrenceDate: string,
  posted: readonly { readonly date: string }[],
): boolean => {
  const start = getScheduleOccurrenceMatchStartDate(schedule, occurrenceDate);
  return posted.some(({ date }) => date >= start && date <= occurrenceDate);
};

export const getScheduledAmount = (
  amount: number | { readonly num1: number; readonly num2: number } | null | undefined,
): number => {
  if (amount === null || amount === undefined) {
    return 0;
  }
  if (Predicate.isNumber(amount)) {
    return amount;
  }
  return Math.round((amount.num1 + amount.num2) / 2);
};

export type Condition = StoredCondition;

interface ScheduleConditions<Cond extends Condition = Condition> {
  readonly payee: Cond | null;
  readonly account: Cond | null;
  readonly amount: Cond | null;
  readonly date: Cond | null;
}

export const SCHEDULE_PARTS = ["payee", "account", "amount", "date"] as const;

export const extractScheduleConds = <Cond extends Condition>(
  conditions: readonly Cond[],
): ScheduleConditions<Cond> => ({
  payee:
    conditions.find((cond) => cond.op === "is" && cond.field === "payee") ??
    conditions.find((cond) => cond.op === "is" && cond.field === "description") ??
    null,
  account:
    conditions.find((cond) => cond.op === "is" && cond.field === "account") ??
    conditions.find((cond) => cond.op === "is" && cond.field === "acct") ??
    null,
  amount:
    conditions.find(
      (cond) =>
        (cond.op === "is" || cond.op === "isapprox" || cond.op === "isbetween") &&
        cond.field === "amount",
    ) ?? null,
  date:
    conditions.find(
      (cond) => (cond.op === "is" || cond.op === "isapprox") && cond.field === "date",
    ) ?? null,
});

const isRecord = (value: RuleValue): value is RuleValueRecord => Predicate.isObject(value);

export const areConditionValuesEqual = (left: RuleValue, right: RuleValue): boolean => {
  if (left === right) {
    return true;
  }
  if (isList(left) && isList(right)) {
    return (
      left.length === right.length &&
      left.every((value, index) => areConditionValuesEqual(value, right[index]))
    );
  }
  if (!isRecord(left) || !isRecord(right)) {
    return false;
  }
  const leftKeys = Object.keys(left).toSorted();
  const rightKeys = Object.keys(right).toSorted();
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key, index) => key === rightKeys[index] && areConditionValuesEqual(left[key], right[key]),
    )
  );
};

export type TypedCondition = Condition & { readonly type?: unknown };

export const areScheduleConditionsEqual = (
  left: Condition | null | undefined,
  right: Condition | null | undefined,
): boolean => {
  if (left === null || left === undefined || right === null || right === undefined) {
    return left === right;
  }
  const { type: _lt, field: _lf, ...l }: TypedCondition = left;
  const { type: _rt, field: _rf, ...r }: TypedCondition = right;
  return areConditionValuesEqual(ruleValueOf({ value: l }), ruleValueOf({ value: r }));
};

export const updateConditions = <Cond extends Condition>(
  conditions: readonly Cond[],
  newConditions: readonly Cond[],
): Cond[] => {
  const old = extractScheduleConds(conditions);
  const next = extractScheduleConds(newConditions);
  const replacements = SCHEDULE_PARTS.map((part) => [old[part], next[part]] as const);
  const updated = conditions.map((cond) => {
    const replacement = replacements.find(([from]) => from === cond);
    return replacement?.[1] ?? cond;
  });
  const added = replacements.flatMap(([from, to]) => (from === null && to !== null ? [to] : []));
  return [...updated, ...added];
};

const AmountRange = Schema.Struct({ num1: Schema.Finite, num2: Schema.Finite });

const isAmountRange = Schema.is(AmountRange);

export interface StoredAmount {
  readonly op: ScheduleAmount["op"];
  readonly value: number | typeof AmountRange.Type;
}

const amountOpOf = (op: string): StoredAmount["op"] =>
  op === "is" || op === "isbetween" ? op : "isapprox";

export const storedAmountOf = ({ op, value }: Condition): StoredAmount | null =>
  Predicate.isNumber(value) || isAmountRange(value) ? { op: amountOpOf(op), value } : null;

export const updateActions = (
  conditions: readonly Condition[],
  actions: readonly StoredAction[],
): StoredAction[] | null => {
  const { amount: amountCond } = extractScheduleConds(conditions);
  if (amountCond === null) {
    return null;
  }
  const amount = getScheduledAmount(storedAmountOf(amountCond)?.value);
  let changed = false;
  const updated = actions.map((action) => {
    if (
      action.op === "set" &&
      action.field === "amount" &&
      action.template === undefined &&
      action.formula === undefined &&
      action.value !== amount
    ) {
      changed = true;
      return { ...action, value: amount };
    }
    return action;
  });
  return changed ? updated : null;
};

export const datesFrom = (
  nextDate: string,
  date: DateValue | null,
  status: ScheduleStatus,
  end: string,
): string[] => {
  const later =
    date === null
      ? []
      : getOccurrencesBetween({ op: "is", value: date }, nextDate, addDays(end, 1));
  const dates = [...new Set([nextDate, ...later])];
  return status === "paid" ? dates.slice(1) : dates;
};

interface PreviewDate {
  readonly date: string;
  readonly forceUpcoming: boolean;
}

const PREVIEWED: ReadonlySet<ScheduleStatus> = new Set(["due", "upcoming", "missed", "paid"]);

export const previewDates = (
  schedule: { readonly nextDate: string | null; readonly conditions: readonly Condition[] },
  status: ScheduleStatus,
  upcomingLength: string,
  today: string,
): PreviewDate[] => {
  const { nextDate } = schedule;
  if (nextDate === null || !PREVIEWED.has(status)) {
    return [];
  }
  const { date: dateCond } = extractScheduleConds(schedule.conditions);
  const recurrence = isRecurrence(dateCond?.value) ? dateCond.value : null;
  const periodEnd = addDays(today, getUpcomingDays(upcomingLength, today));
  return datesFrom(nextDate, recurrence, status, periodEnd).map((date) => ({
    date,
    forceUpcoming: (date !== nextDate || status === "paid") && date >= today,
  }));
};
