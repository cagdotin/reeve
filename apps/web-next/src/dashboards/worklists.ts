import type { RegisterRow } from "@reeve/contract";
import { addDays } from "@reeve/contract/rules";
import { Match } from "effect";

export const LISTED = 6;

export const counterpartWords = ({ counterpart }: Pick<RegisterRow, "counterpart">): string =>
  Match.value(counterpart).pipe(
    Match.discriminatorsExhaustive("kind")({
      transfer: ({ name }) => `Transfer: ${name}`,
      split: () => "Split",
      uncategorized: () => "Uncategorized",
      category: ({ name }) => name,
      other: ({ name }) => name,
    }),
  );

export interface Upcoming {
  readonly days: number;
  readonly limit: number;
  readonly today: string;
}

export const dueWithin = <Row extends { readonly date: string }>(
  rows: readonly Row[],
  { days, limit, today }: Upcoming,
): readonly Row[] => {
  const horizon = addDays(today, days);

  return rows
    .filter(({ date }) => date <= horizon)
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit);
};

export const nothingDue = (days: number) =>
  `Nothing due in the next ${days === 1 ? "day" : `${days} days`}.`;
