import { addDays, addMonths, daysBetween, monthOf, monthRange } from "@reeve/contract/rules";

const TREND_MONTHS = 12;

export const trendMonths = (today: string): string[] =>
  monthRange(addMonths(monthOf(today), 1 - TREND_MONTHS), monthOf(today));

export interface Periods {
  readonly isIn: (day: string) => boolean;
  readonly wasIn: (day: string) => boolean;
}

export const periodsOf = (
  { since, until }: { readonly since?: string; readonly until?: string },
  today: string,
): Periods => {
  const isIn = (day: string) =>
    (since === undefined || day >= since) && (until === undefined || day <= until);
  if (since === undefined) {
    return { isIn, wasIn: () => false };
  }
  const before = addDays(since, -(daysBetween(since, until ?? today) + 1));
  return { isIn, wasIn: (day) => day >= before && day < since };
};
