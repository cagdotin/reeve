import type { Book } from "@reeve/contract";
import type { CrossoverReport } from "@reeve/contract/catalog";
import { money } from "#books/format";
import { tenths } from "#reports/labels";

export const spendingWords = (book: Book, difference: number): string =>
  difference === 0
    ? "Spent the same"
    : `Spent ${money(book, Math.abs(difference))} ${difference > 0 ? "more" : "less"}`;

export const crossoverWords = ({
  crossoverMonth,
  yearsToRetire,
}: Pick<CrossoverReport, "crossoverMonth" | "yearsToRetire">) => ({
  away: yearsToRetire === null ? "—" : `${tenths(yearsToRetire)} years to go`,
  month: crossoverMonth === null ? "No crossover in the projection" : `Crossover ${crossoverMonth}`,
});
