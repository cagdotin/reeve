import { defined } from "../defined.ts";

const PRICE_MIN_CHARGES = 3;

const PRICE_MIN_SETTLED = 0.7;

const PRICE_MAX_JUMP = 0.5;

const QUIET_MIN_MONTHS = 5;

const QUIET_MIN_DAYS = 30;

const QUIET_GAPS = 2.5;

const RECENT = 5;

const RECENT_MIN = 3;

const DAY_MS = 86_400_000;

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

const median = (values: readonly number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2 === 1
    ? defined(sorted[middle])
    : (defined(sorted[middle - 1]) + defined(sorted[middle])) / 2;
};

export const latestPriceChange = (
  history: readonly { readonly date: string; readonly amount: number }[],
) => {
  const charges = history.filter((charge) => charge.amount > 0);

  if (charges.length < PRICE_MIN_CHARGES) {
    return null;
  }

  const to = defined(charges.at(-1)).amount;

  if (defined(charges.at(-2)).amount !== to) {
    return null;
  }

  const first = charges.findIndex((charge) => charge.amount === to);

  if (first === 0) {
    return null;
  }

  const since = charges.slice(first);

  if (since.filter((charge) => charge.amount === to).length / since.length < PRICE_MIN_SETTLED) {
    return null;
  }

  const from = defined(charges[first - 1]).amount;

  if (Math.abs(to - from) / from > PRICE_MAX_JUMP) {
    return null;
  }

  return { from, to, date: defined(charges[first]).date };
};

export const quietFor = (dates: readonly string[], today: string) => {
  const days = [...new Set(dates)];

  if (new Set(days.map((day) => day.slice(0, 7))).size < QUIET_MIN_MONTHS) {
    return null;
  }

  const usualGap = median(
    days.slice(1).map((day, index) => daysBetween(defined(days[index]), day)),
  );

  const silentDays = daysBetween(defined(days.at(-1)), today);

  return silentDays > Math.max(QUIET_MIN_DAYS, QUIET_GAPS * usualGap)
    ? { silentDays, usualGap }
    : null;
};

export const ruleDisagrees = (
  newestFirst: readonly (readonly string[])[],
  ruleCategories: ReadonlySet<string>,
) => {
  const recent = newestFirst.slice(0, RECENT);

  if (recent.length < RECENT_MIN || ruleCategories.size === 0) {
    return false;
  }

  const agreeing = recent.filter((categories) => categories.some((id) => ruleCategories.has(id)));

  return agreeing.length * 2 < recent.length;
};
