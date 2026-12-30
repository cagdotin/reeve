import type { ProductSummary } from "@reeve/contract/catalog";
import { daysBetween } from "@reeve/contract/rules";
import { percentFrom } from "./prices.ts";
import type { BuyAdvice, StoreLike } from "./prices.ts";

export type Rhythm = Pick<ProductSummary, "intervalDays" | "lastBought">;

export const rhythmText = ({ intervalDays, lastBought }: Rhythm, today: string) => {
  if (intervalDays === null || lastBought === null) {
    return null;
  }

  const ago = daysBetween(lastBought, today);

  return `You buy it about every ${Math.round(intervalDays)} days; last ${ago === 0 ? "today" : `${ago} days ago`}.`;
};

export interface AdviceWords {
  readonly price: (amount: number) => string;
  readonly day: (date: string) => string;
}

export const adviceHeadline = ({ only, store }: BuyAdvice<StoreLike>) =>
  `${only ? "Only bought" : "Buy"} at ${store.payee ?? "no store"}`;

export const adviceNotes = (
  { next, older, stale, store }: BuyAdvice<StoreLike>,
  { day, price }: AdviceWords,
  kind?: string,
): readonly string[] => [
  ...(kind === undefined ? [] : [`That is for ${kind}. Open a kind to compare like with like.`]),
  ...(stale ? [`Its price is from ${day(store.latestDate)}: nothing recent to go by.`] : []),
  ...(next === null || next.latest <= store.latest
    ? []
    : [
        `${Math.round(-percentFrom(next.latest, store.latest))}% less than ${next.payee ?? "no store"} at ${price(next.latest)}`,
      ]),
  ...(older === null
    ? []
    : [
        `${older.payee ?? "No store"} was ${price(older.latest)} on ${day(older.latestDate)}, too long ago to go by.`,
      ]),
];
