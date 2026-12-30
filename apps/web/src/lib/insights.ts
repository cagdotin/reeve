import { addMonths, daysInMonth, monthOf } from "@reeve/contract/rules";

export const signedChange = (
  change: number,
  format: (value: number) => string = String,
): string | null => {
  if (change === 0) {
    return null;
  }

  return `${change > 0 ? "+" : "−"}${format(Math.abs(change))}`;
};

export const monthInRange = (month: string, since?: string, until?: string) =>
  (since === undefined || `${month}-31` >= since) &&
  (until === undefined || `${month}-01` <= until);

export interface CustomDates {
  readonly from: string;
  readonly to: string;
}

export const customSpan = ({ from, to }: CustomDates) => {
  const [first, last] = from !== "" && to !== "" && from > to ? [to, from] : [from, to];

  return {
    since: first === "" ? undefined : first,
    until: last === "" ? undefined : last,
  };
};

export const ALL_TIME = "all";

export const CUSTOM_RANGE = "custom";

export const RANGE_PRESETS: readonly number[] = [1, 3, 6, 12];

export const rangeLabel = (months: number | null) => {
  if (months === null) {
    return "All time";
  }

  if (months === 1) {
    return "Last month";
  }

  return `Last ${months} months`;
};

export const rangeStart = (day: string, months: number) => {
  const month = addMonths(monthOf(day), -months);
  const date = Math.min(Number(day.slice(8)), daysInMonth(month));

  return `${month}-${String(date).padStart(2, "0")}`;
};

export const rangeItems = (presets: readonly number[], months: number | null = null) => [
  ...[...new Set([...presets, ...(months === null ? [] : [months])])]
    .toSorted((a, b) => a - b)
    .map((each) => ({ value: String(each), label: rangeLabel(each) })),
  { value: ALL_TIME, label: rangeLabel(null) },
];

export interface Sort<Key extends string> {
  readonly key: Key;
  readonly descending: boolean;
}

export const nextSort = <Key extends string>(
  sort: Sort<Key>,
  key: Key,
  descendingFirst: ReadonlySet<Key>,
  reset?: Sort<Key>,
): Sort<Key> => {
  const natural = descendingFirst.has(key);

  if (sort.key !== key) {
    return { key, descending: natural };
  }

  return reset !== undefined && sort.descending !== natural
    ? reset
    : { key, descending: !sort.descending };
};

export const toggled = (ids: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  const next = new Set(ids);

  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }

  return next;
};
