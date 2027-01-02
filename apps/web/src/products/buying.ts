import type { ProductSummary } from "@reeve/contract/catalog";
import { daysBetween } from "@reeve/contract/rules";
import { percentFrom, signedPercent } from "./prices.ts";
import type { BuyAdvice, StoreLike } from "./prices.ts";

type Rhythm = Pick<ProductSummary, "intervalDays" | "lastBought">;

const agoText = (days: number) => {
  if (days <= 0) {
    return "today";
  }
  return days === 1 ? "yesterday" : `${days} days ago`;
};

export const rhythmText = ({ intervalDays, lastBought }: Rhythm, today: string) => {
  if (intervalDays === null || lastBought === null) {
    return null;
  }
  const every = Math.max(1, Math.round(intervalDays));
  return `${every === 1 ? "day" : `${every} days`}, last ${agoText(daysBetween(lastBought, today))}`;
};

interface AdviceWords {
  readonly price: (amount: number) => string;
  readonly day: (date: string) => string;
}

export const adviceHeadline = ({ stale, store }: BuyAdvice<StoreLike>, { price }: AdviceWords) =>
  `${stale ? "Cheapest so far" : "Cheapest lately"}: ${store.payee ?? "no store"}, ${price(store.latest)}`;

export const adviceNotes = (
  { next, older, stale, store }: BuyAdvice<StoreLike>,
  { day, price }: AdviceWords,
  kind?: string,
): readonly string[] => [
  ...(next === null || next.latest <= store.latest
    ? []
    : [
        `${Math.round(-percentFrom(next.latest, store.latest))}% less than ${next.payee ?? "no store"}.`,
      ]),
  ...(kind === undefined ? [] : [`That is for ${kind}.`]),
  ...(stale ? [`Its price is from ${day(store.latestDate)}: nothing recent to go by.`] : []),
  ...(older === null
    ? []
    : [
        `${older.payee ?? "No store"} was ${price(older.latest)} on ${day(older.latestDate)}, too long ago to go by.`,
      ]),
];

const UNCHANGED_UNDER = 0.05;

interface Priced {
  readonly pricePerBase: number;
  readonly date: string;
}

export const moveText = (before: Priced, latest: Priced, day: AdviceWords["day"]) => {
  const percent = percentFrom(before.pricePerBase, latest.pricePerBase);
  return Math.abs(percent) < UNCHANGED_UNDER
    ? `unchanged since ${day(before.date)}`
    : `${signedPercent(percent)} since ${day(before.date)}`;
};
