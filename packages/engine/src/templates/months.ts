// @effect-diagnostics globalDate:off -- date-fns, as Actual's rules and templates use it, works on local Date values.
import * as d from "date-fns";
import { parseDate as parse } from "../rules/dates.ts";

export { parseDate as parse } from "../rules/dates.ts";

const monthOf = (date: Date) => d.format(date, "yyyy-MM");

const dayOf = (date: Date) => d.format(date, "yyyy-MM-dd");

export const months = {
  addMonths: (value: string | Date, n: number): string => monthOf(d.addMonths(parse(value), n)),
  subMonths: (value: string | Date, n: number): string => monthOf(d.subMonths(parse(value), n)),
  nextMonth: (value: string | Date): string => monthOf(d.addMonths(parse(value), 1)),
  addDays: (value: string | Date, n: number): string => dayOf(d.addDays(parse(value), n)),
  addWeeks: (value: string | Date, n: number): string => dayOf(d.addWeeks(parse(value), n)),
  dayFromDate: (value: string | Date): string => dayOf(parse(value)),
  firstDayOfMonth: (value: string | Date): string => dayOf(d.startOfMonth(parse(value))),
  differenceInCalendarMonths: (a: string | Date, b: string | Date): number =>
    d.differenceInCalendarMonths(parse(a), parse(b)),
  differenceInCalendarDays: (a: string | Date, b: string | Date): number =>
    d.differenceInCalendarDays(parse(a), parse(b)),
  isAfter: (a: string | Date, b: string | Date): boolean => d.isAfter(parse(a), parse(b)),
};

export const amountToInteger = (amount: number): number => Math.round(amount * 100);

export const integerToAmount = (amount: number): number => amount / 100;
