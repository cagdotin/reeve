import type { BudgetView } from "@reeve/contract";
import { addMonths, currentMonth } from "@reeve/contract/rules";
import { monthName } from "@reeve/contract/targets";

export const MONTH_COUNTS = [1, 2, 3] as const;

export const savedMonthCount = (saved: string | null): number => {
  const count = Number(saved);

  return MONTH_COUNTS.some((each) => each === count) ? count : 1;
};

export const monthsLabel = (month: string, count: number): string =>
  count === 1
    ? monthName(month)
    : `${monthName(month)} – ${monthName(addMonths(month, count - 1))}`;

export interface Reach {
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
}

export const reachOf = (
  range: BudgetView["range"] | undefined,
  month: string,
  count: number,
): Reach => ({
  canGoBack: range === undefined || month > range.start,
  canGoForward: range === undefined || addMonths(month, count - 1) < range.end,
});

export const targetMonth = (months: readonly string[], now = currentMonth()): string =>
  months.find((month) => month === now) ?? months[0] ?? now;
